"""API v1 router aggregation."""

from fastapi import APIRouter

from app.api.v1 import (
    admin,
    ai,
    analytics,
    auth,
    cases,
    cohorts,
    majors,
    messaging,
    models,
    portal,
    predictions,
    reports,
    students,
    system,
    workspace,
)

api_v1_router = APIRouter(prefix="/api/v1")
api_v1_router.include_router(auth.router)
api_v1_router.include_router(system.router)
api_v1_router.include_router(predictions.router)
api_v1_router.include_router(cohorts.router)
api_v1_router.include_router(majors.router)
api_v1_router.include_router(students.router)
api_v1_router.include_router(cases.router)
api_v1_router.include_router(analytics.router)
api_v1_router.include_router(models.router)
api_v1_router.include_router(admin.router)
api_v1_router.include_router(reports.router)
api_v1_router.include_router(portal.router)
api_v1_router.include_router(workspace.router)
api_v1_router.include_router(messaging.router)
api_v1_router.include_router(ai.router)
