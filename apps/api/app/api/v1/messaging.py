"""Unified Messaging router:
- Professor <-> currently assigned student threads
- Admin <-> professor threads
- Validated private attachments (type + size limits, authenticated download)
- Read status, unread counter, search, in-app notifications, optional email, audit log
"""

from pathlib import Path
import re
from typing import Any, Literal
import uuid

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.errors import AppError
from app.db.base import utcnow
from app.db.models import (
    Message,
    MessageAttachment,
    MessageThread,
    Notification,
    Student,
    User,
)
from app.db.session import get_db
from app.services.audit_service import record_audit_log
from app.services.email_service import send_email_with_pdf

router = APIRouter(prefix="/messaging", tags=["Messaging"])

ATTACHMENT_ROOT = Path(__file__).resolve().parents[3] / "data" / "uploads" / "messages"
ALLOWED_EXTENSIONS = {".pdf", ".png", ".jpg", ".jpeg", ".webp", ".txt", ".doc", ".docx", ".csv"}
MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024  # 5 MB


def _safe_name(name: str) -> str:
    base = Path(name).name
    return re.sub(r"[^A-Za-z0-9._-]+", "_", base)[:180] or "attachment"


def _assert_thread_access(db: Session, user: User, thread: MessageThread) -> None:
    if user.id not in (thread.participant_a_id, thread.participant_b_id):
        raise AppError(code="FORBIDDEN", message="You are not a participant in this thread.", status_code=403)

    # Reassignment revocation: professor loses immediate access if no longer assigned
    if thread.thread_type == "professor_student" and thread.student_id:
        student = db.get(Student, thread.student_id)
        if student is None or student.deleted_at is not None:
            raise AppError(code="STUDENT_NOT_FOUND", message="Student no longer exists.", status_code=404)
        if user.role == "advisor" and student.advisor_id != user.id:
            raise AppError(
                code="FORBIDDEN",
                message="You are no longer the assigned professor for this student.",
                status_code=403,
            )
        if user.role == "viewer" and user.student_id != student.id:
            raise AppError(code="FORBIDDEN", message="Access denied.", status_code=403)


class ThreadCreateRequest(BaseModel):
    recipient_id: str
    student_id: str | None = None
    subject: str | None = Field(default=None, max_length=200)


@router.get("/contacts")
def list_message_contacts(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    """Return ONLY contacts the current user is permitted to message."""
    contacts: list[dict[str, Any]] = []

    if current_user.role == "viewer":
        if current_user.student_id:
            st = db.get(Student, current_user.student_id)
            if st and st.advisor_id:
                adv = db.get(User, st.advisor_id)
                if adv and adv.is_active:
                    contacts.append(
                        {
                            "user_id": adv.id,
                            "name": adv.name,
                            "email": adv.email,
                            "role": "advisor",
                            "thread_type": "professor_student",
                            "student_id": st.id,
                            "label": f"{adv.name} (Professor)",
                        }
                    )
        # Students can also message university administrators
        admins = list(
            db.scalars(
                select(User).where(User.role == "admin", User.is_active.is_(True))
            ).all()
        )
        for a in admins:
            contacts.append(
                {
                    "user_id": a.id,
                    "name": a.name,
                    "email": a.email,
                    "role": "admin",
                    "thread_type": "admin_student",
                    "student_id": current_user.student_id,
                    "label": f"{a.name} (Admin)",
                }
            )
    elif current_user.role == "advisor":
        # Currently assigned students with linked portal accounts
        students = list(
            db.scalars(
                select(Student).where(
                    Student.advisor_id == current_user.id, Student.deleted_at.is_(None)
                )
            ).all()
        )
        st_ids = [s.id for s in students]
        st_map = {s.id: s for s in students}
        if st_ids:
            student_users = list(
                db.scalars(
                    select(User).where(User.student_id.in_(st_ids), User.is_active.is_(True))
                ).all()
            )
            for u in student_users:
                st = st_map.get(u.student_id or "")
                contacts.append(
                    {
                        "user_id": u.id,
                        "name": u.name,
                        "email": u.email,
                        "role": "viewer",
                        "thread_type": "professor_student",
                        "student_id": st.id if st else None,
                        "label": f"{u.name} ({st.external_student_id})" if st else u.name,
                    }
                )
        # Admins
        admins = list(
            db.scalars(
                select(User).where(User.role == "admin", User.is_active.is_(True))
            ).all()
        )
        for a in admins:
            contacts.append(
                {
                    "user_id": a.id,
                    "name": a.name,
                    "email": a.email,
                    "role": "admin",
                    "thread_type": "admin_professor",
                    "student_id": None,
                    "label": f"{a.name} (Admin)",
                }
            )
    else:  # admin -> professors AND students
        profs = list(
            db.scalars(
                select(User).where(User.role == "advisor", User.is_active.is_(True))
            ).all()
        )
        for p in profs:
            contacts.append(
                {
                    "user_id": p.id,
                    "name": p.name,
                    "email": p.email,
                    "role": "advisor",
                    "thread_type": "admin_professor",
                    "student_id": None,
                    "label": f"{p.name} (Professor)",
                }
            )
        student_users = list(
            db.scalars(
                select(User).where(User.role == "viewer", User.is_active.is_(True))
            ).all()
        )
        st_ids = [u.student_id for u in student_users if u.student_id]
        st_map = (
            {s.id: s for s in db.scalars(select(Student).where(Student.id.in_(st_ids))).all()}
            if st_ids
            else {}
        )
        for u in student_users:
            st = st_map.get(u.student_id or "")
            code_part = f" · {st.external_student_id}" if st else ""
            name_part = (st.full_name if st and st.full_name else u.name)
            contacts.append(
                {
                    "user_id": u.id,
                    "name": name_part,
                    "email": u.email,
                    "role": "viewer",
                    "thread_type": "admin_student",
                    "student_id": st.id if st else None,
                    "label": f"{name_part}{code_part} (Student)",
                }
            )

    return contacts


@router.get("/threads")
def list_threads(
    search: str | None = Query(default=None, max_length=100),
    unread_only: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    stmt = (
        select(MessageThread)
        .where(
            or_(
                MessageThread.participant_a_id == current_user.id,
                MessageThread.participant_b_id == current_user.id,
            )
        )
        .order_by(MessageThread.last_message_at.desc())
    )
    threads = list(db.scalars(stmt).all())
    results: list[dict[str, Any]] = []
    q = (search or "").strip().lower()

    for th in threads:
        # Enforce live assignment check for professor_student threads
        student_ext_id: str | None = None
        if th.thread_type == "professor_student" and th.student_id:
            st = db.get(Student, th.student_id)
            if st is None or st.deleted_at is not None:
                continue
            if current_user.role == "advisor" and st.advisor_id != current_user.id:
                continue
            if current_user.role == "viewer" and current_user.student_id != st.id:
                continue
            student_ext_id = st.external_student_id

        other_id = (
            th.participant_b_id if th.participant_a_id == current_user.id else th.participant_a_id
        )
        other = db.get(User, other_id)
        last_msg = db.scalar(
            select(Message)
            .where(Message.thread_id == th.id)
            .order_by(Message.created_at.desc())
            .limit(1)
        )
        unread_count = int(
            db.scalar(
                select(func.count(Message.id)).where(
                    Message.thread_id == th.id,
                    Message.recipient_id == current_user.id,
                    Message.is_read.is_(False),
                )
            )
            or 0
        )
        if unread_only and unread_count == 0:
            continue
        if q:
            haystack = " ".join(
                [
                    other.name if other else "",
                    other.email if other else "",
                    th.subject or "",
                    student_ext_id or "",
                    last_msg.body if last_msg else "",
                ]
            ).lower()
            if q not in haystack:
                continue

        results.append(
            {
                "id": th.id,
                "thread_type": th.thread_type,
                "student_id": th.student_id,
                "student_external_id": student_ext_id,
                "subject": th.subject,
                "other_user": {
                    "id": other.id if other else other_id,
                    "name": other.name if other else "Unknown",
                    "email": other.email if other else "",
                    "role": other.role if other else "",
                },
                "last_message": (
                    {
                        "body": last_msg.body[:140],
                        "sender_id": last_msg.sender_id,
                        "created_at": last_msg.created_at.isoformat(),
                    }
                    if last_msg
                    else None
                ),
                "unread_count": unread_count,
                "last_message_at": th.last_message_at.isoformat(),
            }
        )
    return results


@router.post("/threads", status_code=201)
def create_or_get_thread(
    payload: ThreadCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    recipient = db.get(User, payload.recipient_id)
    if recipient is None or not recipient.is_active:
        raise AppError(code="USER_NOT_FOUND", message="Recipient not found.", status_code=404)
    if recipient.id == current_user.id:
        raise AppError(code="INVALID_RECIPIENT", message="Cannot start a thread with yourself.", status_code=400)

    roles = {current_user.role, recipient.role}
    thread_type: Literal["professor_student", "admin_professor", "admin_student"]
    student_id: str | None = None

    if roles == {"admin", "advisor"}:
        thread_type = "admin_professor"
    elif roles == {"admin", "viewer"}:
        thread_type = "admin_student"
        student_user = current_user if current_user.role == "viewer" else recipient
        student_id = student_user.student_id
    elif roles == {"advisor", "viewer"}:
        thread_type = "professor_student"
        student_user = current_user if current_user.role == "viewer" else recipient
        prof_user = current_user if current_user.role == "advisor" else recipient
        if not student_user.student_id:
            raise AppError(
                code="STUDENT_LINK_REQUIRED",
                message="Student account is not linked to a student record.",
                status_code=400,
            )
        st = db.get(Student, student_user.student_id)
        if st is None or st.deleted_at is not None or st.advisor_id != prof_user.id:
            raise AppError(
                code="FORBIDDEN",
                message="Messaging is only allowed between a student and their currently assigned professor.",
                status_code=403,
            )
        student_id = st.id
    else:
        raise AppError(
            code="FORBIDDEN",
            message="Messaging is only permitted between Professor <-> Assigned Student, Admin <-> Professor, or Admin <-> Student.",
            status_code=403,
        )

    # Return existing thread if one exists between these participants for the same student/type
    existing = db.scalar(
        select(MessageThread).where(
            MessageThread.thread_type == thread_type,
            MessageThread.student_id == student_id,
            or_(
                and_(
                    MessageThread.participant_a_id == current_user.id,
                    MessageThread.participant_b_id == recipient.id,
                ),
                and_(
                    MessageThread.participant_a_id == recipient.id,
                    MessageThread.participant_b_id == current_user.id,
                ),
            ),
        )
    )
    if existing is not None:
        return {"id": existing.id, "thread_type": existing.thread_type, "existing": True}

    thread = MessageThread(
        thread_type=thread_type,
        student_id=student_id,
        participant_a_id=current_user.id,
        participant_b_id=recipient.id,
        subject=(payload.subject or "").strip() or None,
        last_message_at=utcnow(),
    )
    db.add(thread)
    db.commit()
    db.refresh(thread)
    return {"id": thread.id, "thread_type": thread.thread_type, "existing": False}


@router.get("/threads/{thread_id}/messages")
def get_thread_messages(
    thread_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    thread = db.get(MessageThread, thread_id)
    if thread is None:
        raise AppError(code="THREAD_NOT_FOUND", message="Thread not found.", status_code=404)
    _assert_thread_access(db, current_user, thread)

    msgs = list(
        db.scalars(
            select(Message)
            .where(Message.thread_id == thread.id)
            .order_by(Message.created_at.asc())
        ).all()
    )
    # Mark incoming unread messages as read
    now_dt = utcnow()
    changed = False
    for m in msgs:
        if m.recipient_id == current_user.id and not m.is_read:
            m.is_read = True
            m.read_at = now_dt
            changed = True
    if changed:
        db.commit()

    msg_ids = [m.id for m in msgs]
    atts_by_msg: dict[str, list[dict[str, Any]]] = {}
    if msg_ids:
        atts = list(
            db.scalars(
                select(MessageAttachment).where(MessageAttachment.message_id.in_(msg_ids))
            ).all()
        )
        for a in atts:
            atts_by_msg.setdefault(a.message_id, []).append(
                {
                    "id": a.id,
                    "original_filename": a.original_filename,
                    "content_type": a.content_type,
                    "size_bytes": a.size_bytes,
                }
            )

    return [
        {
            "id": m.id,
            "sender_id": m.sender_id,
            "recipient_id": m.recipient_id,
            "is_mine": m.sender_id == current_user.id,
            "body": m.body,
            "is_read": m.is_read,
            "read_at": m.read_at.isoformat() if m.read_at else None,
            "attachments": atts_by_msg.get(m.id, []),
            "created_at": m.created_at.isoformat(),
        }
        for m in msgs
    ]


@router.post("/threads/{thread_id}/messages", status_code=201)
async def send_thread_message(
    thread_id: str,
    body: str = Form(..., min_length=1, max_length=4000),
    send_email: bool = Form(default=False),
    file: UploadFile | None = File(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    thread = db.get(MessageThread, thread_id)
    if thread is None:
        raise AppError(code="THREAD_NOT_FOUND", message="Thread not found.", status_code=404)
    _assert_thread_access(db, current_user, thread)

    recipient_id = (
        thread.participant_b_id
        if thread.participant_a_id == current_user.id
        else thread.participant_a_id
    )
    recipient = db.get(User, recipient_id)

    # Validate attachment before saving message
    att_meta: tuple[str, str, str, int] | None = None
    if file is not None and file.filename:
        ext = Path(file.filename).suffix.lower()
        if ext not in ALLOWED_EXTENSIONS:
            raise AppError(
                code="INVALID_FILE_TYPE",
                message=f"File extension '{ext}' is not allowed.",
                status_code=400,
            )
        content = await file.read()
        if len(content) > MAX_ATTACHMENT_BYTES:
            raise AppError(
                code="FILE_TOO_LARGE",
                message="Attachment exceeds the 5 MB limit.",
                status_code=413,
            )
        ATTACHMENT_ROOT.mkdir(parents=True, exist_ok=True)
        orig_name = _safe_name(file.filename)
        stored_name = f"{uuid.uuid4().hex}_{orig_name}"
        (ATTACHMENT_ROOT / stored_name).write_bytes(content)
        att_meta = (orig_name, stored_name, file.content_type or "application/octet-stream", len(content))

    msg = Message(
        thread_id=thread.id,
        student_id=thread.student_id,
        sender_id=current_user.id,
        recipient_id=recipient_id,
        body=body.strip(),
        is_read=False,
    )
    db.add(msg)
    db.flush()

    saved_attachments: list[dict[str, Any]] = []
    if att_meta is not None:
        orig_name, stored_name, ctype, size_bytes = att_meta
        att = MessageAttachment(
            message_id=msg.id,
            original_filename=orig_name,
            stored_filename=stored_name,
            content_type=ctype,
            size_bytes=size_bytes,
            uploaded_by=current_user.id,
        )
        db.add(att)
        db.flush()
        saved_attachments.append(
            {
                "id": att.id,
                "original_filename": att.original_filename,
                "content_type": att.content_type,
                "size_bytes": att.size_bytes,
            }
        )

    thread.last_message_at = utcnow()
    if recipient is not None:
        db.add(
            Notification(
                user_id=recipient.id,
                title=f"New message from {current_user.name}",
                body=body.strip()[:180],
                kind="message",
                link="/messages",
            )
        )
    record_audit_log(
        db,
        actor_id=current_user.id,
        action="message.send",
        entity_type="message_thread",
        entity_id=thread.id,
        metadata={"has_attachment": att_meta is not None, "send_email": send_email},
    )
    db.commit()
    db.refresh(msg)

    if send_email and recipient and recipient.email:
        try:
            send_email_with_pdf(
                to_email=recipient.email,
                subject=thread.subject or f"ACADION message from {current_user.name}",
                body=f"You have a new message from {current_user.name} on ACADION:\n\n{msg.body}",
                pdf_bytes=b"",
                pdf_filename="",
            )
        except Exception:
            # Optional email should never fail an already-persisted in-app message
            pass

    return {
        "id": msg.id,
        "thread_id": thread.id,
        "sender_id": msg.sender_id,
        "recipient_id": msg.recipient_id,
        "is_mine": True,
        "body": msg.body,
        "is_read": msg.is_read,
        "attachments": saved_attachments,
        "created_at": msg.created_at.isoformat(),
    }


@router.get("/attachments/{attachment_id}/download")
def download_attachment(
    attachment_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FileResponse:
    att = db.get(MessageAttachment, attachment_id)
    if att is None:
        raise AppError(code="ATTACHMENT_NOT_FOUND", message="Attachment not found.", status_code=404)
    msg = db.get(Message, att.message_id)
    if msg is None or not msg.thread_id:
        raise AppError(code="THREAD_NOT_FOUND", message="Parent thread not found.", status_code=404)
    thread = db.get(MessageThread, msg.thread_id)
    if thread is None:
        raise AppError(code="THREAD_NOT_FOUND", message="Parent thread not found.", status_code=404)
    _assert_thread_access(db, current_user, thread)

    target = ATTACHMENT_ROOT / Path(att.stored_filename).name
    if not target.exists():
        raise AppError(code="FILE_MISSING", message="Stored attachment file is missing.", status_code=404)
    return FileResponse(
        path=str(target),
        media_type=att.content_type,
        filename=att.original_filename,
    )


@router.get("/unread-count")
def get_unread_counts(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    unread_messages = int(
        db.scalar(
            select(func.count(Message.id)).where(
                Message.recipient_id == current_user.id,
                Message.is_read.is_(False),
                Message.thread_id.is_not(None),
            )
        )
        or 0
    )
    unread_notifications = int(
        db.scalar(
            select(func.count(Notification.id)).where(
                Notification.user_id == current_user.id,
                Notification.is_read.is_(False),
            )
        )
        or 0
    )
    return {
        "unread_messages": unread_messages,
        "unread_notifications": unread_notifications,
    }
