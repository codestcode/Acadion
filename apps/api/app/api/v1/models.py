"""Model registry and benchmark metrics endpoints."""

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.errors import AppError
from app.db.models import ModelRegistryRecord, User
from app.db.session import get_db
from app.schemas.models_registry import ModelMetricsDetail, ModelRegistryRead
from app.services.prediction_service import MODEL_ALIASES, prediction_service

router = APIRouter(prefix="/models", tags=["Models"])


@router.get("", response_model=list[ModelRegistryRead])
def list_registered_models(
    _user: User = Depends(get_current_user),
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
    return [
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


@router.get("/{model_name}/metrics", response_model=ModelMetricsDetail)
def get_model_metrics(
    model_name: str,
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ModelMetricsDetail:
    normalized = MODEL_ALIASES.get(model_name.strip().lower(), model_name.strip().lower())
    record = db.scalar(select(ModelRegistryRecord).where(ModelRegistryRecord.name == normalized))
    if record is None:
        raise AppError(
            code="MODEL_NOT_FOUND",
            message=f"Model '{model_name}' not found in registry.",
            status_code=404,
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
