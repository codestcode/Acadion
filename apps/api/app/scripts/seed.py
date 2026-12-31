"""Seed initial admin, demo advisors, viewer, and model_registry records.

Run via: python -m app.scripts.seed
"""

import json
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.db.base import utcnow
from app.db.models import Major, ModelRegistryRecord, ProfessorMajor, Student, User
from app.db.session import SessionLocal

METRICS_PATH = Path(__file__).resolve().parents[2] / "data" / "model-metrics.json"

DEFAULT_MAJORS: list[dict[str, object]] = [
    {"uci_course_code": 33, "code": "BIO-033", "name_en": "Biofuel Production Technologies", "name_ar": "تقنيات إنتاج الوقود الحيوي"},
    {"uci_course_code": 171, "code": "ANM-171", "name_en": "Animation and Multimedia Design", "name_ar": "تصميم الرسوم المتحركة والوسائط المتعددة"},
    {"uci_course_code": 8014, "code": "SVC-8014", "name_en": "Social Service (Evening)", "name_ar": "الخدمة الاجتماعية (مسائي)"},
    {"uci_course_code": 9003, "code": "AGR-9003", "name_en": "Agronomy", "name_ar": "الهندسة الزراعية"},
    {"uci_course_code": 9070, "code": "COM-9070", "name_en": "Communication Design", "name_ar": "تصميم الاتصال"},
    {"uci_course_code": 9085, "code": "VET-9085", "name_en": "Veterinary Nursing", "name_ar": "التمريض البيطري"},
    {"uci_course_code": 9119, "code": "INF-9119", "name_en": "Informatics Engineering", "name_ar": "هندسة المعلوماتية"},
    {"uci_course_code": 9130, "code": "EQU-9130", "name_en": "Equinculture", "name_ar": "تربية الخيول"},
    {"uci_course_code": 9147, "code": "MGT-9147", "name_en": "Management", "name_ar": "إدارة الأعمال"},
    {"uci_course_code": 9238, "code": "SVC-9238", "name_en": "Social Service", "name_ar": "الخدمة الاجتماعية"},
    {"uci_course_code": 9254, "code": "TOU-9254", "name_en": "Tourism", "name_ar": "السياحة"},
    {"uci_course_code": 9500, "code": "NUR-9500", "name_en": "Nursing", "name_ar": "التمريض"},
    {"uci_course_code": 9556, "code": "ORL-9556", "name_en": "Oral Hygiene", "name_ar": "صحة الفم والأسنان"},
    {"uci_course_code": 9670, "code": "ADV-9670", "name_en": "Advertising and Marketing Management", "name_ar": "إدارة الإعلان والتسويق"},
    {"uci_course_code": 9773, "code": "JRN-9773", "name_en": "Journalism and Communication", "name_ar": "الصحافة والإعلام"},
    {"uci_course_code": 9853, "code": "EDU-9853", "name_en": "Basic Education", "name_ar": "التعليم الأساسي"},
    {"uci_course_code": 9991, "code": "MGT-9991", "name_en": "Management (Evening)", "name_ar": "إدارة الأعمال (مسائي)"},
]

KNOWN_UCI_COURSE_CODES: set[int] = {int(m["uci_course_code"]) for m in DEFAULT_MAJORS}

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


def seed_default_majors(db: Session, created_by: str | None = None) -> dict[int, Major]:
    """Seed the 17 UCI majors idempotently and backfill students.major_id where missing."""
    majors_by_uci: dict[int, Major] = {}
    for spec in DEFAULT_MAJORS:
        uci_code = int(spec["uci_course_code"])
        existing = db.scalar(select(Major).where(Major.uci_course_code == uci_code))
        if existing is None:
            existing = db.scalar(select(Major).where(Major.code == str(spec["code"])))
        if existing is None:
            existing = Major(
                code=str(spec["code"]),
                name_en=str(spec["name_en"]),
                name_ar=str(spec["name_ar"]),
                description_en=f"Standard undergraduate program ({spec['name_en']}).",
                description_ar=f"برنامج جامعي معتمد ({spec['name_ar']}).",
                uci_course_code=uci_code,
                is_archived=False,
                created_by=created_by,
            )
            db.add(existing)
            db.flush()
        else:
            existing.name_en = str(spec["name_en"])
            existing.name_ar = str(spec["name_ar"])
            existing.uci_course_code = uci_code
        majors_by_uci[uci_code] = existing

    # Backfill students with NULL major_id
    unlinked = list(db.scalars(select(Student).where(Student.major_id.is_(None))).all())
    for st in unlinked:
        m = majors_by_uci.get(int(st.course))
        if m is not None:
            st.major_id = m.id
    db.flush()
    return majors_by_uci


def seed_default_professor_majors(
    db: Session,
    users: dict[str, User],
    majors_by_uci: dict[int, Major],
    assigned_by: str | None = None,
) -> None:
    """Link demo advisors to disjoint/overlapping majors for realistic assignment testing."""
    all_codes = sorted(majors_by_uci.keys())
    # advisor1 covers first 10 majors, advisor2 covers last 10 majors (some overlap for reassignment)
    mapping = {
        "advisor1@acadion.edu": all_codes[:10],
        "advisor2@acadion.edu": all_codes[7:],
    }
    for email, codes in mapping.items():
        prof = users.get(email)
        if prof is None:
            continue
        existing_ids = set(
            db.scalars(
                select(ProfessorMajor.major_id).where(ProfessorMajor.professor_id == prof.id)
            ).all()
        )
        for code in codes:
            m = majors_by_uci.get(code)
            if m and m.id not in existing_ids:
                db.add(
                    ProfessorMajor(
                        professor_id=prof.id,
                        major_id=m.id,
                        assigned_by=assigned_by,
                    )
                )
    db.flush()


def run_seed() -> None:
    with SessionLocal() as db:
        users = seed_users(db)
        models_count = seed_model_registry(db)
        admin = users.get("admin@acadion.edu")
        majors = seed_default_majors(db, created_by=admin.id if admin else None)
        seed_default_professor_majors(db, users, majors, assigned_by=admin.id if admin else None)
        db.commit()
        print(
            f"Seeded {len(users)} users, {models_count} model registry entries, and {len(majors)} majors."
        )


if __name__ == "__main__":
    run_seed()
