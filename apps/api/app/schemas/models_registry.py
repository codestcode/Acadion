"""Schemas for model registry and evaluation metrics."""

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict


class ModelRegistryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    display_name: str
    version: str
    is_production: bool
    is_servable: bool
    is_loaded: bool = False
    metrics: dict[str, Any]
    loaded_at: datetime | None = None


class ModelMetricsDetail(BaseModel):
    name: str
    display_name: str
    version: str
    is_production: bool
    is_servable: bool
    metrics: dict[str, Any]
    confusion_matrix: list[list[int]] | None = None
    roc_curve: list[dict[str, float]] | None = None
    roc_curve_todo: str | None = None
