"""Schemas for single prediction, multi-model comparison, and what-if simulation."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.core.risk import RiskLevel
from app.ml.features import StudentFeaturesRequest


class ReasonItem(BaseModel):
    code: str
    direction: Literal["risk", "protective"]
    label: str


class InterventionItem(BaseModel):
    category: str
    action: str
    priority: Literal["high", "medium", "low"]


class FeatureContributionItem(BaseModel):
    feature: str
    contribution: float
    direction: Literal["risk", "protective"]


ModelNameLiteral = Literal[
    "mlp",
    "tabular_resnet",
    "lightgbm",
    "ensemble",
    "confirmed_lightgbm",
    "confirmed_ensemble",
    "quick_lightgbm",
    "quick_confirmed_lightgbm",
]
PredictedLabelLiteral = Literal["Not Dropout", "Dropout", "Graduate"]


class EnrichedPredictionResponse(BaseModel):
    prediction_id: str | None = None
    student_id: str | None = None
    model: ModelNameLiteral
    model_version: str
    predicted_class: Literal[0, 1]
    predicted_label: PredictedLabelLiteral
    dropout_probability: float = Field(..., ge=0.0, le=1.0)
    not_dropout_probability: float = Field(..., ge=0.0, le=1.0)
    threshold: float = Field(..., ge=0.0, le=1.0)
    risk_level: RiskLevel
    reasons: list[ReasonItem]
    interventions: list[InterventionItem]
    feature_contributions: list[FeatureContributionItem] | None = None
    limited_reliability: bool = False
    reliability_reason: str | None = None
    saved: bool = False
    created_at: datetime | None = None


class ModelAgreementSummary(BaseModel):
    all_agree: bool
    majority_label: Literal["Not Dropout", "Dropout"]
    dropout_votes: int
    not_dropout_votes: int
    max_probability_spread: float
    summary: str


class CompareModelsResponse(BaseModel):
    results: list[EnrichedPredictionResponse]
    agreement: ModelAgreementSummary


class WhatIfRequest(BaseModel):
    model: str = "lightgbm"
    base: StudentFeaturesRequest
    overrides: dict[str, int | float] = Field(default_factory=dict)


class WhatIfSnapshot(BaseModel):
    dropout_probability: float = Field(..., ge=0.0, le=1.0)
    not_dropout_probability: float = Field(..., ge=0.0, le=1.0)
    predicted_class: Literal[0, 1]
    predicted_label: PredictedLabelLiteral
    risk_level: RiskLevel
    reasons: list[ReasonItem]
    interventions: list[InterventionItem]


class WhatIfResponse(BaseModel):
    model: ModelNameLiteral
    before: WhatIfSnapshot
    after: WhatIfSnapshot
    delta_probability: float
    delta_points: float
    applied_overrides: dict[str, Any]
