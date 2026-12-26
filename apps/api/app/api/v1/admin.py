"""Admin user management and audit log endpoints."""

import math
from datetime import datetime

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.core.errors import AppError
from app.core.security import hash_password
from app.db.base import utcnow
from app.db.models import AuditLog, User
from app.db.session import get_db
from app.schemas.admin import (
    AssignableUserRead,
    AuditLogRead,
    PaginatedAuditLogResponse,
    UserApproveRequest,
    UserCreateRequest,
    UserUpdateRequest,
)
from app.schemas.auth import UserRead, UserStatus
from app.services.audit_service import record_audit_log

router = APIRouter(tags=["Admin"])


@router.get("/users/assignable", response_model=list[AssignableUserRead])
def list_assignable_users(
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AssignableUserRead]:
    """Minimal list of active advisors/admins for case assignee selectors."""
    users = list(
        db.scalars(
            select(User)
            .where(User.is_active.is_(True), User.role.in_(["admin", "advisor"]))
            .order_by(User.name.asc())
        ).all()
    )
    return [AssignableUserRead.model_validate(u) for u in users]


@router.get("/users", response_model=list[UserRead])
def list_users(
    status: UserStatus | None = Query(default=None),
    _admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> list[UserRead]:
    stmt = select(User)
    if status is not None:
        stmt = stmt.where(User.status == status)
    users = list(db.scalars(stmt.order_by(User.created_at.desc())).all())
    return [UserRead.model_validate(u) for u in users]


@router.post("/users/{user_id}/approve", response_model=UserRead)
def approve_user(
    user_id: str,
    payload: UserApproveRequest,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> UserRead:
    user = db.get(User, user_id)
    if user is None:
        raise AppError(code="USER_NOT_FOUND", message="User not found.", status_code=404)

    user.status = "active"
    user.is_active = True
    user.role = payload.role
    user.approved_by = admin.id
    user.approved_at = utcnow()

    record_audit_log(
        db,
        actor_id=admin.id,
        action="user.approve",
        entity_type="user",
        entity_id=user.id,
        metadata={"assigned_role": payload.role},
    )
    db.commit()
    db.refresh(user)
    return UserRead.model_validate(user)


@router.post("/users/{user_id}/reject", response_model=UserRead)
def reject_user(
    user_id: str,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> UserRead:
    user = db.get(User, user_id)
    if user is None:
        raise AppError(code="USER_NOT_FOUND", message="User not found.", status_code=404)
    if user.id == admin.id:
        raise AppError(
            code="CANNOT_REJECT_SELF",
            message="Administrators cannot reject their own account.",
            status_code=400,
        )

    user.status = "rejected"
    user.is_active = False

    record_audit_log(
        db,
        actor_id=admin.id,
        action="user.reject",
        entity_type="user",
        entity_id=user.id,
        metadata={},
    )
    db.commit()
    db.refresh(user)
    return UserRead.model_validate(user)


@router.post("/users", response_model=UserRead, status_code=201)
def create_user(
    payload: UserCreateRequest,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> UserRead:
    email_norm = payload.email.strip().lower()
    user = User(
        name=payload.name.strip(),
        email=email_norm,
        password_hash=hash_password(payload.password),
        role=payload.role,
        is_active=True,
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(
            code="EMAIL_ALREADY_EXISTS",
            message="A user with this email already exists.",
            status_code=409,
        ) from exc

    record_audit_log(
        db,
        actor_id=admin.id,
        action="user.create",
        entity_type="user",
        entity_id=user.id,
        metadata={"role": user.role},
    )
    db.commit()
    db.refresh(user)
    return UserRead.model_validate(user)


@router.patch("/users/{user_id}", response_model=UserRead)
def update_user(
    user_id: str,
    payload: UserUpdateRequest,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> UserRead:
    user = db.get(User, user_id)
    if user is None:
        raise AppError(code="USER_NOT_FOUND", message="User not found.", status_code=404)

    changes = payload.model_dump(exclude_unset=True)
    if user.id == admin.id and changes.get("is_active") is False:
        raise AppError(
            code="CANNOT_DEACTIVATE_SELF",
            message="Administrators cannot deactivate their own account.",
            status_code=400,
        )

    if "name" in changes and changes["name"] is not None:
        user.name = changes["name"].strip()
    if "role" in changes and changes["role"] is not None:
        user.role = changes["role"]
    if "is_active" in changes and changes["is_active"] is not None:
        user.is_active = changes["is_active"]

    record_audit_log(
        db,
        actor_id=admin.id,
        action="user.update",
        entity_type="user",
        entity_id=user.id,
        metadata={"fields": sorted(changes.keys())},
    )
    db.commit()
    db.refresh(user)
    return UserRead.model_validate(user)


@router.get("/audit-log", response_model=PaginatedAuditLogResponse)
def list_audit_logs(
    actor_id: str | None = Query(default=None),
    action: str | None = Query(default=None),
    entity_type: str | None = Query(default=None),
    date_from: datetime | None = Query(default=None),
    date_to: datetime | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    _admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> PaginatedAuditLogResponse:
    stmt = select(AuditLog, User.name, User.email).outerjoin(User, AuditLog.actor_id == User.id)
    if actor_id:
        stmt = stmt.where(AuditLog.actor_id == actor_id)
    if action:
        stmt = stmt.where(AuditLog.action.ilike(f"%{action.strip()}%"))
    if entity_type:
        stmt = stmt.where(AuditLog.entity_type == entity_type)
    if date_from:
        stmt = stmt.where(AuditLog.created_at >= date_from)
    if date_to:
        stmt = stmt.where(AuditLog.created_at <= date_to)

    total = int(db.scalar(select(func.count()).select_from(stmt.subquery())) or 0)
    rows = db.execute(
        stmt.order_by(AuditLog.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    items = [
        AuditLogRead(
            id=entry.id,
            actor_id=entry.actor_id,
            actor_name=actor_name,
            actor_email=actor_email,
            action=entry.action,
            entity_type=entry.entity_type,
            entity_id=entry.entity_id,
            metadata=entry.meta,
            created_at=entry.created_at,
        )
        for entry, actor_name, actor_email in rows
    ]
    _ = math.ceil(total / page_size) if total else 0
    return PaginatedAuditLogResponse(items=items, total=total, page=page, page_size=page_size)
