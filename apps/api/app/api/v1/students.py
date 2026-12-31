"""Student list (paginated, filterable via latest_prediction_id), detail, and prediction history."""

import math
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import assert_staff_can_access_student, get_accessible_cohort_ids, require_roles
from app.core.errors import AppError
from app.db.models import Case, Cohort, Major, Prediction, Student, User
from app.db.session import get_db
from app.schemas.students import (
    PaginatedStudentsResponse,
    PredictionRecordRead,
    StudentDetailResponse,
    StudentListItem,
    StudentUpdateRequest,
)
from app.services.audit_service import record_audit_log

router = APIRouter(prefix="/students", tags=["Students"])


def _get_accessible_student(db: Session, student_id: str, user: User) -> Student:
    if user.role == "viewer":
        raise AppError(
            code="FORBIDDEN",
            message="Students must access their own data via the Student Portal.",
            status_code=403,
        )
    student = db.get(Student, student_id)
    if student is None or student.deleted_at is not None:
        raise AppError(code="STUDENT_NOT_FOUND", message="Student not found.", status_code=404)
    assert_staff_can_access_student(db, user, student)
    return student


@router.get("", response_model=PaginatedStudentsResponse)
def list_students(
    cohort_id: str | None = Query(default=None),
    is_demo: bool | None = Query(default=None),
    risk_level: Literal["low", "medium", "high"] | None = Query(default=None),
    course: int | None = Query(default=None),
    financial_flag: Literal["debtor", "overdue", "any_financial", "clear"] | None = Query(
        default=None
    ),
    case_status: Literal[
        "none", "new", "contacted", "in_progress", "resolved", "dropped_out"
    ] | None = Query(default=None),
    search: str | None = Query(default=None, max_length=64),
    sort: Literal[
        "risk_desc",
        "risk_asc",
        "sem2_pass_rate_asc",
        "external_student_id",
        "created_at_desc",
    ] = Query(default="risk_desc"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=200),
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> PaginatedStudentsResponse:
    allowed_ids = get_accessible_cohort_ids(db, current_user)
    if not allowed_ids and current_user.role != "admin":
        return PaginatedStudentsResponse(
            items=[], total=0, page=page, page_size=page_size, total_pages=0
        )

    if cohort_id and current_user.role != "admin" and cohort_id not in set(allowed_ids):
        raise AppError(code="FORBIDDEN", message="Cohort not accessible.", status_code=403)

    active_case_subq = (
        select(Case.student_id, Case.id.label("case_id"), Case.status.label("case_status"))
        .where(Case.status.notin_(["resolved", "dropped_out"]))
        .subquery()
    )

    base = (
        select(
            Student,
            Prediction,
            active_case_subq.c.case_id,
            active_case_subq.c.case_status,
        )
        .join(Cohort, Student.cohort_id == Cohort.id)
        .outerjoin(Prediction, Student.latest_prediction_id == Prediction.id)
        .outerjoin(active_case_subq, Student.id == active_case_subq.c.student_id)
        .where(
            Student.deleted_at.is_(None),
            Cohort.deleted_at.is_(None),
        )
    )
    if current_user.role == "advisor":
        base = base.where(Student.advisor_id == current_user.id)
    elif current_user.role != "admin":
        base = base.where(Student.cohort_id.in_(allowed_ids))

    if cohort_id:
        base = base.where(Student.cohort_id == cohort_id)
    if is_demo is not None:
        base = base.where(Cohort.is_demo == is_demo)
    if risk_level:
        base = base.where(Prediction.risk_level == risk_level)
    if course is not None:
        base = base.where(Student.course == course)
    if financial_flag == "debtor":
        base = base.where(Student.debtor == 1)
    elif financial_flag == "overdue":
        base = base.where(Student.tuition_fees_up_to_date == 0)
    elif financial_flag == "any_financial":
        base = base.where(or_(Student.debtor == 1, Student.tuition_fees_up_to_date == 0))
    elif financial_flag == "clear":
        base = base.where(and_(Student.debtor == 0, Student.tuition_fees_up_to_date == 1))

    if case_status == "none":
        base = base.where(active_case_subq.c.case_id.is_(None))
    elif case_status in ("new", "contacted", "in_progress"):
        base = base.where(active_case_subq.c.case_status == case_status)
    elif case_status in ("resolved", "dropped_out"):
        closed_ids = select(Case.student_id).where(Case.status == case_status)
        base = base.where(Student.id.in_(closed_ids))

    if search:
        pattern = f"%{search.strip()}%"
        base = base.where(
            or_(
                Student.external_student_id.ilike(pattern),
                Student.full_name.ilike(pattern),
            )
        )

    count_stmt = select(func.count()).select_from(base.subquery())
    total = int(db.scalar(count_stmt) or 0)
    total_pages = math.ceil(total / page_size) if total > 0 else 0

    if sort == "risk_desc":
        base = base.order_by(
            Prediction.dropout_probability.desc().nullslast(), Student.external_student_id.asc()
        )
    elif sort == "risk_asc":
        base = base.order_by(
            Prediction.dropout_probability.asc().nullslast(), Student.external_student_id.asc()
        )
    elif sort == "sem2_pass_rate_asc":
        base = base.order_by(Student.sem2_pass_rate.asc(), Student.external_student_id.asc())
    elif sort == "external_student_id":
        base = base.order_by(Student.external_student_id.asc())
    else:
        base = base.order_by(Student.created_at.desc())

    rows = db.execute(base.offset((page - 1) * page_size).limit(page_size)).all()
    major_map = {m.id: m for m in db.scalars(select(Major)).all()}

    items = [
        StudentListItem(
            id=student.id,
            external_student_id=student.external_student_id,
            full_name=student.full_name,
            email=student.email,
            advisor_id=student.advisor_id,
            major_id=student.major_id,
            major_name_en=major_map[student.major_id].name_en if student.major_id in major_map else None,
            major_name_ar=major_map[student.major_id].name_ar if student.major_id in major_map else None,
            major_code=major_map[student.major_id].code if student.major_id in major_map else None,
            cohort_id=student.cohort_id,
            course=student.course,
            debtor=student.debtor,
            tuition_fees_up_to_date=student.tuition_fees_up_to_date,
            scholarship_holder=student.scholarship_holder,
            age_at_enrollment=student.age_at_enrollment,
            sem1_pass_rate=student.sem1_pass_rate,
            sem2_pass_rate=student.sem2_pass_rate,
            latest_prediction=PredictionRecordRead.model_validate(pred) if pred else None,
            active_case_id=case_id,
            active_case_status=c_status,
            created_at=student.created_at,
        )
        for student, pred, case_id, c_status in rows
    ]

    return PaginatedStudentsResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get("/{student_id}", response_model=StudentDetailResponse)
def get_student_detail(
    student_id: str,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> StudentDetailResponse:
    student = _get_accessible_student(db, student_id, current_user)
    major = db.get(Major, student.major_id) if student.major_id else None
    latest_pred = (
        db.get(Prediction, student.latest_prediction_id) if student.latest_prediction_id else None
    )
    active_case = db.scalar(
        select(Case).where(
            Case.student_id == student.id,
            Case.status.notin_(["resolved", "dropped_out"]),
        )
    )
    return StudentDetailResponse(
        id=student.id,
        external_student_id=student.external_student_id,
        full_name=student.full_name,
        email=student.email,
        advisor_id=student.advisor_id,
        major_id=student.major_id,
        major_name_en=major.name_en if major else None,
        major_name_ar=major.name_ar if major else None,
        major_code=major.code if major else None,
        cohort_id=student.cohort_id,
        course=student.course,
        debtor=student.debtor,
        tuition_fees_up_to_date=student.tuition_fees_up_to_date,
        scholarship_holder=student.scholarship_holder,
        age_at_enrollment=student.age_at_enrollment,
        sem1_pass_rate=student.sem1_pass_rate,
        sem2_pass_rate=student.sem2_pass_rate,
        features=student.features,
        latest_prediction=PredictionRecordRead.model_validate(latest_pred) if latest_pred else None,
        active_case_id=active_case.id if active_case else None,
        active_case_status=active_case.status if active_case else None,
        created_at=student.created_at,
        updated_at=student.updated_at,
    )


@router.patch("/{student_id}", response_model=StudentDetailResponse)
def update_student(
    student_id: str,
    payload: StudentUpdateRequest,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> StudentDetailResponse:
    student = _get_accessible_student(db, student_id, current_user)
    if payload.full_name is not None:
        student.full_name = payload.full_name.strip() or None
    if payload.email is not None:
        student.email = str(payload.email).strip().lower()
    if payload.advisor_id is not None:
        if current_user.role != "admin":
            raise AppError(
                code="FORBIDDEN",
                message="Only administrators can reassign students to professors.",
                status_code=403,
            )
        advisor = db.get(User, payload.advisor_id)
        if advisor is None or advisor.role not in ("advisor", "admin"):
            raise AppError(code="INVALID_ADVISOR", message="Target professor not found.", status_code=404)
        student.advisor_id = advisor.id

    record_audit_log(
        db,
        actor_id=current_user.id,
        action="student.update",
        entity_type="student",
        entity_id=student.id,
        metadata={"email_updated": payload.email is not None, "advisor_updated": payload.advisor_id is not None},
    )
    db.commit()
    db.refresh(student)
    return get_student_detail(student_id=student.id, current_user=current_user, db=db)


@router.get("/{student_id}/predictions", response_model=list[PredictionRecordRead])
def get_student_predictions(
    student_id: str,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> list[PredictionRecordRead]:
    student = _get_accessible_student(db, student_id, current_user)
    preds = list(
        db.scalars(
            select(Prediction)
            .where(Prediction.student_id == student.id)
            .order_by(Prediction.created_at.desc())
        ).all()
    )
    return [PredictionRecordRead.model_validate(p) for p in preds]


@router.post("/{student_id}/report-export")
def log_student_report_export(
    student_id: str,
    format: Literal["pdf", "copy"] = Query(default="pdf"),
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Record an audit log entry whenever an advisor exports or shares a student briefing."""
    student = _get_accessible_student(db, student_id, current_user)
    record_audit_log(
        db,
        actor_id=current_user.id,
        action="student.report_export",
        entity_type="student",
        entity_id=student.id,
        metadata={"format": format},
    )
    db.commit()
    return {"status": "logged", "student_id": student.id, "format": format}


from pydantic import BaseModel as _BaseModel, Field as _Field
from app.core.risk import classify_risk as _classify_risk, compute_pass_rate as _compute_pass_rate
from app.ml.features import StudentFeaturesRequest as _StudentFeaturesRequest
from app.services.explain import build_rule_reasons as _build_rule_reasons
from app.services.interventions import recommend_interventions as _recommend_interventions
from app.services.prediction_service import (
    ModelNotFoundError as _ModelNotFoundError,
    ModelNotLoadedError as _ModelNotLoadedError,
    prediction_service as _prediction_service,
)
from app.core.config import get_settings as _get_settings


class CreateStudentWithPredictionRequest(_BaseModel):
    full_name: str = _Field(min_length=2, max_length=160)
    external_student_id: str | None = _Field(default=None, max_length=64)
    email: str | None = _Field(default=None, max_length=255)
    cohort_id: str | None = None
    model: str = "lightgbm"
    features: _StudentFeaturesRequest


@router.post("/with-prediction", status_code=201)
def create_student_with_prediction(
    payload: CreateStudentWithPredictionRequest,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> dict:
    """Create a new named student from the Predict screen and immediately save their prediction."""
    cohort: Cohort | None = None
    if payload.cohort_id:
        cohort = db.get(Cohort, payload.cohort_id)
        if cohort is None or cohort.deleted_at is not None:
            raise AppError(code="COHORT_NOT_FOUND", message="Cohort not found.", status_code=404)
    else:
        cohort = db.scalar(
            select(Cohort)
            .where(Cohort.deleted_at.is_(None))
            .order_by(Cohort.is_demo.asc(), Cohort.created_at.desc())
            .limit(1)
        )
        if cohort is None:
            cohort = Cohort(
                name="Individual Screenings",
                academic_year="2026-2027",
                is_demo=False,
                created_by=current_user.id,
            )
            db.add(cohort)
            db.flush()

    dumped = payload.features.model_dump()
    course_code = int(dumped["course"])
    major = db.scalar(select(Major).where(Major.uci_course_code == course_code))

    ext_id = (payload.external_student_id or "").strip()
    if not ext_id:
        existing_cnt = int(db.scalar(select(func.count(Student.id))) or 0)
        ext_id = f"STU-26-{existing_cnt + 1:04d}"

    try:
        raw = _prediction_service.predict(payload.model, payload.features)
    except _ModelNotFoundError as exc:
        raise AppError(code="MODEL_NOT_FOUND", message=str(exc), status_code=404) from exc
    except _ModelNotLoadedError as exc:
        raise AppError(code="MODEL_NOT_LOADED", message=str(exc), status_code=503) from exc

    student = Student(
        external_student_id=ext_id,
        full_name=payload.full_name.strip(),
        email=(payload.email or f"{ext_id.lower()}@student.acadion.edu").strip().lower(),
        advisor_id=current_user.id if current_user.role == "advisor" else None,
        major_id=major.id if major else None,
        cohort_id=cohort.id,
        features=dumped,
        course=course_code,
        debtor=int(dumped["debtor"]),
        tuition_fees_up_to_date=int(dumped["tuition_fees_up_to_date"]),
        scholarship_holder=int(dumped["scholarship_holder"]),
        age_at_enrollment=int(dumped["age_at_enrollment"]),
        sem1_pass_rate=_compute_pass_rate(
            dumped["cu_1st_sem_approved"], dumped["cu_1st_sem_enrolled"]
        ),
        sem2_pass_rate=_compute_pass_rate(
            dumped["cu_2nd_sem_approved"], dumped["cu_2nd_sem_enrolled"]
        ),
    )
    db.add(student)
    db.flush()

    risk_level = _classify_risk(float(raw["dropout_probability"]))
    reasons = _build_rule_reasons(dumped, risk_level)
    interventions = _recommend_interventions(dumped, risk_level)
    settings = _get_settings()
    pred = Prediction(
        student_id=student.id,
        model_name=raw["model"],
        model_version=settings.model_version,
        dropout_probability=float(raw["dropout_probability"]),
        predicted_label=raw["predicted_label"],
        risk_level=risk_level,
        input_snapshot=dumped,
        reasons=reasons,
        interventions=interventions,
        limited_reliability=bool(raw.get("limited_reliability", False)),
        reliability_reason=raw.get("reliability_reason"),
        created_by=current_user.id,
    )
    db.add(pred)
    db.flush()
    student.latest_prediction_id = pred.id

    # Auto-open an intervention Case so the newly predicted student appears immediately in Cases
    from app.db.models import CaseEvent as _CaseEvent
    from app.core.security import hash_password as _hash_password

    new_case = Case(
        student_id=student.id,
        status="new",
        assignee_id=student.advisor_id or current_user.id,
        recommended_interventions=[item.get("category", "") for item in interventions if item.get("category")],
        risk_at_creation=pred.dropout_probability,
        created_by=current_user.id,
    )
    db.add(new_case)
    db.flush()
    db.add(
        _CaseEvent(
            case_id=new_case.id,
            from_status=None,
            to_status="new",
            actor_id=current_user.id,
        )
    )

    # Auto-create a linked student portal account if email isn't taken, so in-app messaging works immediately
    portal_account_created = False
    if student.email:
        existing_u = db.scalar(select(User).where(func.lower(User.email) == student.email.lower()))
        if existing_u is None:
            db.add(
                User(
                    name=student.full_name or student.external_student_id,
                    email=student.email.lower(),
                    password_hash=_hash_password("StudentPass123!"),
                    role="viewer",
                    status="active",
                    is_active=True,
                    student_id=student.id,
                )
            )
            portal_account_created = True

    record_audit_log(
        db,
        actor_id=current_user.id,
        action="student.create_with_prediction",
        entity_type="student",
        entity_id=student.id,
        metadata={
            "external_student_id": ext_id,
            "model": pred.model_name,
            "risk_level": risk_level,
            "case_id": new_case.id,
            "portal_account_created": portal_account_created,
        },
    )
    db.commit()
    return {
        "student_id": student.id,
        "external_student_id": student.external_student_id,
        "full_name": student.full_name,
        "email": student.email,
        "prediction_id": pred.id,
        "case_id": new_case.id,
        "portal_account_created": portal_account_created,
        "risk_level": pred.risk_level,
        "dropout_probability": pred.dropout_probability,
    }
