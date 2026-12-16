"""SQLAlchemy 2.0 declarative base and shared cross-dialect column types."""

import uuid
from datetime import datetime, timezone

from sqlalchemy import JSON
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase


def generate_uuid() -> str:
    return str(uuid.uuid4())


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


JSONBType = JSON().with_variant(JSONB(), "postgresql")


class Base(DeclarativeBase):
    """Typed SQLAlchemy 2.0 declarative base."""
