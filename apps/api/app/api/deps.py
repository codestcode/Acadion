"""FastAPI dependencies for authentication, role-based access control, and cohort scoping."""

from collections.abc import Callable

import jwt
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.security import decode_access_token
from app.db.models import Cohort, CohortAdvisor, User
from app.db.session import get_db

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise AppError(
            code="UNAUTHORIZED",
            message="Authentication credentials were not provided.",
            status_code=401,
        )

    try:
        payload = decode_access_token(credentials.credentials)
        user_id = payload.get("sub")
        if not user_id:
            raise AppError(
                code="INVALID_TOKEN",
                message="Access token is missing subject.",
                status_code=401,
            )
    except jwt.ExpiredSignatureError as exc:
        raise AppError(
            code="TOKEN_EXPIRED",
            message="Access token has expired.",
            status_code=401,
        ) from exc
    except jwt.InvalidTokenError as exc:
        raise AppError(
            code="INVALID_TOKEN",
            message="Invalid access token.",
            status_code=401,
        ) from exc

    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise AppError(
            code="USER_INACTIVE",
            message="User account is inactive or does not exist.",
            status_code=401,
        )
    return user


def require_roles(*allowed_roles: str) -> Callable[..., User]:
    """Route-level role check dependency factory."""

    def _checker(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed_roles:
            raise AppError(
                code="FORBIDDEN",
                message="You do not have permission to perform this action.",
                status_code=403,
                details={"required_roles": list(allowed_roles), "current_role": current_user.role},
            )
        return current_user

    return _checker


def get_accessible_cohort_ids(db: Session, user: User, *, include_deleted: bool = False) -> list[str]:
    """Return cohort IDs visible to the user based on role and advisor assignment."""
    stmt = select(Cohort.id)
    if not include_deleted:
        stmt = stmt.where(Cohort.deleted_at.is_(None))

    if user.role in ("admin", "viewer"):
        return list(db.scalars(stmt).all())

    # Advisors see cohorts they created or are explicitly assigned to
    assigned_subq = select(CohortAdvisor.cohort_id).where(CohortAdvisor.user_id == user.id)
    stmt = stmt.where(or_(Cohort.created_by == user.id, Cohort.id.in_(assigned_subq)))
    return list(db.scalars(stmt).all())
