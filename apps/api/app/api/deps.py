"""FastAPI dependencies for authentication, role-based access control, and cohort scoping."""

from collections.abc import Callable

import jwt
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.security import decode_access_token
from app.db.models import Cohort, CohortAdvisor, Student, User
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
    """Return cohort IDs visible to the user based on role and strict student assignment."""
    stmt = select(Cohort.id)
    if not include_deleted:
        stmt = stmt.where(Cohort.deleted_at.is_(None))

    if user.role == "admin":
        return list(db.scalars(stmt).all())

    if user.role == "viewer":
        if not user.student_id:
            return []
        st = db.get(Student, user.student_id)
        if st is None or st.deleted_at is not None:
            return []
        return [st.cohort_id]

    # Professors (advisors) see cohorts containing at least one currently assigned student
    # (or cohorts they created themselves if they have no assigned students elsewhere).
    assigned_cohorts_subq = (
        select(Student.cohort_id)
        .where(Student.advisor_id == user.id, Student.deleted_at.is_(None))
        .distinct()
    )
    stmt = stmt.where(or_(Cohort.id.in_(assigned_cohorts_subq), Cohort.created_by == user.id))
    return list(db.scalars(stmt).all())


def assert_can_access_student(db: Session, user: User, student: Student) -> None:
    """Strict RBAC check for any user accessing a student record.

    - admin: allowed
    - advisor (professor): ONLY if student.advisor_id == user.id (strict assignment!)
    - viewer (student): ONLY if user.student_id == student.id
    """
    if user.role == "admin":
        return
    if user.role == "viewer":
        if user.student_id != student.id:
            raise AppError(
                code="FORBIDDEN",
                message="You can only access your own student record.",
                status_code=403,
            )
        return
    if user.role == "advisor":
        if student.advisor_id != user.id:
            raise AppError(
                code="FORBIDDEN",
                message="You can only access students currently assigned to you.",
                status_code=403,
            )
        return
    raise AppError(code="FORBIDDEN", message="Access denied.", status_code=403)


def assert_staff_can_access_student(db: Session, user: User, student: Student) -> None:
    """Strict RBAC check for staff (admin or assigned professor) accessing a student."""
    if user.role == "viewer":
        raise AppError(
            code="FORBIDDEN",
            message="Students must access their own data via the Student Portal.",
            status_code=403,
        )
    assert_can_access_student(db, user, student)
