"""Cohort CRUD, CSV upload with validation, background batch screening, and outreach CSV export."""

import csv
import io

from fastapi import APIRouter, BackgroundTasks, Depends, File, Query, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy import case, func, select, update
from sqlalchemy.orm import Session

from app.api.deps import get_accessible_cohort_ids, get_current_user, require_roles
from app.core.errors import AppError
from app.core.risk import compute_pass_rate
from app.db.base import utcnow
from app.db.models import BatchJob, Cohort, CohortAdvisor, Prediction, Student, User
from app.db.session import get_db
from app.schemas.cohorts import (
    BatchJobRead,
    BatchScreenRequest,
    CohortCreate,
    CohortSummary,
    CsvRowErrorRead,
    CsvUploadResponse,
)
from app.services.audit_service import record_audit_log
from app.services.batch_service import run_batch_screening_job
from app.services.csv_service import parse_and_validate_csv
from app.services.prediction_service import ModelNotFoundError, prediction_service

router = APIRouter(tags=["Cohorts & Batch"])


def _get_accessible_cohort(
    db: Session,
    cohort_id: str,
    user: User,
    *,
    include_deleted: bool = False,
) -> Cohort:
    cohort = db.get(Cohort, cohort_id)
    if cohort is None or (cohort.deleted_at is not None and not include_deleted):
        raise AppError(code="COHORT_NOT_FOUND", message="Cohort not found.", status_code=404)
    allowed = set(get_accessible_cohort_ids(db, user, include_deleted=include_deleted))
    if cohort.id not in allowed:
        raise AppError(
            code="FORBIDDEN",
            message="You do not have access to this cohort.",
            status_code=403,
        )
    return cohort


def _build_cohort_summary(db: Session, cohort: Cohort) -> CohortSummary:
    student_count = (
        db.scalar(
            select(func.count(Student.id)).where(
                Student.cohort_id == cohort.id,
                Student.deleted_at.is_(None),
            )
        )
        or 0
    )
    screened_rows = db.execute(
        select(
            func.count(Prediction.id),
            func.avg(Prediction.dropout_probability),
            func.sum(case((Prediction.risk_level == "high", 1), else_=0)),
        )
        .select_from(Student)
        .join(Prediction, Student.latest_prediction_id == Prediction.id)
        .where(Student.cohort_id == cohort.id, Student.deleted_at.is_(None))
    ).one()

    screened_count = int(screened_rows[0] or 0)
    avg_risk = round(float(screened_rows[1]), 4) if screened_rows[1] is not None else None
    high_risk_count = int(screened_rows[2] or 0)

    return CohortSummary(
        id=cohort.id,
        name=cohort.name,
        academic_year=cohort.academic_year,
        source_filename=cohort.source_filename,
        is_demo=cohort.is_demo,
        created_by=cohort.created_by,
        created_at=cohort.created_at,
        deleted_at=cohort.deleted_at,
        student_count=int(student_count),
        screened_count=screened_count,
        high_risk_count=high_risk_count,
        average_risk=avg_risk,
    )


@router.post("/cohorts", response_model=CohortSummary, status_code=201)
def create_cohort(
    payload: CohortCreate,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> CohortSummary:
    cohort = Cohort(
        name=payload.name.strip(),
        academic_year=payload.academic_year.strip(),
        is_demo=payload.is_demo if current_user.role == "admin" else False,
        created_by=current_user.id,
    )
    db.add(cohort)
    db.flush()

    assigned_ids = set(payload.advisor_ids)
    if current_user.role == "advisor":
        assigned_ids.add(current_user.id)
    for uid in assigned_ids:
        if db.get(User, uid) is not None:
            db.add(CohortAdvisor(cohort_id=cohort.id, user_id=uid))

    record_audit_log(
        db,
        actor_id=current_user.id,
        action="cohort.create",
        entity_type="cohort",
        entity_id=cohort.id,
        metadata={"academic_year": cohort.academic_year, "is_demo": cohort.is_demo},
    )
    db.commit()
    db.refresh(cohort)
    return _build_cohort_summary(db, cohort)


@router.get("/cohorts", response_model=list[CohortSummary])
def list_cohorts(
    is_demo: bool | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[CohortSummary]:
    allowed_ids = get_accessible_cohort_ids(db, current_user)
    if not allowed_ids:
        return []
    stmt = (
        select(Cohort)
        .where(Cohort.id.in_(allowed_ids), Cohort.deleted_at.is_(None))
        .order_by(Cohort.created_at.desc())
    )
    if is_demo is not None:
        stmt = stmt.where(Cohort.is_demo == is_demo)
    cohorts = list(db.scalars(stmt).all())
    return [_build_cohort_summary(db, c) for c in cohorts]


@router.get("/cohorts/{cohort_id}", response_model=CohortSummary)
def get_cohort(
    cohort_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CohortSummary:
    cohort = _get_accessible_cohort(db, cohort_id, current_user)
    return _build_cohort_summary(db, cohort)


@router.delete("/cohorts/{cohort_id}")
def delete_cohort(
    cohort_id: str,
    confirm: bool = Query(default=False, description="Must be true to confirm deletion"),
    permanent: bool = Query(
        default=False,
        description="Admin-only permanent purge cascading to students, predictions, cases, notes, events",
    ),
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    if not confirm:
        raise AppError(
            code="CONFIRMATION_REQUIRED",
            message="Pass confirm=true to delete a cohort.",
            status_code=400,
        )

    if permanent:
        if current_user.role != "admin":
            raise AppError(
                code="FORBIDDEN",
                message="Only administrators can permanently purge cohorts.",
                status_code=403,
            )
        cohort = _get_accessible_cohort(db, cohort_id, current_user, include_deleted=True)
        record_audit_log(
            db,
            actor_id=current_user.id,
            action="cohort.purge",
            entity_type="cohort",
            entity_id=cohort.id,
            metadata={"permanent": True},
        )
        db.delete(cohort)
        db.commit()
        return {"status": "purged", "cohort_id": cohort_id}

    cohort = _get_accessible_cohort(db, cohort_id, current_user)
    if current_user.role != "admin" and cohort.created_by != current_user.id:
        raise AppError(
            code="FORBIDDEN",
            message="Only admins or the cohort creator can delete this cohort.",
            status_code=403,
        )

    now = utcnow()
    cohort.deleted_at = now
    db.execute(
        update(Student)
        .where(Student.cohort_id == cohort.id, Student.deleted_at.is_(None))
        .values(deleted_at=now, updated_at=now)
    )
    record_audit_log(
        db,
        actor_id=current_user.id,
        action="cohort.soft_delete",
        entity_type="cohort",
        entity_id=cohort.id,
    )
    db.commit()
    return {"status": "deleted", "cohort_id": cohort_id}


@router.post("/cohorts/{cohort_id}/upload", response_model=CsvUploadResponse)
async def upload_cohort_csv(
    cohort_id: str,
    file: UploadFile = File(...),
    dry_run: bool = Query(default=False, description="Validate only without inserting students"),
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> CsvUploadResponse:
    cohort = _get_accessible_cohort(db, cohort_id, current_user)
    raw_bytes = await file.read()
    filename = file.filename or "cohort.csv"

    result = parse_and_validate_csv(raw_bytes)
    if result.errors or dry_run:
        return CsvUploadResponse(
            cohort_id=cohort.id,
            filename=filename,
            total_rows=result.total_rows,
            inserted_count=0,
            dry_run=dry_run,
            valid=len(result.errors) == 0,
            errors=[CsvRowErrorRead(**e.to_dict()) for e in result.errors],
        )

    from app.db.models import Major

    majors_by_uci = {
        int(m.uci_course_code): m.id
        for m in db.scalars(select(Major).where(Major.uci_course_code.is_not(None))).all()
    }
    for row in result.valid_rows:
        f = row.features.model_dump()
        course_code = int(f["course"])
        student = Student(
            external_student_id=row.external_student_id,
            cohort_id=cohort.id,
            advisor_id=current_user.id if current_user.role == "advisor" else None,
            major_id=majors_by_uci.get(course_code),
            features=f,
            course=course_code,
            debtor=int(f["debtor"]),
            tuition_fees_up_to_date=int(f["tuition_fees_up_to_date"]),
            scholarship_holder=int(f["scholarship_holder"]),
            age_at_enrollment=int(f["age_at_enrollment"]),
            sem1_pass_rate=compute_pass_rate(f["cu_1st_sem_approved"], f["cu_1st_sem_enrolled"]),
            sem2_pass_rate=compute_pass_rate(f["cu_2nd_sem_approved"], f["cu_2nd_sem_enrolled"]),
        )
        db.add(student)

    cohort.source_filename = filename
    record_audit_log(
        db,
        actor_id=current_user.id,
        action="cohort.upload",
        entity_type="cohort",
        entity_id=cohort.id,
        metadata={"filename": filename, "row_count": len(result.valid_rows)},
    )
    db.commit()

    return CsvUploadResponse(
        cohort_id=cohort.id,
        filename=filename,
        total_rows=result.total_rows,
        inserted_count=len(result.valid_rows),
        dry_run=False,
        valid=True,
        errors=[],
    )


@router.post("/cohorts/{cohort_id}/screen", response_model=BatchJobRead, status_code=202)
def start_batch_screening(
    cohort_id: str,
    background_tasks: BackgroundTasks,
    payload: BatchScreenRequest | None = None,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> BatchJobRead:
    cohort = _get_accessible_cohort(db, cohort_id, current_user)
    requested_model = payload.model_name if payload else "lightgbm"
    try:
        model_key = prediction_service.normalize_model_name(requested_model)
    except ModelNotFoundError as exc:
        raise AppError(code="MODEL_NOT_FOUND", message=str(exc), status_code=404) from exc

    student_count = (
        db.scalar(
            select(func.count(Student.id)).where(
                Student.cohort_id == cohort.id, Student.deleted_at.is_(None)
            )
        )
        or 0
    )
    if student_count == 0:
        raise AppError(
            code="COHORT_EMPTY",
            message="Cohort has no active students to screen.",
            status_code=400,
        )

    job = BatchJob(
        cohort_id=cohort.id,
        model_name=model_key,
        status="queued",
        total=int(student_count),
        processed=0,
        created_by=current_user.id,
    )
    db.add(job)
    db.flush()
    record_audit_log(
        db,
        actor_id=current_user.id,
        action="batch.start",
        entity_type="batch_job",
        entity_id=job.id,
        metadata={"cohort_id": cohort.id, "model_name": model_key, "total": int(student_count)},
    )
    db.commit()
    db.refresh(job)

    background_tasks.add_task(run_batch_screening_job, job.id)
    return BatchJobRead.model_validate(job)


@router.get("/batch-jobs/{job_id}", response_model=BatchJobRead)
def get_batch_job(
    job_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BatchJobRead:
    job = db.get(BatchJob, job_id)
    if job is None:
        raise AppError(code="BATCH_JOB_NOT_FOUND", message="Batch job not found.", status_code=404)
    _get_accessible_cohort(db, job.cohort_id, current_user)
    return BatchJobRead.model_validate(job)


@router.post("/batch-jobs/{job_id}/cancel", response_model=BatchJobRead)
def cancel_batch_job(
    job_id: str,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> BatchJobRead:
    job = db.get(BatchJob, job_id)
    if job is None:
        raise AppError(code="BATCH_JOB_NOT_FOUND", message="Batch job not found.", status_code=404)
    _get_accessible_cohort(db, job.cohort_id, current_user)
    if job.status in ("queued", "running"):
        job.status = "cancelled"
        job.updated_at = utcnow()
        record_audit_log(
            db,
            actor_id=current_user.id,
            action="batch.cancel",
            entity_type="batch_job",
            entity_id=job.id,
        )
        db.commit()
        db.refresh(job)
    return BatchJobRead.model_validate(job)


@router.get("/cohorts/{cohort_id}/export")
def export_outreach_csv(
    cohort_id: str,
    risk_level: str | None = Query(default=None, pattern="^(low|medium|high)$"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    cohort = _get_accessible_cohort(db, cohort_id, current_user)

    stmt = (
        select(Student, Prediction)
        .outerjoin(Prediction, Student.latest_prediction_id == Prediction.id)
        .where(Student.cohort_id == cohort.id, Student.deleted_at.is_(None))
    )
    if current_user.role == "advisor":
        stmt = stmt.where(Student.advisor_id == current_user.id)
    elif current_user.role == "viewer":
        raise AppError(code="FORBIDDEN", message="Students cannot export cohort data.", status_code=403)
    if risk_level:
        stmt = stmt.where(Prediction.risk_level == risk_level)
    stmt = stmt.order_by(Prediction.dropout_probability.desc().nullslast(), Student.external_student_id)

    rows = db.execute(stmt).all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "external_student_id",
            "course",
            "sem1_pass_rate",
            "sem2_pass_rate",
            "debtor",
            "tuition_fees_up_to_date",
            "scholarship_holder",
            "model_name",
            "dropout_probability",
            "risk_level",
            "predicted_label",
            "recommended_interventions",
        ]
    )
    for student, pred in rows:
        interventions = ""
        if pred and pred.interventions:
            interventions = "; ".join(item.get("category", "") for item in pred.interventions)
        writer.writerow(
            [
                student.external_student_id,
                student.course,
                f"{student.sem1_pass_rate:.4f}",
                f"{student.sem2_pass_rate:.4f}",
                student.debtor,
                student.tuition_fees_up_to_date,
                student.scholarship_holder,
                pred.model_name if pred else "",
                f"{pred.dropout_probability:.6f}" if pred else "",
                pred.risk_level if pred else "",
                pred.predicted_label if pred else "",
                interventions,
            ]
        )

    record_audit_log(
        db,
        actor_id=current_user.id,
        action="cohort.export",
        entity_type="cohort",
        entity_id=cohort.id,
        metadata={"exported_rows": len(rows), "risk_level_filter": risk_level},
    )
    db.commit()

    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="acadion-outreach-{cohort.id[:8]}.csv"'},
    )
