"""Backend A4 PDF report downloads and confirm-before-send email workflow."""

from typing import Literal

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_accessible_cohort_ids, get_current_user, require_roles
from app.core.config import get_settings
from app.core.errors import AppError
from app.db.models import Case, CaseNote, EmailLog, Prediction, Student, User
from app.db.session import get_db
from app.services.audit_service import record_audit_log
from app.services.email_service import send_email_with_pdf
from app.services.pdf_generator import generate_advisor_report_pdf, generate_student_feedback_pdf
from app.services.student_feedback import build_student_feedback

router = APIRouter(prefix="/reports", tags=["Reports & Email"])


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
    """Only admins or the assigned professor/advisor may preview or send feedback emails."""
    if user.role == "admin":
        return
    if user.role != "advisor":
        raise AppError(
            code="FORBIDDEN",
            message="Only administrators and assigned professors can send feedback emails.",
            status_code=403,
        )
    assigned_advisor_id = (active_case.assignee_id if active_case else None) or student.advisor_id
    if assigned_advisor_id is not None and assigned_advisor_id != user.id:
        raise AppError(
            code="FORBIDDEN",
            message="Only the assigned professor or an administrator can send emails for this student.",
            status_code=403,
        )
    allowed = set(get_accessible_cohort_ids(db, user))
    if student.cohort_id not in allowed and student.advisor_id != user.id:
        raise AppError(code="FORBIDDEN", message="You do not have access to this student.", status_code=403)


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
        allowed = set(get_accessible_cohort_ids(db, current_user))
        if student.cohort_id not in allowed and student.advisor_id != current_user.id:
            raise AppError(code="FORBIDDEN", message="Student not accessible.", status_code=403)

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
