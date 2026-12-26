"""System health, shared config, and legacy prediction response schemas."""

from typing import Literal

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    version: str
    uptime_seconds: float
    database: Literal["ok", "error"]
    models_loaded: dict[str, bool]


class RiskThresholdsConfig(BaseModel):
    low_max: float = Field(..., description="Low risk when p < low_max")
    high_min: float = Field(..., description="High risk when p >= high_min; Medium in [low_max, high_min)")


class ConfigResponse(BaseModel):
    app_version: str
    default_model: str
    servable_models: list[str]
    risk_thresholds: RiskThresholdsConfig
    max_csv_size_bytes: int
    max_csv_rows: int


class LegacyPredictionResponse(BaseModel):
    """Exact backward-compatible response shape for legacy POST /predict/{model} aliases."""

    model: Literal[
        "mlp",
        "tabular_resnet",
        "lightgbm",
        "ensemble",
        "confirmed_lightgbm",
        "confirmed_ensemble",
    ]
    predicted_class: Literal[0, 1]
    predicted_label: Literal["Not Dropout", "Dropout", "Graduate"]
    dropout_probability: float = Field(..., ge=0.0, le=1.0)
    not_dropout_probability: float = Field(..., ge=0.0, le=1.0)
    threshold: float = Field(..., ge=0.0, le=1.0)
