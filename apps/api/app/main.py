"""ACADION FastAPI application entrypoint."""

import uuid
from collections.abc import Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.deps import require_roles
from app.api.v1 import api_v1_router
from app.api.v1.system import build_health_response, mark_app_started
from app.core.config import get_settings
from app.core.errors import AppError, error_payload, register_error_handlers
from app.core.logging import configure_logging, logger, request_id_ctx
from app.db.models import User
from app.ml.features import StudentFeaturesRequest
from app.schemas.system import HealthResponse, LegacyPredictionResponse
from app.services.prediction_service import (
    ModelNotFoundError,
    ModelNotLoadedError,
    prediction_service,
)

configure_logging()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Load all 4 verified ML models once at startup."""
    mark_app_started()
    prediction_service.load_all()
    logger.info("Loaded ML models: %s", ", ".join(prediction_service.available_models()))
    yield


settings = get_settings()

app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description=(
        "ACADION is an early-warning platform predicting first-year university student dropout "
        "risk using 4 verified ML models (LightGBM, Weighted Ensemble, Regularized Tabular MLP, "
        "Entity-Embedding Tabular ResNet) trained on UCI ML Repository id=697 (36 -> 62 features). "
        "IMPORTANT: Predictions support academic advisor judgment and must never trigger "
        "automatic academic or financial penalties."
    ),
    lifespan=lifespan,
)

register_error_handlers(app)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
)


@app.middleware("http")
async def request_context_and_size_limit(
    request: Request,
    call_next: Callable[[Request], Awaitable[Response]],
) -> Response:
    req_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
    token = request_id_ctx.set(req_id)
    try:
        content_length = request.headers.get("content-length")
        if content_length and int(content_length) > settings.max_request_body_bytes:
            return JSONResponse(
                status_code=413,
                content=error_payload(
                    code="PAYLOAD_TOO_LARGE",
                    message="Request body exceeds maximum allowed size.",
                    details={"max_bytes": settings.max_request_body_bytes},
                ),
                headers={"X-Request-ID": req_id},
            )
        response = await call_next(request)
        response.headers["X-Request-ID"] = req_id
        return response
    finally:
        request_id_ctx.reset(token)


# Versioned API
app.include_router(api_v1_router)


# Thin legacy aliases so existing routes remain backward-compatible
@app.get("/health", response_model=HealthResponse, tags=["Legacy Aliases"])
def legacy_health() -> HealthResponse:
    return build_health_response()


def _run_legacy_predict(model_slug: str, payload: StudentFeaturesRequest) -> LegacyPredictionResponse:
    try:
        result = prediction_service.predict(model_slug, payload)
    except ModelNotFoundError as exc:
        raise AppError(code="MODEL_NOT_FOUND", message=str(exc), status_code=404) from exc
    except ModelNotLoadedError as exc:
        raise AppError(code="MODEL_NOT_LOADED", message=str(exc), status_code=503) from exc
    return LegacyPredictionResponse(**result)


@app.post("/predict/mlp", response_model=LegacyPredictionResponse, tags=["Legacy Aliases"])
def legacy_predict_mlp(
    payload: StudentFeaturesRequest,
    _user: User = Depends(require_roles("admin", "advisor")),
) -> LegacyPredictionResponse:
    return _run_legacy_predict("mlp", payload)


@app.post(
    "/predict/tabular-resnet",
    response_model=LegacyPredictionResponse,
    tags=["Legacy Aliases"],
)
def legacy_predict_tabular_resnet(
    payload: StudentFeaturesRequest,
    _user: User = Depends(require_roles("admin", "advisor")),
) -> LegacyPredictionResponse:
    return _run_legacy_predict("tabular_resnet", payload)


@app.post("/predict/lightgbm", response_model=LegacyPredictionResponse, tags=["Legacy Aliases"])
def legacy_predict_lightgbm(
    payload: StudentFeaturesRequest,
    _user: User = Depends(require_roles("admin", "advisor")),
) -> LegacyPredictionResponse:
    return _run_legacy_predict("lightgbm", payload)


@app.post("/predict/ensemble", response_model=LegacyPredictionResponse, tags=["Legacy Aliases"])
def legacy_predict_ensemble(
    payload: StudentFeaturesRequest,
    _user: User = Depends(require_roles("admin", "advisor")),
) -> LegacyPredictionResponse:
    return _run_legacy_predict("ensemble", payload)


@app.post(
    "/predict/confirmed/lightgbm",
    response_model=LegacyPredictionResponse,
    tags=["Legacy Aliases"],
)
def legacy_predict_confirmed_lightgbm(
    payload: StudentFeaturesRequest,
    _user: User = Depends(require_roles("admin", "advisor")),
) -> LegacyPredictionResponse:
    return _run_legacy_predict("confirmed_lightgbm", payload)


@app.post(
    "/predict/confirmed/ensemble",
    response_model=LegacyPredictionResponse,
    tags=["Legacy Aliases"],
)
def legacy_predict_confirmed_ensemble(
    payload: StudentFeaturesRequest,
    _user: User = Depends(require_roles("admin", "advisor")),
) -> LegacyPredictionResponse:
    return _run_legacy_predict("confirmed_ensemble", payload)
