"""Majors CRUD/archive, professor-major M2M linking, major-validated assignments, history, and workflow overview."""

import csv
import io
from datetime import date, datetime
from typing import Any

from fastapi import APIRouter, Depends, File, Query, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.core.errors import AppError
from app.db.models import (
    Case,
    Cohort,
    Major,
    Notification,
    Prediction,
    ProfessorMajor,
    Student,
    StudentAssignmentHistory,
    User,
)
from app.db.session import get_db
from app.services.audit_service import record_audit_log

router = APIRouter(tags=["Majors & Assignments"])

CLOSED_CASE_STATUSES = {"resolved", "dropped_out"}


class MajorRead(BaseModel):
    id: str
    code: str
    name_en: str
    name_ar: str
    description_en: str | None = None
    description_ar: str | None = None
    uci_course_code: int | None = None
    is_archived: bool
    has_training_data: bool
    student_count: int = 0
    professor_ids: list[str] = Field(default_factory=list)
    created_at: datetime


class MajorCreateRequest(BaseModel):
    code: str = Field(min_length=2, max_length=32)
    name_en: str = Field(min_length=2, max_length=160)
    name_ar: str = Field(min_length=2, max_length=160)
    description_en: str | None = Field(default=None, max_length=1000)
    description_ar: str | None = Field(default=None, max_length=1000)
    uci_course_code: int | None = None


class MajorUpdateRequest(BaseModel):
    code: str | None = Field(default=None, min_length=2, max_length=32)
    name_en: str | None = Field(default=None, min_length=2, max_length=160)
    name_ar: str | None = Field(default=None, min_length=2, max_length=160)
    description_en: str | None = Field(default=None, max_length=1000)
    description_ar: str | None = Field(default=None, max_length=1000)
    is_archived: bool | None = None


class ProfessorMajorsUpdateRequest(BaseModel):
    major_ids: list[str]


class MajorProfessorsUpdateRequest(BaseModel):
    professor_ids: list[str]


class AssignmentRequest(BaseModel):
    student_ids: list[str] = Field(min_length=1)
    advisor_id: str
    reason: str | None = Field(default=None, max_length=255)


class AssignmentHistoryItem(BaseModel):
    id: str
    student_id: str
    external_student_id: str
    from_advisor_id: str | None = None
    from_advisor_name: str | None = None
    to_advisor_id: str | None = None
    to_advisor_name: str | None = None
    changed_by: str | None = None
    changed_by_name: str | None = None
    reason: str | None = None
    created_at: datetime


def _serialize_major(db: Session, major: Major) -> MajorRead:
    student_count = int(
        db.scalar(
            select(func.count(Student.id)).where(
                Student.major_id == major.id, Student.deleted_at.is_(None)
            )
        )
        or 0
    )
    prof_ids = list(
        db.scalars(
            select(ProfessorMajor.professor_id).where(ProfessorMajor.major_id == major.id)
        ).all()
    )
    return MajorRead(
        id=major.id,
        code=major.code,
        name_en=major.name_en,
        name_ar=major.name_ar,
        description_en=major.description_en,
        description_ar=major.description_ar,
        uci_course_code=major.uci_course_code,
        is_archived=major.is_archived,
        has_training_data=major.uci_course_code is not None,
        student_count=student_count,
        professor_ids=prof_ids,
        created_at=major.created_at,
    )


def _assert_professor_linked_to_major(db: Session, professor_id: str, student: Student) -> None:
    if student.major_id is None:
        return
    link = db.get(ProfessorMajor, (professor_id, student.major_id))
    if link is None:
        major = db.get(Major, student.major_id)
        major_label = major.name_en if major else student.major_id
        raise AppError(
            code="PROFESSOR_MAJOR_MISMATCH",
            message=f"Selected professor is not linked to student {student.external_student_id}'s major ({major_label}).",
            status_code=400,
            details={"student_id": student.id, "major_id": student.major_id},
        )


def _apply_student_assignment(
    db: Session,
    *,
    student: Student,
    target_advisor: User,
    actor: User,
    reason: str | None = None,
) -> tuple[str | None, bool]:
    old_advisor_id = student.advisor_id
    if old_advisor_id == target_advisor.id:
        return old_advisor_id, False

    student.advisor_id = target_advisor.id
    db.add(
        StudentAssignmentHistory(
            student_id=student.id,
            from_advisor_id=old_advisor_id,
            to_advisor_id=target_advisor.id,
            changed_by=actor.id,
            reason=reason,
        )
    )
    # Keep active case assignee aligned if one exists
    active_case = db.scalar(
        select(Case).where(
            Case.student_id == student.id,
            Case.status.notin_(CLOSED_CASE_STATUSES),
        )
    )
    if active_case is not None:
        active_case.assignee_id = target_advisor.id

    # In-app notifications
    db.add(
        Notification(
            user_id=target_advisor.id,
            title="Student Assigned",
            body=f"Student {student.external_student_id} has been assigned to your advising list.",
            kind="assignment",
            link=f"/students/{student.id}",
        )
    )
    if old_advisor_id is not None:
        db.add(
            Notification(
                user_id=old_advisor_id,
                title="Student Reassigned",
                body=f"Student {student.external_student_id} has been reassigned to another professor.",
                kind="assignment",
                link="/overview",
            )
        )

    record_audit_log(
        db,
        actor_id=actor.id,
        action="student.reassign" if old_advisor_id else "student.assign",
        entity_type="student",
        entity_id=student.id,
        metadata={
            "from_advisor_id": old_advisor_id,
            "to_advisor_id": target_advisor.id,
            "reason": reason,
        },
    )
    return old_advisor_id, True


@router.get("/majors", response_model=list[MajorRead])
def list_majors(
    include_archived: bool = Query(default=False),
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[MajorRead]:
    stmt = select(Major)
    if not include_archived:
        stmt = stmt.where(Major.is_archived.is_(False))
    majors = list(db.scalars(stmt.order_by(Major.name_en.asc())).all())
    return [_serialize_major(db, m) for m in majors]


@router.post("/majors", response_model=MajorRead, status_code=201)
def create_major(
    payload: MajorCreateRequest,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> MajorRead:
    major = Major(
        code=payload.code.strip().upper(),
        name_en=payload.name_en.strip(),
        name_ar=payload.name_ar.strip(),
        description_en=payload.description_en.strip() if payload.description_en else None,
        description_ar=payload.description_ar.strip() if payload.description_ar else None,
        uci_course_code=payload.uci_course_code,
        is_archived=False,
        created_by=admin.id,
    )
    db.add(major)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(
            code="MAJOR_CONFLICT",
            message="A major with this code or UCI course code already exists.",
            status_code=409,
        ) from exc

    record_audit_log(
        db,
        actor_id=admin.id,
        action="major.create",
        entity_type="major",
        entity_id=major.id,
        metadata={"code": major.code, "has_training_data": major.uci_course_code is not None},
    )
    db.commit()
    db.refresh(major)
    return _serialize_major(db, major)


@router.patch("/majors/{major_id}", response_model=MajorRead)
def update_major(
    major_id: str,
    payload: MajorUpdateRequest,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> MajorRead:
    major = db.get(Major, major_id)
    if major is None:
        raise AppError(code="MAJOR_NOT_FOUND", message="Major not found.", status_code=404)

    changes = payload.model_dump(exclude_unset=True)
    if "code" in changes and changes["code"] is not None:
        major.code = changes["code"].strip().upper()
    if "name_en" in changes and changes["name_en"] is not None:
        major.name_en = changes["name_en"].strip()
    if "name_ar" in changes and changes["name_ar"] is not None:
        major.name_ar = changes["name_ar"].strip()
    if "description_en" in changes:
        major.description_en = changes["description_en"].strip() if changes["description_en"] else None
    if "description_ar" in changes:
        major.description_ar = changes["description_ar"].strip() if changes["description_ar"] else None
    if "is_archived" in changes and changes["is_archived"] is not None:
        major.is_archived = changes["is_archived"]

    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(
            code="MAJOR_CONFLICT",
            message="A major with this code already exists.",
            status_code=409,
        ) from exc

    record_audit_log(
        db,
        actor_id=admin.id,
        action="major.update",
        entity_type="major",
        entity_id=major.id,
        metadata={"fields": sorted(changes.keys())},
    )
    db.commit()
    db.refresh(major)
    return _serialize_major(db, major)


@router.delete("/majors/{major_id}")
def delete_or_archive_major(
    major_id: str,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    major = db.get(Major, major_id)
    if major is None:
        raise AppError(code="MAJOR_NOT_FOUND", message="Major not found.", status_code=404)

    student_count = int(
        db.scalar(
            select(func.count(Student.id)).where(
                Student.major_id == major.id, Student.deleted_at.is_(None)
            )
        )
        or 0
    )
    if student_count > 0:
        raise AppError(
            code="MAJOR_HAS_STUDENTS",
            message=f"Cannot delete major with {student_count} enrolled student(s). Archive it instead.",
            status_code=409,
            details={"student_count": student_count},
        )

    record_audit_log(
        db,
        actor_id=admin.id,
        action="major.delete",
        entity_type="major",
        entity_id=major.id,
        metadata={"code": major.code},
    )
    db.delete(major)
    db.commit()
    return {"deleted": True, "major_id": major_id}


@router.put("/majors/{major_id}/professors", response_model=MajorRead)
def set_major_professors(
    major_id: str,
    payload: MajorProfessorsUpdateRequest,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> MajorRead:
    major = db.get(Major, major_id)
    if major is None:
        raise AppError(code="MAJOR_NOT_FOUND", message="Major not found.", status_code=404)

    target_ids = list(dict.fromkeys(payload.professor_ids))
    for pid in target_ids:
        prof = db.get(User, pid)
        if prof is None or prof.role != "advisor":
            raise AppError(
                code="INVALID_PROFESSOR",
                message=f"User {pid} is not a valid professor (advisor).",
                status_code=400,
            )

    existing = list(
        db.scalars(select(ProfessorMajor).where(ProfessorMajor.major_id == major.id)).all()
    )
    for row in existing:
        db.delete(row)
    db.flush()

    for pid in target_ids:
        db.add(ProfessorMajor(professor_id=pid, major_id=major.id, assigned_by=admin.id))

    record_audit_log(
        db,
        actor_id=admin.id,
        action="major.professors.update",
        entity_type="major",
        entity_id=major.id,
        metadata={"professor_ids": target_ids},
    )
    db.commit()
    return _serialize_major(db, major)


@router.put("/admin/professors/{professor_id}/majors")
def set_professor_majors(
    professor_id: str,
    payload: ProfessorMajorsUpdateRequest,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    prof = db.get(User, professor_id)
    if prof is None or prof.role != "advisor":
        raise AppError(code="INVALID_PROFESSOR", message="Professor not found.", status_code=404)

    target_ids = list(dict.fromkeys(payload.major_ids))
    for mid in target_ids:
        if db.get(Major, mid) is None:
            raise AppError(code="MAJOR_NOT_FOUND", message=f"Major {mid} not found.", status_code=404)

    existing = list(
        db.scalars(select(ProfessorMajor).where(ProfessorMajor.professor_id == prof.id)).all()
    )
    for row in existing:
        db.delete(row)
    db.flush()

    for mid in target_ids:
        db.add(ProfessorMajor(professor_id=prof.id, major_id=mid, assigned_by=admin.id))

    record_audit_log(
        db,
        actor_id=admin.id,
        action="professor.majors.update",
        entity_type="user",
        entity_id=prof.id,
        metadata={"major_ids": target_ids},
    )
    db.commit()
    return {"professor_id": prof.id, "major_ids": target_ids}


@router.post("/admin/assignments")
def assign_students_major_checked(
    payload: AssignmentRequest,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    advisor = db.get(User, payload.advisor_id)
    if advisor is None or not advisor.is_active or advisor.role != "advisor":
        raise AppError(
            code="INVALID_PROFESSOR",
            message="Target user must be an active professor (advisor).",
            status_code=400,
        )

    students: list[Student] = []
    for sid in dict.fromkeys(payload.student_ids):
        st = db.get(Student, sid)
        if st is None or st.deleted_at is not None:
            raise AppError(code="STUDENT_NOT_FOUND", message=f"Student {sid} not found.", status_code=404)
        _assert_professor_linked_to_major(db, advisor.id, st)
        students.append(st)

    updated = 0
    for st in students:
        _, changed = _apply_student_assignment(
            db,
            student=st,
            target_advisor=advisor,
            actor=admin,
            reason=payload.reason,
        )
        if changed:
            updated += 1

    db.commit()
    return {
        "assigned_count": updated,
        "total_requested": len(students),
        "advisor_id": advisor.id,
    }


@router.post("/admin/assignments/csv")
async def assign_students_csv(
    file: UploadFile = File(...),
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    raw = await file.read()
    try:
        text_data = raw.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise AppError(code="INVALID_ENCODING", message="CSV must be UTF-8 encoded.", status_code=400) from exc

    reader = csv.DictReader(io.StringIO(text_data))
    if not reader.fieldnames:
        raise AppError(code="INVALID_CSV", message="CSV file is empty or missing headers.", status_code=400)

    applied = 0
    errors: list[dict[str, Any]] = []
    for row_num, row in enumerate(reader, start=2):
        ext_id = (row.get("external_student_id") or "").strip()
        student_id = (row.get("student_id") or "").strip()
        prof_email = (row.get("professor_email") or "").strip().lower()
        prof_id = (row.get("professor_id") or "").strip()
        reason = (row.get("reason") or "CSV bulk assignment").strip()[:255]

        student = (
            db.get(Student, student_id)
            if student_id
            else db.scalar(
                select(Student).where(
                    Student.external_student_id == ext_id, Student.deleted_at.is_(None)
                )
            )
        )
        if student is None or student.deleted_at is not None:
            errors.append({"row": row_num, "error": f"Student not found ({student_id or ext_id})."})
            continue

        advisor = (
            db.get(User, prof_id)
            if prof_id
            else db.scalar(select(User).where(func.lower(User.email) == prof_email))
        )
        if advisor is None or not advisor.is_active or advisor.role != "advisor":
            errors.append({"row": row_num, "error": f"Active professor not found ({prof_id or prof_email})."})
            continue

        if student.major_id and db.get(ProfessorMajor, (advisor.id, student.major_id)) is None:
            errors.append(
                {
                    "row": row_num,
                    "error": f"Professor {advisor.email} is not linked to student {student.external_student_id}'s major.",
                }
            )
            continue

        _, changed = _apply_student_assignment(
            db,
            student=student,
            target_advisor=advisor,
            actor=admin,
            reason=reason,
        )
        if changed:
            applied += 1

    db.commit()
    return {"applied": applied, "error_count": len(errors), "errors": errors}


@router.get("/admin/assignments/history", response_model=list[AssignmentHistoryItem])
def list_assignment_history(
    student_id: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    _admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> list[AssignmentHistoryItem]:
    stmt = select(StudentAssignmentHistory)
    if student_id:
        stmt = stmt.where(StudentAssignmentHistory.student_id == student_id)
    rows = list(
        db.scalars(stmt.order_by(StudentAssignmentHistory.created_at.desc()).limit(limit)).all()
    )
    user_cache: dict[str, str] = {}
    st_cache: dict[str, str] = {}

    def _uname(uid: str | None) -> str | None:
        if not uid:
            return None
        if uid not in user_cache:
            u = db.get(User, uid)
            user_cache[uid] = u.name if u else uid
        return user_cache[uid]

    def _sext(sid: str) -> str:
        if sid not in st_cache:
            s = db.get(Student, sid)
            st_cache[sid] = s.external_student_id if s else sid
        return st_cache[sid]

    return [
        AssignmentHistoryItem(
            id=r.id,
            student_id=r.student_id,
            external_student_id=_sext(r.student_id),
            from_advisor_id=r.from_advisor_id,
            from_advisor_name=_uname(r.from_advisor_id),
            to_advisor_id=r.to_advisor_id,
            to_advisor_name=_uname(r.to_advisor_id),
            changed_by=r.changed_by,
            changed_by_name=_uname(r.changed_by),
            reason=r.reason,
            created_at=r.created_at,
        )
        for r in rows
    ]


@router.get("/admin/workflow-overview")
def admin_workflow_overview(
    is_demo: bool | None = Query(default=None),
    _admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Connected workflow summary: students per major & professor, unassigned, open cases, overdue follow-ups."""
    st_stmt = (
        select(Student, Prediction)
        .join(Cohort, Student.cohort_id == Cohort.id)
        .outerjoin(Prediction, Student.latest_prediction_id == Prediction.id)
        .where(Student.deleted_at.is_(None), Cohort.deleted_at.is_(None))
    )
    if is_demo is not None:
        st_stmt = st_stmt.where(Cohort.is_demo == is_demo)
    st_rows = db.execute(st_stmt).all()

    majors = list(db.scalars(select(Major).order_by(Major.name_en.asc())).all())
    major_map = {m.id: m for m in majors}
    professors = list(
        db.scalars(
            select(User)
            .where(User.role == "advisor", User.is_active.is_(True))
            .order_by(User.name.asc())
        ).all()
    )
    prof_major_links = db.execute(select(ProfessorMajor.professor_id, ProfessorMajor.major_id)).all()
    prof_majors_map: dict[str, list[str]] = {}
    major_prof_count: dict[str, int] = {}
    for pid, mid in prof_major_links:
        prof_majors_map.setdefault(pid, []).append(mid)
        major_prof_count[mid] = major_prof_count.get(mid, 0) + 1

    today = date.today()
    open_cases = list(
        db.scalars(select(Case).where(Case.status.notin_(CLOSED_CASE_STATUSES))).all()
    )
    student_ids_in_scope = {s.id for s, _ in st_rows}
    scoped_cases = [c for c in open_cases if c.student_id in student_ids_in_scope]
    overdue_cases = [c for c in scoped_cases if c.due_date is not None and c.due_date < today]

    major_stats: dict[str, dict[str, Any]] = {
        m.id: {
            "major_id": m.id,
            "code": m.code,
            "name_en": m.name_en,
            "name_ar": m.name_ar,
            "has_training_data": m.uci_course_code is not None,
            "is_archived": m.is_archived,
            "total_students": 0,
            "unassigned_students": 0,
            "high_risk_students": 0,
            "professors_count": major_prof_count.get(m.id, 0),
        }
        for m in majors
    }
    prof_stats: dict[str, dict[str, Any]] = {
        p.id: {
            "professor_id": p.id,
            "name": p.name,
            "email": p.email,
            "major_ids": prof_majors_map.get(p.id, []),
            "majors": [
                {
                    "id": mid,
                    "code": major_map[mid].code,
                    "name_en": major_map[mid].name_en,
                    "name_ar": major_map[mid].name_ar,
                }
                for mid in prof_majors_map.get(p.id, [])
                if mid in major_map
            ],
            "assigned_students": 0,
            "high_risk_students": 0,
            "open_cases": 0,
            "overdue_followups": 0,
        }
        for p in professors
    }

    unassigned_total = 0
    for st, pred in st_rows:
        is_high = pred is not None and pred.risk_level == "high"
        if st.major_id and st.major_id in major_stats:
            ms = major_stats[st.major_id]
            ms["total_students"] += 1
            if st.advisor_id is None:
                ms["unassigned_students"] += 1
            if is_high:
                ms["high_risk_students"] += 1
        if st.advisor_id is None:
            unassigned_total += 1
        elif st.advisor_id in prof_stats:
            ps = prof_stats[st.advisor_id]
            ps["assigned_students"] += 1
            if is_high:
                ps["high_risk_students"] += 1

    for c in scoped_cases:
        if c.assignee_id and c.assignee_id in prof_stats:
            prof_stats[c.assignee_id]["open_cases"] += 1
            if c.due_date is not None and c.due_date < today:
                prof_stats[c.assignee_id]["overdue_followups"] += 1

    return {
        "summary": {
            "total_students": len(st_rows),
            "unassigned_students": unassigned_total,
            "open_cases": len(scoped_cases),
            "overdue_followups": len(overdue_cases),
            "total_majors": len([m for m in majors if not m.is_archived]),
            "total_professors": len(professors),
        },
        "students_per_major": [
            v for v in major_stats.values() if v["total_students"] > 0 or not v["is_archived"]
        ],
        "students_per_professor": list(prof_stats.values()),
    }
