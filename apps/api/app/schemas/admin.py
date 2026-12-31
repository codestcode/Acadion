"""Schemas for admin user management and audit logs."""

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.schemas.auth import UserRole


class UserCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=256)
    role: UserRole = "advisor"


class UserUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    email: EmailStr | None = None
    password: str | None = Field(default=None, min_length=8, max_length=256)
    role: UserRole | None = None
    is_active: bool | None = None
    office_hours: str | None = Field(default=None, max_length=255)
    email_signature: str | None = Field(default=None, max_length=2000)
    student_id: str | None = None


class UserApproveRequest(BaseModel):
    role: UserRole = "advisor"


class AssignableUserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    email: EmailStr
    role: UserRole


class AuditLogRead(BaseModel):
    id: str
    actor_id: str | None = None
    actor_name: str | None = None
    actor_email: str | None = None
    action: str
    entity_type: str
    entity_id: str | None = None
    metadata: dict[str, Any] | None = None
    created_at: datetime


class PaginatedAuditLogResponse(BaseModel):
    items: list[AuditLogRead]
    total: int
    page: int
    page_size: int
