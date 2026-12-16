"""Chunked in-process batch screening worker with progress updates and cancellation.

Scaling to Celery / RQ later:
  1. Keep `run_batch_screening_job(job_id: str)` as the pure task entrypoint (it opens its own
     SessionLocal and reads only `job_id`, so it is already serialization-ready).
  2. Replace `background_tasks.add_task(run_batch_screening_job, job.id)` in
     `app/api/v1/cohorts.py` with `celery_screen_cohort.delay(job.id)` or
     `rq_queue.enqueue(run_batch_screening_job, job.id)`.
  3. Because cancellation is persisted in `batch_jobs.status == 'cancelled'`, cooperative
     cancellation works identically across separate worker processes without Redis pub/sub.
"""

from sqlalchemy import select

from app.core.config import get_settings
from app.core.logging import logger
from app.core.risk import classify_risk
from app.db.base import utcnow
from app.db.models import BatchJob, Prediction, Student
from app.db.session import SessionLocal
from app.ml.features import StudentFeaturesRequest
from app.services.explain import build_rule_reasons
from app.services.interventions import recommend_interventions
from app.services.prediction_service import prediction_service

CHUNK_SIZE = 25


def run_batch_screening_job(job_id: str) -> None:
    """Execute a queued batch job in chunks. Never runs SHAP during batch screening."""
    settings = get_settings()
    with SessionLocal() as db:
        job = db.get(BatchJob, job_id)
        if job is None or job.status == "cancelled":
            return

        students = list(
            db.scalars(
                select(Student)
                .where(Student.cohort_id == job.cohort_id, Student.deleted_at.is_(None))
                .order_by(Student.created_at.asc())
            ).all()
        )
        job.status = "running"
        job.total = len(students)
        job.processed = 0
        job.updated_at = utcnow()
        db.commit()

        errors: list[dict[str, str]] = []
        try:
            for start in range(0, len(students), CHUNK_SIZE):
                # Re-check cancellation before each chunk
                db.refresh(job)
                if job.status == "cancelled":
                    job.updated_at = utcnow()
                    db.commit()
                    return

                chunk = students[start : start + CHUNK_SIZE]
                for student in chunk:
                    try:
                        req = StudentFeaturesRequest.model_validate(student.features)
                        raw = prediction_service.predict(job.model_name, req)
                        prob = float(raw["dropout_probability"])
                        risk_level = classify_risk(prob)
                        dumped = req.model_dump()
                        reasons = build_rule_reasons(dumped, risk_level)
                        interventions = recommend_interventions(dumped, risk_level)

                        pred = Prediction(
                            student_id=student.id,
                            batch_job_id=job.id,
                            model_name=raw["model"],
                            model_version=settings.model_version,
                            dropout_probability=prob,
                            predicted_label=raw["predicted_label"],
                            risk_level=risk_level,
                            input_snapshot=dumped,
                            feature_contributions=None,  # SHAP never runs in batch
                            reasons=reasons,
                            interventions=interventions,
                            created_by=job.created_by,
                        )
                        db.add(pred)
                        db.flush()
                        student.latest_prediction_id = pred.id
                    except Exception as exc:
                        errors.append(
                            {
                                "student_id": student.id,
                                "reason": f"Inference failed: {exc.__class__.__name__}",
                            }
                        )
                    finally:
                        job.processed += 1

                job.error_report = errors if errors else None
                job.updated_at = utcnow()
                db.commit()

            db.refresh(job)
            if job.status != "cancelled":
                job.status = "done"
                job.updated_at = utcnow()
                db.commit()
        except Exception as exc:
            logger.error("Batch job %s failed: %s", job_id, exc.__class__.__name__)
            job.status = "failed"
            errors.append({"student_id": "*", "reason": str(exc)})
            job.error_report = errors
            job.updated_at = utcnow()
            db.commit()
