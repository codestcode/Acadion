"""Plain-language risk explanations and optional LightGBM TreeExplainer SHAP values."""

from typing import Any

import numpy as np
import pandas as pd

from app.core.logging import logger
from app.core.risk import RiskLevel, compute_pass_rate
from app.ml.features import StudentFeaturesRequest
from app.ml.inference import _normalize_cat_series, build_engineered_features
from app.services.prediction_service import prediction_service


def build_rule_reasons(
    features: dict[str, Any],
    risk_level: RiskLevel,
) -> list[dict[str, str]]:
    """Generate concise, advisor-friendly plain-language risk reasons."""
    reasons: list[dict[str, str]] = []

    enr1 = int(features.get("cu_1st_sem_enrolled", 0))
    app1 = int(features.get("cu_1st_sem_approved", 0))
    enr2 = int(features.get("cu_2nd_sem_enrolled", 0))
    app2 = int(features.get("cu_2nd_sem_approved", 0))
    grd1 = float(features.get("cu_1st_sem_grade", 0.0))
    grd2 = float(features.get("cu_2nd_sem_grade", 0.0))

    sem1_rate = compute_pass_rate(app1, enr1)
    sem2_rate = compute_pass_rate(app2, enr2)

    # 1. Low Sem 2 pass rate / zero approved
    if enr2 > 0 and app2 == 0:
        reasons.append(
            {
                "code": "zero_approved_sem2",
                "direction": "risk",
                "label": f"Passed 0 of {enr2} courses in Semester 2 (0% pass rate)",
            }
        )
    elif enr2 > 0 and sem2_rate < 0.50:
        reasons.append(
            {
                "code": "low_sem2_pass_rate",
                "direction": "risk",
                "label": f"Passed {app2} of {enr2} courses in Semester 2 ({sem2_rate * 100:.1f}% pass rate)",
            }
        )

    # 2. Sem 1 -> Sem 2 drop
    if enr1 > 0 and enr2 > 0 and (sem1_rate - sem2_rate) >= 0.20:
        drop_pts = (sem1_rate - sem2_rate) * 100.0
        reasons.append(
            {
                "code": "sem1_to_sem2_drop",
                "direction": "risk",
                "label": f"Pass rate dropped {drop_pts:.0f} percentage points from Sem 1 ({sem1_rate * 100:.0f}%) to Sem 2 ({sem2_rate * 100:.0f}%)",
            }
        )
    elif grd1 > 0 and (grd1 - grd2) >= 2.0:
        reasons.append(
            {
                "code": "sem1_to_sem2_grade_drop",
                "direction": "risk",
                "label": f"Average grade fell from {grd1:.1f} in Sem 1 to {grd2:.1f} in Sem 2",
            }
        )

    # 3. Tuition overdue
    if int(features.get("tuition_fees_up_to_date", 1)) == 0:
        reasons.append(
            {
                "code": "tuition_overdue",
                "direction": "risk",
                "label": "Tuition fees are not up to date — strong financial risk signal",
            }
        )

    # 4. Debtor status
    if int(features.get("debtor", 0)) == 1:
        reasons.append(
            {
                "code": "debtor",
                "direction": "risk",
                "label": "Student is flagged with an outstanding institutional debt balance",
            }
        )

    # 5. No scholarship (relevant under elevated risk or financial pressure)
    if int(features.get("scholarship_holder", 0)) == 0 and (
        risk_level in ("medium", "high")
        or int(features.get("debtor", 0)) == 1
        or int(features.get("tuition_fees_up_to_date", 1)) == 0
    ):
        reasons.append(
            {
                "code": "no_scholarship",
                "direction": "risk",
                "label": "No scholarship support on record to offset financial pressure",
            }
        )

    # 6. Older age at enrollment
    age = int(features.get("age_at_enrollment", 18))
    if age >= 25:
        reasons.append(
            {
                "code": "older_age",
                "direction": "risk",
                "label": f"Enrolled at age {age}, associated with higher external obligations",
            }
        )

    # Protective indicators (helpful when risk is low or mixed)
    if enr2 > 0 and sem2_rate >= 0.80:
        reasons.append(
            {
                "code": "strong_sem2_pass_rate",
                "direction": "protective",
                "label": f"Strong Semester 2 completion ({app2}/{enr2} courses, {sem2_rate * 100:.0f}%)",
            }
        )
    if int(features.get("scholarship_holder", 0)) == 1:
        reasons.append(
            {
                "code": "scholarship_holder",
                "direction": "protective",
                "label": "Receives scholarship funding, a protective retention factor",
            }
        )
    if int(features.get("tuition_fees_up_to_date", 1)) == 1 and int(features.get("debtor", 0)) == 0:
        if not reasons or risk_level == "low":
            reasons.append(
                {
                    "code": "tuition_current",
                    "direction": "protective",
                    "label": "Tuition account is current with no institutional debt",
                }
            )

    return reasons


def compute_lightgbm_shap(
    features: StudentFeaturesRequest,
    top_k: int = 8,
) -> list[dict[str, Any]] | None:
    """Compute fold-averaged LightGBM SHAP values via TreeExplainer.

    Only called when ?explain=true on single predictions (never in batch).
    Returns None gracefully if shap is unavailable or fails.
    """
    try:
        import shap  # type: ignore[import-not-found]
    except Exception:
        return None

    try:
        bundle = prediction_service.get_bundle("lightgbm")
        raw_df = pd.DataFrame([features.to_uci_record()])[bundle["raw_feature_names"]]
        cat_cols = bundle["categorical_cols"]
        eng_cols = bundle["engineered_feature_names"]

        fold_shaps: list[np.ndarray] = []
        for fold in bundle["folds"]:
            X_eng = build_engineered_features(
                raw_df, fold["course_averages"], fold["overall_averages"]
            )
            for col in cat_cols:
                X_eng[col] = pd.Categorical(
                    _normalize_cat_series(X_eng[col]),
                    categories=fold["known_categories"][col],
                )
            X_eng = X_eng[eng_cols]

            explainer = shap.TreeExplainer(fold["model"])
            values = explainer.shap_values(X_eng)
            if isinstance(values, list):
                # Binary classifier returns [class_0_shap, class_1_shap]
                arr = np.asarray(values[1], dtype=float)[0]
            else:
                arr = np.asarray(values, dtype=float)
                if arr.ndim == 3:
                    arr = arr[0, :, 1]
                elif arr.ndim == 2:
                    arr = arr[0]
            fold_shaps.append(arr)

        mean_shap = np.mean(np.vstack(fold_shaps), axis=0)
        paired = sorted(
            zip(eng_cols, mean_shap.tolist()),
            key=lambda item: abs(item[1]),
            reverse=True,
        )[:top_k]

        return [
            {
                "feature": name,
                "contribution": round(float(val), 6),
                "direction": "risk" if val > 0 else "protective",
            }
            for name, val in paired
        ]
    except Exception as exc:
        logger.warning("SHAP calculation failed gracefully: %s", exc.__class__.__name__)
        return None
