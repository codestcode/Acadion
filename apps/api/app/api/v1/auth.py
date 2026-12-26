"""Authentication endpoints: login, refresh (with rotation), logout (with revocation), and me."""

from datetime import datetime, timedelta, timezone

import pyotp
from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import (
    create_access_token,
    generate_refresh_token,
    hash_password,
    hash_refresh_token,
    login_rate_limiter,
    signup_rate_limiter,
    verify_password,
)
from app.db.base import utcnow
from app.db.models import RefreshToken, User
from app.db.session import get_db
from app.schemas.auth import LoginRequest, SignupRequest, SignupResponse, TokenResponse, UserRead
from app.services.audit_service import record_audit_log

router = APIRouter(prefix="/auth", tags=["Auth"])


def _set_refresh_cookie(response: Response, raw_token: str) -> None:
    settings = get_settings()
    max_age = settings.refresh_token_expire_days * 24 * 60 * 60
    response.set_cookie(
        key=settings.refresh_cookie_name,
        value=raw_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        domain=settings.cookie_domain,
        path="/api/v1/auth",
        max_age=max_age,
    )


def _clear_refresh_cookie(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(
        key=settings.refresh_cookie_name,
        domain=settings.cookie_domain,
        path="/api/v1/auth",
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
    )


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


@router.post("/login", response_model=TokenResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> TokenResponse:
    client_ip = request.client.host if request.client else "unknown"
    email_normalized = payload.email.strip().lower()
    rate_key = f"{client_ip}:{email_normalized}"

    if not login_rate_limiter.check_allowed(rate_key):
        raise AppError(
            code="RATE_LIMITED",
            message="Too many failed login attempts. Please try again later.",
            status_code=429,
        )

    user = db.scalar(select(User).where(func.lower(User.email) == email_normalized))
    if user is None or not verify_password(payload.password, user.password_hash):
        login_rate_limiter.record_failure(rate_key)
        raise AppError(
            code="INVALID_CREDENTIALS",
            message="Invalid email or password.",
            status_code=401,
        )

    if user.status == "pending":
        raise AppError(
            code="ACCOUNT_PENDING",
            message="Your access request is pending administrator approval.",
            status_code=403,
        )

    if user.status == "rejected" or not user.is_active:
        raise AppError(
            code="ACCOUNT_DISABLED",
            message="This account is not active. Contact an administrator.",
            status_code=403,
        )

    if user.totp_enabled and user.totp_secret:
        if not payload.totp_code:
            raise AppError(
                code="TOTP_REQUIRED",
                message="Two-factor authentication code required.",
                status_code=401,
            )
        if not pyotp.TOTP(user.totp_secret).verify(payload.totp_code.strip(), valid_window=1):
            raise AppError(
                code="INVALID_TOTP",
                message="Invalid two-factor authentication code.",
                status_code=401,
            )

    login_rate_limiter.reset(rate_key)
    settings = get_settings()
    now = utcnow()
    user.last_login_at = now

    raw_refresh = generate_refresh_token()
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=hash_refresh_token(raw_refresh),
            expires_at=now + timedelta(days=settings.refresh_token_expire_days),
        )
    )
    record_audit_log(
        db,
        actor_id=user.id,
        action="auth.login",
        entity_type="user",
        entity_id=user.id,
        metadata={"role": user.role},
    )
    db.commit()
    db.refresh(user)

    access_token, expires_in = create_access_token(user.id, user.role, user.email)
    _set_refresh_cookie(response, raw_refresh)
    return TokenResponse(
        access_token=access_token,
        expires_in=expires_in,
        user=UserRead.model_validate(user),
    )


@router.post("/signup", response_model=SignupResponse, status_code=201)
def request_access(
    payload: SignupRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> SignupResponse:
    """Create a PENDING access request. Grants no access until an admin approves it."""
    client_ip = request.client.host if request.client else "unknown"
    rate_key = f"signup:{client_ip}"
    if not signup_rate_limiter.check_allowed(rate_key):
        raise AppError(
            code="RATE_LIMITED",
            message="Too many access requests from this address. Please try again later.",
            status_code=429,
        )
    signup_rate_limiter.record_failure(rate_key)

    email_norm = payload.email.strip().lower()
    existing = db.scalar(select(User).where(func.lower(User.email) == email_norm))
    if existing is not None:
        raise AppError(
            code="EMAIL_ALREADY_EXISTS",
            message="An account or access request with this email already exists.",
            status_code=409,
        )

    user = User(
        name=payload.name.strip(),
        email=email_norm,
        password_hash=hash_password(payload.password),
        role="viewer",
        status="pending",
        is_active=False,
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(
            code="EMAIL_ALREADY_EXISTS",
            message="An account or access request with this email already exists.",
            status_code=409,
        ) from exc

    record_audit_log(
        db,
        actor_id=None,
        action="auth.signup_requested",
        entity_type="user",
        entity_id=user.id,
        metadata={"status": "pending"},
    )
    db.commit()
    db.refresh(user)
    return SignupResponse(
        id=user.id,
        name=user.name,
        email=user.email,
        status="pending",
        message="Access request submitted. An administrator must approve your account before you can sign in.",
    )


@router.post("/refresh", response_model=TokenResponse)
def refresh_access_token(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> TokenResponse:
    settings = get_settings()
    raw_token = request.cookies.get(settings.refresh_cookie_name)
    if not raw_token:
        raise AppError(
            code="MISSING_REFRESH_TOKEN",
            message="Refresh token cookie is missing.",
            status_code=401,
        )

    token_hash = hash_refresh_token(raw_token)
    stored = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == token_hash))
    if stored is None:
        _clear_refresh_cookie(response)
        raise AppError(
            code="INVALID_REFRESH_TOKEN",
            message="Refresh token is invalid.",
            status_code=401,
        )

    now = utcnow()
    if stored.revoked_at is not None:
        # Token reuse detected: revoke all active sessions for this user
        db.execute(
            update(RefreshToken)
            .where(RefreshToken.user_id == stored.user_id, RefreshToken.revoked_at.is_(None))
            .values(revoked_at=now)
        )
        db.commit()
        _clear_refresh_cookie(response)
        raise AppError(
            code="REFRESH_TOKEN_REUSED",
            message="Refresh token has already been revoked. Please sign in again.",
            status_code=401,
        )

    if _as_utc(stored.expires_at) <= now:
        stored.revoked_at = now
        db.commit()
        _clear_refresh_cookie(response)
        raise AppError(
            code="REFRESH_TOKEN_EXPIRED",
            message="Refresh token has expired. Please sign in again.",
            status_code=401,
        )

    user = db.get(User, stored.user_id)
    if user is None or not user.is_active:
        stored.revoked_at = now
        db.commit()
        _clear_refresh_cookie(response)
        raise AppError(
            code="USER_INACTIVE",
            message="User account is inactive.",
            status_code=401,
        )

    # Rotate refresh token: revoke old token and issue a fresh one
    stored.revoked_at = now
    new_raw_refresh = generate_refresh_token()
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=hash_refresh_token(new_raw_refresh),
            expires_at=now + timedelta(days=settings.refresh_token_expire_days),
        )
    )
    db.commit()

    access_token, expires_in = create_access_token(user.id, user.role, user.email)
    _set_refresh_cookie(response, new_raw_refresh)
    return TokenResponse(
        access_token=access_token,
        expires_in=expires_in,
        user=UserRead.model_validate(user),
    )


@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    settings = get_settings()
    raw_token = request.cookies.get(settings.refresh_cookie_name)
    if raw_token:
        token_hash = hash_refresh_token(raw_token)
        stored = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == token_hash))
        if stored is not None and stored.revoked_at is None:
            stored.revoked_at = utcnow()

    record_audit_log(
        db,
        actor_id=current_user.id,
        action="auth.logout",
        entity_type="user",
        entity_id=current_user.id,
    )
    db.commit()
    _clear_refresh_cookie(response)
    return {"status": "logged_out"}


@router.get("/me", response_model=UserRead)
def get_me(current_user: User = Depends(get_current_user)) -> UserRead:
    return UserRead.model_validate(current_user)


class TotpVerifyRequest(BaseModel):
    code: str = Field(..., min_length=6, max_length=8)


@router.post("/2fa/setup")
def setup_staff_2fa(
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Generate a TOTP secret and provisioning URI for staff (Admin / Professor)."""
    secret = pyotp.random_base32()
    current_user.totp_secret = secret
    current_user.totp_enabled = False
    db.commit()
    uri = pyotp.totp.TOTP(secret).provisioning_uri(
        name=current_user.email, issuer_name="ACADION"
    )
    return {"secret": secret, "provisioning_uri": uri}


@router.post("/2fa/verify")
def verify_and_enable_staff_2fa(
    payload: TotpVerifyRequest,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    if not current_user.totp_secret:
        raise AppError(
            code="TOTP_NOT_INITIALIZED",
            message="Call /auth/2fa/setup first.",
            status_code=400,
        )
    if not pyotp.TOTP(current_user.totp_secret).verify(payload.code.strip(), valid_window=1):
        raise AppError(
            code="INVALID_TOTP",
            message="Invalid 6-digit authenticator code.",
            status_code=400,
        )
    current_user.totp_enabled = True
    record_audit_log(
        db,
        actor_id=current_user.id,
        action="auth.2fa_enabled",
        entity_type="user",
        entity_id=current_user.id,
    )
    db.commit()
    return {"totp_enabled": True}
