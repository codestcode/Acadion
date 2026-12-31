"""Student Portal, Professor Workspace, Attendance/Midterms, Meetings, Messages, Wellbeing, and Local Assistant."""

from datetime import date, datetime
import hashlib
from typing import Any, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.api.deps import assert_staff_can_access_student, get_accessible_cohort_ids, get_current_user, require_roles
from app.core.errors import AppError
from app.core.security import hash_password
from app.db.base import utcnow
from app.db.models import (
    AcademicCheckin,
    AdvisorAvailabilitySlot,
    Announcement,
    Case,
    CourseHelpRequest,
    HelpRequest,
    Major,
    MajorResource,
    Meeting,
    Message,
    Notification,
    Prediction,
    Student,
    StudentGoal,
    StudentTask,
    TaskSubmission,
    User,
    WellbeingCheckin,
)
from app.db.session import get_db
from app.services.audit_service import record_audit_log
from app.services.student_feedback import build_student_feedback

router = APIRouter(prefix="/portal", tags=["Student Portal & Professor Workspace"])


# ---------------------------------------------------------------------------
# Helpers & RBAC guards
# ---------------------------------------------------------------------------


def _require_linked_student(db: Session, user: User) -> Student:
    if user.role != "viewer":
        raise AppError(
            code="STUDENT_LINK_REQUIRED",
            message="This endpoint requires a student account linked to a student record.",
            status_code=403,
        )
    if not user.student_id and user.email.lower() == "dean@acadion.edu":
        # Auto-link the built-in demo student account on first use (e.g. fresh Supabase deploy)
        first_st = db.scalar(
            select(Student)
            .where(Student.deleted_at.is_(None))
            .order_by(Student.advisor_id.is_(None), Student.external_student_id.asc())
            .limit(1)
        )
        if first_st is not None:
            user.student_id = first_st.id
            db.commit()
            db.refresh(user)
    if not user.student_id:
        raise AppError(
            code="STUDENT_LINK_REQUIRED",
            message="This endpoint requires a student account linked to a student record.",
            status_code=403,
        )
    student = db.get(Student, user.student_id)
    if student is None or student.deleted_at is not None:
        raise AppError(code="STUDENT_NOT_FOUND", message="Linked student record not found.", status_code=404)
    return student


def _assert_professor_student_access(db: Session, user: User, student: Student) -> None:
    assert_staff_can_access_student(db, user, student)


def _evaluate_checkin_warnings(attendance_rate: float, midterm_score: float) -> tuple[str, list[str]]:
    """Pure rule-based attendance/midterm early warning (strictly separate from ML predictions)."""
    reasons: list[str] = []
    if attendance_rate < 65.0:
        reasons.append(f"Critical attendance ({attendance_rate:.0f}% < 65%)")
    elif attendance_rate < 80.0:
        reasons.append(f"Low attendance ({attendance_rate:.0f}% < 80%)")

    if midterm_score < 8.0:
        reasons.append(f"Critical midterm score ({midterm_score:.1f}/20 < 8)")
    elif midterm_score < 11.0:
        reasons.append(f"Below-target midterm score ({midterm_score:.1f}/20 < 11)")

    if attendance_rate < 65.0 or midterm_score < 8.0 or len(reasons) >= 2:
        return "urgent", reasons
    if reasons:
        return "watch", reasons
    return "none", []


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------


class TaskCreate(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=1000)
    category: str = Field(default="academic", max_length=40)
    due_date: date | None = None


class TaskToggle(BaseModel):
    completed: bool


class MeetingCreate(BaseModel):
    student_id: str | None = None
    scheduled_for: datetime
    duration_minutes: int = Field(default=30, ge=10, le=180)
    topic: str = Field(default="Advising meeting", min_length=1, max_length=200)
    notes: str | None = Field(default=None, max_length=1000)


class MeetingStatusUpdate(BaseModel):
    status: Literal["requested", "confirmed", "completed", "cancelled"]
    notes: str | None = Field(default=None, max_length=1000)


class MessageCreate(BaseModel):
    body: str = Field(min_length=1, max_length=2000)


class CheckinCreate(BaseModel):
    course_label: str = Field(min_length=2, max_length=120)
    attendance_rate: float = Field(ge=0.0, le=100.0)
    midterm_score: float = Field(ge=0.0, le=20.0)


class WellbeingCreate(BaseModel):
    mood_score: int = Field(ge=1, le=5)
    stress_level: int = Field(ge=1, le=5)
    note: str | None = Field(default=None, max_length=1000)
    shared_with_advisor: bool = False


class CourseHelpCreate(BaseModel):
    topic: str = Field(min_length=1, max_length=160)
    details: str = Field(min_length=1, max_length=2000)


class ProfessorSettingsUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    avatar_url: str | None = Field(default=None, max_length=500)
    office_hours: str | None = Field(default=None, max_length=255)
    email_signature: str | None = Field(default=None, max_length=2000)
    message_templates: list[dict[str, str]] | None = None
    notification_prefs: dict[str, bool] | None = None


class CreateStudentAccountRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class AssistantQuery(BaseModel):
    question: str = Field(min_length=2, max_length=500)


# ---------------------------------------------------------------------------
# STUDENT PORTAL (viewer role — OWN DATA ONLY, zero raw risk/model/internal notes)
# ---------------------------------------------------------------------------


@router.get("/me")
def get_student_portal_home(
    lang: Literal["en", "ar"] = Query(default="en"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    student = _require_linked_student(db, current_user)
    advisor = db.get(User, student.advisor_id) if student.advisor_id else None
    feedback = build_student_feedback(student, advisor, lang=lang)
    f = student.features or {}

    tasks = list(
        db.scalars(
            select(StudentTask)
            .where(StudentTask.student_id == student.id)
            .order_by(StudentTask.completed.asc(), StudentTask.created_at.desc())
        ).all()
    )
    meetings = list(
        db.scalars(
            select(Meeting)
            .where(Meeting.student_id == student.id)
            .order_by(Meeting.scheduled_for.asc())
        ).all()
    )
    messages = list(
        db.scalars(
            select(Message)
            .where(Message.student_id == student.id)
            .order_by(Message.created_at.asc())
        ).all()
    )
    checkins = list(
        db.scalars(
            select(AcademicCheckin)
            .where(AcademicCheckin.student_id == student.id)
            .order_by(AcademicCheckin.created_at.desc())
        ).all()
    )
    wellbeing = list(
        db.scalars(
            select(WellbeingCheckin)
            .where(WellbeingCheckin.student_id == student.id)
            .order_by(WellbeingCheckin.created_at.desc())
            .limit(10)
        ).all()
    )

    completed_tasks = sum(1 for t in tasks if t.completed)
    major = db.get(Major, student.major_id) if student.major_id else None
    goals = list(
        db.scalars(
            select(StudentGoal)
            .where(StudentGoal.student_id == student.id)
            .order_by(StudentGoal.created_at.desc())
        ).all()
    )
    submissions = list(
        db.scalars(
            select(TaskSubmission)
            .where(TaskSubmission.student_id == student.id)
            .order_by(TaskSubmission.submitted_at.desc())
        ).all()
    )
    subs_by_task: dict[str, list[dict[str, Any]]] = {}
    for sub in submissions:
        subs_by_task.setdefault(sub.task_id, []).append(
            {
                "id": sub.id,
                "note": sub.note,
                "original_filename": sub.original_filename,
                "size_bytes": sub.size_bytes,
                "submitted_at": sub.submitted_at.isoformat(),
            }
        )
    res_stmt = select(MajorResource).where(
        or_(
            MajorResource.major_id.is_(None),
            MajorResource.major_id == student.major_id if student.major_id else MajorResource.major_id.is_(None),
        )
    ).order_by(MajorResource.created_at.desc())
    resources = list(db.scalars(res_stmt).all())

    announcements = (
        list(
            db.scalars(
                select(Announcement)
                .where(
                    Announcement.author_id == student.advisor_id,
                    or_(
                        Announcement.major_id.is_(None),
                        Announcement.major_id == student.major_id if student.major_id else Announcement.major_id.is_(None),
                    ),
                )
                .order_by(Announcement.created_at.desc())
                .limit(20)
            ).all()
        )
        if student.advisor_id
        else []
    )
    now_dt = utcnow()
    available_slots = (
        list(
            db.scalars(
                select(AdvisorAvailabilitySlot)
                .where(
                    AdvisorAvailabilitySlot.advisor_id == student.advisor_id,
                    AdvisorAvailabilitySlot.is_booked.is_(False),
                    AdvisorAvailabilitySlot.starts_at >= now_dt,
                )
                .order_by(AdvisorAvailabilitySlot.starts_at.asc())
                .limit(20)
            ).all()
        )
        if student.advisor_id
        else []
    )
    help_requests = list(
        db.scalars(
            select(HelpRequest)
            .where(HelpRequest.student_id == student.id)
            .order_by(HelpRequest.created_at.desc())
            .limit(20)
        ).all()
    )

    progress_timeline: list[dict[str, Any]] = []
    for t in tasks:
        if t.completed and t.completed_at:
            progress_timeline.append(
                {
                    "kind": "task_completed",
                    "title": t.title,
                    "timestamp": t.completed_at.isoformat(),
                }
            )
    for g in goals:
        if g.status == "completed":
            progress_timeline.append(
                {
                    "kind": "goal_completed",
                    "title": g.title,
                    "timestamp": g.updated_at.isoformat(),
                }
            )
    for m in meetings:
        progress_timeline.append(
            {
                "kind": f"meeting_{m.status}",
                "title": m.topic,
                "timestamp": m.scheduled_for.isoformat(),
            }
        )
    for c in checkins:
        progress_timeline.append(
            {
                "kind": "checkin",
                "title": f"{c.course_label} ({c.attendance_rate:.0f}% / {c.midterm_score:.1f}/20)",
                "timestamp": c.created_at.isoformat(),
            }
        )
    progress_timeline.sort(key=lambda x: x["timestamp"], reverse=True)

    achievements: list[dict[str, str]] = []
    if student.sem1_pass_rate >= 0.7:
        achievements.append({"id": "sem1_strong", "title": "Strong Semester 1 Completion"})
    if completed_tasks >= 1:
        achievements.append({"id": "first_step", "title": "Action Plan Starter"})
    if len(meetings) >= 1:
        achievements.append({"id": "advisor_connect", "title": "Connected with Advisor"})
    if len(wellbeing) >= 1:
        achievements.append({"id": "self_check", "title": "Wellbeing Self-Check"})
    if any(g.status == "completed" for g in goals):
        achievements.append({"id": "goal_achiever", "title": "Goal Achiever"})

    return {
        "student_id": student.id,
        "external_student_id": student.external_student_id,
        "full_name": student.full_name,
        "course": student.course,
        "major": (
            {
                "id": major.id,
                "code": major.code,
                "name_en": major.name_en,
                "name_ar": major.name_ar,
            }
            if major
            else None
        ),
        "email": student.email,
        "academics": {
            "sem1_enrolled": int(f.get("cu_1st_sem_enrolled", 0)),
            "sem1_approved": int(f.get("cu_1st_sem_approved", 0)),
            "sem1_grade": float(f.get("cu_1st_sem_grade", 0.0)),
            "sem1_pass_rate": student.sem1_pass_rate,
            "sem2_enrolled": int(f.get("cu_2nd_sem_enrolled", 0)),
            "sem2_approved": int(f.get("cu_2nd_sem_approved", 0)),
            "sem2_grade": float(f.get("cu_2nd_sem_grade", 0.0)),
            "sem2_pass_rate": student.sem2_pass_rate,
        },
        "feedback": {
            "headline": feedback.headline,
            "opening_note": feedback.opening_note,
            "going_well": feedback.going_well,
            "needs_attention": feedback.needs_attention,
            "action_plan": [
                {
                    "title": s.title,
                    "detail": s.detail,
                    "timeline": s.timeline,
                    "category": s.category,
                }
                for s in feedback.action_plan
            ],
            "meeting_invitation": feedback.meeting_invitation,
        },
        "advisor": {
            "id": advisor.id if advisor else None,
            "name": feedback.advisor_name,
            "email": feedback.advisor_email,
            "office_hours": feedback.advisor_office_hours,
        },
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
        "resources": [
            {
                "id": r.id,
                "major_id": r.major_id,
                "title_en": r.title_en,
                "title_ar": r.title_ar,
                "description_en": r.description_en,
                "description_ar": r.description_ar,
                "url": r.url,
                "resource_type": r.resource_type,
            }
            for r in resources
        ],
        "announcements": [
            {
                "id": a.id,
                "title": a.title,
                "body": a.body,
                "created_at": a.created_at.isoformat(),
            }
            for a in announcements
        ],
        "available_slots": [
            {
                "id": s.id,
                "starts_at": s.starts_at.isoformat(),
                "ends_at": s.ends_at.isoformat(),
                "location": s.location,
            }
            for s in available_slots
        ],
        "help_requests": [
            {
                "id": h.id,
                "category": h.category,
                "message": h.message,
                "status": h.status,
                "created_at": h.created_at.isoformat(),
            }
            for h in help_requests
        ],
        "progress_timeline": progress_timeline[:30],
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
        "messages": [
            {
                "id": m.id,
                "sender_id": m.sender_id,
                "is_mine": m.sender_id == current_user.id,
                "body": m.body,
                "created_at": m.created_at.isoformat(),
            }
            for m in messages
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
        "wellbeing": [
            {
                "id": w.id,
                "mood_score": w.mood_score,
                "stress_level": w.stress_level,
                "note": w.note,
                "shared_with_advisor": w.shared_with_advisor,
                "created_at": w.created_at.isoformat(),
            }
            for w in wellbeing
        ],
        "achievements": achievements,
    }


@router.patch("/tasks/{task_id}")
def toggle_student_task(
    task_id: str,
    payload: TaskToggle,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    task = db.get(StudentTask, task_id)
    if task is None:
        raise AppError(code="TASK_NOT_FOUND", message="Task not found.", status_code=404)
    if current_user.role == "viewer":
        if current_user.student_id != task.student_id:
            raise AppError(code="FORBIDDEN", message="You may only update your own tasks.", status_code=403)
    else:
        student = db.get(Student, task.student_id)
        if student:
            _assert_professor_student_access(db, current_user, student)

    task.completed = payload.completed
    task.completed_at = utcnow() if payload.completed else None
    db.commit()
    return {"id": task.id, "completed": task.completed}


@router.post("/wellbeing", status_code=201)
def create_wellbeing_checkin(
    payload: WellbeingCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    student = _require_linked_student(db, current_user)
    entry = WellbeingCheckin(
        student_id=student.id,
        mood_score=payload.mood_score,
        stress_level=payload.stress_level,
        note=payload.note,
        shared_with_advisor=payload.shared_with_advisor,
    )
    db.add(entry)
    if payload.shared_with_advisor and student.advisor_id:
        db.add(
            Notification(
                user_id=student.advisor_id,
                title=f"Shared wellbeing check-in from {student.external_student_id}",
                body=f"Mood {payload.mood_score}/5, Stress {payload.stress_level}/5.",
                kind="wellbeing",
                link=f"/students/{student.id}",
            )
        )
    db.commit()
    db.refresh(entry)
    return {
        "id": entry.id,
        "shared_with_advisor": entry.shared_with_advisor,
        "created_at": entry.created_at.isoformat(),
    }


@router.post("/course-help", status_code=201)
def create_anonymous_course_help(
    payload: CourseHelpCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Anonymous course help button: stores only a salted hash so professors never see student identity."""
    student = _require_linked_student(db, current_user)
    anon_hash = hashlib.sha256(f"acadion-anon:{student.id}:{student.course}".encode()).hexdigest()
    req = CourseHelpRequest(
        cohort_id=student.cohort_id,
        course_code=student.course,
        topic=payload.topic.strip(),
        details=payload.details.strip(),
        student_hash=anon_hash,
        status="open",
    )
    db.add(req)
    db.commit()
    db.refresh(req)
    return {"id": req.id, "status": req.status, "anonymous": True}


@router.get("/course-help")
def list_anonymous_course_help(
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    allowed = get_accessible_cohort_ids(db, current_user)
    if not allowed and current_user.role != "admin":
        return []
    stmt = select(CourseHelpRequest).order_by(CourseHelpRequest.created_at.desc())
    if current_user.role != "admin":
        stmt = stmt.where(CourseHelpRequest.cohort_id.in_(allowed))
    rows = list(db.scalars(stmt.limit(50)).all())
    # Never expose student_hash or any identity to professors
    return [
        {
            "id": r.id,
            "course_code": r.course_code,
            "topic": r.topic,
            "details": r.details,
            "status": r.status,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


# ---------------------------------------------------------------------------
# MEETINGS & MESSAGES (Shared with strict per-role ownership)
# ---------------------------------------------------------------------------


@router.post("/meetings", status_code=201)
def schedule_meeting(
    payload: MeetingCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    if current_user.role == "viewer":
        student = _require_linked_student(db, current_user)
        advisor_id = student.advisor_id
        status = "requested"
    else:
        if not payload.student_id:
            raise AppError(code="STUDENT_REQUIRED", message="student_id is required.", status_code=422)
        student = db.get(Student, payload.student_id)
        if student is None or student.deleted_at is not None:
            raise AppError(code="STUDENT_NOT_FOUND", message="Student not found.", status_code=404)
        _assert_professor_student_access(db, current_user, student)
        advisor_id = student.advisor_id or current_user.id
        status = "confirmed"

    meeting = Meeting(
        student_id=student.id,
        advisor_id=advisor_id,
        scheduled_for=payload.scheduled_for,
        duration_minutes=payload.duration_minutes,
        topic=payload.topic.strip(),
        status=status,
        notes=payload.notes,
        created_by=current_user.id,
    )
    db.add(meeting)
    if current_user.role == "viewer" and advisor_id:
        db.add(
            Notification(
                user_id=advisor_id,
                title=f"Meeting requested by {student.external_student_id}",
                body=payload.topic.strip(),
                kind="meeting",
                link=f"/students/{student.id}",
            )
        )
    db.commit()
    db.refresh(meeting)
    return {
        "id": meeting.id,
        "student_id": meeting.student_id,
        "status": meeting.status,
        "scheduled_for": meeting.scheduled_for.isoformat(),
        "topic": meeting.topic,
    }


@router.get("/meetings")
def list_meetings(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    if current_user.role == "viewer":
        student = _require_linked_student(db, current_user)
        stmt = select(Meeting).where(Meeting.student_id == student.id)
    elif current_user.role == "advisor":
        stmt = (
            select(Meeting)
            .join(Student, Meeting.student_id == Student.id)
            .where(or_(Meeting.advisor_id == current_user.id, Student.advisor_id == current_user.id))
        )
    else:
        stmt = select(Meeting)
    rows = list(db.scalars(stmt.order_by(Meeting.scheduled_for.desc()).limit(100)).all())
    st_ids = {m.student_id for m in rows}
    adv_ids = {m.advisor_id for m in rows if m.advisor_id}
    st_map = (
        {s.id: s for s in db.scalars(select(Student).where(Student.id.in_(st_ids))).all()}
        if st_ids
        else {}
    )
    adv_map = (
        {u.id: u for u in db.scalars(select(User).where(User.id.in_(adv_ids))).all()}
        if adv_ids
        else {}
    )
    return [
        {
            "id": m.id,
            "student_id": m.student_id,
            "student_external_id": st_map[m.student_id].external_student_id if m.student_id in st_map else "",
            "student_full_name": st_map[m.student_id].full_name if m.student_id in st_map else None,
            "advisor_id": m.advisor_id,
            "advisor_name": adv_map[m.advisor_id].name if m.advisor_id in adv_map else None,
            "scheduled_for": m.scheduled_for.isoformat(),
            "duration_minutes": m.duration_minutes,
            "topic": m.topic,
            "status": m.status,
            "notes": m.notes,
        }
        for m in rows
    ]


@router.patch("/meetings/{meeting_id}")
def update_meeting_status(
    meeting_id: str,
    payload: MeetingStatusUpdate,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    meeting = db.get(Meeting, meeting_id)
    if meeting is None:
        raise AppError(code="MEETING_NOT_FOUND", message="Meeting not found.", status_code=404)
    if current_user.role == "advisor" and meeting.advisor_id != current_user.id:
        raise AppError(code="FORBIDDEN", message="Not your meeting.", status_code=403)
    meeting.status = payload.status
    if payload.notes is not None:
        meeting.notes = payload.notes
    db.commit()
    return {"id": meeting.id, "status": meeting.status}


@router.post("/messages", status_code=201)
def send_student_message_to_advisor(
    payload: MessageCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    student = _require_linked_student(db, current_user)
    msg = Message(
        student_id=student.id,
        sender_id=current_user.id,
        recipient_id=student.advisor_id,
        body=payload.body.strip(),
    )
    db.add(msg)
    if student.advisor_id:
        db.add(
            Notification(
                user_id=student.advisor_id,
                title=f"Message from {student.external_student_id}",
                body=payload.body.strip()[:140],
                kind="message",
                link=f"/students/{student.id}",
            )
        )
    db.commit()
    db.refresh(msg)
    return {"id": msg.id, "created_at": msg.created_at.isoformat()}


@router.post("/messages/{student_id}", status_code=201)
def send_professor_message_to_student(
    student_id: str,
    payload: MessageCreate,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    student = db.get(Student, student_id)
    if student is None or student.deleted_at is not None:
        raise AppError(code="STUDENT_NOT_FOUND", message="Student not found.", status_code=404)
    _assert_professor_student_access(db, current_user, student)
    linked_user = db.scalar(select(User).where(User.student_id == student.id))
    msg = Message(
        student_id=student.id,
        sender_id=current_user.id,
        recipient_id=linked_user.id if linked_user else None,
        body=payload.body.strip(),
    )
    db.add(msg)
    if linked_user:
        db.add(
            Notification(
                user_id=linked_user.id,
                title=f"New message from {current_user.name}",
                body=payload.body.strip()[:140],
                kind="message",
                link="/student-portal",
            )
        )
    db.commit()
    db.refresh(msg)
    return {"id": msg.id, "created_at": msg.created_at.isoformat()}


@router.post("/messages/{student_id}/draft")
def generate_local_message_draft(
    student_id: str,
    lang: Literal["en", "ar"] = Query(default="en"),
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Rule-based local outreach draft (zero external AI API calls) for professor to edit before sending."""
    student = db.get(Student, student_id)
    if student is None or student.deleted_at is not None:
        raise AppError(code="STUDENT_NOT_FOUND", message="Student not found.", status_code=404)
    _assert_professor_student_access(db, current_user, student)
    fb = build_student_feedback(student, current_user, lang=lang)
    sig = f"\n\n{current_user.email_signature}" if current_user.email_signature else f"\n\n{current_user.name}"
    draft = (
        f"{fb.opening_note}\n\n"
        f"- {fb.going_well[0]}\n"
        f"- {fb.needs_attention[0]}\n\n"
        f"{fb.meeting_invitation}{sig}"
    )
    return {"draft": draft, "source": "local_rules"}


# ---------------------------------------------------------------------------
# PROFESSOR WORKSPACE (Settings, Student Accounts, Tasks, Attendance/Midterms)
# ---------------------------------------------------------------------------


@router.get("/professor/settings")
def get_professor_settings(
    current_user: User = Depends(require_roles("admin", "advisor")),
) -> dict[str, Any]:
    return {
        "name": current_user.name,
        "email": current_user.email,
        "avatar_url": current_user.avatar_url,
        "office_hours": current_user.office_hours,
        "email_signature": current_user.email_signature,
        "message_templates": current_user.message_templates or [],
        "notification_prefs": current_user.notification_prefs
        or {"risk_rise": True, "meeting_booked": True, "weekly_summary": True},
        "totp_enabled": current_user.totp_enabled,
    }


@router.patch("/professor/settings")
def update_professor_settings(
    payload: ProfessorSettingsUpdate,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    if payload.name is not None:
        current_user.name = payload.name.strip()
    if payload.avatar_url is not None:
        current_user.avatar_url = payload.avatar_url.strip() or None
    if payload.office_hours is not None:
        current_user.office_hours = payload.office_hours.strip() or None
    if payload.email_signature is not None:
        current_user.email_signature = payload.email_signature.strip() or None
    if payload.message_templates is not None:
        current_user.message_templates = payload.message_templates
    if payload.notification_prefs is not None:
        current_user.notification_prefs = payload.notification_prefs
    db.commit()
    db.refresh(current_user)
    return get_professor_settings(current_user)


@router.post("/students/{student_id}/account", status_code=201)
def create_linked_student_account(
    student_id: str,
    payload: CreateStudentAccountRequest,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Professors may create a Student (viewer) account ONLY for their assigned students."""
    student = db.get(Student, student_id)
    if student is None or student.deleted_at is not None:
        raise AppError(code="STUDENT_NOT_FOUND", message="Student not found.", status_code=404)
    _assert_professor_student_access(db, current_user, student)

    existing_link = db.scalar(select(User).where(User.student_id == student.id))
    if existing_link is not None:
        raise AppError(
            code="STUDENT_ACCOUNT_EXISTS",
            message="This student already has a linked portal account.",
            status_code=409,
        )
    email_lower = str(payload.email).strip().lower()
    if db.scalar(select(User).where(User.email == email_lower)) is not None:
        raise AppError(code="EMAIL_EXISTS", message="A user with this email already exists.", status_code=409)

    student_user = User(
        name=payload.name.strip(),
        email=email_lower,
        password_hash=hash_password(payload.password),
        role="viewer",
        status="active",
        is_active=True,
        student_id=student.id,
        approved_by=current_user.id,
        approved_at=utcnow(),
    )
    if not student.email:
        student.email = email_lower
    db.add(student_user)
    db.flush()
    record_audit_log(
        db,
        actor_id=current_user.id,
        action="user.create_student_account",
        entity_type="student",
        entity_id=student.id,
        metadata={"student_user_id": student_user.id},
    )
    db.commit()
    return {
        "id": student_user.id,
        "name": student_user.name,
        "email": student_user.email,
        "role": student_user.role,
        "student_id": student_user.student_id,
    }


@router.post("/students/{student_id}/tasks", status_code=201)
def create_student_task(
    student_id: str,
    payload: TaskCreate,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    student = db.get(Student, student_id)
    if student is None or student.deleted_at is not None:
        raise AppError(code="STUDENT_NOT_FOUND", message="Student not found.", status_code=404)
    _assert_professor_student_access(db, current_user, student)
    task = StudentTask(
        student_id=student.id,
        created_by=current_user.id,
        title=payload.title.strip(),
        description=payload.description,
        category=payload.category,
        due_date=payload.due_date,
    )
    db.add(task)
    linked_user = db.scalar(select(User).where(User.student_id == student.id))
    if linked_user:
        db.add(
            Notification(
                user_id=linked_user.id,
                title="New action item from your advisor",
                body=payload.title.strip(),
                kind="task",
                link="/student-portal",
            )
        )
    db.commit()
    db.refresh(task)
    return {"id": task.id, "title": task.title, "completed": task.completed}


@router.post("/students/{student_id}/checkins", status_code=201)
def record_academic_checkin(
    student_id: str,
    payload: CheckinCreate,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Record attendance & midterm score with rule-based warnings (separate from ML predictions)."""
    student = db.get(Student, student_id)
    if student is None or student.deleted_at is not None:
        raise AppError(code="STUDENT_NOT_FOUND", message="Student not found.", status_code=404)
    _assert_professor_student_access(db, current_user, student)
    level, reasons = _evaluate_checkin_warnings(payload.attendance_rate, payload.midterm_score)
    checkin = AcademicCheckin(
        student_id=student.id,
        course_label=payload.course_label.strip(),
        attendance_rate=payload.attendance_rate,
        midterm_score=payload.midterm_score,
        warning_level=level,
        warning_reasons=reasons,
        recorded_by=current_user.id,
    )
    db.add(checkin)
    db.commit()
    db.refresh(checkin)
    return {
        "id": checkin.id,
        "course_label": checkin.course_label,
        "attendance_rate": checkin.attendance_rate,
        "midterm_score": checkin.midterm_score,
        "warning_level": checkin.warning_level,
        "warning_reasons": checkin.warning_reasons,
        "created_at": checkin.created_at.isoformat(),
    }


@router.get("/students/{student_id}/checkins")
def list_academic_checkins(
    student_id: str,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    student = db.get(Student, student_id)
    if student is None or student.deleted_at is not None:
        raise AppError(code="STUDENT_NOT_FOUND", message="Student not found.", status_code=404)
    _assert_professor_student_access(db, current_user, student)
    rows = list(
        db.scalars(
            select(AcademicCheckin)
            .where(AcademicCheckin.student_id == student.id)
            .order_by(AcademicCheckin.created_at.desc())
        ).all()
    )
    return [
        {
            "id": c.id,
            "course_label": c.course_label,
            "attendance_rate": c.attendance_rate,
            "midterm_score": c.midterm_score,
            "warning_level": c.warning_level,
            "warning_reasons": c.warning_reasons,
            "created_at": c.created_at.isoformat(),
        }
        for c in rows
    ]


@router.get("/weekly-summary")
def get_professor_weekly_summary(
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    today = date.today()
    case_stmt = select(Case).where(Case.status.notin_(["resolved", "dropped_out"]))
    if current_user.role == "advisor":
        case_stmt = case_stmt.where(Case.assignee_id == current_user.id)
    open_cases = list(db.scalars(case_stmt).all())
    overdue_count = sum(1 for c in open_cases if c.due_date and c.due_date < today)

    meeting_stmt = select(Meeting).where(Meeting.status.in_(["requested", "confirmed"]))
    if current_user.role == "advisor":
        meeting_stmt = meeting_stmt.where(Meeting.advisor_id == current_user.id)
    upcoming_meetings = len(list(db.scalars(meeting_stmt).all()))

    return {
        "professor": current_user.name,
        "generated_at": utcnow().isoformat(),
        "open_cases": len(open_cases),
        "overdue_cases": overdue_count,
        "upcoming_meetings": upcoming_meetings,
        "summary_text": (
            f"Weekly Advising Summary for {current_user.name}: "
            f"{len(open_cases)} active cases ({overdue_count} overdue), "
            f"{upcoming_meetings} upcoming meetings scheduled."
        ),
    }


@router.get("/notifications")
def list_notifications(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    rows = list(
        db.scalars(
            select(Notification)
            .where(Notification.user_id == current_user.id)
            .order_by(Notification.created_at.desc())
            .limit(30)
        ).all()
    )
    return [
        {
            "id": n.id,
            "title": n.title,
            "body": n.body,
            "kind": n.kind,
            "link": n.link,
            "is_read": n.is_read,
            "created_at": n.created_at.isoformat(),
        }
        for n in rows
    ]


@router.patch("/notifications/{notification_id}/read")
def mark_notification_read(
    notification_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    notif = db.get(Notification, notification_id)
    if notif is None or notif.user_id != current_user.id:
        raise AppError(code="NOT_FOUND", message="Notification not found.", status_code=404)
    notif.is_read = True
    db.commit()
    return {"id": notif.id, "is_read": True}


@router.post("/assistant")
def local_role_scoped_assistant(
    payload: AssistantQuery,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Local, zero-external-API assistant strictly scoped to the caller's permitted records."""
    q = payload.question.lower()
    if current_user.role == "viewer":
        student = _require_linked_student(db, current_user)
        tasks = list(
            db.scalars(select(StudentTask).where(StudentTask.student_id == student.id, StudentTask.completed.is_(False))).all()
        )
        fb = build_student_feedback(student, db.get(User, student.advisor_id) if student.advisor_id else None)
        if "task" in q or "week" in q or "do" in q:
            items = [t.title for t in tasks[:5]] or [s.title for s in fb.action_plan[:3]]
            return {
                "answer": "Here is your focus list for this week: " + "; ".join(items),
                "scope": "student_self",
            }
        return {
            "answer": f"{fb.going_well[0]} Next suggested focus: {fb.needs_attention[0]}",
            "scope": "student_self",
        }

    # Admin or Professor scope (strict assignment for professors)
    student_stmt = select(Student, Prediction).outerjoin(
        Prediction, Student.latest_prediction_id == Prediction.id
    ).where(Student.deleted_at.is_(None))
    if current_user.role == "advisor":
        student_stmt = student_stmt.where(Student.advisor_id == current_user.id)
    rows = db.execute(student_stmt).all()
    high_risk = [s for s, p in rows if p and p.risk_level == "high"]
    return {
        "answer": (
            f"Within your permitted scope ({len(rows)} students), "
            f"{len(high_risk)} are currently flagged High Risk. "
            f"Use Cases or Overview to prioritize outreach."
        ),
        "scope": current_user.role,
    }
