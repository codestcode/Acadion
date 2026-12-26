"""API v1 router aggregation."""

from fastapi import APIRouter

from app.api.v1 import (
    admin,
    analytics,
    auth,
    cases,
    cohorts,
    models,
    portal,
    predictions,
    reports,
    students,
    system,
)

api_v1_router = APIRouter(prefix="/api/v1")
api_v1_router.include_router(auth.router)
api_v1_router.include_router(system.router)
api_v1_router.include_router(predictions.router)
api_v1_router.include_router(cohorts.router)
api_v1_router.include_router(students.router)
api_v1_router.include_router(cases.router)
api_v1_router.include_router(analytics.router)
api_v1_router.include_router(models.router)
api_v1_router.include_router(admin.router)
api_v1_router.include_router(reports.router)
api_v1_router.include_router(portal.router)
