"""Schemas for advisor intervention cases, notes, and status events."""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

CaseStatus = Literal["new", "contacted", "in_progress", "resolved", "dropped_out"]


class CaseCreate(BaseModel):
    student_id: str
    assignee_id: str | None = None
    due_date: date | None = None
    recommended_interventions: list[str] | None = None


class BulkCaseCreate(BaseModel):
    student_ids: list[str] = Field(..., min_length=1, max_length=500)
    assignee_id: str | None = None
    due_date: date | None = None


class CaseUpdate(BaseModel):
    assignee_id: str | None = None
    due_date: date | None = None
    recommended_interventions: list[str] | None = None


class CaseStatusUpdate(BaseModel):
    status: CaseStatus


class CaseNoteCreate(BaseModel):
    body: str = Field(..., min_length=1, max_length=4000)


class CaseNoteRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    case_id: str
    author_id: str | None = None
    author_name: str | None = None
    body: str
    created_at: datetime


class CaseEventRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    case_id: str
    from_status: str | None = None
    to_status: str
    actor_id: str | None = None
    actor_name: str | None = None
    created_at: datetime


class CaseRead(BaseModel):
    id: str
    student_id: str
    student_external_id: str
    student_full_name: str | None = None
    student_course: int
    cohort_id: str
    status: CaseStatus
    assignee_id: str | None = None
    assignee_name: str | None = None
    due_date: date | None = None
    is_overdue: bool = False
    recommended_interventions: list[str]
    risk_at_creation: float | None = None
    current_risk: float | None = None
    current_risk_level: str | None = None
    created_by: str | None = None
    created_at: datetime
    updated_at: datetime
    resolved_at: datetime | None = None


class CaseDetailRead(CaseRead):
    notes: list[CaseNoteRead] = Field(default_factory=list)
    events: list[CaseEventRead] = Field(default_factory=list)


class BulkCaseResponse(BaseModel):
    created: list[CaseRead]
    skipped_student_ids: list[str]
