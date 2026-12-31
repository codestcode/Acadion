"""Comprehensive tests for ACADION Connected 3-Role Workflow + Unified Messaging + LLM Assistant."""

import asyncio
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.core.security import hash_password
from app.db.models import AuditLog, Cohort, Major, ProfessorMajor, Student, User
from app.db.session import SessionLocal
from app.services.llm_service import (
    LLMOrchestrator,
    build_anonymized_student_context,
    clear_llm_rate_limits,
    detect_crisis_signal,
)
from tests.conftest import login_and_get_headers

BASE_FEATURES = {
    "marital_status": 1,
    "application_mode": 17,
    "application_order": 1,
    "course": 9119,
    "daytime_evening_attendance": 1,
    "previous_qualification": 1,
    "previous_qualification_grade": 130.0,
    "nationality": 1,
    "mothers_qualification": 19,
    "fathers_qualification": 19,
    "mothers_occupation": 5,
    "fathers_occupation": 5,
    "admission_grade": 132.0,
    "displaced": 0,
    "educational_special_needs": 0,
    "debtor": 1,
    "tuition_fees_up_to_date": 0,
    "gender": 1,
    "scholarship_holder": 0,
    "age_at_enrollment": 21,
    "international": 0,
    "cu_1st_sem_credited": 0,
    "cu_1st_sem_enrolled": 6,
    "cu_1st_sem_evaluations": 6,
    "cu_1st_sem_approved": 5,
    "cu_1st_sem_grade": 13.0,
    "cu_1st_sem_without_evaluations": 0,
    "cu_2nd_sem_credited": 0,
    "cu_2nd_sem_enrolled": 6,
    "cu_2nd_sem_evaluations": 6,
    "cu_2nd_sem_approved": 2,
    "cu_2nd_sem_grade": 10.0,
    "cu_2nd_sem_without_evaluations": 0,
    "unemployment_rate": 10.8,
    "inflation_rate": 1.4,
    "gdp": 1.74,
}


def _make_user(email: str, role: str, student_id: str | None = None, name: str | None = None) -> str:
    with SessionLocal() as db:
        u = User(
            name=name or email.split("@")[0],
            email=email,
            password_hash=hash_password("TestPass123!"),
            role=role,
            status="active",
            is_active=True,
            student_id=student_id,
        )
        db.add(u)
        db.commit()
        db.refresh(u)
        return u.id


def test_majors_assignment_strict_rbac_and_reassignment_revocation(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    admin_id = client.get("/api/v1/auth/me", headers=admin_headers).json()["id"]

    # 1. Create two majors: one standard (UCI 9119) and one custom (no UCI code)
    m_x_resp = client.post(
        "/api/v1/majors",
        json={
            "code": "TST-INF",
            "name_en": "Test Informatics",
            "name_ar": "معلوماتية تجريبية",
            "uci_course_code": 9119,
        },
        headers=admin_headers,
    )
    assert m_x_resp.status_code == 201, m_x_resp.text
    major_x_id = m_x_resp.json()["id"]

    m_y_resp = client.post(
        "/api/v1/majors",
        json={
            "code": "TST-AI",
            "name_en": "Custom AI Engineering",
            "name_ar": "هندسة الذكاء الاصطناعي",
        },
        headers=admin_headers,
    )
    assert m_y_resp.status_code == 201, m_y_resp.text
    major_y_id = m_y_resp.json()["id"]
    assert m_y_resp.json()["has_training_data"] is False

    # 2. Create two professors & seed two students
    prof_a_id = _make_user("profa-wf@acadion.edu", "advisor", name="Prof A")
    prof_b_id = _make_user("profb-wf@acadion.edu", "advisor", name="Prof B")
    prof_a_headers = login_and_get_headers(client, "profa-wf@acadion.edu", "TestPass123!")
    prof_b_headers = login_and_get_headers(client, "profb-wf@acadion.edu", "TestPass123!")

    # Link Prof A to Major X ONLY; link Prof B to both Major X and Major Y
    r1 = client.put(f"/api/v1/majors/{major_x_id}/professors", json={"professor_ids": [prof_a_id, prof_b_id]}, headers=admin_headers)
    assert r1.status_code == 200
    r2 = client.put(f"/api/v1/majors/{major_y_id}/professors", json={"professor_ids": [prof_b_id]}, headers=admin_headers)
    assert r2.status_code == 200

    with SessionLocal() as db:
        cohort = Cohort(name="WF-Cohort", academic_year="2026-2027", is_demo=False, created_by=admin_id)
        db.add(cohort)
        db.flush()
        st_x = Student(
            external_student_id="WF-STU-X",
            email="wf-stux@test.edu",
            cohort_id=cohort.id,
            major_id=major_x_id,
            features=dict(BASE_FEATURES),
            course=9119,
            debtor=1,
            tuition_fees_up_to_date=0,
            scholarship_holder=0,
            age_at_enrollment=21,
            sem1_pass_rate=0.83,
            sem2_pass_rate=0.33,
        )
        custom_features = dict(BASE_FEATURES)
        custom_features["course"] = 99999  # unseen custom major code
        st_y = Student(
            external_student_id="WF-STU-Y",
            email="wf-stuy@test.edu",
            cohort_id=cohort.id,
            major_id=major_y_id,
            features=custom_features,
            course=99999,
            debtor=0,
            tuition_fees_up_to_date=1,
            scholarship_holder=1,
            age_at_enrollment=19,
            sem1_pass_rate=0.9,
            sem2_pass_rate=0.9,
        )
        db.add_all([st_x, st_y])
        db.commit()
        st_x_id, st_y_id = st_x.id, st_y.id

    # 3. Hard-delete major WITH students must fail (409)
    del_resp = client.delete(f"/api/v1/majors/{major_x_id}", headers=admin_headers)
    assert del_resp.status_code == 409

    # 4. Assigning Major Y student to Prof A (not linked to Major Y) must fail (400)
    bad_assign = client.post(
        "/api/v1/admin/assignments",
        json={"student_ids": [st_y_id], "advisor_id": prof_a_id},
        headers=admin_headers,
    )
    assert bad_assign.status_code == 400
    assert bad_assign.json()["code"] == "PROFESSOR_MAJOR_MISMATCH"

    # 5. Assign Major X student to Prof A (valid!)
    ok_assign = client.post(
        "/api/v1/admin/assignments",
        json={"student_ids": [st_x_id], "advisor_id": prof_a_id, "reason": "Initial advising"},
        headers=admin_headers,
    )
    assert ok_assign.status_code == 200
    assert ok_assign.json()["assigned_count"] == 1

    # 6. Prof A can access ST-X, Prof B gets 403 on ST-X (and does NOT see ST-X in list/analytics)
    assert client.get(f"/api/v1/students/{st_x_id}", headers=prof_a_headers).status_code == 200
    assert client.get(f"/api/v1/students/{st_x_id}", headers=prof_b_headers).status_code == 403
    assert client.get(f"/api/v1/portal/students/{st_x_id}/workspace", headers=prof_b_headers).status_code == 403
    assert client.get(f"/api/v1/reports/students/{st_x_id}/pdf?version=advisor", headers=prof_b_headers).status_code == 403
    b_list = client.get("/api/v1/students", headers=prof_b_headers).json()["items"]
    assert all(item["id"] != st_x_id for item in b_list)

    # 7. Predict for custom major student returns limited_reliability=True without faking stats
    custom_features = dict(BASE_FEATURES)
    custom_features["course"] = 99999
    pred_resp = client.post("/api/v1/predict/lightgbm", json=custom_features, headers=admin_headers)
    assert pred_resp.status_code == 200, pred_resp.text
    assert pred_resp.json()["limited_reliability"] is True
    assert "baseline" in (pred_resp.json()["reliability_reason"] or "").lower()

    # 8. Student portal isolation + slot booking + help request
    student_user_id = _make_user("stux-user@acadion.edu", "viewer", student_id=st_x_id, name="Student X")
    stu_headers = login_and_get_headers(client, "stux-user@acadion.edu", "TestPass123!")

    # Create slot as Prof A, book as Student X
    starts = (datetime.now(timezone.utc) + timedelta(days=2)).isoformat()
    ends = (datetime.now(timezone.utc) + timedelta(days=2, minutes=30)).isoformat()
    slot_resp = client.post(
        "/api/v1/portal/slots",
        json={"starts_at": starts, "ends_at": ends, "location": "Room 101"},
        headers=prof_a_headers,
    )
    assert slot_resp.status_code == 201
    slot_id = slot_resp.json()["id"]
    book_resp = client.post(
        f"/api/v1/portal/slots/{slot_id}/book",
        json={"topic": "Study check-in"},
        headers=stu_headers,
    )
    assert book_resp.status_code == 201

    # Help request alerts Prof A
    help_resp = client.post(
        "/api/v1/portal/help-requests",
        json={"category": "academic", "message": "I am struggling with calculus homework this week."},
        headers=stu_headers,
    )
    assert help_resp.status_code == 201

    # Student portal NEVER leaks raw risk % or model names
    portal_me = client.get("/api/v1/portal/me", headers=stu_headers)
    assert portal_me.status_code == 200
    body_text = portal_me.text.lower()
    assert "dropout_probability" not in body_text
    assert "model_name" not in body_text
    # Student cannot access advisor PDF, students list, cases, or admin
    assert client.get(f"/api/v1/reports/students/{st_x_id}/pdf?version=advisor", headers=stu_headers).status_code == 403
    assert client.get(f"/api/v1/reports/students/{st_x_id}/pdf?version=student", headers=stu_headers).status_code == 200
    assert client.get("/api/v1/students", headers=stu_headers).status_code == 403
    assert client.get("/api/v1/cases", headers=stu_headers).status_code == 403

    # 9. Messaging: Prof A <-> Student X + attachment validation + unread count
    th_resp = client.post(
        "/api/v1/messaging/threads",
        json={"recipient_id": student_user_id, "subject": "Check-in"},
        headers=prof_a_headers,
    )
    assert th_resp.status_code == 201, th_resp.text
    thread_id = th_resp.json()["id"]

    # Disallowed attachment extension (.exe) must fail with 400
    bad_att = client.post(
        f"/api/v1/messaging/threads/{thread_id}/messages",
        data={"body": "bad file test"},
        files={"file": ("malware.exe", b"MZ1234", "application/octet-stream")},
        headers=prof_a_headers,
    )
    assert bad_att.status_code == 400

    # Valid attachment (.txt) succeeds and increments unread count for Student X
    ok_msg = client.post(
        f"/api/v1/messaging/threads/{thread_id}/messages",
        data={"body": "Here is your study checklist."},
        files={"file": ("checklist.txt", b"Step 1: Review notes", "text/plain")},
        headers=prof_a_headers,
    )
    assert ok_msg.status_code == 201
    att_id = ok_msg.json()["attachments"][0]["id"]
    assert client.get("/api/v1/messaging/unread-count", headers=stu_headers).json()["unread_messages"] >= 1
    assert client.get(f"/api/v1/messaging/attachments/{att_id}/download", headers=stu_headers).status_code == 200
    # Reading messages clears unread count
    assert client.get(f"/api/v1/messaging/threads/{thread_id}/messages", headers=stu_headers).status_code == 200
    assert client.get("/api/v1/messaging/unread-count", headers=stu_headers).json()["unread_messages"] == 0

    # Admin <-> Prof A AND Admin <-> Student messaging allowed; Student <-> Prof B (unassigned) forbidden
    admin_th = client.post(
        "/api/v1/messaging/threads",
        json={"recipient_id": prof_a_id, "subject": "Faculty sync"},
        headers=admin_headers,
    )
    assert admin_th.status_code == 201
    admin_stu_th = client.post(
        "/api/v1/messaging/threads",
        json={"recipient_id": student_user_id, "subject": "Admin check-in"},
        headers=admin_headers,
    )
    assert admin_stu_th.status_code == 201
    assert admin_stu_th.json()["thread_type"] == "admin_student"
    forbidden_th = client.post(
        "/api/v1/messaging/threads",
        json={"recipient_id": prof_b_id},
        headers=stu_headers,
    )
    assert forbidden_th.status_code == 403

    # Create named student directly from Predict and search by BOTH full_name and code
    created_pred_st = client.post(
        "/api/v1/students/with-prediction",
        json={
            "full_name": "Nadia Al-Mansoor",
            "external_student_id": "PRED-26-777",
            "model": "lightgbm",
            "features": BASE_FEATURES,
        },
        headers=admin_headers,
    )
    assert created_pred_st.status_code == 201, created_pred_st.text
    assert created_pred_st.json()["full_name"] == "Nadia Al-Mansoor"
    by_name = client.get("/api/v1/students?search=Al-Mansoor", headers=admin_headers).json()["items"]
    by_code = client.get("/api/v1/students?search=PRED-26-777", headers=admin_headers).json()["items"]
    assert any(item["external_student_id"] == "PRED-26-777" for item in by_name)
    assert any(item["full_name"] == "Nadia Al-Mansoor" for item in by_code)

    # 10. REASSIGNMENT IMMEDIATELY REVOKES PROF A'S ACCESS!
    reassign = client.post(
        "/api/v1/admin/assignments",
        json={"student_ids": [st_x_id], "advisor_id": prof_b_id, "reason": "Reassign test"},
        headers=admin_headers,
    )
    assert reassign.status_code == 200
    assert client.get(f"/api/v1/students/{st_x_id}", headers=prof_a_headers).status_code == 403
    assert client.get(f"/api/v1/portal/students/{st_x_id}/workspace", headers=prof_a_headers).status_code == 403
    assert client.get(f"/api/v1/messaging/threads/{thread_id}/messages", headers=prof_a_headers).status_code == 403
    assert client.get(f"/api/v1/students/{st_x_id}", headers=prof_b_headers).status_code == 200

    # History records transition from Prof A -> Prof B
    hist = client.get(f"/api/v1/admin/assignments/history?student_id={st_x_id}", headers=admin_headers).json()
    assert len(hist) >= 2
    assert hist[0]["from_advisor_id"] == prof_a_id
    assert hist[0]["to_advisor_id"] == prof_b_id

    # Workflow overview returns real stats
    ov = client.get("/api/v1/admin/workflow-overview", headers=admin_headers)
    assert ov.status_code == 200
    assert ov.json()["summary"]["total_students"] >= 2


def test_llm_anonymization_fallback_crisis_guardrail_and_draft_workflow(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    clear_llm_rate_limits()
    admin_id = client.get("/api/v1/auth/me", headers=admin_headers).json()["id"]

    # 1. Context anonymization guarantees zero PII & zero risk leakage for students
    dummy_st = Student(
        id="secret-uuid-999",
        external_student_id="SECRET-EXT-999",
        email="secret@example.edu",
        cohort_id="c1",
        features=dict(BASE_FEATURES),
        course=9119,
        debtor=1,
        tuition_fees_up_to_date=0,
        scholarship_holder=0,
        age_at_enrollment=20,
        sem1_pass_rate=0.83,
        sem2_pass_rate=0.33,
    )
    ctx_student = build_anonymized_student_context(dummy_st, None, audience="student")
    ctx_str = str(ctx_student).lower()
    assert "secret" not in ctx_str
    assert "debtor" not in ctx_str
    assert "risk" not in ctx_str

    # 2. All-providers-fail fallback returns template_fallback cleanly
    class FailingProvider:
        name = "failing"
        model = "fail-1"

        def is_configured(self) -> bool:
            return True

        async def generate(self, **kwargs) -> str:
            raise RuntimeError("Simulated outage")

    orch = LLMOrchestrator(providers=[FailingProvider(), FailingProvider(), FailingProvider()])
    text, prov, _ = asyncio.run(
        orch.generate_with_fallback(
            kind="outreach_message",
            lang="en",
            system_prompt="sys",
            messages=[{"role": "user", "content": "hi"}],
            context=ctx_student,
        )
    )
    assert prov == "template_fallback"
    assert len(text) > 10

    # 3. Crisis guardrail detects EN + AR distress signals
    assert detect_crisis_signal("I feel like hurting myself tonight") is True
    assert detect_crisis_signal("أفكر في الانتحار ولا أستطيع الاحتمال") is True
    assert detect_crisis_signal("How can I organize my exam revision schedule?") is False

    # 4. Seed student + linked user + verify crisis response via API + professor draft/approve/send
    with SessionLocal() as db:
        cohort = Cohort(name="AI-Cohort", academic_year="2026-2027", is_demo=False, created_by=admin_id)
        db.add(cohort)
        db.flush()
        st = Student(
            external_student_id="AI-STU-1",
            email="aistu1@test.edu",
            cohort_id=cohort.id,
            features=dict(BASE_FEATURES),
            course=9119,
            debtor=0,
            tuition_fees_up_to_date=1,
            scholarship_holder=0,
            age_at_enrollment=19,
            sem1_pass_rate=0.83,
            sem2_pass_rate=0.5,
        )
        db.add(st)
        db.commit()
        st_id = st.id

    _make_user("ai-student@acadion.edu", "viewer", student_id=st_id)
    stu_headers = login_and_get_headers(client, "ai-student@acadion.edu", "TestPass123!")

    # Crisis chat triggers immediate guardrail (never calls external LLM)
    crisis_resp = client.post(
        "/api/v1/ai/student/chat",
        json={"message": "I want to end my life", "lang": "en"},
        headers=stu_headers,
    )
    assert crisis_resp.status_code == 200
    assert crisis_resp.json()["crisis_flagged"] is True
    assert crisis_resp.json()["provider"] == "crisis_guardrail"
    assert "not a therapist" in crisis_resp.json()["content"].lower()

    # Professor/Admin draft -> approve -> send workflow
    draft_resp = client.post(
        "/api/v1/ai/professor/draft",
        json={"student_id": st_id, "generation_type": "outreach_message", "lang": "en"},
        headers=admin_headers,
    )
    assert draft_resp.status_code == 201, draft_resp.text
    draft_id = draft_resp.json()["id"]

    # Sending before approval must fail (400)
    assert (
        client.post(f"/api/v1/ai/professor/drafts/{draft_id}/send", headers=admin_headers).status_code
        == 400
    )

    # Approve then send
    app_resp = client.patch(
        f"/api/v1/ai/professor/drafts/{draft_id}",
        json={"edited_content": "Hello, let us meet this week to review your study plan.", "approve": True},
        headers=admin_headers,
    )
    assert app_resp.status_code == 200
    assert app_resp.json()["status"] == "approved"

    send_resp = client.post(
        f"/api/v1/ai/professor/drafts/{draft_id}/send",
        headers=admin_headers,
    )
    assert send_resp.status_code == 200
    assert send_resp.json()["status"] == "sent"

    # Confirm audit log recorded generate, approve, send
    with SessionLocal() as db:
        actions = {
            a.action
            for a in db.query(AuditLog).filter(AuditLog.entity_id == draft_id).all()
        }
        assert {"ai.draft.generate", "ai.draft.approve", "ai.draft.send"}.issubset(actions)
