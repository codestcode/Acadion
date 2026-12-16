"""Seed initial admin, demo advisors, viewer, and model_registry records.

Run via: python -m app.scripts.seed
"""

import json
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.db.base import utcnow
from app.db.models import ModelRegistryRecord, User
from app.db.session import SessionLocal

METRICS_PATH = Path(__file__).resolve().parents[2] / "data" / "model-metrics.json"

DEFAULT_USERS = [
    {
        "name": "Dr. Nadia Mansour",
        "email": "admin@acadion.edu",
        "password": "AdminPassword123!",
        "role": "admin",
    },
    {
        "name": "Samira Haddad",
        "email": "advisor1@acadion.edu",
        "password": "AdvisorPassword123!",
        "role": "advisor",
    },
    {
        "name": "Daniel Okafor",
        "email": "advisor2@acadion.edu",
        "password": "AdvisorPassword123!",
        "role": "advisor",
    },
    {
        "name": "Dean Helena Costa",
        "email": "dean@acadion.edu",
        "password": "ViewerPassword123!",
        "role": "viewer",
    },
]


def seed_users(db: Session) -> dict[str, User]:
    seeded: dict[str, User] = {}
    for spec in DEFAULT_USERS:
        existing = db.scalar(
            select(User).where(func.lower(User.email) == spec["email"].lower())
        )
        if existing:
            seeded[spec["email"]] = existing
            continue
        user = User(
            name=spec["name"],
            email=spec["email"].lower(),
            password_hash=hash_password(spec["password"]),
            role=spec["role"],
            is_active=True,
        )
        db.add(user)
        db.flush()
        seeded[spec["email"]] = user
    return seeded


def seed_model_registry(db: Session) -> int:
    if not METRICS_PATH.exists():
        raise FileNotFoundError(f"Model metrics file not found at {METRICS_PATH}")
    records = json.loads(METRICS_PATH.read_text(encoding="utf-8"))
    count = 0
    for item in records:
        existing = db.scalar(
            select(ModelRegistryRecord).where(ModelRegistryRecord.name == item["name"])
        )
        if existing:
            existing.display_name = item["display_name"]
            existing.version = item["version"]
            existing.is_production = bool(item["is_production"])
            existing.is_servable = bool(item["is_servable"])
            existing.metrics = item["metrics"]
            if existing.is_servable and existing.loaded_at is None:
                existing.loaded_at = utcnow()
        else:
            db.add(
                ModelRegistryRecord(
                    name=item["name"],
                    display_name=item["display_name"],
                    version=item["version"],
                    is_production=bool(item["is_production"]),
                    is_servable=bool(item["is_servable"]),
                    metrics=item["metrics"],
                    loaded_at=utcnow() if item["is_servable"] else None,
                )
            )
        count += 1
    return count


def run_seed() -> None:
    with SessionLocal() as db:
        users = seed_users(db)
        models_count = seed_model_registry(db)
        db.commit()
        print(f"Seeded {len(users)} users and {models_count} model registry entries.")


if __name__ == "__main__":
    run_seed()
