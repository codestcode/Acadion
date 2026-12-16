"""Audit logging service. Never writes student PII or raw feature vectors."""

from typing import Any

from sqlalchemy.orm import Session

from app.db.models import AuditLog


def record_audit_log(
    db: Session,
    *,
    actor_id: str | None,
    action: str,
    entity_type: str,
    entity_id: str | None = None,
    metadata: dict[str, Any] | None = None,
) -> AuditLog:
    entry = AuditLog(
        actor_id=actor_id,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        meta=metadata,
    )
    db.add(entry)
    return entry
