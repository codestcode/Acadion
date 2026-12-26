"""Password hashing (Argon2id), JWT access tokens, refresh token hashing, and login rate limiting."""

import hashlib
import secrets
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError

from app.core.config import get_settings

_password_hasher = PasswordHasher()


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hasher.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against an Argon2id hash."""
    try:
        return _password_hasher.verify(password_hash, plain_password)
    except (VerifyMismatchError, InvalidHashError):
        return False


def create_access_token(user_id: str, role: str, email: str) -> tuple[str, int]:
    """Create a short-lived signed JWT access token. Returns (token, expires_in_seconds)."""
    settings = get_settings()
    expires_delta = timedelta(minutes=settings.access_token_expire_minutes)
    now = datetime.now(timezone.utc)
    payload: dict[str, Any] = {
        "sub": user_id,
        "role": role,
        "email": email,
        "type": "access",
        "iat": int(now.timestamp()),
        "exp": int((now + expires_delta).timestamp()),
    }
    token = jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)
    return token, int(expires_delta.total_seconds())


def decode_access_token(token: str) -> dict[str, Any]:
    """Decode and validate a JWT access token."""
    settings = get_settings()
    payload = jwt.decode(
        token,
        settings.jwt_secret_key,
        algorithms=[settings.jwt_algorithm],
    )
    if payload.get("type") != "access":
        raise jwt.InvalidTokenError("Invalid token type.")
    return payload


def generate_refresh_token() -> str:
    """Generate a cryptographically secure opaque refresh token."""
    return secrets.token_urlsafe(48)


def hash_refresh_token(raw_token: str) -> str:
    """Hash a raw refresh token with SHA-256 before DB storage. Never store raw tokens."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


class LoginRateLimiter:
    """In-memory sliding-window rate limiter for auth endpoints."""

    def __init__(
        self,
        max_attempts: int | None = None,
        window_seconds: int | None = None,
    ) -> None:
        self._attempts: dict[str, deque[float]] = defaultdict(deque)
        self._max_attempts = max_attempts
        self._window_seconds = window_seconds

    def _limits(self) -> tuple[int, int]:
        settings = get_settings()
        return (
            self._max_attempts or settings.login_rate_limit_max_attempts,
            self._window_seconds or settings.login_rate_limit_window_seconds,
        )

    def _prune(self, key: str, now: float, window_seconds: int) -> deque[float]:
        bucket = self._attempts[key]
        cutoff = now - window_seconds
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        return bucket

    def check_allowed(self, key: str) -> bool:
        max_attempts, window_seconds = self._limits()
        now = time.monotonic()
        bucket = self._prune(key, now, window_seconds)
        return len(bucket) < max_attempts

    def record_failure(self, key: str) -> None:
        _, window_seconds = self._limits()
        now = time.monotonic()
        bucket = self._prune(key, now, window_seconds)
        bucket.append(now)

    def reset(self, key: str) -> None:
        self._attempts.pop(key, None)

    def clear_all(self) -> None:
        self._attempts.clear()


login_rate_limiter = LoginRateLimiter()
signup_rate_limiter = LoginRateLimiter(max_attempts=5, window_seconds=600)
