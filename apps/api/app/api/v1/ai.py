"""AI Assistant router (strictly separated from ML prediction scores):
- Professor drafting studio (draft -> edit -> approve -> send) with audit logging
- Student AI Study Coach chat with crisis guardrail and visibility disclosure
"""

import json
from typing import Any, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.api.deps import assert_staff_can_access_student, get_current_user, require_roles
from app.core.errors import AppError
from app.db.base import utcnow
from app.db.models import (
    AcademicCheckin,
    AIChatMessage,
    AIGeneration,
    Case,
    CaseNote,
    Major,
    Message,
    MessageThread,
    Notification,
    Prediction,
    Student,
    StudentGoal,
    StudentTask,
    User,
)
from app.db.session import get_db
from app.services.audit_service import record_audit_log
from app.services.llm_service import (
    build_anonymized_student_context,
    build_crisis_response,
    check_llm_rate_limit,
    detect_crisis_signal,
    llm_orchestrator,
)

router = APIRouter(prefix="/ai", tags=["AI Assistant"])

STUDENT_VISIBILITY_NOTICE_EN = (
    "Privacy notice: Your study-coach chats are private to your account. "
    "No risk scores are shared here. If a message signals serious distress or self-harm, "
    "safety resources are shown and university student support may be notified to help keep you safe."
)
STUDENT_VISIBILITY_NOTICE_AR = (
    "إشعار الخصوصية: محادثاتك مع المساعد الدراسي خاصة بحسابك ولا تحتوي على أي درجات خطورة. "
    "في حال احتوت الرسالة على مؤشرات ضيق شديد أو إيذاء للنفس، ستظهر لك موارد دعم فوري وقد يُبلَّغ فريق الدعم الطلابي بالجامعة حفاظاً على سلامتك."
)


class ProfessorDraftRequest(BaseModel):
    student_id: str
    generation_type: Literal["advisor_report", "student_report", "outreach_message", "support_plan"]
    lang: Literal["en", "ar"] = "en"
    extra_instructions: str | None = Field(default=None, max_length=600)


class DraftUpdateRequest(BaseModel):
    edited_content: str = Field(min_length=5, max_length=12000)
    approve: bool = False


class StudentChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    lang: Literal["en", "ar"] = "en"


def _professor_system_prompt(gen_type: str, lang: str) -> str:
    lang_label = "Modern Standard Arabic" if lang == "ar" else "clear, warm English"
    task_map = {
        "advisor_report": "Draft a concise, objective internal academic advisor briefing.",
        "student_report": "Draft a supportive, encouraging student feedback note. NEVER use words like 'you will drop out' or raw percentages.",
        "outreach_message": "Draft a short, friendly outreach message inviting the student to a check-in meeting.",
        "support_plan": "Draft a practical 3-week academic support plan with concrete steps.",
    }
    return (
        f"You are an ethical university advising assistant for ACADION. Write in {lang_label}. "
        f"{task_map[gen_type]} "
        "CRITICAL RULES: The ML risk score is fixed and you must NEVER change it or make automated decisions. "
        "Predictions only support human advisor judgment. Do not invent names, IDs, or facts not present in the context."
    )


def _student_system_prompt(lang: str) -> str:
    lang_label = "Modern Standard Arabic" if lang == "ar" else "clear, friendly English"
    return (
        f"You are ACADION's supportive AI Study Coach for first-year university students. Write in {lang_label}. "
        "Help build realistic weekly study plans, break down tasks, explain proven study techniques, and point to university resources. "
        "CRITICAL RULES: NEVER mention dropout risk, probabilities, risk tiers, or ML models. "
        "You are NOT a therapist or doctor; keep advice practical and academic."
    )


@router.post("/professor/draft", status_code=201)
async def create_professor_draft(
    payload: ProfessorDraftRequest,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    student = db.get(Student, payload.student_id)
    if student is None or student.deleted_at is not None:
        raise AppError(code="STUDENT_NOT_FOUND", message="Student not found.", status_code=404)
    # Check permissions BEFORE building any context!
    assert_staff_can_access_student(db, current_user, student)

    if not check_llm_rate_limit(current_user.id):
        raise AppError(
            code="RATE_LIMITED",
            message="Hourly AI drafting limit reached. Please try again later.",
            status_code=429,
        )

    major = db.get(Major, student.major_id) if student.major_id else None
    pred = db.get(Prediction, student.latest_prediction_id) if student.latest_prediction_id else None
    checkins = list(
        db.scalars(
            select(AcademicCheckin)
            .where(AcademicCheckin.student_id == student.id)
            .order_by(AcademicCheckin.created_at.desc())
            .limit(3)
        ).all()
    )
    anon_ctx = build_anonymized_student_context(
        student, major, audience="professor", prediction=pred, checkins=checkins
    )
    user_prompt = f"Anonymized academic context (no PII):\n{json.dumps(anon_ctx, ensure_ascii=False)}"
    if payload.extra_instructions:
        user_prompt += f"\n\nAdvisor instructions: {payload.extra_instructions.strip()}"

    draft_text, provider_name, model_used = await llm_orchestrator.generate_with_fallback(
        kind=payload.generation_type,
        lang=payload.lang,
        system_prompt=_professor_system_prompt(payload.generation_type, payload.lang),
        messages=[{"role": "user", "content": user_prompt}],
        context=anon_ctx,
    )

    gen = AIGeneration(
        student_id=student.id,
        created_by=current_user.id,
        generation_type=payload.generation_type,
        provider=provider_name,
        model_used=model_used,
        language=payload.lang,
        draft_content=draft_text,
        edited_content=draft_text,
        status="draft",
    )
    db.add(gen)
    db.flush()
    record_audit_log(
        db,
        actor_id=current_user.id,
        action="ai.draft.generate",
        entity_type="ai_generation",
        entity_id=gen.id,
        metadata={
            "student_id": student.id,
            "generation_type": gen.generation_type,
            "provider": provider_name,
            "model_used": model_used,
        },
    )
    db.commit()
    db.refresh(gen)
    return {
        "id": gen.id,
        "student_id": gen.student_id,
        "generation_type": gen.generation_type,
        "provider": gen.provider,
        "model_used": gen.model_used,
        "language": gen.language,
        "draft_content": gen.draft_content,
        "edited_content": gen.edited_content,
        "status": gen.status,
        "created_at": gen.created_at.isoformat(),
    }


@router.get("/professor/drafts/{student_id}")
def list_professor_drafts(
    student_id: str,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    student = db.get(Student, student_id)
    if student is None or student.deleted_at is not None:
        raise AppError(code="STUDENT_NOT_FOUND", message="Student not found.", status_code=404)
    assert_staff_can_access_student(db, current_user, student)

    rows = list(
        db.scalars(
            select(AIGeneration)
            .where(AIGeneration.student_id == student.id)
            .order_by(AIGeneration.created_at.desc())
            .limit(30)
        ).all()
    )
    return [
        {
            "id": d.id,
            "generation_type": d.generation_type,
            "provider": d.provider,
            "model_used": d.model_used,
            "language": d.language,
            "draft_content": d.draft_content,
            "edited_content": d.edited_content,
            "status": d.status,
            "approved_by": d.approved_by,
            "approved_at": d.approved_at.isoformat() if d.approved_at else None,
            "created_at": d.created_at.isoformat(),
        }
        for d in rows
    ]


@router.patch("/professor/drafts/{draft_id}")
def update_or_approve_draft(
    draft_id: str,
    payload: DraftUpdateRequest,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    gen = db.get(AIGeneration, draft_id)
    if gen is None:
        raise AppError(code="DRAFT_NOT_FOUND", message="Draft not found.", status_code=404)
    if gen.student_id:
        student = db.get(Student, gen.student_id)
        if student:
            assert_staff_can_access_student(db, current_user, student)

    gen.edited_content = payload.edited_content.strip()
    if payload.approve:
        gen.status = "approved"
        gen.approved_by = current_user.id
        gen.approved_at = utcnow()
        record_audit_log(
            db,
            actor_id=current_user.id,
            action="ai.draft.approve",
            entity_type="ai_generation",
            entity_id=gen.id,
            metadata={"student_id": gen.student_id, "generation_type": gen.generation_type},
        )
    db.commit()
    db.refresh(gen)
    return {
        "id": gen.id,
        "status": gen.status,
        "edited_content": gen.edited_content,
        "approved_by": gen.approved_by,
        "approved_at": gen.approved_at.isoformat() if gen.approved_at else None,
    }


@router.post("/professor/drafts/{draft_id}/send")
def send_approved_draft(
    draft_id: str,
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    gen = db.get(AIGeneration, draft_id)
    if gen is None:
        raise AppError(code="DRAFT_NOT_FOUND", message="Draft not found.", status_code=404)
    if gen.status not in ("approved", "sent"):
        raise AppError(
            code="APPROVAL_REQUIRED",
            message="You must review and approve this AI draft before sending it.",
            status_code=400,
        )
    student = db.get(Student, gen.student_id) if gen.student_id else None
    if student is None:
        raise AppError(code="STUDENT_NOT_FOUND", message="Student not found.", status_code=404)
    assert_staff_can_access_student(db, current_user, student)

    final_body = (gen.edited_content or gen.draft_content).strip()
    destination = "case_note"

    if gen.generation_type == "advisor_report":
        active_case = db.scalar(
            select(Case).where(
                Case.student_id == student.id,
                Case.status.notin_(["resolved", "dropped_out"]),
            )
        )
        if active_case is None:
            active_case = Case(
                student_id=student.id,
                status="new",
                assignee_id=student.advisor_id or current_user.id,
                created_by=current_user.id,
            )
            db.add(active_case)
            db.flush()
        db.add(CaseNote(case_id=active_case.id, author_id=current_user.id, body=final_body))
    else:
        destination = "student_message"
        linked_user = db.scalar(select(User).where(User.student_id == student.id))
        thread_id: str | None = None
        if linked_user is not None:
            existing_th = db.scalar(
                select(MessageThread).where(
                    MessageThread.thread_type == "professor_student",
                    MessageThread.student_id == student.id,
                    or_(
                        and_(
                            MessageThread.participant_a_id == current_user.id,
                            MessageThread.participant_b_id == linked_user.id,
                        ),
                        and_(
                            MessageThread.participant_a_id == linked_user.id,
                            MessageThread.participant_b_id == current_user.id,
                        ),
                    ),
                )
            )
            if existing_th is None:
                existing_th = MessageThread(
                    thread_type="professor_student",
                    student_id=student.id,
                    participant_a_id=current_user.id,
                    participant_b_id=linked_user.id,
                    subject="Academic Support Update",
                    last_message_at=utcnow(),
                )
                db.add(existing_th)
                db.flush()
            else:
                existing_th.last_message_at = utcnow()
            thread_id = existing_th.id
            db.add(
                Notification(
                    user_id=linked_user.id,
                    title=f"Message from {current_user.name}",
                    body=final_body[:180],
                    kind="message",
                    link="/messages",
                )
            )
        db.add(
            Message(
                thread_id=thread_id,
                student_id=student.id,
                sender_id=current_user.id,
                recipient_id=linked_user.id if linked_user else None,
                body=final_body,
                is_read=False,
            )
        )

    gen.status = "sent"
    record_audit_log(
        db,
        actor_id=current_user.id,
        action="ai.draft.send",
        entity_type="ai_generation",
        entity_id=gen.id,
        metadata={"student_id": student.id, "destination": destination},
    )
    db.commit()
    return {"id": gen.id, "status": gen.status, "destination": destination}


@router.get("/student/chat/history")
def get_student_chat_history(
    lang: Literal["en", "ar"] = Query(default="en"),
    current_user: User = Depends(require_roles("viewer")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    rows = list(
        db.scalars(
            select(AIChatMessage)
            .where(AIChatMessage.user_id == current_user.id)
            .order_by(AIChatMessage.created_at.asc())
            .limit(60)
        ).all()
    )
    return {
        "privacy_notice": STUDENT_VISIBILITY_NOTICE_AR if lang == "ar" else STUDENT_VISIBILITY_NOTICE_EN,
        "messages": [
            {
                "id": m.id,
                "role": m.role,
                "content": m.content,
                "provider": m.provider,
                "crisis_flagged": m.crisis_flagged,
                "created_at": m.created_at.isoformat(),
            }
            for m in rows
        ],
    }


@router.post("/student/chat")
async def student_ai_chat(
    payload: StudentChatRequest,
    current_user: User = Depends(require_roles("viewer")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    if not current_user.student_id:
        raise AppError(
            code="STUDENT_LINK_REQUIRED",
            message="Your account is not yet linked to a student profile.",
            status_code=403,
        )
    student = db.get(Student, current_user.student_id)
    if student is None or student.deleted_at is not None:
        raise AppError(code="STUDENT_NOT_FOUND", message="Student profile not found.", status_code=404)

    if not check_llm_rate_limit(current_user.id):
        raise AppError(
            code="RATE_LIMITED",
            message="You reached the hourly chat limit. Please try again soon.",
            status_code=429,
        )

    user_msg_text = payload.message.strip()
    is_crisis = detect_crisis_signal(user_msg_text)

    db.add(
        AIChatMessage(
            user_id=current_user.id,
            student_id=student.id,
            role="user",
            content=user_msg_text,
            crisis_flagged=is_crisis,
        )
    )

    if is_crisis:
        reply = build_crisis_response(payload.lang)
        provider_name = "crisis_guardrail"
        if student.advisor_id:
            db.add(
                Notification(
                    user_id=student.advisor_id,
                    title="Student Wellbeing Safety Alert",
                    body="A student message triggered the wellbeing safety guardrail. Please check in gently and connect them with counseling support.",
                    kind="wellbeing_alert",
                    link=f"/students/{student.id}",
                )
            )
    else:
        major = db.get(Major, student.major_id) if student.major_id else None
        tasks = list(
            db.scalars(select(StudentTask).where(StudentTask.student_id == student.id)).all()
        )
        goals = list(
            db.scalars(select(StudentGoal).where(StudentGoal.student_id == student.id)).all()
        )
        anon_ctx = build_anonymized_student_context(
            student, major, audience="student", tasks=tasks, goals=goals
        )
        recent = list(
            db.scalars(
                select(AIChatMessage)
                .where(AIChatMessage.user_id == current_user.id)
                .order_by(AIChatMessage.created_at.desc())
                .limit(6)
            ).all()
        )
        history_msgs = [
            {"role": m.role, "content": m.content} for m in reversed(recent)
        ]
        history_msgs.append(
            {
                "role": "user",
                "content": f"{user_msg_text}\n\n[Anonymized study context: {json.dumps(anon_ctx, ensure_ascii=False)}]",
            }
        )
        reply, provider_name, _ = await llm_orchestrator.generate_with_fallback(
            kind="student_chat",
            lang=payload.lang,
            system_prompt=_student_system_prompt(payload.lang),
            messages=history_msgs,
            context=anon_ctx,
        )

    assistant_entry = AIChatMessage(
        user_id=current_user.id,
        student_id=student.id,
        role="assistant",
        content=reply,
        provider=provider_name,
        crisis_flagged=is_crisis,
    )
    db.add(assistant_entry)
    db.commit()
    db.refresh(assistant_entry)
    return {
        "id": assistant_entry.id,
        "role": "assistant",
        "content": reply,
        "provider": provider_name,
        "crisis_flagged": is_crisis,
        "privacy_notice": (
            STUDENT_VISIBILITY_NOTICE_AR if payload.lang == "ar" else STUDENT_VISIBILITY_NOTICE_EN
        ),
        "created_at": assistant_entry.created_at.isoformat(),
    }
