"""Prediction endpoints: single (+ optional save & SHAP), compare all 4, and stateless what-if."""

from fastapi import APIRouter, Depends, Query
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.api.deps import assert_staff_can_access_student, require_roles
from app.core.config import get_settings
from app.core.errors import AppError
from app.core.risk import classify_risk
from app.db.models import Prediction, Student, User
from app.db.session import get_db
from app.ml.features import StudentFeaturesRequest
from app.schemas.predictions import (
    CompareModelsResponse,
    EnrichedPredictionResponse,
    FeatureContributionItem,
    InterventionItem,
    ModelAgreementSummary,
    ReasonItem,
    WhatIfRequest,
    WhatIfResponse,
    WhatIfSnapshot,
)
from app.services.audit_service import record_audit_log
from app.services.explain import build_rule_reasons, compute_lightgbm_shap
from app.services.interventions import recommend_interventions
from app.services.prediction_service import (
    ModelNotFoundError,
    ModelNotLoadedError,
    prediction_service,
)

router = APIRouter(prefix="/predict", tags=["Predictions"])


def _enrich_raw_prediction(
    raw: dict,
    features: StudentFeaturesRequest,
    *,
    explain: bool = False,
) -> EnrichedPredictionResponse:
    settings = get_settings()
    dumped = features.model_dump()
    risk_level = classify_risk(float(raw["dropout_probability"]))
    reasons = [ReasonItem(**r) for r in build_rule_reasons(dumped, risk_level)]
    interventions = [InterventionItem(**i) for i in recommend_interventions(dumped, risk_level)]

    contributions: list[FeatureContributionItem] | None = None
    if explain and raw["model"] == "lightgbm":
        shap_items = compute_lightgbm_shap(features)
        if shap_items is not None:
            contributions = [FeatureContributionItem(**item) for item in shap_items]

    return EnrichedPredictionResponse(
        model=raw["model"],
        model_version=settings.model_version,
        predicted_class=raw["predicted_class"],
        predicted_label=raw["predicted_label"],
        dropout_probability=raw["dropout_probability"],
        not_dropout_probability=raw["not_dropout_probability"],
        threshold=raw["threshold"],
        risk_level=risk_level,
        reasons=reasons,
        interventions=interventions,
        feature_contributions=contributions,
        limited_reliability=bool(raw.get("limited_reliability", False)),
        reliability_reason=raw.get("reliability_reason"),
        saved=False,
    )


@router.post("/compare", response_model=CompareModelsResponse)
def compare_all_models(
    payload: StudentFeaturesRequest,
    explain: bool = Query(default=False, description="Compute LightGBM SHAP contributions when true"),
    _user: User = Depends(require_roles("admin", "advisor")),
) -> CompareModelsResponse:
    """Run all 4 servable models on the same student and return an agreement summary."""
    try:
        raw_results = prediction_service.predict_all(payload)
    except ModelNotLoadedError as exc:
        raise AppError(code="MODEL_NOT_LOADED", message=str(exc), status_code=503) from exc

    enriched = [
        _enrich_raw_prediction(raw, payload, explain=(explain and raw["model"] == "lightgbm"))
        for raw in raw_results
    ]
    dropout_votes = sum(1 for r in enriched if r.predicted_class == 1)
    not_dropout_votes = len(enriched) - dropout_votes
    probs = [r.dropout_probability for r in enriched]
    spread = round(max(probs) - min(probs), 6) if probs else 0.0
    all_agree = dropout_votes == len(enriched) or not_dropout_votes == len(enriched)
    majority_label = "Dropout" if dropout_votes >= not_dropout_votes else "Not Dropout"

    if all_agree:
        summary = f"All {len(enriched)} models agree: {majority_label}"
    else:
        summary = (
            f"Models disagree ({dropout_votes} Dropout vs {not_dropout_votes} Not Dropout): "
            "review manually"
        )

    return CompareModelsResponse(
        results=enriched,
        agreement=ModelAgreementSummary(
            all_agree=all_agree,
            majority_label=majority_label,
            dropout_votes=dropout_votes,
            not_dropout_votes=not_dropout_votes,
            max_probability_spread=spread,
            summary=summary,
        ),
    )


@router.post("/whatif", response_model=WhatIfResponse)
def simulate_whatif(
    payload: WhatIfRequest,
    _user: User = Depends(require_roles("admin", "advisor")),
) -> WhatIfResponse:
    """Stateless what-if intervention simulator. Never persists to the database."""
    try:
        model_key = prediction_service.normalize_model_name(payload.model)
    except ModelNotFoundError as exc:
        raise AppError(code="MODEL_NOT_FOUND", message=str(exc), status_code=404) from exc

    merged = payload.base.model_dump()
    for field_name, val in payload.overrides.items():
        if field_name not in merged:
            raise AppError(
                code="INVALID_OVERRIDE_FIELD",
                message=f"Unknown feature override '{field_name}'.",
                status_code=422,
            )
        merged[field_name] = val

    try:
        after_features = StudentFeaturesRequest.model_validate(merged)
    except ValidationError as exc:
        raise AppError(
            code="VALIDATION_ERROR",
            message="Invalid feature values after applying overrides.",
            status_code=422,
            details=exc.errors(),
        ) from exc

    try:
        before_raw = prediction_service.predict(model_key, payload.base)
        after_raw = prediction_service.predict(model_key, after_features)
    except ModelNotLoadedError as exc:
        raise AppError(code="MODEL_NOT_LOADED", message=str(exc), status_code=503) from exc

    before_enriched = _enrich_raw_prediction(before_raw, payload.base, explain=False)
    after_enriched = _enrich_raw_prediction(after_raw, after_features, explain=False)
    delta_prob = round(after_enriched.dropout_probability - before_enriched.dropout_probability, 6)
    delta_pts = round(delta_prob * 100.0, 2)

    return WhatIfResponse(
        model=after_enriched.model,
        before=WhatIfSnapshot(
            dropout_probability=before_enriched.dropout_probability,
            not_dropout_probability=before_enriched.not_dropout_probability,
            predicted_class=before_enriched.predicted_class,
            predicted_label=before_enriched.predicted_label,
            risk_level=before_enriched.risk_level,
            reasons=before_enriched.reasons,
            interventions=before_enriched.interventions,
        ),
        after=WhatIfSnapshot(
            dropout_probability=after_enriched.dropout_probability,
            not_dropout_probability=after_enriched.not_dropout_probability,
            predicted_class=after_enriched.predicted_class,
            predicted_label=after_enriched.predicted_label,
            risk_level=after_enriched.risk_level,
            reasons=after_enriched.reasons,
            interventions=after_enriched.interventions,
        ),
        delta_probability=delta_prob,
        delta_points=delta_pts,
        applied_overrides=payload.overrides,
    )


@router.post("/confirmed/lightgbm", response_model=EnrichedPredictionResponse)
def predict_confirmed_lightgbm(
    payload: StudentFeaturesRequest,
    explain: bool = Query(default=False, description="Include SHAP feature contributions when available"),
    save: bool = Query(default=False, description="Persist immutable prediction for student_id"),
    student_id: str | None = Query(default=None, description="Target student UUID when save=true"),
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> EnrichedPredictionResponse:
    """Predict Dropout vs. Graduate (Confirmed Outcomes — 93.66% Test Acc) using 5-fold LightGBM."""
    return predict_single(
        model="confirmed_lightgbm",
        payload=payload,
        explain=explain,
        save=save,
        student_id=student_id,
        current_user=current_user,
        db=db,
    )


@router.post("/confirmed/ensemble", response_model=EnrichedPredictionResponse)
def predict_confirmed_ensemble(
    payload: StudentFeaturesRequest,
    explain: bool = Query(default=False, description="Include SHAP feature contributions when available"),
    save: bool = Query(default=False, description="Persist immutable prediction for student_id"),
    student_id: str | None = Query(default=None, description="Target student UUID when save=true"),
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> EnrichedPredictionResponse:
    """Predict Dropout vs. Graduate (Confirmed Outcomes — 93.80% Test Acc) using 4-model Weighted Ensemble."""
    return predict_single(
        model="confirmed_ensemble",
        payload=payload,
        explain=explain,
        save=save,
        student_id=student_id,
        current_user=current_user,
        db=db,
    )


@router.post("/{model}", response_model=EnrichedPredictionResponse)
def predict_single(
    model: str,
    payload: StudentFeaturesRequest,
    explain: bool = Query(default=False, description="Include LightGBM SHAP feature contributions"),
    save: bool = Query(default=False, description="Persist immutable prediction for student_id"),
    student_id: str | None = Query(default=None, description="Target student UUID when save=true"),
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> EnrichedPredictionResponse:
    """Single-student prediction with plain-language reasons, interventions, and optional SHAP/save."""
    try:
        raw = prediction_service.predict(model, payload)
    except ModelNotFoundError as exc:
        raise AppError(code="MODEL_NOT_FOUND", message=str(exc), status_code=404) from exc
    except ModelNotLoadedError as exc:
        raise AppError(code="MODEL_NOT_LOADED", message=str(exc), status_code=503) from exc

    enriched = _enrich_raw_prediction(raw, payload, explain=explain)

    if save:
        if not student_id:
            raise AppError(
                code="STUDENT_ID_REQUIRED",
                message="student_id is required when save=true.",
                status_code=422,
            )
        student = db.get(Student, student_id)
        if student is None or student.deleted_at is not None:
            raise AppError(code="STUDENT_NOT_FOUND", message="Student not found.", status_code=404)

        assert_staff_can_access_student(db, current_user, student)

        # If student belongs to a custom major without UCI training code, enforce limited reliability
        if student.major_id:
            from app.db.models import Major

            major = db.get(Major, student.major_id)
            if major is not None and major.uci_course_code is None:
                enriched.limited_reliability = True
                enriched.reliability_reason = (
                    "Custom major without historical UCI training data; overall baseline averages were used."
                )

        pred = Prediction(
            student_id=student.id,
            model_name=enriched.model,
            model_version=enriched.model_version,
            dropout_probability=enriched.dropout_probability,
            predicted_label=enriched.predicted_label,
            risk_level=enriched.risk_level,
            input_snapshot=payload.model_dump(),
            feature_contributions=(
                [c.model_dump() for c in enriched.feature_contributions]
                if enriched.feature_contributions is not None
                else None
            ),
            reasons=[r.model_dump() for r in enriched.reasons],
            interventions=[i.model_dump() for i in enriched.interventions],
            limited_reliability=enriched.limited_reliability,
            reliability_reason=enriched.reliability_reason,
            created_by=current_user.id,
        )
        db.add(pred)
        db.flush()
        student.latest_prediction_id = pred.id
        record_audit_log(
            db,
            actor_id=current_user.id,
            action="prediction.save",
            entity_type="prediction",
            entity_id=pred.id,
            metadata={
                "student_id": student.id,
                "model_name": pred.model_name,
                "risk_level": pred.risk_level,
            },
        )
        db.commit()
        db.refresh(pred)
        enriched.prediction_id = pred.id
        enriched.student_id = student.id
        enriched.saved = True
        enriched.created_at = pred.created_at

    return enriched
