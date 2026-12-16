"""Schemas for cohorts, CSV upload validation, and batch screening jobs."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class CohortCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=160)
    academic_year: str = Field(..., min_length=4, max_length=32)
    is_demo: bool = False
    advisor_ids: list[str] = Field(default_factory=list)


class CohortSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    academic_year: str
    source_filename: str | None = None
    is_demo: bool
    created_by: str | None = None
    created_at: datetime
    deleted_at: datetime | None = None
    student_count: int = 0
    screened_count: int = 0
    high_risk_count: int = 0
    average_risk: float | None = None


class CsvRowErrorRead(BaseModel):
    row: int
    column: str
    reason: str


class CsvUploadResponse(BaseModel):
    cohort_id: str
    filename: str
    total_rows: int
    inserted_count: int
    dry_run: bool
    valid: bool
    errors: list[CsvRowErrorRead]


class BatchScreenRequest(BaseModel):
    model_name: str = "lightgbm"


class BatchJobRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    cohort_id: str
    model_name: str
    status: Literal["queued", "running", "done", "failed", "cancelled"]
    total: int
    processed: int
    error_report: list[dict[str, Any]] | None = None
    created_by: str | None = None
    created_at: datetime
    updated_at: datetime
