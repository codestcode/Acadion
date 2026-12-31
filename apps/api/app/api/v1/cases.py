"""Case management CRUD, status transitions (with case_events), notes, and bulk creation."""

from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import assert_staff_can_access_student, get_accessible_cohort_ids, get_current_user, require_roles
from app.core.errors import AppError
from app.db.base import utcnow
from app.db.models import Case, CaseEvent, CaseNote, Cohort, Prediction, Student, User
from app.db.session import get_db
from app.schemas.cases import (
    BulkCaseCreate,
    BulkCaseResponse,
    CaseCreate,
    CaseDetailRead,
    CaseEventRead,
    CaseNoteCreate,
    CaseNoteRead,
    CaseRead,
    CaseStatus,
    CaseStatusUpdate,
    CaseUpdate,
)
from app.services.audit_service import record_audit_log

router = APIRouter(prefix="/cases", tags=["Cases"])

CLOSED_STATUSES = {"resolved", "dropped_out"}


def _serialize_case(
    db: Session,
    case: Case,
    student: Student,
    pred: Prediction | None,
    assignee: User | None,
) -> CaseRead:
    today = date.today()
    is_overdue = bool(
        case.due_date is not None and case.due_date < today and case.status not in CLOSED_STATUSES
    )
    return CaseRead(
        id=case.id,
        student_id=case.student_id,
        student_external_id=student.external_student_id,
        student_full_name=student.full_name,
        student_course=student.course,
        cohort_id=student.cohort_id,
        status=case.status,  # type: ignore[arg-type]
        assignee_id=case.assignee_id,
        assignee_name=assignee.name if assignee else None,
        due_date=case.due_date,
        is_overdue=is_overdue,
        recommended_interventions=list(case.recommended_interventions or []),
        risk_at_creation=case.risk_at_creation,
        current_risk=pred.dropout_probability if pred else None,
        current_risk_level=pred.risk_level if pred else None,
        created_by=case.created_by,
        created_at=case.created_at,
        updated_at=case.updated_at,
        resolved_at=case.resolved_at,
    )


def _get_accessible_case(db: Session, case_id: str, user: User) -> tuple[Case, Student]:
    case = db.get(Case, case_id)
    if case is None:
        raise AppError(code="CASE_NOT_FOUND", message="Case not found.", status_code=404)
    student = db.get(Student, case.student_id)
    if student is None or student.deleted_at is not None:
        raise AppError(code="CASE_NOT_FOUND", message="Case not found.", status_code=404)
    assert_staff_can_access_student(db, user, student)
    return case, student


def _create_single_case(
    db: Session,
    *,
    student: Student,
    actor: User,
    assignee_id: str | None,
    due_date: date | None,
    recommended_interventions: list[str] | None,
) -> Case:
    pred = db.get(Prediction, student.latest_prediction_id) if student.latest_prediction_id else None
    interventions = recommended_interventions
    if interventions is None:
        if pred and pred.interventions:
            interventions = [item.get("category", "") for item in pred.interventions if item.get("category")]
        else:
            interventions = []

    case = Case(
        student_id=student.id,
        status="new",
        assignee_id=assignee_id,
        due_date=due_date,
        recommended_interventions=interventions,
        risk_at_creation=pred.dropout_probability if pred else None,
        created_by=actor.id,
    )
    db.add(case)
    db.flush()

    db.add(
        CaseEvent(
            case_id=case.id,
            from_status=None,
            to_status="new",
            actor_id=actor.id,
        )
    )
    record_audit_log(
        db,
        actor_id=actor.id,
        action="case.create",
        entity_type="case",
        entity_id=case.id,
        metadata={"student_id": student.id, "assignee_id": assignee_id},
    )
    return case


@router.get("", response_model=list[CaseRead])
def list_cases(
    status: CaseStatus | None = Query(default=None),
    assignee_id: str | None = Query(default=None),
    cohort_id: str | None = Query(default=None),
    due_before: date | None = Query(default=None),
    overdue: bool = Query(default=False),
    is_demo: bool | None = Query(default=None),
    search: str | None = Query(default=None, max_length=80),
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> list[CaseRead]:
    stmt = (
        select(Case, Student, Prediction, User)
        .join(Student, Case.student_id == Student.id)
        .join(Cohort, Student.cohort_id == Cohort.id)
        .outerjoin(Prediction, Student.latest_prediction_id == Prediction.id)
        .outerjoin(User, Case.assignee_id == User.id)
        .where(
            Student.deleted_at.is_(None),
            Cohort.deleted_at.is_(None),
        )
        .order_by(Case.updated_at.desc())
    )
    if current_user.role == "advisor":
        stmt = stmt.where(Student.advisor_id == current_user.id)

    if status:
        stmt = stmt.where(Case.status == status)
    if assignee_id:
        stmt = stmt.where(Case.assignee_id == assignee_id)
    if cohort_id:
        stmt = stmt.where(Student.cohort_id == cohort_id)
    if is_demo is not None:
        stmt = stmt.where(Cohort.is_demo == is_demo)
    if search:
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Student.external_student_id.ilike(pattern),
                Student.full_name.ilike(pattern),
            )
        )
    if due_before:
        stmt = stmt.where(Case.due_date.is_not(None), Case.due_date <= due_before)
    if overdue:
        stmt = stmt.where(
            Case.due_date.is_not(None),
            Case.due_date < date.today(),
            Case.status.notin_(list(CLOSED_STATUSES)),
        )

    rows = db.execute(stmt).all()
    return [_serialize_case(db, c, s, p, u) for c, s, p, u in rows]


@router.post("", response_model=CaseRead, status_code=201)
def create_case(
    payload: CaseCreate,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> CaseRead:
    student = db.get(Student, payload.student_id)
    if student is None or student.deleted_at is not None:
        raise AppError(code="STUDENT_NOT_FOUND", message="Student not found.", status_code=404)

    assert_staff_can_access_student(db, current_user, student)

    if payload.assignee_id and db.get(User, payload.assignee_id) is None:
        raise AppError(code="ASSIGNEE_NOT_FOUND", message="Assignee user not found.", status_code=404)

    try:
        case = _create_single_case(
            db,
            student=student,
            actor=current_user,
            assignee_id=payload.assignee_id,
            due_date=payload.due_date,
            recommended_interventions=payload.recommended_interventions,
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(
            code="ACTIVE_CASE_EXISTS",
            message="This student already has an active open case.",
            status_code=409,
        ) from exc

    db.refresh(case)
    pred = db.get(Prediction, student.latest_prediction_id) if student.latest_prediction_id else None
    assignee = db.get(User, case.assignee_id) if case.assignee_id else None
    return _serialize_case(db, case, student, pred, assignee)


@router.post("/bulk", response_model=BulkCaseResponse, status_code=201)
def bulk_create_cases(
    payload: BulkCaseCreate,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> BulkCaseResponse:
    allowed = set(get_accessible_cohort_ids(db, current_user))
    assignee = db.get(User, payload.assignee_id) if payload.assignee_id else None
    if payload.assignee_id and assignee is None:
        raise AppError(code="ASSIGNEE_NOT_FOUND", message="Assignee user not found.", status_code=404)

    created: list[CaseRead] = []
    skipped: list[str] = []

    for sid in dict.fromkeys(payload.student_ids):
        student = db.get(Student, sid)
        if student is None or student.deleted_at is not None:
            skipped.append(sid)
            continue
        if current_user.role == "advisor" and student.advisor_id != current_user.id:
            skipped.append(sid)
            continue

        existing_active = db.scalar(
            select(Case.id).where(
                Case.student_id == student.id, Case.status.notin_(list(CLOSED_STATUSES))
            )
        )
        if existing_active is not None:
            skipped.append(sid)
            continue

        case = _create_single_case(
            db,
            student=student,
            actor=current_user,
            assignee_id=payload.assignee_id,
            due_date=payload.due_date,
            recommended_interventions=None,
        )
        pred = (
            db.get(Prediction, student.latest_prediction_id)
            if student.latest_prediction_id
            else None
        )
        created.append(_serialize_case(db, case, student, pred, assignee))

    db.commit()
    return BulkCaseResponse(created=created, skipped_student_ids=skipped)


@router.get("/{case_id}", response_model=CaseDetailRead)
def get_case_detail(
    case_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CaseDetailRead:
    case, student = _get_accessible_case(db, case_id, current_user)
    pred = db.get(Prediction, student.latest_prediction_id) if student.latest_prediction_id else None
    assignee = db.get(User, case.assignee_id) if case.assignee_id else None
    base = _serialize_case(db, case, student, pred, assignee)

    note_rows = db.execute(
        select(CaseNote, User.name)
        .outerjoin(User, CaseNote.author_id == User.id)
        .where(CaseNote.case_id == case.id)
        .order_by(CaseNote.created_at.asc())
    ).all()
    notes = [
        CaseNoteRead(
            id=n.id,
            case_id=n.case_id,
            author_id=n.author_id,
            author_name=author_name,
            body=n.body,
            created_at=n.created_at,
        )
        for n, author_name in note_rows
    ]

    event_rows = db.execute(
        select(CaseEvent, User.name)
        .outerjoin(User, CaseEvent.actor_id == User.id)
        .where(CaseEvent.case_id == case.id)
        .order_by(CaseEvent.created_at.asc())
    ).all()
    events = [
        CaseEventRead(
            id=e.id,
            case_id=e.case_id,
            from_status=e.from_status,
            to_status=e.to_status,
            actor_id=e.actor_id,
            actor_name=actor_name,
            created_at=e.created_at,
        )
        for e, actor_name in event_rows
    ]

    return CaseDetailRead(**base.model_dump(), notes=notes, events=events)


@router.patch("/{case_id}", response_model=CaseRead)
def update_case(
    case_id: str,
    payload: CaseUpdate,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> CaseRead:
    case, student = _get_accessible_case(db, case_id, current_user)
    changes = payload.model_dump(exclude_unset=True)

    if "assignee_id" in changes:
        if changes["assignee_id"] and db.get(User, changes["assignee_id"]) is None:
            raise AppError(
                code="ASSIGNEE_NOT_FOUND", message="Assignee user not found.", status_code=404
            )
        case.assignee_id = changes["assignee_id"]
    if "due_date" in changes:
        case.due_date = changes["due_date"]
    if "recommended_interventions" in changes and changes["recommended_interventions"] is not None:
        case.recommended_interventions = changes["recommended_interventions"]

    case.updated_at = utcnow()
    record_audit_log(
        db,
        actor_id=current_user.id,
        action="case.update",
        entity_type="case",
        entity_id=case.id,
        metadata={"fields": sorted(changes.keys())},
    )
    db.commit()
    db.refresh(case)
    pred = db.get(Prediction, student.latest_prediction_id) if student.latest_prediction_id else None
    assignee = db.get(User, case.assignee_id) if case.assignee_id else None
    return _serialize_case(db, case, student, pred, assignee)


@router.patch("/{case_id}/status", response_model=CaseRead)
def transition_case_status(
    case_id: str,
    payload: CaseStatusUpdate,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> CaseRead:
    case, student = _get_accessible_case(db, case_id, current_user)
    prev_status = case.status
    if prev_status == payload.status:
        pred = (
            db.get(Prediction, student.latest_prediction_id)
            if student.latest_prediction_id
            else None
        )
        assignee = db.get(User, case.assignee_id) if case.assignee_id else None
        return _serialize_case(db, case, student, pred, assignee)

    now = utcnow()
    case.status = payload.status
    case.updated_at = now
    if payload.status in CLOSED_STATUSES:
        case.resolved_at = now
    else:
        case.resolved_at = None

    db.add(
        CaseEvent(
            case_id=case.id,
            from_status=prev_status,
            to_status=payload.status,
            actor_id=current_user.id,
        )
    )
    record_audit_log(
        db,
        actor_id=current_user.id,
        action="case.status_change",
        entity_type="case",
        entity_id=case.id,
        metadata={"from_status": prev_status, "to_status": payload.status},
    )
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(
            code="ACTIVE_CASE_EXISTS",
            message="Cannot reopen case because another active case exists for this student.",
            status_code=409,
        ) from exc

    db.refresh(case)
    pred = db.get(Prediction, student.latest_prediction_id) if student.latest_prediction_id else None
    assignee = db.get(User, case.assignee_id) if case.assignee_id else None
    return _serialize_case(db, case, student, pred, assignee)


@router.post("/{case_id}/notes", response_model=CaseNoteRead, status_code=201)
def add_case_note(
    case_id: str,
    payload: CaseNoteCreate,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> CaseNoteRead:
    case, _student = _get_accessible_case(db, case_id, current_user)
    note = CaseNote(case_id=case.id, author_id=current_user.id, body=payload.body.strip())
    db.add(note)
    case.updated_at = utcnow()
    db.flush()
    record_audit_log(
        db,
        actor_id=current_user.id,
        action="case.note_add",
        entity_type="case",
        entity_id=case.id,
    )
    db.commit()
    db.refresh(note)
    return CaseNoteRead(
        id=note.id,
        case_id=note.case_id,
        author_id=note.author_id,
        author_name=current_user.name,
        body=note.body,
        created_at=note.created_at,
    )


@router.delete("/{case_id}")
def delete_case(
    case_id: str,
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    case, _student = _get_accessible_case(db, case_id, current_user)
    record_audit_log(
        db,
        actor_id=current_user.id,
        action="case.delete",
        entity_type="case",
        entity_id=case.id,
    )
    db.delete(case)
    db.commit()
    return {"status": "deleted", "case_id": case_id}
