"""Connected Professor & Student Workspace extensions:
- Professor availability slots & student booking
- Major resources
- Professor announcements to assigned students
- Student goals & progress
- Task file submissions (validated, private storage)
- 'I need help' requests (academic / financial / personal)
- Professor Student Workspace aggregate endpoint
"""

from datetime import date, datetime, timezone
from pathlib import Path
import re
from typing import Any, Literal
import uuid

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.api.deps import assert_staff_can_access_student, get_current_user, require_roles
from app.core.errors import AppError
from app.db.base import utcnow
from app.db.models import (
    AcademicCheckin,
    AdvisorAvailabilitySlot,
    AIGeneration,
    Announcement,
    Case,
    CaseNote,
    HelpRequest,
    Major,
    MajorResource,
    Meeting,
    Message,
    Notification,
    Prediction,
    ProfessorMajor,
    Student,
    StudentGoal,
    StudentTask,
    TaskSubmission,
    User,
    WellbeingCheckin,
)
from app.db.session import get_db
from app.services.audit_service import record_audit_log

router = APIRouter(prefix="/portal", tags=["Workspace Extensions"])

UPLOAD_ROOT = Path(__file__).resolve().parents[3] / "data" / "uploads" / "submissions"
ALLOWED_SUBMISSION_EXTS = {".pdf", ".doc", ".docx", ".png", ".jpg", ".jpeg", ".txt", ".zip"}
MAX_SUBMISSION_BYTES = 5 * 1024 * 1024  # 5 MB


def _safe_filename(name: str) -> str:
    base = Path(name).name
    return re.sub(r"[^A-Za-z0-9._-]+", "_", base)[:180] or "file"


def _require_student(db: Session, user: User) -> Student:
    if user.role != "viewer" or not user.student_id:
        raise AppError(
            code="STUDENT_LINK_REQUIRED",
            message="This action requires a linked student account.",
            status_code=403,
        )
    st = db.get(Student, user.student_id)
    if st is None or st.deleted_at is not None:
        raise AppError(code="STUDENT_NOT_FOUND", message="Student record not found.", status_code=404)
    return st


# ---------------------------------------------------------------------------
# Availability Slots & Booking
# ---------------------------------------------------------------------------


class SlotCreateRequest(BaseModel):
    starts_at: datetime
    ends_at: datetime
    location: str | None = Field(default="Advising Office / Online", max_length=160)


class SlotBookRequest(BaseModel):
    topic: str = Field(default="Advising check-in", min_length=1, max_length=200)
    notes: str | None = Field(default=None, max_length=1000)


@router.get("/slots")
def list_availability_slots(
    advisor_id: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    now_dt = utcnow()
    if current_user.role == "viewer":
        student = _require_student(db, current_user)
        if not student.advisor_id:
            return []
        stmt = select(AdvisorAvailabilitySlot).where(
            AdvisorAvailabilitySlot.advisor_id == student.advisor_id,
            AdvisorAvailabilitySlot.is_booked.is_(False),
            AdvisorAvailabilitySlot.starts_at >= now_dt,
        )
    elif current_user.role == "advisor":
        stmt = select(AdvisorAvailabilitySlot).where(
            AdvisorAvailabilitySlot.advisor_id == current_user.id
        )
    else:
        stmt = select(AdvisorAvailabilitySlot)
        if advisor_id:
            stmt = stmt.where(AdvisorAvailabilitySlot.advisor_id == advisor_id)

    rows = list(db.scalars(stmt.order_by(AdvisorAvailabilitySlot.starts_at.asc()).limit(100)).all())
    return [
        {
            "id": s.id,
            "advisor_id": s.advisor_id,
            "starts_at": s.starts_at.isoformat(),
            "ends_at": s.ends_at.isoformat(),
            "location": s.location,
            "is_booked": s.is_booked,
            "booked_meeting_id": s.booked_meeting_id,
        }
        for s in rows
    ]


@router.post("/slots", status_code=201)
def create_availability_slot(
    payload: SlotCreateRequest,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    starts = payload.starts_at if payload.starts_at.tzinfo else payload.starts_at.replace(tzinfo=timezone.utc)
    ends = payload.ends_at if payload.ends_at.tzinfo else payload.ends_at.replace(tzinfo=timezone.utc)
    if ends <= starts:
        raise AppError(code="INVALID_SLOT", message="End time must be after start time.", status_code=400)
    slot = AdvisorAvailabilitySlot(
        advisor_id=current_user.id,
        starts_at=starts,
        ends_at=ends,
        location=(payload.location or "").strip() or None,
        is_booked=False,
    )
    db.add(slot)
    db.commit()
    db.refresh(slot)
    return {
        "id": slot.id,
        "advisor_id": slot.advisor_id,
        "starts_at": slot.starts_at.isoformat(),
        "ends_at": slot.ends_at.isoformat(),
        "location": slot.location,
        "is_booked": slot.is_booked,
    }


@router.delete("/slots/{slot_id}")
def delete_availability_slot(
    slot_id: str,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    slot = db.get(AdvisorAvailabilitySlot, slot_id)
    if slot is None:
        raise AppError(code="SLOT_NOT_FOUND", message="Slot not found.", status_code=404)
    if current_user.role == "advisor" and slot.advisor_id != current_user.id:
        raise AppError(code="FORBIDDEN", message="You can only remove your own slots.", status_code=403)
    if slot.is_booked:
        raise AppError(code="SLOT_BOOKED", message="Cannot delete a booked slot.", status_code=409)
    db.delete(slot)
    db.commit()
    return {"deleted": True, "id": slot_id}


@router.post("/slots/{slot_id}/book", status_code=201)
def book_availability_slot(
    slot_id: str,
    payload: SlotBookRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    student = _require_student(db, current_user)
    slot = db.get(AdvisorAvailabilitySlot, slot_id)
    if slot is None:
        raise AppError(code="SLOT_NOT_FOUND", message="Slot not found.", status_code=404)
    if student.advisor_id != slot.advisor_id:
        raise AppError(
            code="FORBIDDEN",
            message="You can only book slots offered by your assigned professor.",
            status_code=403,
        )
    if slot.is_booked:
        raise AppError(code="SLOT_BOOKED", message="This time slot has already been booked.", status_code=409)

    duration = max(15, int((slot.ends_at - slot.starts_at).total_seconds() // 60))
    meeting = Meeting(
        student_id=student.id,
        advisor_id=slot.advisor_id,
        scheduled_for=slot.starts_at,
        duration_minutes=duration,
        topic=payload.topic.strip(),
        status="confirmed",
        notes=payload.notes,
        created_by=current_user.id,
    )
    db.add(meeting)
    db.flush()

    slot.is_booked = True
    slot.booked_meeting_id = meeting.id
    db.add(
        Notification(
            user_id=slot.advisor_id,
            title=f"Appointment booked by {student.external_student_id}",
            body=f"{payload.topic.strip()} at {slot.starts_at.strftime('%Y-%m-%d %H:%M')}.",
            kind="meeting",
            link=f"/students/{student.id}",
        )
    )
    record_audit_log(
        db,
        actor_id=current_user.id,
        action="meeting.book_slot",
        entity_type="meeting",
        entity_id=meeting.id,
        metadata={"slot_id": slot.id, "advisor_id": slot.advisor_id},
    )
    db.commit()
    return {
        "meeting_id": meeting.id,
        "slot_id": slot.id,
        "scheduled_for": meeting.scheduled_for.isoformat(),
        "status": meeting.status,
    }


# ---------------------------------------------------------------------------
# Major Resources
# ---------------------------------------------------------------------------


class ResourceCreateRequest(BaseModel):
    major_id: str | None = None
    title_en: str = Field(min_length=2, max_length=180)
    title_ar: str = Field(min_length=2, max_length=180)
    description_en: str | None = Field(default=None, max_length=1000)
    description_ar: str | None = Field(default=None, max_length=1000)
    url: str | None = Field(default=None, max_length=500)
    resource_type: Literal["guide", "link", "file", "support"] = "guide"


@router.get("/resources")
def list_major_resources(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    if current_user.role == "viewer":
        student = _require_student(db, current_user)
        cond = (
            or_(MajorResource.major_id.is_(None), MajorResource.major_id == student.major_id)
            if student.major_id
            else MajorResource.major_id.is_(None)
        )
        rows = list(db.scalars(select(MajorResource).where(cond).order_by(MajorResource.created_at.desc())).all())
    elif current_user.role == "advisor":
        my_majors = list(
            db.scalars(
                select(ProfessorMajor.major_id).where(ProfessorMajor.professor_id == current_user.id)
            ).all()
        )
        cond = (
            or_(MajorResource.major_id.is_(None), MajorResource.major_id.in_(my_majors))
            if my_majors
            else MajorResource.major_id.is_(None)
        )
        rows = list(db.scalars(select(MajorResource).where(cond).order_by(MajorResource.created_at.desc())).all())
    else:
        rows = list(db.scalars(select(MajorResource).order_by(MajorResource.created_at.desc())).all())

    return [
        {
            "id": r.id,
            "major_id": r.major_id,
            "title_en": r.title_en,
            "title_ar": r.title_ar,
            "description_en": r.description_en,
            "description_ar": r.description_ar,
            "url": r.url,
            "resource_type": r.resource_type,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


@router.post("/resources", status_code=201)
def create_major_resource(
    payload: ResourceCreateRequest,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    if current_user.role == "advisor" and payload.major_id:
        link = db.get(ProfessorMajor, (current_user.id, payload.major_id))
        if link is None:
            raise AppError(
                code="FORBIDDEN",
                message="You can only add resources to majors you advise.",
                status_code=403,
            )
    if payload.major_id and db.get(Major, payload.major_id) is None:
        raise AppError(code="MAJOR_NOT_FOUND", message="Major not found.", status_code=404)

    res = MajorResource(
        major_id=payload.major_id,
        title_en=payload.title_en.strip(),
        title_ar=payload.title_ar.strip(),
        description_en=payload.description_en,
        description_ar=payload.description_ar,
        url=payload.url,
        resource_type=payload.resource_type,
        created_by=current_user.id,
    )
    db.add(res)
    db.commit()
    db.refresh(res)
    return {
        "id": res.id,
        "major_id": res.major_id,
        "title_en": res.title_en,
        "title_ar": res.title_ar,
        "resource_type": res.resource_type,
    }


@router.delete("/resources/{resource_id}")
def delete_major_resource(
    resource_id: str,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    res = db.get(MajorResource, resource_id)
    if res is None:
        raise AppError(code="NOT_FOUND", message="Resource not found.", status_code=404)
    if current_user.role == "advisor" and res.created_by != current_user.id:
        raise AppError(code="FORBIDDEN", message="You can only delete resources you created.", status_code=403)
    db.delete(res)
    db.commit()
    return {"deleted": True, "id": resource_id}


# ---------------------------------------------------------------------------
# Professor Announcements
# ---------------------------------------------------------------------------


class AnnouncementCreateRequest(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    body: str = Field(min_length=5, max_length=4000)
    major_id: str | None = None


@router.get("/announcements")
def list_announcements(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    if current_user.role == "viewer":
        student = _require_student(db, current_user)
        if not student.advisor_id:
            return []
        cond = Announcement.author_id == student.advisor_id
        rows = list(
            db.scalars(select(Announcement).where(cond).order_by(Announcement.created_at.desc()).limit(30)).all()
        )
    elif current_user.role == "advisor":
        rows = list(
            db.scalars(
                select(Announcement)
                .where(Announcement.author_id == current_user.id)
                .order_by(Announcement.created_at.desc())
                .limit(50)
            ).all()
        )
    else:
        rows = list(db.scalars(select(Announcement).order_by(Announcement.created_at.desc()).limit(50)).all())

    return [
        {
            "id": a.id,
            "author_id": a.author_id,
            "major_id": a.major_id,
            "title": a.title,
            "body": a.body,
            "created_at": a.created_at.isoformat(),
        }
        for a in rows
    ]


@router.post("/announcements", status_code=201)
def create_announcement(
    payload: AnnouncementCreateRequest,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    ann = Announcement(
        author_id=current_user.id,
        major_id=payload.major_id,
        title=payload.title.strip(),
        body=payload.body.strip(),
    )
    db.add(ann)
    db.flush()

    # Notify all currently assigned student user accounts
    st_stmt = select(Student.id).where(Student.deleted_at.is_(None))
    if current_user.role == "advisor":
        st_stmt = st_stmt.where(Student.advisor_id == current_user.id)
    if payload.major_id:
        st_stmt = st_stmt.where(Student.major_id == payload.major_id)
    target_student_ids = list(db.scalars(st_stmt).all())
    notified = 0
    if target_student_ids:
        linked_users = list(
            db.scalars(
                select(User).where(User.student_id.in_(target_student_ids), User.is_active.is_(True))
            ).all()
        )
        for u in linked_users:
            db.add(
                Notification(
                    user_id=u.id,
                    title=f"Announcement: {ann.title}",
                    body=ann.body[:240],
                    kind="announcement",
                    link="/student-portal",
                )
            )
            notified += 1

    record_audit_log(
        db,
        actor_id=current_user.id,
        action="announcement.create",
        entity_type="announcement",
        entity_id=ann.id,
        metadata={"notified_students": notified},
    )
    db.commit()
    db.refresh(ann)
    return {
        "id": ann.id,
        "title": ann.title,
        "body": ann.body,
        "notified_students": notified,
        "created_at": ann.created_at.isoformat(),
    }


# ---------------------------------------------------------------------------
# Student Goals
# ---------------------------------------------------------------------------


class GoalCreateRequest(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    target_date: date | None = None
    progress: int = Field(default=0, ge=0, le=100)


class GoalUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=200)
    target_date: date | None = None
    progress: int | None = Field(default=None, ge=0, le=100)
    status: Literal["active", "completed"] | None = None


@router.get("/goals")
def list_goals(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    student = _require_student(db, current_user)
    rows = list(
        db.scalars(
            select(StudentGoal)
            .where(StudentGoal.student_id == student.id)
            .order_by(StudentGoal.created_at.desc())
        ).all()
    )
    return [
        {
            "id": g.id,
            "title": g.title,
            "target_date": g.target_date.isoformat() if g.target_date else None,
            "progress": g.progress,
            "status": g.status,
        }
        for g in rows
    ]


@router.post("/goals", status_code=201)
def create_goal(
    payload: GoalCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    student = _require_student(db, current_user)
    status = "completed" if payload.progress >= 100 else "active"
    goal = StudentGoal(
        student_id=student.id,
        title=payload.title.strip(),
        target_date=payload.target_date,
        progress=payload.progress,
        status=status,
    )
    db.add(goal)
    db.commit()
    db.refresh(goal)
    return {
        "id": goal.id,
        "title": goal.title,
        "target_date": goal.target_date.isoformat() if goal.target_date else None,
        "progress": goal.progress,
        "status": goal.status,
    }


@router.patch("/goals/{goal_id}")
def update_goal(
    goal_id: str,
    payload: GoalUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    student = _require_student(db, current_user)
    goal = db.get(StudentGoal, goal_id)
    if goal is None or goal.student_id != student.id:
        raise AppError(code="GOAL_NOT_FOUND", message="Goal not found.", status_code=404)
    if payload.title is not None:
        goal.title = payload.title.strip()
    if payload.target_date is not None:
        goal.target_date = payload.target_date
    if payload.progress is not None:
        goal.progress = payload.progress
        goal.status = "completed" if payload.progress >= 100 else "active"
    if payload.status is not None:
        goal.status = payload.status
        if payload.status == "completed":
            goal.progress = 100
    db.commit()
    db.refresh(goal)
    return {
        "id": goal.id,
        "title": goal.title,
        "target_date": goal.target_date.isoformat() if goal.target_date else None,
        "progress": goal.progress,
        "status": goal.status,
    }


@router.delete("/goals/{goal_id}")
def delete_goal(
    goal_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    student = _require_student(db, current_user)
    goal = db.get(StudentGoal, goal_id)
    if goal is None or goal.student_id != student.id:
        raise AppError(code="GOAL_NOT_FOUND", message="Goal not found.", status_code=404)
    db.delete(goal)
    db.commit()
    return {"deleted": True, "id": goal_id}


# ---------------------------------------------------------------------------
# Task File Submissions
# ---------------------------------------------------------------------------


@router.post("/tasks/{task_id}/submit", status_code=201)
async def submit_task_file(
    task_id: str,
    note: str | None = Form(default=None),
    file: UploadFile | None = File(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    student = _require_student(db, current_user)
    task = db.get(StudentTask, task_id)
    if task is None or task.student_id != student.id:
        raise AppError(code="TASK_NOT_FOUND", message="Task not found.", status_code=404)

    orig_name: str | None = None
    stored_path_str: str | None = None
    content_type: str | None = None
    size_bytes: int | None = None

    if file is not None and file.filename:
        ext = Path(file.filename).suffix.lower()
        if ext not in ALLOWED_SUBMISSION_EXTS:
            raise AppError(
                code="INVALID_FILE_TYPE",
                message=f"File type '{ext}' is not allowed.",
                status_code=400,
            )
        content = await file.read()
        if len(content) > MAX_SUBMISSION_BYTES:
            raise AppError(
                code="FILE_TOO_LARGE",
                message="File exceeds the 5 MB limit.",
                status_code=413,
            )
        UPLOAD_ROOT.mkdir(parents=True, exist_ok=True)
        orig_name = _safe_filename(file.filename)
        stored_name = f"{uuid.uuid4().hex}_{orig_name}"
        dest = UPLOAD_ROOT / stored_name
        dest.write_bytes(content)
        stored_path_str = stored_name
        content_type = file.content_type or "application/octet-stream"
        size_bytes = len(content)

    sub = TaskSubmission(
        task_id=task.id,
        student_id=student.id,
        note=(note or "").strip() or None,
        original_filename=orig_name,
        stored_path=stored_path_str,
        content_type=content_type,
        size_bytes=size_bytes,
    )
    db.add(sub)
    if student.advisor_id:
        db.add(
            Notification(
                user_id=student.advisor_id,
                title=f"Task submission from {student.external_student_id}",
                body=f"Submitted work for task: {task.title}",
                kind="task_submission",
                link=f"/students/{student.id}",
            )
        )
    db.commit()
    db.refresh(sub)
    return {
        "id": sub.id,
        "task_id": task.id,
        "original_filename": sub.original_filename,
        "size_bytes": sub.size_bytes,
        "submitted_at": sub.submitted_at.isoformat(),
    }


@router.get("/submissions/{submission_id}/download")
def download_task_submission(
    submission_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FileResponse:
    sub = db.get(TaskSubmission, submission_id)
    if sub is None or not sub.stored_path:
        raise AppError(code="SUBMISSION_NOT_FOUND", message="Submission file not found.", status_code=404)
    student = db.get(Student, sub.student_id)
    if student is None:
        raise AppError(code="NOT_FOUND", message="Student not found.", status_code=404)

    if current_user.role == "viewer":
        if current_user.student_id != student.id:
            raise AppError(code="FORBIDDEN", message="Access denied.", status_code=403)
    else:
        assert_staff_can_access_student(db, current_user, student)

    target = UPLOAD_ROOT / Path(sub.stored_path).name
    if not target.exists():
        raise AppError(code="FILE_MISSING", message="Stored file is missing.", status_code=404)
    return FileResponse(
        path=str(target),
        media_type=sub.content_type or "application/octet-stream",
        filename=sub.original_filename or "submission",
    )


# ---------------------------------------------------------------------------
# 'I Need Help' Requests (Academic / Financial / Personal)
# ---------------------------------------------------------------------------


class HelpRequestCreate(BaseModel):
    category: Literal["academic", "financial", "personal"]
    message: str = Field(min_length=1, max_length=2000)


class HelpRequestUpdate(BaseModel):
    status: Literal["open", "acknowledged", "resolved"]


@router.post("/help-requests", status_code=201)
def create_help_request(
    payload: HelpRequestCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    student = _require_student(db, current_user)
    req = HelpRequest(
        student_id=student.id,
        advisor_id=student.advisor_id,
        category=payload.category,
        message=payload.message.strip(),
        status="open",
    )
    db.add(req)
    db.flush()
    if student.advisor_id:
        db.add(
            Notification(
                user_id=student.advisor_id,
                title=f"Help Request ({payload.category.title()}) — {student.external_student_id}",
                body=payload.message.strip()[:220],
                kind="help_request",
                link=f"/students/{student.id}",
            )
        )
    record_audit_log(
        db,
        actor_id=current_user.id,
        action="help_request.create",
        entity_type="help_request",
        entity_id=req.id,
        metadata={"category": payload.category, "student_id": student.id},
    )
    db.commit()
    db.refresh(req)
    return {
        "id": req.id,
        "category": req.category,
        "message": req.message,
        "status": req.status,
        "created_at": req.created_at.isoformat(),
    }


@router.get("/help-requests")
def list_help_requests(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    if current_user.role == "viewer":
        student = _require_student(db, current_user)
        stmt = select(HelpRequest).where(HelpRequest.student_id == student.id)
    elif current_user.role == "advisor":
        stmt = (
            select(HelpRequest)
            .join(Student, HelpRequest.student_id == Student.id)
            .where(Student.advisor_id == current_user.id)
        )
    else:
        stmt = select(HelpRequest)

    rows = list(db.scalars(stmt.order_by(HelpRequest.created_at.desc()).limit(50)).all())
    st_ids = {r.student_id for r in rows}
    st_map = (
        {s.id: s for s in db.scalars(select(Student).where(Student.id.in_(st_ids))).all()}
        if st_ids
        else {}
    )
    return [
        {
            "id": r.id,
            "student_id": r.student_id,
            "student_external_id": st_map[r.student_id].external_student_id if r.student_id in st_map else "",
            "student_full_name": st_map[r.student_id].full_name if r.student_id in st_map else None,
            "category": r.category,
            "message": r.message,
            "status": r.status,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


@router.get("/wellbeing/shared")
def list_shared_wellbeing(
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    """Return ONLY wellbeing check-ins that students explicitly opted to share with their advisor."""
    stmt = (
        select(WellbeingCheckin, Student)
        .join(Student, WellbeingCheckin.student_id == Student.id)
        .where(
            WellbeingCheckin.shared_with_advisor.is_(True),
            Student.deleted_at.is_(None),
        )
    )
    if current_user.role == "advisor":
        stmt = stmt.where(Student.advisor_id == current_user.id)

    rows = db.execute(stmt.order_by(WellbeingCheckin.created_at.desc()).limit(100)).all()
    return [
        {
            "id": w.id,
            "student_id": st.id,
            "student_external_id": st.external_student_id,
            "student_full_name": st.full_name,
            "mood_score": w.mood_score,
            "stress_level": w.stress_level,
            "note": w.note,
            "created_at": w.created_at.isoformat(),
        }
        for w, st in rows
    ]


@router.patch("/help-requests/{request_id}")
def update_help_request_status(
    request_id: str,
    payload: HelpRequestUpdate,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    req = db.get(HelpRequest, request_id)
    if req is None:
        raise AppError(code="NOT_FOUND", message="Help request not found.", status_code=404)
    student = db.get(Student, req.student_id)
    if student is None:
        raise AppError(code="NOT_FOUND", message="Student not found.", status_code=404)
    assert_staff_can_access_student(db, current_user, student)
    req.status = payload.status
    req.resolved_at = utcnow() if payload.status == "resolved" else None
    db.commit()
    return {"id": req.id, "status": req.status}


# ---------------------------------------------------------------------------
# Professor Student Workspace Aggregate
# ---------------------------------------------------------------------------


@router.get("/students/{student_id}/workspace")
def get_professor_student_workspace(
    student_id: str,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    student = db.get(Student, student_id)
    if student is None or student.deleted_at is not None:
        raise AppError(code="STUDENT_NOT_FOUND", message="Student not found.", status_code=404)
    assert_staff_can_access_student(db, current_user, student)

    major = db.get(Major, student.major_id) if student.major_id else None
    latest_pred = (
        db.get(Prediction, student.latest_prediction_id) if student.latest_prediction_id else None
    )
    active_case = db.scalar(
        select(Case).where(
            Case.student_id == student.id,
            Case.status.notin_(["resolved", "dropped_out"]),
        )
    )
    notes = (
        list(
            db.scalars(
                select(CaseNote)
                .where(CaseNote.case_id == active_case.id)
                .order_by(CaseNote.created_at.desc())
            ).all()
        )
        if active_case
        else []
    )
    tasks = list(
        db.scalars(
            select(StudentTask)
            .where(StudentTask.student_id == student.id)
            .order_by(StudentTask.created_at.desc())
        ).all()
    )
    subs = list(
        db.scalars(
            select(TaskSubmission)
            .where(TaskSubmission.student_id == student.id)
            .order_by(TaskSubmission.submitted_at.desc())
        ).all()
    )
    subs_by_task: dict[str, list[dict[str, Any]]] = {}
    for s in subs:
        subs_by_task.setdefault(s.task_id, []).append(
            {
                "id": s.id,
                "note": s.note,
                "original_filename": s.original_filename,
                "size_bytes": s.size_bytes,
                "submitted_at": s.submitted_at.isoformat(),
            }
        )
    goals = list(
        db.scalars(
            select(StudentGoal)
            .where(StudentGoal.student_id == student.id)
            .order_by(StudentGoal.created_at.desc())
        ).all()
    )
    meetings = list(
        db.scalars(
            select(Meeting)
            .where(Meeting.student_id == student.id)
            .order_by(Meeting.scheduled_for.desc())
        ).all()
    )
    help_reqs = list(
        db.scalars(
            select(HelpRequest)
            .where(HelpRequest.student_id == student.id)
            .order_by(HelpRequest.created_at.desc())
        ).all()
    )
    checkins = list(
        db.scalars(
            select(AcademicCheckin)
            .where(AcademicCheckin.student_id == student.id)
            .order_by(AcademicCheckin.created_at.desc())
        ).all()
    )
    shared_wellbeing = list(
        db.scalars(
            select(WellbeingCheckin)
            .where(
                WellbeingCheckin.student_id == student.id,
                WellbeingCheckin.shared_with_advisor.is_(True),
            )
            .order_by(WellbeingCheckin.created_at.desc())
            .limit(10)
        ).all()
    )
    ai_drafts = list(
        db.scalars(
            select(AIGeneration)
            .where(AIGeneration.student_id == student.id)
            .order_by(AIGeneration.created_at.desc())
            .limit(20)
        ).all()
    )
    linked_user = db.scalar(select(User).where(User.student_id == student.id))
    recent_messages = list(
        db.scalars(
            select(Message)
            .where(Message.student_id == student.id)
            .order_by(Message.created_at.desc())
            .limit(20)
        ).all()
    )

    return {
        "student_id": student.id,
        "external_student_id": student.external_student_id,
        "email": student.email,
        "has_portal_account": linked_user is not None,
        "portal_user_id": linked_user.id if linked_user else None,
        "major": (
            {
                "id": major.id,
                "code": major.code,
                "name_en": major.name_en,
                "name_ar": major.name_ar,
                "has_training_data": major.uci_course_code is not None,
            }
            if major
            else None
        ),
        "limited_reliability": bool(latest_pred.limited_reliability) if latest_pred else False,
        "reliability_reason": latest_pred.reliability_reason if latest_pred else None,
        "active_case": (
            {
                "id": active_case.id,
                "status": active_case.status,
                "due_date": active_case.due_date.isoformat() if active_case.due_date else None,
                "notes": [
                    {
                        "id": n.id,
                        "body": n.body,
                        "created_at": n.created_at.isoformat(),
                    }
                    for n in notes
                ],
            }
            if active_case
            else None
        ),
        "tasks": [
            {
                "id": t.id,
                "title": t.title,
                "description": t.description,
                "category": t.category,
                "due_date": t.due_date.isoformat() if t.due_date else None,
                "completed": t.completed,
                "submissions": subs_by_task.get(t.id, []),
            }
            for t in tasks
        ],
        "goals": [
            {
                "id": g.id,
                "title": g.title,
                "target_date": g.target_date.isoformat() if g.target_date else None,
                "progress": g.progress,
                "status": g.status,
            }
            for g in goals
        ],
        "meetings": [
            {
                "id": m.id,
                "scheduled_for": m.scheduled_for.isoformat(),
                "duration_minutes": m.duration_minutes,
                "topic": m.topic,
                "status": m.status,
            }
            for m in meetings
        ],
        "help_requests": [
            {
                "id": h.id,
                "category": h.category,
                "message": h.message,
                "status": h.status,
                "created_at": h.created_at.isoformat(),
            }
            for h in help_reqs
        ],
        "checkins": [
            {
                "id": c.id,
                "course_label": c.course_label,
                "attendance_rate": c.attendance_rate,
                "midterm_score": c.midterm_score,
                "warning_level": c.warning_level,
                "warning_reasons": c.warning_reasons,
                "created_at": c.created_at.isoformat(),
            }
            for c in checkins
        ],
        "shared_wellbeing": [
            {
                "id": w.id,
                "mood_score": w.mood_score,
                "stress_level": w.stress_level,
                "note": w.note,
                "created_at": w.created_at.isoformat(),
            }
            for w in shared_wellbeing
        ],
        "ai_drafts": [
            {
                "id": d.id,
                "generation_type": d.generation_type,
                "provider": d.provider,
                "model_used": d.model_used,
                "language": d.language,
                "draft_content": d.draft_content,
                "edited_content": d.edited_content,
                "status": d.status,
                "created_at": d.created_at.isoformat(),
            }
            for d in ai_drafts
        ],
        "recent_messages_count": len(recent_messages),
    }
