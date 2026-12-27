"""PredictionService wrapping the verified app.ml inference module."""

from collections.abc import Callable
from typing import Any

from app.ml.features import StudentFeaturesRequest
from app.ml.inference import (
    predict_ensemble,
    predict_lightgbm,
    predict_mlp,
    predict_quick,
    predict_tabular_resnet,
)
from app.ml.model_loader import ModelRegistry, registry

MODEL_ALIASES: dict[str, str] = {
    "lightgbm": "lightgbm",
    "ensemble": "ensemble",
    "mlp": "mlp",
    "tabular_resnet": "tabular_resnet",
    "tabular-resnet": "tabular_resnet",
    "resnet": "tabular_resnet",
    "confirmed_lightgbm": "confirmed_lightgbm",
    "confirmed-lightgbm": "confirmed_lightgbm",
    "confirmed/lightgbm": "confirmed_lightgbm",
    "confirmed_ensemble": "confirmed_ensemble",
    "confirmed-ensemble": "confirmed_ensemble",
    "confirmed/ensemble": "confirmed_ensemble",
    "quick": "quick_lightgbm",
    "quick_lightgbm": "quick_lightgbm",
    "quick-confirmed": "quick_confirmed_lightgbm",
    "quick_confirmed": "quick_confirmed_lightgbm",
    "quick_confirmed_lightgbm": "quick_confirmed_lightgbm",
}

SERVABLE_MODELS: tuple[str, ...] = (
    "lightgbm",
    "ensemble",
    "mlp",
    "tabular_resnet",
    "confirmed_lightgbm",
    "confirmed_ensemble",
)

COMPARE_MODELS: tuple[str, ...] = ("lightgbm", "ensemble", "mlp", "tabular_resnet")

_PREDICTORS: dict[str, Callable[[dict[str, Any], dict[str, Any]], dict[str, Any]]] = {
    "lightgbm": predict_lightgbm,
    "ensemble": predict_ensemble,
    "mlp": predict_mlp,
    "tabular_resnet": predict_tabular_resnet,
    "confirmed_lightgbm": lambda rec, bundle: predict_lightgbm(
        rec, bundle, model_name="confirmed_lightgbm"
    ),
    "confirmed_ensemble": lambda rec, bundle: predict_ensemble(
        rec, bundle, model_name="confirmed_ensemble"
    ),
    "quick_lightgbm": predict_quick,
    "quick_confirmed_lightgbm": lambda rec, bundle: predict_quick(
        rec, bundle, model_name="quick_confirmed_lightgbm"
    ),
}


class ModelNotFoundError(ValueError):
    """Raised when an unknown model identifier is requested."""


class ModelNotLoadedError(RuntimeError):
    """Raised when a valid model has not been loaded into memory."""


class PredictionService:
    """Thin service boundary around the verified ML registry and inference functions."""

    def __init__(self, model_registry: ModelRegistry | None = None) -> None:
        self._registry = model_registry or registry

    @staticmethod
    def normalize_model_name(name: str) -> str:
        key = MODEL_ALIASES.get(name.strip().lower())
        if not key:
            raise ModelNotFoundError(
                f"Unknown model '{name}'. Valid models: {', '.join(SERVABLE_MODELS)}."
            )
        return key

    def load_all(self) -> None:
        self._registry.load_all()

    def is_loaded(self, name: str) -> bool:
        key = self.normalize_model_name(name)
        return self._registry.is_loaded(key)

    def models_status(self) -> dict[str, bool]:
        return {m: self._registry.is_loaded(m) for m in SERVABLE_MODELS}

    def available_models(self) -> list[str]:
        return self._registry.available_models()

    def get_bundle(self, name: str) -> dict[str, Any]:
        key = self.normalize_model_name(name)
        if not self._registry.is_loaded(key):
            raise ModelNotLoadedError(f"Model '{key}' is not loaded.")
        return self._registry.get(key)

    def predict(self, model_name: str, features: StudentFeaturesRequest) -> dict[str, Any]:
        """Run verified inference for a single student and model."""
        key = self.normalize_model_name(model_name)
        if not self._registry.is_loaded(key):
            raise ModelNotLoadedError(f"Model '{key}' is not loaded.")
        predictor = _PREDICTORS[key]
        return predictor(features.to_uci_record(), self._registry.get(key))

    def predict_all(self, features: StudentFeaturesRequest) -> list[dict[str, Any]]:
        """Run all 4 All-Students servable models on the same student."""
        return [self.predict(model_name, features) for model_name in COMPARE_MODELS]


prediction_service = PredictionService(registry)
