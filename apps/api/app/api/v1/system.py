"""System health and shared frontend/backend configuration endpoints."""

import time

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.risk import RISK_HIGH_MIN, RISK_LOW_MAX
from app.db.models import ModelRegistryRecord
from app.db.session import check_db_health, get_db
from app.schemas.system import ConfigResponse, HealthResponse, RiskThresholdsConfig
from app.services.prediction_service import SERVABLE_MODELS, prediction_service

router = APIRouter(tags=["System"])

_APP_START_MONOTONIC: float = time.monotonic()


def mark_app_started() -> None:
    global _APP_START_MONOTONIC
    _APP_START_MONOTONIC = time.monotonic()


def build_health_response() -> HealthResponse:
    settings = get_settings()
    models_loaded = prediction_service.models_status()
    db_ok = check_db_health()
    overall = "ok" if (db_ok and all(models_loaded.values())) else "degraded"
    return HealthResponse(
        status=overall,
        version=settings.app_version,
        uptime_seconds=round(max(0.0, time.monotonic() - _APP_START_MONOTONIC), 2),
        database="ok" if db_ok else "error",
        models_loaded=models_loaded,
    )


@router.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    """Per-model loaded status, API version, uptime, and DB status."""
    return build_health_response()


@router.get("/config", response_model=ConfigResponse)
def get_public_config(db: Session = Depends(get_db)) -> ConfigResponse:
    """Shared risk thresholds, active production model, and limits so frontend and backend stay synced."""
    settings = get_settings()
    prod_model = db.scalar(
        select(ModelRegistryRecord).where(ModelRegistryRecord.is_production.is_(True))
    )
    active_model_name = prod_model.name if prod_model else settings.default_model
    return ConfigResponse(
        app_version=settings.app_version,
        default_model=active_model_name,
        servable_models=list(SERVABLE_MODELS),
        risk_thresholds=RiskThresholdsConfig(
            low_max=RISK_LOW_MAX,
            high_min=RISK_HIGH_MIN,
        ),
        max_csv_size_bytes=settings.max_csv_size_bytes,
        max_csv_rows=settings.max_csv_rows,
    )
