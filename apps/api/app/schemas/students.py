"""Schemas for student list, student detail, and immutable prediction history."""

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, EmailStr

from app.core.risk import RiskLevel


class PredictionRecordRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    student_id: str
    batch_job_id: str | None = None
    model_name: str
    model_version: str
    dropout_probability: float
    predicted_label: str
    risk_level: RiskLevel
    feature_contributions: list[dict[str, Any]] | None = None
    reasons: list[dict[str, Any]] | None = None
    interventions: list[dict[str, Any]] | None = None
    limited_reliability: bool = False
    reliability_reason: str | None = None
    created_by: str | None = None
    created_at: datetime


class StudentListItem(BaseModel):
    id: str
    external_student_id: str
    full_name: str | None = None
    email: str | None = None
    advisor_id: str | None = None
    major_id: str | None = None
    major_name_en: str | None = None
    major_name_ar: str | None = None
    major_code: str | None = None
    cohort_id: str
    course: int
    debtor: int
    tuition_fees_up_to_date: int
    scholarship_holder: int
    age_at_enrollment: int
    sem1_pass_rate: float
    sem2_pass_rate: float
    latest_prediction: PredictionRecordRead | None = None
    active_case_id: str | None = None
    active_case_status: str | None = None
    created_at: datetime


class PaginatedStudentsResponse(BaseModel):
    items: list[StudentListItem]
    total: int
    page: int
    page_size: int
    total_pages: int


class StudentDetailResponse(StudentListItem):
    features: dict[str, Any]
    updated_at: datetime


class StudentUpdateRequest(BaseModel):
    full_name: str | None = None
    email: EmailStr | None = None
    advisor_id: str | None = None
