"""Authentication and user schemas."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

UserRole = Literal["admin", "advisor", "viewer"]
UserStatus = Literal["pending", "active", "rejected"]


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=256)
    totp_code: str | None = Field(default=None, min_length=6, max_length=8)


class SignupRequest(BaseModel):
    """Public access request payload. Role selection is strictly forbidden."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=256)


class SignupResponse(BaseModel):
    id: str
    name: str
    email: EmailStr
    status: Literal["pending"] = "pending"
    message: str


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    email: EmailStr
    role: UserRole
    status: UserStatus = "active"
    is_active: bool
    student_id: str | None = None
    office_hours: str | None = None
    email_signature: str | None = None
    totp_enabled: bool = False
    approved_at: datetime | None = None
    last_login_at: datetime | None = None
    created_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    user: UserRead
