"""Model registry and benchmark metrics endpoints."""

import json
from pathlib import Path

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.core.config import get_settings
from app.core.errors import AppError
from app.core.risk import classify_risk
from app.db.models import ModelRegistryRecord, Prediction, Student, User
from app.db.session import get_db
from app.ml.features import StudentFeaturesRequest
from app.schemas.models_registry import ModelMetricsDetail, ModelRegistryRead
from app.services.audit_service import record_audit_log
from app.services.explain import build_rule_reasons
from app.services.interventions import recommend_interventions
from app.services.prediction_service import MODEL_ALIASES, prediction_service

router = APIRouter(prefix="/models", tags=["Models"])

_METRICS_FILE = Path(__file__).resolve().parents[3] / "data" / "model-metrics.json"


def _load_static_metrics() -> list[dict]:
    if not _METRICS_FILE.exists():
        return []
    try:
        return json.loads(_METRICS_FILE.read_text(encoding="utf-8"))
    except Exception:
        return []


class ActiveModelUpdate(BaseModel):
    model_name: str


class ActiveModelSwitchResponse(ModelRegistryRead):
    rescored_count: int = 0
    cached_count: int = 0
    total_students: int = 0


@router.get("", response_model=list[ModelRegistryRead])
def list_registered_models(
    _user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> list[ModelRegistryRead]:
    records = list(
        db.scalars(
            select(ModelRegistryRecord).order_by(
                ModelRegistryRecord.is_production.desc(),
                ModelRegistryRecord.is_servable.desc(),
                ModelRegistryRecord.name.asc(),
            )
        ).all()
    )
    loaded_map = prediction_service.models_status()
    result = [
        ModelRegistryRead(
            id=r.id,
            name=r.name,
            display_name=r.display_name,
            version=r.version,
            is_production=r.is_production,
            is_servable=r.is_servable,
            is_loaded=bool(loaded_map.get(r.name, False)),
            metrics=r.metrics,
            loaded_at=r.loaded_at,
        )
        for r in records
    ]
    existing_names = {r.name for r in records}
    for entry in _load_static_metrics():
        name = entry.get("name")
        if name and name not in existing_names:
            result.append(
                ModelRegistryRead(
                    id=f"static-{name}",
                    name=name,
                    display_name=entry.get("display_name", name),
                    version=entry.get("version", "1.0.0"),
                    is_production=bool(entry.get("is_production", False)),
                    is_servable=bool(entry.get("is_servable", False)),
                    is_loaded=bool(loaded_map.get(name, False)),
                    metrics=entry.get("metrics") or {},
                    loaded_at=None,
                )
            )
    return result


@router.patch("/active", response_model=ActiveModelSwitchResponse)
def set_active_production_model(
    payload: ActiveModelUpdate,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> ActiveModelSwitchResponse:
    """Admin-only: switch active model globally, re-scoring or reusing cached predictions per model+version."""
    normalized = MODEL_ALIASES.get(payload.model_name.strip().lower(), payload.model_name.strip().lower())
    loaded_map = prediction_service.models_status()
    if normalized not in loaded_map or not loaded_map.get(normalized):
        raise AppError(
            code="MODEL_NOT_LOADED",
            message=f"Model '{payload.model_name}' is missing or not loaded. Previous model kept.",
            status_code=503,
        )

    settings = get_settings()
    model_version = settings.model_version

    # Load all active students (including demo cohorts) and pre-load cached predictions for (model, version)
    students = list(db.scalars(select(Student).where(Student.deleted_at.is_(None))).all())
    existing_preds = list(
        db.scalars(
            select(Prediction)
            .where(
                Prediction.model_name == normalized,
                Prediction.model_version == model_version,
            )
            .order_by(Prediction.created_at.desc())
        ).all()
    )
    cached_by_student: dict[str, Prediction] = {}
    for p in existing_preds:
        if p.student_id not in cached_by_student:
            cached_by_student[p.student_id] = p

    rescored_count = 0
    cached_count = 0

    try:
        for st in students:
            cached = cached_by_student.get(st.id)
            if cached is not None:
                st.latest_prediction_id = cached.id
                cached_count += 1
                continue

            req_payload = StudentFeaturesRequest.model_validate(st.features)
            raw = prediction_service.predict(normalized, req_payload)
            prob = float(raw["dropout_probability"])
            risk_level = classify_risk(prob)
            reasons = build_rule_reasons(st.features, risk_level)
            interventions = recommend_interventions(st.features, risk_level)

            pred = Prediction(
                student_id=st.id,
                batch_job_id=None,
                model_name=normalized,
                model_version=model_version,
                dropout_probability=prob,
                predicted_label=str(raw["predicted_label"]),
                risk_level=risk_level,
                input_snapshot=st.features,
                feature_contributions=None,
                reasons=reasons,
                interventions=interventions,
                created_by=admin.id,
            )
            db.add(pred)
            db.flush()
            st.latest_prediction_id = pred.id
            rescored_count += 1

        records = list(db.scalars(select(ModelRegistryRecord)).all())
        target: ModelRegistryRecord | None = None
        for r in records:
            if r.name == normalized:
                r.is_production = True
                target = r
            else:
                r.is_production = False

        if target is None:
            static_entry = next(
                (e for e in _load_static_metrics() if e.get("name") == normalized), None
            )
            target = ModelRegistryRecord(
                name=normalized,
                display_name=(static_entry or {}).get("display_name", normalized),
                version=model_version,
                is_production=True,
                is_servable=True,
                metrics=(static_entry or {}).get("metrics") or {},
            )
            db.add(target)

        db.flush()
        record_audit_log(
            db,
            actor_id=admin.id,
            action="model.set_active",
            entity_type="model_registry",
            entity_id=target.id,
            metadata={
                "model_name": target.name,
                "rescored_count": rescored_count,
                "cached_count": cached_count,
            },
        )
        db.commit()
        db.refresh(target)
    except AppError:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        raise AppError(
            code="MODEL_SWITCH_FAILED",
            message=f"Failed to score cohort with '{normalized}': {exc}. Previous model kept.",
            status_code=500,
        ) from exc

    return ActiveModelSwitchResponse(
        id=target.id,
        name=target.name,
        display_name=target.display_name,
        version=target.version,
        is_production=target.is_production,
        is_servable=target.is_servable,
        is_loaded=bool(loaded_map.get(target.name, False)),
        metrics=target.metrics,
        loaded_at=target.loaded_at,
        rescored_count=rescored_count,
        cached_count=cached_count,
        total_students=len(students),
    )


@router.get("/{model_name}/metrics", response_model=ModelMetricsDetail)
def get_model_metrics(
    model_name: str,
    _user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> ModelMetricsDetail:
    normalized = MODEL_ALIASES.get(model_name.strip().lower(), model_name.strip().lower())
    record = db.scalar(select(ModelRegistryRecord).where(ModelRegistryRecord.name == normalized))
    if record is None:
        static_entry = next((e for e in _load_static_metrics() if e.get("name") == normalized), None)
        if static_entry is None:
            raise AppError(
                code="MODEL_NOT_FOUND",
                message=f"Model '{model_name}' not found in registry.",
                status_code=404,
            )
        metrics = static_entry.get("metrics") or {}
        return ModelMetricsDetail(
            name=static_entry["name"],
            display_name=static_entry.get("display_name", normalized),
            version=static_entry.get("version", "1.0.0"),
            is_production=bool(static_entry.get("is_production", False)),
            is_servable=bool(static_entry.get("is_servable", False)),
            metrics=metrics,
            confusion_matrix=metrics.get("confusion_matrix"),
            roc_curve=metrics.get("roc_curve"),
            roc_curve_todo=metrics.get("roc_curve_todo"),
        )
    metrics = record.metrics or {}
    return ModelMetricsDetail(
        name=record.name,
        display_name=record.display_name,
        version=record.version,
        is_production=record.is_production,
        is_servable=record.is_servable,
        metrics=metrics,
        confusion_matrix=metrics.get("confusion_matrix"),
        roc_curve=metrics.get("roc_curve"),
        roc_curve_todo=metrics.get("roc_curve_todo"),
    )
