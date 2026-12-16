"""Verified ML inference package for ACADION (behaviorally identical to notebook parity suite)."""

from app.ml.features import FIELD_TO_UCI_COLUMN, UCI_COLUMN_TO_FIELD, StudentFeaturesRequest
from app.ml.inference import (
    build_engineered_features,
    predict_ensemble,
    predict_lightgbm,
    predict_mlp,
    predict_tabular_resnet,
)
from app.ml.model_loader import (
    EntityEmbeddingTabularResNet,
    ModelRegistry,
    RegularizedTabularMLP,
    ResidualBlock,
    registry,
)

__all__ = [
    "FIELD_TO_UCI_COLUMN",
    "UCI_COLUMN_TO_FIELD",
    "StudentFeaturesRequest",
    "build_engineered_features",
    "predict_ensemble",
    "predict_lightgbm",
    "predict_mlp",
    "predict_tabular_resnet",
    "EntityEmbeddingTabularResNet",
    "ModelRegistry",
    "RegularizedTabularMLP",
    "ResidualBlock",
    "registry",
]
