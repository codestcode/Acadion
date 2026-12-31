"""Backend A4 PDF report downloads and confirm-before-send email workflow."""

from pathlib import Path
from typing import Literal
import uuid

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_accessible_cohort_ids, get_current_user, require_roles
from app.core.config import get_settings
from app.core.errors import AppError
from app.db.base import utcnow
from app.db.models import (
    Case,
    CaseNote,
    EmailLog,
    Message,
    MessageAttachment,
    MessageThread,
    Notification,
    Prediction,
    Student,
    User,
)
from app.db.session import get_db
from app.services.audit_service import record_audit_log
from app.services.email_service import send_email_with_pdf
from app.services.pdf_generator import generate_advisor_report_pdf, generate_student_feedback_pdf
from app.services.student_feedback import build_student_feedback

router = APIRouter(prefix="/reports", tags=["Reports & Email"])

_MSG_ATTACHMENT_ROOT = Path(__file__).resolve().parents[3] / "data" / "uploads" / "messages"


class EmailPreviewRequest(BaseModel):
    recipient_role: Literal["student", "advisor"]
    lang: Literal["en", "ar"] = "en"


class EmailPreviewResponse(BaseModel):
    student_id: str
    recipient_role: Literal["student", "advisor"]
    recipient_email: str
    recipient_name: str
    subject: str
    body: str
    pdf_filename: str
    pdf_type: Literal["student", "advisor"]
    delivery_mode: Literal["smtp", "dry_run"]


class EmailSendRequest(BaseModel):
    recipient_role: Literal["student", "advisor"]
    recipient_email: EmailStr
    subject: str = Field(min_length=2, max_length=255)
    body: str = Field(min_length=5, max_length=8000)
    lang: Literal["en", "ar"] = "en"


class EmailSendResponse(BaseModel):
    email_log_id: str
    status: str
    recipient_email: str
    pdf_filename: str
    error_message: str | None = None


def _load_student_context(
    db: Session, student_id: str
) -> tuple[Student, Prediction | None, Case | None, list[CaseNote], User | None]:
    student = db.get(Student, student_id)
    if student is None or student.deleted_at is not None:
        raise AppError(code="STUDENT_NOT_FOUND", message="Student not found.", status_code=404)

    pred = db.get(Prediction, student.latest_prediction_id) if student.latest_prediction_id else None
    active_case = db.scalar(
        select(Case)
        .where(Case.student_id == student.id, Case.status.notin_(["resolved", "dropped_out"]))
        .order_by(Case.created_at.desc())
    )
    notes: list[CaseNote] = []
    if active_case is not None:
        notes = list(
            db.scalars(
                select(CaseNote)
                .where(CaseNote.case_id == active_case.id)
                .order_by(CaseNote.created_at.desc())
            ).all()
        )
    advisor_id = (active_case.assignee_id if active_case else None) or student.advisor_id
    advisor = db.get(User, advisor_id) if advisor_id else None
    return student, pred, active_case, notes, advisor


def _assert_can_send_for_student(
    db: Session, user: User, student: Student, active_case: Case | None
) -> None:
    """Only admins or the currently assigned professor/advisor may preview or send feedback emails."""
    if user.role == "admin":
        return
    if user.role != "advisor":
        raise AppError(
            code="FORBIDDEN",
            message="Only administrators and assigned professors can send feedback emails.",
            status_code=403,
        )
    if student.advisor_id != user.id:
        raise AppError(
            code="FORBIDDEN",
            message="Only the assigned professor or an administrator can send emails for this student.",
            status_code=403,
        )


@router.get("/students/{student_id}/pdf")
def download_student_pdf(
    student_id: str,
    version: Literal["student", "advisor"] = Query(default="advisor"),
    lang: Literal["en", "ar"] = Query(default="en"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    student, pred, active_case, notes, advisor = _load_student_context(db, student_id)

    # Strict RBAC enforcement
    if current_user.role == "viewer":
        if current_user.student_id != student.id:
            raise AppError(
                code="FORBIDDEN",
                message="Students may only download their own feedback report.",
                status_code=403,
            )
        if version != "student":
            raise AppError(
                code="FORBIDDEN",
                message="Advisor reports are restricted to faculty and administrators.",
                status_code=403,
            )
    elif current_user.role == "advisor":
        if student.advisor_id != current_user.id:
            raise AppError(
                code="FORBIDDEN",
                message="You can only download reports for students currently assigned to you.",
                status_code=403,
            )

    if version == "student":
        pdf_bytes = generate_student_feedback_pdf(student, advisor, lang=lang)
        filename = f"acadion-student-support-{student.external_student_id}.pdf"
    else:
        pdf_bytes = generate_advisor_report_pdf(student, pred, active_case, notes, advisor, lang=lang)
        filename = f"acadion-advisor-briefing-{student.external_student_id}.pdf"

    record_audit_log(
        db,
        actor_id=current_user.id,
        action="report.pdf_download",
        entity_type="student",
        entity_id=student.id,
        metadata={"version": version, "lang": lang},
    )
    db.commit()

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/students/{student_id}/email/preview", response_model=EmailPreviewResponse)
def preview_student_email(
    student_id: str,
    payload: EmailPreviewRequest,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> EmailPreviewResponse:
    student, pred, active_case, _notes, advisor = _load_student_context(db, student_id)
    _assert_can_send_for_student(db, current_user, student, active_case)

    is_ar = payload.lang == "ar"
    settings = get_settings()
    delivery_mode: Literal["smtp", "dry_run"] = (
        "smtp" if (settings.email_allow_real_send and settings.smtp_host) else "dry_run"
    )

    if payload.recipient_role == "advisor":
        if advisor is None:
            raise AppError(
                code="ASSIGNEE_REQUIRED",
                message="No advisor is assigned to this student's case yet. Assign an advisor first.",
                status_code=409,
            )
        recipient_email = advisor.email
        recipient_name = advisor.name
        subject = (
            f"تقرير متابعة أكاديمية — {student.external_student_id}"
            if is_ar
            else f"ACADION Advisor Briefing — {student.external_student_id}"
        )
        prob_str = f"{pred.dropout_probability * 100:.1f}%" if pred else "Unscreened"
        body = (
            f"مرحباً {advisor.name}،\n\nمرفق تقرير المتابعة الأكاديمية الكامل للطالب {student.external_student_id} للمراجعة والإجراء المناسب.\n\nتحياتنا،\n{current_user.name}"
            if is_ar
            else f"Hello {advisor.name},\n\nAttached is the full ACADION advisor briefing for student {student.external_student_id} (current risk: {prob_str}). Please review the recommended interventions and follow-up plan.\n\nBest regards,\n{current_user.name}"
        )
        pdf_filename = f"acadion-advisor-briefing-{student.external_student_id}.pdf"
        pdf_type: Literal["student", "advisor"] = "advisor"
    else:
        recipient_email = student.email or f"{student.external_student_id.lower()}@test.acadion.edu"
        recipient_name = student.external_student_id
        feedback = build_student_feedback(student, advisor or current_user, lang=payload.lang)
        subject = (
            f"ملخص الدعم والمتابعة الأكاديمية — {student.external_student_id}"
            if is_ar
            else f"Early Academic Support & Check-In — {student.external_student_id}"
        )
        sig = (
            f"\n\n{current_user.email_signature}"
            if current_user.email_signature
            else f"\n\n{feedback.advisor_name}\n{feedback.advisor_email}"
        )
        body = f"{feedback.opening_note}\n\n{feedback.meeting_invitation}{sig}"
        pdf_filename = f"acadion-student-support-{student.external_student_id}.pdf"
        pdf_type = "student"

    return EmailPreviewResponse(
        student_id=student.id,
        recipient_role=payload.recipient_role,
        recipient_email=recipient_email,
        recipient_name=recipient_name,
        subject=subject,
        body=body,
        pdf_filename=pdf_filename,
        pdf_type=pdf_type,
        delivery_mode=delivery_mode,
    )


@router.post("/students/{student_id}/email/send", response_model=EmailSendResponse)
def send_student_email(
    student_id: str,
    payload: EmailSendRequest,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> EmailSendResponse:
    student, pred, active_case, notes, advisor = _load_student_context(db, student_id)
    _assert_can_send_for_student(db, current_user, student, active_case)

    if payload.recipient_role == "advisor":
        if advisor is None:
            raise AppError(
                code="ASSIGNEE_REQUIRED",
                message="No advisor is assigned to this student's case yet. Assign an advisor first.",
                status_code=409,
            )
        pdf_bytes = generate_advisor_report_pdf(student, pred, active_case, notes, advisor, lang=payload.lang)
        pdf_filename = f"acadion-advisor-briefing-{student.external_student_id}.pdf"
        pdf_type = "advisor"
    else:
        pdf_bytes = generate_student_feedback_pdf(student, advisor or current_user, lang=payload.lang)
        pdf_filename = f"acadion-student-support-{student.external_student_id}.pdf"
        pdf_type = "student"

    status, err_msg = send_email_with_pdf(
        recipient_email=str(payload.recipient_email),
        subject=payload.subject,
        body=payload.body,
        pdf_bytes=pdf_bytes,
        pdf_filename=pdf_filename,
    )

    log = EmailLog(
        student_id=student.id,
        recipient_email=str(payload.recipient_email),
        recipient_role=payload.recipient_role,
        subject=payload.subject,
        body=payload.body,
        pdf_type=pdf_type,
        status=status,
        error_message=err_msg,
        sent_by=current_user.id,
    )
    db.add(log)
    db.flush()

    record_audit_log(
        db,
        actor_id=current_user.id,
        action="report.email_send",
        entity_type="student",
        entity_id=student.id,
        metadata={
            "recipient_role": payload.recipient_role,
            "pdf_type": pdf_type,
            "status": status,
        },
    )
    db.commit()

    return EmailSendResponse(
        email_log_id=log.id,
        status=status,
        recipient_email=str(payload.recipient_email),
        pdf_filename=pdf_filename,
        error_message=err_msg,
    )


# ---------------------------------------------------------------------------
# In-App Report Delivery (sends full actionable summary + report link + PDF into Messages)
# ---------------------------------------------------------------------------


class InAppReportPreviewRequest(BaseModel):
    recipient_role: Literal["student", "advisor"]
    lang: Literal["en", "ar"] = "en"


class InAppReportSendRequest(BaseModel):
    recipient_role: Literal["student", "advisor"]
    subject: str = Field(min_length=2, max_length=200)
    message: str = Field(min_length=5, max_length=8000)
    lang: Literal["en", "ar"] = "en"


def _build_in_app_report_draft(
    student: Student,
    pred: Prediction | None,
    advisor: User | None,
    sender: User,
    recipient_role: Literal["student", "advisor"],
    lang: Literal["en", "ar"],
) -> tuple[str, str, str]:
    is_ar = lang == "ar"
    student_label = (
        f"{student.full_name} ({student.external_student_id})"
        if student.full_name
        else student.external_student_id
    )

    if recipient_role == "student":
        fb = build_student_feedback(student, advisor or sender, lang=lang)
        pdf_filename = f"acadion-student-support-{student.external_student_id}.pdf"
        subject = (
            f"خطة الدعم والتقرير الأكاديمي — {student_label}"
            if is_ar
            else f"Your Academic Support Plan & Report — {student_label}"
        )
        well_lines = "\n".join(f"• {w}" for w in fb.going_well)
        focus_lines = "\n".join(f"• {a}" for a in fb.needs_attention)
        action_lines = "\n".join(
            f"{i + 1}. {s.title} ({s.timeline}): {s.detail}"
            for i, s in enumerate(fb.action_plan)
        )
        if is_ar:
            msg = (
                f"مرحباً {student.full_name or student.external_student_id}،\n\n"
                f"{fb.opening_note}\n\n"
                f"ما يسير بشكل جيد:\n{well_lines}\n\n"
                f"نقاط تحتاج إلى اهتمامك:\n{focus_lines}\n\n"
                f"ما الذي يُنصح بالقيام به الآن (خطة العمل):\n{action_lines}\n\n"
                f"{fb.meeting_invitation}\n"
                f"رابط بوابة الطالب والتقرير: /student-portal\n"
                f"(مرفق مع هذه الرسالة ملف التقرير الكامل PDF لتنزيله ومراجعته)."
            )
        else:
            msg = (
                f"Hello {student.full_name or student.external_student_id},\n\n"
                f"{fb.opening_note}\n\n"
                f"What is going well:\n{well_lines}\n\n"
                f"Areas needing attention:\n{focus_lines}\n\n"
                f"What you should do next (Action Plan):\n{action_lines}\n\n"
                f"{fb.meeting_invitation}\n"
                f"Student Portal & Report link: /student-portal\n"
                f"(Your complete PDF support report is attached to this message)."
            )
        return subject, msg, pdf_filename

    # Advisor briefing
    pdf_filename = f"acadion-advisor-briefing-{student.external_student_id}.pdf"
    subject = (
        f"تقرير متابعة مفصّل للمرشد — {student_label}"
        if is_ar
        else f"Detailed Advisor Briefing — {student_label}"
    )
    prob_str = f"{pred.dropout_probability * 100:.1f}%" if pred else ("غير مقيّم" if is_ar else "Unscreened")
    tier_str = pred.risk_level.upper() if pred else "N/A"
    drivers = "\n".join(
        f"• {r.get('label', '')}" for r in (pred.reasons or [])[:5] if r.get("label")
    ) or ("• مراجعة السجل الأكاديمي" if is_ar else "• Review academic record")
    interventions = "\n".join(
        f"• [{it.get('priority', 'medium').upper()}] {it.get('category', '')}: {it.get('action', '')}"
        for it in (pred.interventions or [])[:5]
    ) or ("• جدولة جلسة متابعة" if is_ar else "• Schedule advising follow-up")
    report_link = f"/students/{student.id}/report"

    if is_ar:
        msg = (
            f"مرحباً {advisor.name if advisor else ''}،\n\n"
            f"إليك التقرير المفصّل للطالب {student_label}:\n"
            f"- مستوى الأولوية: {tier_str} ({prob_str})\n"
            f"- نسبة الاجتياز: الفصل ١ ({student.sem1_pass_rate * 100:.0f}%) ← الفصل ٢ ({student.sem2_pass_rate * 100:.0f}%)\n\n"
            f"أبرز العوامل المرصودة:\n{drivers}\n\n"
            f"الإجراءات والتدخلات الموصى بها:\n{interventions}\n\n"
            f"رابط التقرير الكامل داخل المنصة: {report_link}\n"
            f"(ملف التقرير المفصّل PDF مرفق مع هذه الرسالة)."
        )
    else:
        msg = (
            f"Hello {advisor.name if advisor else ''},\n\n"
            f"Here is the detailed advising briefing for {student_label}:\n"
            f"- Risk Tier: {tier_str} ({prob_str})\n"
            f"- Pass Rate: Sem 1 ({student.sem1_pass_rate * 100:.0f}%) -> Sem 2 ({student.sem2_pass_rate * 100:.0f}%)\n\n"
            f"Key Observed Drivers:\n{drivers}\n\n"
            f"Recommended Interventions & Next Steps:\n{interventions}\n\n"
            f"Full Report Link: {report_link}\n"
            f"(The complete Advisor Briefing PDF is attached to this message)."
        )
    return subject, msg, pdf_filename


@router.post("/students/{student_id}/send-in-app/preview")
def preview_in_app_report(
    student_id: str,
    payload: InAppReportPreviewRequest,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> dict:
    student, pred, active_case, _notes, advisor = _load_student_context(db, student_id)
    _assert_can_send_for_student(db, current_user, student, active_case)

    recipient_name = ""
    recipient_user: User | None = None
    if payload.recipient_role == "student":
        recipient_user = db.scalar(
            select(User).where(User.student_id == student.id, User.is_active.is_(True))
        )
        recipient_name = student.full_name or student.external_student_id
    else:
        if advisor is None:
            raise AppError(
                code="ASSIGNEE_REQUIRED",
                message="No advisor is assigned to this student yet. Assign a professor first.",
                status_code=409,
            )
        recipient_user = advisor
        recipient_name = advisor.name

    subject, message, pdf_filename = _build_in_app_report_draft(
        student, pred, advisor, current_user, payload.recipient_role, payload.lang
    )
    return {
        "student_id": student.id,
        "recipient_role": payload.recipient_role,
        "recipient_name": recipient_name,
        "has_recipient_account": recipient_user is not None,
        "subject": subject,
        "message": message,
        "pdf_filename": pdf_filename,
        "report_link": (
            "/student-portal" if payload.recipient_role == "student" else f"/students/{student.id}/report"
        ),
    }


@router.post("/students/{student_id}/send-in-app", status_code=201)
def send_in_app_report(
    student_id: str,
    payload: InAppReportSendRequest,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> dict:
    student, pred, active_case, notes, advisor = _load_student_context(db, student_id)
    _assert_can_send_for_student(db, current_user, student, active_case)

    if payload.recipient_role == "student":
        recipient_user = db.scalar(
            select(User).where(User.student_id == student.id, User.is_active.is_(True))
        )
        if recipient_user is None:
            raise AppError(
                code="STUDENT_ACCOUNT_REQUIRED",
                message="This student does not have an active portal account yet. Create a student account first or send by email.",
                status_code=409,
            )
        thread_type = "admin_student" if current_user.role == "admin" else "professor_student"
        pdf_bytes = generate_student_feedback_pdf(student, advisor or current_user, lang=payload.lang)
        pdf_filename = f"acadion-student-support-{student.external_student_id}.pdf"
        notif_link = "/messages"
    else:
        if advisor is None:
            raise AppError(
                code="ASSIGNEE_REQUIRED",
                message="No advisor is assigned to this student yet. Assign a professor first.",
                status_code=409,
            )
        recipient_user = advisor
        thread_type = "admin_professor"
        pdf_bytes = generate_advisor_report_pdf(student, pred, active_case, notes, advisor, lang=payload.lang)
        pdf_filename = f"acadion-advisor-briefing-{student.external_student_id}.pdf"
        notif_link = f"/students/{student.id}/report"

    # Find or create in-app message thread
    thread: MessageThread | None = None
    if recipient_user.id != current_user.id:
        thread = db.scalar(
            select(MessageThread).where(
                MessageThread.thread_type == thread_type,
                MessageThread.student_id == (student.id if payload.recipient_role == "student" else None),
                or_(
                    and_(
                        MessageThread.participant_a_id == current_user.id,
                        MessageThread.participant_b_id == recipient_user.id,
                    ),
                    and_(
                        MessageThread.participant_a_id == recipient_user.id,
                        MessageThread.participant_b_id == current_user.id,
                    ),
                ),
            )
        )
        if thread is None:
            thread = MessageThread(
                thread_type=thread_type,
                student_id=student.id if payload.recipient_role == "student" else None,
                participant_a_id=current_user.id,
                participant_b_id=recipient_user.id,
                subject=payload.subject.strip(),
                last_message_at=utcnow(),
            )
            db.add(thread)
            db.flush()
        else:
            thread.last_message_at = utcnow()

    msg = Message(
        thread_id=thread.id if thread else None,
        student_id=student.id,
        sender_id=current_user.id,
        recipient_id=recipient_user.id,
        body=payload.message.strip(),
        is_read=False,
    )
    db.add(msg)
    db.flush()

    # Save generated PDF as a private message attachment
    _MSG_ATTACHMENT_ROOT.mkdir(parents=True, exist_ok=True)
    stored_name = f"{uuid.uuid4().hex}_{pdf_filename}"
    (_MSG_ATTACHMENT_ROOT / stored_name).write_bytes(pdf_bytes)
    att = MessageAttachment(
        message_id=msg.id,
        original_filename=pdf_filename,
        stored_filename=stored_name,
        content_type="application/pdf",
        size_bytes=len(pdf_bytes),
        uploaded_by=current_user.id,
    )
    db.add(att)

    db.add(
        Notification(
            user_id=recipient_user.id,
            title=payload.subject.strip()[:160],
            body=payload.message.strip()[:220],
            kind="report",
            link=notif_link,
        )
    )
    record_audit_log(
        db,
        actor_id=current_user.id,
        action="report.in_app_send",
        entity_type="student",
        entity_id=student.id,
        metadata={
            "recipient_role": payload.recipient_role,
            "recipient_user_id": recipient_user.id,
            "thread_id": thread.id if thread else None,
            "pdf_filename": pdf_filename,
        },
    )
    db.commit()
    return {
        "sent": True,
        "thread_id": thread.id if thread else None,
        "message_id": msg.id,
        "attachment_id": att.id,
        "pdf_filename": pdf_filename,
        "recipient_name": recipient_user.name,
    }
