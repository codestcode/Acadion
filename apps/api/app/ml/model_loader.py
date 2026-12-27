"""PyTorch neural network definitions and startup model loader for FastAPI.

Behaviorally identical to the verified backend_files/model_loader.py; only the
artifact root directory is configurable via MODEL_ARTIFACTS_DIR for monorepo / Docker use.
"""

import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import torch
import torch.nn as nn


DEFAULT_ARTIFACTS_DIR = Path(__file__).resolve().parent / "artifacts"


def _resolve_artifacts_dir() -> Path:
    env_path = os.getenv("MODEL_ARTIFACTS_DIR", "").strip()
    if env_path:
        return Path(env_path)
    return DEFAULT_ARTIFACTS_DIR


class RegularizedTabularMLP(nn.Module):
    """Regularized Multi-Layer Perceptron for binary student dropout prediction."""

    def __init__(self, input_dim: int):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(input_dim, 128),
            nn.BatchNorm1d(128),
            nn.ReLU(),
            nn.Dropout(0.30),
            nn.Linear(128, 64),
            nn.BatchNorm1d(64),
            nn.ReLU(),
            nn.Dropout(0.20),
            nn.Linear(64, 1),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.net(x).squeeze(-1)


class ResidualBlock(nn.Module):
    """Pre-activation residual block with BatchNorm, SiLU, Dropout, and skip connection."""

    def __init__(self, dim: int = 128, dropout: float = 0.25):
        super().__init__()
        self.block = nn.Sequential(
            nn.BatchNorm1d(dim),
            nn.SiLU(),
            nn.Dropout(dropout),
            nn.Linear(dim, dim),
            nn.BatchNorm1d(dim),
            nn.SiLU(),
            nn.Dropout(dropout),
            nn.Linear(dim, dim),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return x + self.block(x)


class EntityEmbeddingTabularResNet(nn.Module):
    """Entity-Embedding Residual Network for tabular binary classification."""

    def __init__(
        self,
        embedding_specs: list[tuple[int, int]],
        num_numeric: int,
        hidden_dim: int = 128,
        dropout: float = 0.25,
    ):
        super().__init__()
        self.embeddings = nn.ModuleList(
            [
                nn.Embedding(num_embeddings=num_cats, embedding_dim=emb_dim)
                for num_cats, emb_dim in embedding_specs
            ]
        )
        total_emb_dim = sum(emb_dim for _, emb_dim in embedding_specs)
        self.input_proj = nn.Linear(total_emb_dim + num_numeric, hidden_dim)
        self.res_block1 = ResidualBlock(dim=hidden_dim, dropout=dropout)
        self.res_block2 = ResidualBlock(dim=hidden_dim, dropout=dropout)
        self.head = nn.Sequential(
            nn.LayerNorm(hidden_dim),
            nn.SiLU(),
            nn.Linear(hidden_dim, 1),
        )

    def forward(self, x_cat: torch.Tensor, x_num: torch.Tensor) -> torch.Tensor:
        emb_list = [emb(x_cat[:, i]) for i, emb in enumerate(self.embeddings)]
        x = torch.cat(emb_list + [x_num], dim=1)
        h = self.input_proj(x)
        h = self.res_block1(h)
        h = self.res_block2(h)
        return self.head(h).squeeze(-1)


class ModelRegistry:
    """Loads and caches all 4 verified models and their preprocessing artifacts."""

    def __init__(self) -> None:
        self.bundles: dict[str, dict[str, Any]] = {}
        self.loaded_at: dict[str, datetime] = {}

    def load_all(self) -> None:
        artifacts_dir = _resolve_artifacts_dir()
        now = datetime.now(timezone.utc)
        self.bundles["mlp"] = self._load_mlp(artifacts_dir)
        self.loaded_at["mlp"] = now
        self.bundles["tabular_resnet"] = self._load_tabular_resnet(artifacts_dir)
        self.loaded_at["tabular_resnet"] = now
        self.bundles["lightgbm"] = self._load_lightgbm(artifacts_dir)
        self.loaded_at["lightgbm"] = now
        self.bundles["ensemble"] = self._load_ensemble(artifacts_dir)
        self.loaded_at["ensemble"] = now
        self.bundles["confirmed_lightgbm"] = self._load_confirmed_lightgbm(artifacts_dir)
        self.loaded_at["confirmed_lightgbm"] = now
        self.bundles["confirmed_ensemble"] = self._load_confirmed_ensemble(artifacts_dir)
        self.loaded_at["confirmed_ensemble"] = now
        quick_path = artifacts_dir / "quick_lightgbm" / "model.joblib"
        if quick_path.exists():
            self.bundles["quick_lightgbm"] = joblib.load(quick_path)
            self.loaded_at["quick_lightgbm"] = now
        quick_conf_path = artifacts_dir / "quick_confirmed_lightgbm" / "model.joblib"
        if quick_conf_path.exists():
            self.bundles["quick_confirmed_lightgbm"] = joblib.load(quick_conf_path)
            self.loaded_at["quick_confirmed_lightgbm"] = now

    @staticmethod
    def _patch_sklearn_lr(bundle: dict[str, Any]) -> dict[str, Any]:
        # Compatibility shim if pickled with sklearn >=1.8 and loaded on sklearn 1.7.x
        for fold in bundle.get("components", {}).get("logistic_regression", []):
            clf = fold["model"].named_steps.get("clf")
            if clf is not None and not hasattr(clf, "multi_class"):
                clf.multi_class = "auto"
        return bundle

    def _load_lightgbm(self, artifacts_dir: Path) -> dict[str, Any]:
        model_path = artifacts_dir / "lightgbm" / "model.joblib"
        if not model_path.exists():
            raise FileNotFoundError(f"LightGBM artifact missing at {model_path}")
        return joblib.load(model_path)

    def _load_ensemble(self, artifacts_dir: Path) -> dict[str, Any]:
        model_path = artifacts_dir / "ensemble" / "ensemble_bundle.joblib"
        if not model_path.exists():
            raise FileNotFoundError(f"Weighted Ensemble artifact missing at {model_path}")
        return self._patch_sklearn_lr(joblib.load(model_path))

    def _load_confirmed_lightgbm(self, artifacts_dir: Path) -> dict[str, Any]:
        model_path = artifacts_dir / "confirmed_lightgbm" / "model.joblib"
        if not model_path.exists():
            raise FileNotFoundError(f"Confirmed LightGBM artifact missing at {model_path}")
        return joblib.load(model_path)

    def _load_confirmed_ensemble(self, artifacts_dir: Path) -> dict[str, Any]:
        model_path = artifacts_dir / "confirmed_ensemble" / "ensemble_bundle.joblib"
        if not model_path.exists():
            raise FileNotFoundError(f"Confirmed Ensemble artifact missing at {model_path}")
        return self._patch_sklearn_lr(joblib.load(model_path))

    def _load_mlp(self, artifacts_dir: Path) -> dict[str, Any]:
        model_path = artifacts_dir / "mlp" / "model.pth"
        prep_path = artifacts_dir / "mlp" / "preprocessing.joblib"
        if not model_path.exists() or not prep_path.exists():
            raise FileNotFoundError(f"MLP artifacts missing in {artifacts_dir / 'mlp'}")

        checkpoint = torch.load(model_path, map_location="cpu", weights_only=True)
        prep = joblib.load(prep_path)

        models: list[RegularizedTabularMLP] = []
        for cfg, state in zip(checkpoint["fold_configs"], checkpoint["fold_state_dicts"]):
            model = RegularizedTabularMLP(input_dim=int(cfg["input_dim"]))
            model.load_state_dict(state)
            model.eval()
            models.append(model)

        return {"models": models, "preprocessing": prep}

    def _load_tabular_resnet(self, artifacts_dir: Path) -> dict[str, Any]:
        model_path = artifacts_dir / "tabular_resnet" / "model.pth"
        prep_path = artifacts_dir / "tabular_resnet" / "preprocessing.joblib"
        if not model_path.exists() or not prep_path.exists():
            raise FileNotFoundError(
                f"Tabular ResNet artifacts missing in {artifacts_dir / 'tabular_resnet'}"
            )

        checkpoint = torch.load(model_path, map_location="cpu", weights_only=True)
        prep = joblib.load(prep_path)

        models: list[EntityEmbeddingTabularResNet] = []
        for cfg, state in zip(checkpoint["fold_configs"], checkpoint["fold_state_dicts"]):
            emb_specs = [(int(n), int(d)) for n, d in cfg["embedding_specs"]]
            model = EntityEmbeddingTabularResNet(
                embedding_specs=emb_specs,
                num_numeric=int(cfg["num_numeric"]),
                hidden_dim=int(cfg["hidden_dim"]),
                dropout=float(cfg["dropout"]),
            )
            model.load_state_dict(state)
            model.eval()
            models.append(model)

        return {"models": models, "preprocessing": prep}

    def is_loaded(self, name: str) -> bool:
        return name in self.bundles

    def get(self, name: str) -> dict[str, Any]:
        if name not in self.bundles:
            raise KeyError(f"Model '{name}' is not loaded.")
        return self.bundles[name]

    def available_models(self) -> list[str]:
        return list(self.bundles.keys())


registry = ModelRegistry()
