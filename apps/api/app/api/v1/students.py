"""Student list (paginated, filterable via latest_prediction_id), detail, and prediction history."""

import math
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_accessible_cohort_ids, get_current_user
from app.core.errors import AppError
from app.db.models import Case, Cohort, Prediction, Student, User
from app.db.session import get_db
from app.schemas.students import (
    PaginatedStudentsResponse,
    PredictionRecordRead,
    StudentDetailResponse,
    StudentListItem,
)
from app.services.audit_service import record_audit_log

router = APIRouter(prefix="/students", tags=["Students"])


def _get_accessible_student(db: Session, student_id: str, user: User) -> Student:
    student = db.get(Student, student_id)
    if student is None or student.deleted_at is not None:
        raise AppError(code="STUDENT_NOT_FOUND", message="Student not found.", status_code=404)
    allowed = set(get_accessible_cohort_ids(db, user))
    if student.cohort_id not in allowed:
        raise AppError(
            code="FORBIDDEN",
            message="You do not have access to this student.",
            status_code=403,
        )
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
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaginatedStudentsResponse:
    allowed_ids = get_accessible_cohort_ids(db, current_user)
    if not allowed_ids:
        return PaginatedStudentsResponse(
            items=[], total=0, page=page, page_size=page_size, total_pages=0
        )

    if cohort_id and cohort_id not in set(allowed_ids):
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
            Student.cohort_id.in_(allowed_ids),
            Student.deleted_at.is_(None),
            Cohort.deleted_at.is_(None),
        )
    )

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
        base = base.where(Student.external_student_id.ilike(pattern))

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

    items = [
        StudentListItem(
            id=student.id,
            external_student_id=student.external_student_id,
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
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StudentDetailResponse:
    student = _get_accessible_student(db, student_id, current_user)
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


@router.get("/{student_id}/predictions", response_model=list[PredictionRecordRead])
def get_student_predictions(
    student_id: str,
    current_user: User = Depends(get_current_user),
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
    current_user: User = Depends(get_current_user),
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
