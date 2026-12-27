"""Inference-time feature engineering and prediction functions.

VERIFIED: Verbatim copy of backend_files/services/prediction.py.
Do NOT modify feature engineering or model inference math.
"""

from typing import Any

import numpy as np
import pandas as pd
import torch


def build_engineered_features(
    df: pd.DataFrame,
    course_averages: pd.DataFrame,
    overall_averages: pd.Series,
) -> pd.DataFrame:
    """Exact replica of AcademicFeatureBuilder.transform() using saved fold statistics."""
    data = df.copy()

    enr1 = data["Curricular units 1st sem (enrolled)"]
    app1 = data["Curricular units 1st sem (approved)"]
    evl1 = data["Curricular units 1st sem (evaluations)"]
    grd1 = data["Curricular units 1st sem (grade)"]

    enr2 = data["Curricular units 2nd sem (enrolled)"]
    app2 = data["Curricular units 2nd sem (approved)"]
    evl2 = data["Curricular units 2nd sem (evaluations)"]
    grd2 = data["Curricular units 2nd sem (grade)"]

    # 1. Pass rates (safe division)
    data["sem1_pass_rate"] = np.where(enr1 > 0, app1 / enr1, 0.0)
    data["sem2_pass_rate"] = np.where(enr2 > 0, app2 / enr2, 0.0)

    # 2. Combined totals across both semesters
    data["total_enrolled"] = enr1 + enr2
    data["total_approved"] = app1 + app2
    data["total_evaluations"] = evl1 + evl2
    data["total_pass_rate"] = np.where(
        data["total_enrolled"] > 0,
        data["total_approved"] / data["total_enrolled"],
        0.0,
    )

    # 3. Failed courses & exam efficiency
    data["sem1_failed"] = enr1 - app1
    data["sem2_failed"] = enr2 - app2
    data["total_failed"] = data["sem1_failed"] + data["sem2_failed"]
    data["sem1_exam_pass_rate"] = np.where(evl1 > 0, app1 / evl1, 0.0)
    data["sem2_exam_pass_rate"] = np.where(evl2 > 0, app2 / evl2, 0.0)

    # 4. Change from Semester 1 to Semester 2
    data["approved_change"] = app2 - app1
    data["pass_rate_change"] = data["sem2_pass_rate"] - data["sem1_pass_rate"]
    data["grade_change"] = grd2 - grd1
    data["average_grade"] = (grd1 + grd2) / 2.0

    # 5. Performance scores & zero-activity flags
    data["sem1_score"] = app1 * grd1
    data["sem2_score"] = app2 * grd2
    data["zero_approved_sem1"] = (app1 == 0).astype(int)
    data["zero_approved_sem2"] = (app2 == 0).astype(int)
    data["zero_eval_sem2"] = (evl2 == 0).astype(int)

    # 6. Financial risk & student background
    data["financial_risk"] = data["Debtor"] + (1 - data["Tuition fees up to date"])
    data["grade_vs_prev_qual"] = data["Admission grade"] - data["Previous qualification (grade)"]
    data["age_log"] = np.log1p(data["Age at enrollment"])

    # 7. Course-relative performance (fallback to overall_averages for unseen Courses)
    course_info = data[["Course"]].join(course_averages, on="Course").fillna(overall_averages)
    data["sem2_approved_vs_course"] = app2 - course_info["avg_sem2_approved"]
    data["sem2_grade_vs_course"] = grd2 - course_info["avg_sem2_grade"]
    data["total_approved_vs_course"] = data["total_approved"] - course_info["avg_total_approved"]

    return data


def _format_response(model_name: str, dropout_prob: float, prep: dict[str, Any]) -> dict[str, Any]:
    if not np.isfinite(dropout_prob):
        raise ValueError(f"Non-finite probability produced by model '{model_name}'.")
    dropout_prob = float(np.clip(dropout_prob, 0.0, 1.0))
    not_dropout_prob = float(1.0 - dropout_prob)
    threshold = float(prep["threshold"])
    predicted_class = int(dropout_prob >= threshold)
    predicted_label = prep["target_mapping"][predicted_class]

    return {
        "model": model_name,
        "predicted_class": predicted_class,
        "predicted_label": predicted_label,
        "dropout_probability": round(dropout_prob, 6),
        "not_dropout_probability": round(not_dropout_prob, 6),
        "threshold": threshold,
    }


def predict_mlp(uci_record: dict[str, Any], bundle: dict[str, Any]) -> dict[str, Any]:
    """Run 5-fold Regularized Tabular MLP inference on a single student record."""
    prep = bundle["preprocessing"]
    models = bundle["models"]
    raw_df = pd.DataFrame([uci_record])[prep["raw_feature_names"]]
    cat_cols = prep["categorical_cols"]

    fold_probs: list[float] = []
    with torch.no_grad():
        for model, fold_prep in zip(models, prep["fold_preprocessors"]):
            X_eng = build_engineered_features(
                raw_df,
                fold_prep["course_averages"],
                fold_prep["overall_averages"],
            )
            for col in cat_cols:
                X_eng[col] = X_eng[col].astype(str)
            X_eng = X_eng[fold_prep["engineered_cols"]]
            X_np = fold_prep["preprocessor"].transform(X_eng).astype(np.float32)
            logits = model(torch.from_numpy(X_np))
            prob = float(torch.sigmoid(logits).item())
            fold_probs.append(prob)

    return _format_response("mlp", float(np.mean(fold_probs)), prep)


def predict_tabular_resnet(uci_record: dict[str, Any], bundle: dict[str, Any]) -> dict[str, Any]:
    """Run 5-fold Entity-Embedding Tabular ResNet inference on a single student record."""
    prep = bundle["preprocessing"]
    models = bundle["models"]
    raw_df = pd.DataFrame([uci_record])[prep["raw_feature_names"]]
    cat_cols = prep["categorical_cols"]

    fold_probs: list[float] = []
    with torch.no_grad():
        for model, fold_prep in zip(models, prep["fold_preprocessors"]):
            X_eng = build_engineered_features(
                raw_df,
                fold_prep["course_averages"],
                fold_prep["overall_averages"],
            )
            X_eng = X_eng[fold_prep["engineered_cols"]]

            # Map categorical columns safely using saved fold vocabs (0 = <UNK>)
            cat_indices = np.zeros((1, len(cat_cols)), dtype=np.int64)
            for i, col in enumerate(cat_cols):
                val_str = str(X_eng[col].iloc[0])
                cat_indices[0, i] = fold_prep["vocabs"][col].get(val_str, 0)

            num_cols = fold_prep["numeric_cols"]
            X_num = fold_prep["scaler"].transform(X_eng[num_cols].values).astype(np.float32)

            logits = model(torch.from_numpy(cat_indices), torch.from_numpy(X_num))
            prob = float(torch.sigmoid(logits).item())
            fold_probs.append(prob)

    return _format_response("tabular_resnet", float(np.mean(fold_probs)), prep)


def _normalize_cat_series(series: pd.Series) -> pd.Series:
    """Convert categorical IDs to clean strings (e.g. 9238.0 -> '9238')."""

    def _fmt(v: Any) -> str:
        if isinstance(v, (float, np.floating)) and float(v).is_integer():
            return str(int(v))
        return str(v)

    return series.map(_fmt)


def _predict_tree_folds(
    raw_df: pd.DataFrame, folds: list[dict[str, Any]], cat_cols: list[str], eng_cols: list[str]
) -> float:
    probs: list[float] = []
    for fold in folds:
        X_eng = build_engineered_features(raw_df, fold["course_averages"], fold["overall_averages"])
        for col in cat_cols:
            X_eng[col] = pd.Categorical(
                _normalize_cat_series(X_eng[col]), categories=fold["known_categories"][col]
            )
        X_eng = X_eng[eng_cols]
        probs.append(float(fold["model"].predict_proba(X_eng)[0, 1]))
    return float(np.mean(probs))


def _predict_str_folds(
    raw_df: pd.DataFrame, folds: list[dict[str, Any]], cat_cols: list[str], eng_cols: list[str]
) -> float:
    probs: list[float] = []
    for fold in folds:
        X_eng = build_engineered_features(raw_df, fold["course_averages"], fold["overall_averages"])
        for col in cat_cols:
            X_eng[col] = _normalize_cat_series(X_eng[col])
        X_eng = X_eng[eng_cols]
        probs.append(float(fold["model"].predict_proba(X_eng)[0, 1]))
    return float(np.mean(probs))


def predict_lightgbm(
    uci_record: dict[str, Any], bundle: dict[str, Any], model_name: str = "lightgbm"
) -> dict[str, Any]:
    """Run 5-fold LightGBM inference on a single student record."""
    raw_df = pd.DataFrame([uci_record])[bundle["raw_feature_names"]]
    prob = _predict_tree_folds(
        raw_df, bundle["folds"], bundle["categorical_cols"], bundle["engineered_feature_names"]
    )
    return _format_response(model_name, prob, bundle)


def predict_ensemble(
    uci_record: dict[str, Any], bundle: dict[str, Any], model_name: str = "ensemble"
) -> dict[str, Any]:
    """Run 5-fold 4-model Weighted Ensemble inference on a single student record."""
    raw_df = pd.DataFrame([uci_record])[bundle["raw_feature_names"]]
    cat_cols = bundle["categorical_cols"]
    eng_cols = bundle["engineered_feature_names"]
    comps = bundle["components"]
    weights = bundle["weights"]

    comp_probs = {
        "lightgbm": _predict_tree_folds(raw_df, comps["lightgbm"], cat_cols, eng_cols),
        "xgboost": _predict_tree_folds(raw_df, comps["xgboost"], cat_cols, eng_cols),
        "catboost": _predict_str_folds(raw_df, comps["catboost"], cat_cols, eng_cols),
        "logistic_regression": _predict_str_folds(
            raw_df, comps["logistic_regression"], cat_cols, eng_cols
        ),
    }
    blended_prob = float(sum(weights[k] * comp_probs[k] for k in weights))
    return _format_response(model_name, blended_prob, bundle)


def _build_quick_features(
    raw_df: pd.DataFrame,
    course_averages: pd.DataFrame,
    overall_averages: pd.Series,
    cat_cols: list[str],
    known_categories: dict[str, list[str]],
    eng_cols: list[str],
) -> pd.DataFrame:
    """Compute engineered features for the 15-field Quick LightGBM model."""
    data = raw_df.copy()
    enr1 = data["Curricular units 1st sem (enrolled)"]
    app1 = data["Curricular units 1st sem (approved)"]
    grd1 = data["Curricular units 1st sem (grade)"]
    enr2 = data["Curricular units 2nd sem (enrolled)"]
    app2 = data["Curricular units 2nd sem (approved)"]
    evl2 = data["Curricular units 2nd sem (evaluations)"]
    grd2 = data["Curricular units 2nd sem (grade)"]

    data["sem1_pass_rate"] = np.where(enr1 > 0, app1 / enr1, 0.0)
    data["sem1_failed"] = enr1 - app1
    data["sem2_pass_rate"] = np.where(enr2 > 0, app2 / enr2, 0.0)
    data["sem2_failed"] = enr2 - app2
    data["total_enrolled"] = enr1 + enr2
    data["total_approved"] = app1 + app2
    data["approved_change"] = app2 - app1
    data["total_pass_rate"] = np.where(
        data["total_enrolled"] > 0, data["total_approved"] / data["total_enrolled"], 0.0
    )
    data["total_failed"] = data["sem1_failed"] + data["sem2_failed"]
    data["pass_rate_change"] = data["sem2_pass_rate"] - data["sem1_pass_rate"]
    data["sem2_exam_pass_rate"] = np.where(evl2 > 0, app2 / evl2, 0.0)
    data["grade_change"] = grd2 - grd1
    data["average_grade"] = (grd1 + grd2) / 2.0
    data["sem1_score"] = app1 * grd1
    data["sem2_score"] = app2 * grd2
    data["zero_approved_sem1"] = (app1 == 0).astype(int)
    data["zero_approved_sem2"] = (app2 == 0).astype(int)
    data["zero_eval_sem2"] = (evl2 == 0).astype(int)
    data["financial_risk"] = data["Debtor"] + (1 - data["Tuition fees up to date"])
    data["age_log"] = np.log1p(data["Age at enrollment"])

    c_info = data[["Course"]].join(course_averages, on="Course").fillna(overall_averages)
    data["sem2_approved_vs_course"] = app2 - c_info["avg_sem2_approved"]
    data["sem2_grade_vs_course"] = grd2 - c_info["avg_sem2_grade"]
    data["total_approved_vs_course"] = data["total_approved"] - c_info["avg_total_approved"]

    for col in cat_cols:
        data[col] = pd.Categorical(
            _normalize_cat_series(data[col]), categories=known_categories[col]
        )
    return data[eng_cols]


def predict_quick(
    uci_record: dict[str, Any],
    bundle: dict[str, Any],
    model_name: str = "quick_lightgbm",
) -> dict[str, Any]:
    """Run 5-fold 15-field Quick LightGBM inference on a single student record."""
    raw_df = pd.DataFrame([uci_record])[bundle["raw_feature_names"]]
    cat_cols = bundle["categorical_cols"]
    probs: list[float] = []
    for fold in bundle["folds"]:
        X_eng = _build_quick_features(
            raw_df,
            fold["course_averages"],
            fold["overall_averages"],
            cat_cols,
            fold["known_categories"],
            fold["engineered_cols"],
        )
        probs.append(float(fold["model"].predict_proba(X_eng)[0, 1]))
    return _format_response(model_name, float(np.mean(probs)), bundle)
