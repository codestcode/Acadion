"""End-to-end tests for Task 2 (A4 PDFs + Email), Task 3 (RBAC + Assignments + Portals), and Task 4."""

import pyotp
from fastapi.testclient import TestClient

from app.core.security import hash_password
from app.db.models import Cohort, Student, User
from app.db.session import SessionLocal
from app.services.student_feedback import build_student_feedback
from tests.conftest import login_and_get_headers

SAMPLE_FEATURES = {
    "marital_status": 1,
    "application_mode": 17,
    "application_order": 1,
    "course": 9500,
    "daytime_evening_attendance": 1,
    "previous_qualification": 1,
    "previous_qualification_grade": 122.0,
    "nationality": 1,
    "mothers_qualification": 19,
    "fathers_qualification": 19,
    "mothers_occupation": 5,
    "fathers_occupation": 5,
    "admission_grade": 125.0,
    "displaced": 1,
    "educational_special_needs": 0,
    "debtor": 1,
    "tuition_fees_up_to_date": 0,
    "gender": 1,
    "scholarship_holder": 0,
    "age_at_enrollment": 20,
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
    "cu_2nd_sem_grade": 10.2,
    "cu_2nd_sem_without_evaluations": 1,
    "unemployment_rate": 10.8,
    "inflation_rate": 1.4,
    "gdp": 1.74,
}


def _create_user(email: str, role: str, password: str = "TestPass123!") -> str:
    with SessionLocal() as db:
        user = User(
            name=email.split("@")[0],
            email=email,
            password_hash=hash_password(password),
            role=role,
            status="active",
            is_active=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        return user.id


def _seed_student(creator_id: str, ext_id: str, advisor_id: str | None = None) -> str:
    with SessionLocal() as db:
        cohort = Cohort(
            name=f"Cohort-{ext_id}",
            academic_year="2026-2027",
            is_demo=False,
            created_by=creator_id,
        )
        db.add(cohort)
        db.flush()
        student = Student(
            external_student_id=ext_id,
            email=f"{ext_id.lower()}@test.acadion.edu",
            advisor_id=advisor_id,
            cohort_id=cohort.id,
            features=dict(SAMPLE_FEATURES),
            course=SAMPLE_FEATURES["course"],
            debtor=SAMPLE_FEATURES["debtor"],
            tuition_fees_up_to_date=SAMPLE_FEATURES["tuition_fees_up_to_date"],
            scholarship_holder=SAMPLE_FEATURES["scholarship_holder"],
            age_at_enrollment=SAMPLE_FEATURES["age_at_enrollment"],
            sem1_pass_rate=0.83,
            sem2_pass_rate=0.33,
        )
        db.add(student)
        db.commit()
        db.refresh(student)
        return student.id


def test_student_and_advisor_pdfs_and_email_workflow(client: TestClient, admin_headers: dict[str, str]):
    admin_id = client.get("/api/v1/auth/me", headers=admin_headers).json()["id"]
    prof_id = _create_user("prof-pdf@acadion.edu", "advisor")
    student_id = _seed_student(admin_id, "STU-PDF-1")

    with SessionLocal() as db:
        student = db.get(Student, student_id)
        prof = db.get(User, prof_id)
        assert student is not None
        fb_en = build_student_feedback(student, prof, lang="en")
        combined = " ".join(
            [fb_en.headline, fb_en.opening_note, *fb_en.going_well, *fb_en.needs_attention]
        ).lower()
        assert "drop out" not in combined
        assert "lightgbm" not in combined
        assert len(fb_en.action_plan) >= 3

    # 1. Real A4 PDFs (English & Arabic)
    res_en = client.get(f"/api/v1/reports/students/{student_id}/pdf?version=student&lang=en", headers=admin_headers)
    assert res_en.status_code == 200
    assert res_en.content.startswith(b"%PDF-")

    res_ar = client.get(f"/api/v1/reports/students/{student_id}/pdf?version=student&lang=ar", headers=admin_headers)
    assert res_ar.status_code == 200
    assert res_ar.content.startswith(b"%PDF-")

    res_adv = client.get(f"/api/v1/reports/students/{student_id}/pdf?version=advisor&lang=en", headers=admin_headers)
    assert res_adv.status_code == 200
    assert res_adv.content.startswith(b"%PDF-")

    # 2. Email preview to advisor when unassigned returns 409 ASSIGNEE_REQUIRED
    no_assignee = client.post(
        f"/api/v1/reports/students/{student_id}/email/preview",
        json={"recipient_role": "advisor", "lang": "en"},
        headers=admin_headers,
    )
    assert no_assignee.status_code == 409
    assert no_assignee.json()["code"] == "ASSIGNEE_REQUIRED"

    # 3. Bulk assign professor, then preview & confirm-send (dry_run)
    assign_res = client.post(
        "/api/v1/admin/assign-students",
        json={"professor_id": prof_id, "student_ids": [student_id]},
        headers=admin_headers,
    )
    assert assign_res.status_code == 200
    assert assign_res.json()["assigned_count"] == 1

    preview = client.post(
        f"/api/v1/reports/students/{student_id}/email/preview",
        json={"recipient_role": "student", "lang": "en"},
        headers=admin_headers,
    )
    assert preview.status_code == 200
    p_data = preview.json()
    assert p_data["delivery_mode"] == "dry_run"
    assert p_data["pdf_filename"].endswith(".pdf")

    sent = client.post(
        f"/api/v1/reports/students/{student_id}/email/send",
        json={
            "recipient_role": "student",
            "recipient_email": "test-only@acadion.edu",
            "subject": p_data["subject"],
            "body": p_data["body"],
            "lang": "en",
        },
        headers=admin_headers,
    )
    assert sent.status_code == 200
    assert sent.json()["status"] == "dry_run"


def test_strict_rbac_for_admin_professor_and_student_roles(client: TestClient, admin_headers: dict[str, str]):
    admin_id = client.get("/api/v1/auth/me", headers=admin_headers).json()["id"]
    prof_a_id = _create_user("profa-rbac@acadion.edu", "advisor")
    prof_b_id = _create_user("profb-rbac@acadion.edu", "advisor")
    student_a_id = _seed_student(admin_id, "STU-RBAC-A", advisor_id=prof_a_id)
    student_b_id = _seed_student(admin_id, "STU-RBAC-B", advisor_id=prof_b_id)

    h_a = login_and_get_headers(client, "profa-rbac@acadion.edu", "TestPass123!")

    # Professor A cannot see Admin-only models, workload, or Professor B's student
    assert client.get("/api/v1/models", headers=h_a).status_code == 403
    assert client.get("/api/v1/admin/workload", headers=h_a).status_code == 403
    assert client.get(f"/api/v1/students/{student_b_id}", headers=h_a).status_code == 403

    # Professor A CAN create a linked Student (viewer) account for assigned student A
    acct = client.post(
        f"/api/v1/portal/students/{student_a_id}/account",
        json={"name": "Student A", "email": "stua-rbac@acadion.edu", "password": "Password123!"},
        headers=h_a,
    )
    assert acct.status_code == 201
    assert acct.json()["student_id"] == student_a_id

    # Professor A CAN record attendance/midterm check-in (separate rule-based warning)
    chk = client.post(
        f"/api/v1/portal/students/{student_a_id}/checkins",
        json={"course_label": "Calculus I", "attendance_rate": 58.0, "midterm_score": 7.5},
        headers=h_a,
    )
    assert chk.status_code == 201
    assert chk.json()["warning_level"] == "urgent"

    # Student A logs in -> sees OWN portal, CANNOT see /students, /models, advisor PDF, or Student B
    h_stu = login_and_get_headers(client, "stua-rbac@acadion.edu", "Password123!")

    me = client.get("/api/v1/portal/me", headers=h_stu)
    assert me.status_code == 200
    me_body = me.json()
    assert me_body["student_id"] == student_a_id
    assert "dropout_probability" not in str(me_body)

    assert client.get("/api/v1/students", headers=h_stu).status_code == 403
    assert client.get("/api/v1/models", headers=h_stu).status_code == 403
    assert client.get(f"/api/v1/reports/students/{student_a_id}/pdf?version=advisor", headers=h_stu).status_code == 403
    assert client.get(f"/api/v1/reports/students/{student_b_id}/pdf?version=student", headers=h_stu).status_code == 403
    assert client.get(f"/api/v1/reports/students/{student_a_id}/pdf?version=student", headers=h_stu).status_code == 200

    # Student private wellbeing & anonymous course help
    wb = client.post(
        "/api/v1/portal/wellbeing",
        json={"mood_score": 3, "stress_level": 4, "note": "Exam week", "shared_with_advisor": False},
        headers=h_stu,
    )
    assert wb.status_code == 201
    assert wb.json()["shared_with_advisor"] is False

    help_res = client.post(
        "/api/v1/portal/course-help",
        json={"topic": "Recursion", "details": "Need extra practice examples"},
        headers=h_stu,
    )
    assert help_res.status_code == 201
    assert help_res.json()["anonymous"] is True

    # Staff 2FA setup & verify (Professor A)
    setup = client.post("/api/v1/auth/2fa/setup", headers=h_a)
    assert setup.status_code == 200
    code = pyotp.TOTP(setup.json()["secret"]).now()
    verify = client.post("/api/v1/auth/2fa/verify", json={"code": code}, headers=h_a)
    assert verify.status_code == 200
    assert verify.json()["totp_enabled"] is True

    # Admin workload, fairness/drift, backup, and Excel (.xlsx) export
    assert client.get("/api/v1/admin/workload", headers=admin_headers).status_code == 200
    assert client.get("/api/v1/admin/fairness-and-drift", headers=admin_headers).status_code == 200
    assert client.get("/api/v1/admin/backup", headers=admin_headers).status_code == 200
    xlsx = client.get("/api/v1/admin/export-excel", headers=admin_headers)
    assert xlsx.status_code == 200
    assert xlsx.content[:2] == b"PK"


def test_model_switching_updates_dashboard_predictions_and_preserves_cases(
    client: TestClient, admin_headers: dict[str, str]
):
    admin_id = client.get("/api/v1/auth/me", headers=admin_headers).json()["id"]
    student_id = _seed_student(admin_id, "STU-MODEL-SW")

    # Open an existing case before switching models (must be preserved!)
    case_res = client.post(
        "/api/v1/cases",
        json={"student_id": student_id},
        headers=admin_headers,
    )
    assert case_res.status_code == 201
    case_id = case_res.json()["id"]

    # 1. Switch to lightgbm -> real inference scores student
    sw1 = client.patch(
        "/api/v1/models/active",
        json={"model_name": "lightgbm"},
        headers=admin_headers,
    )
    assert sw1.status_code == 200, sw1.text
    assert sw1.json()["name"] == "lightgbm"
    stu_lgb = client.get(f"/api/v1/students/{student_id}", headers=admin_headers).json()
    prob_lgb = stu_lgb["latest_prediction"]["dropout_probability"]
    assert stu_lgb["latest_prediction"]["model_name"] == "lightgbm"

    # 2. Switch to confirmed_ensemble -> re-scores student with confirmed_ensemble
    sw2 = client.patch(
        "/api/v1/models/active",
        json={"model_name": "confirmed_ensemble"},
        headers=admin_headers,
    )
    assert sw2.status_code == 200, sw2.text
    assert sw2.json()["name"] == "confirmed_ensemble"
    assert sw2.json()["rescored_count"] >= 1
    stu_conf = client.get(f"/api/v1/students/{student_id}", headers=admin_headers).json()
    assert stu_conf["latest_prediction"]["model_name"] == "confirmed_ensemble"
    assert stu_conf["latest_prediction"]["dropout_probability"] != prob_lgb

    # Overview and /config reflect confirmed_ensemble
    cfg = client.get("/api/v1/config").json()
    assert cfg["default_model"] == "confirmed_ensemble"
    ov = client.get("/api/v1/analytics/overview?is_demo=false", headers=admin_headers).json()
    assert ov["active_model"]["name"] == "confirmed_ensemble"

    # 3. Switching back to lightgbm reuses cached predictions (rescored_count == 0)
    sw3 = client.patch(
        "/api/v1/models/active",
        json={"model_name": "lightgbm"},
        headers=admin_headers,
    )
    assert sw3.status_code == 200
    assert sw3.json()["rescored_count"] == 0
    assert sw3.json()["cached_count"] >= 1

    # 4. Invalid / missing model returns 503 and keeps lightgbm active
    bad = client.patch(
        "/api/v1/models/active",
        json={"model_name": "nonexistent_model"},
        headers=admin_headers,
    )
    assert bad.status_code == 503
    assert client.get("/api/v1/config").json()["default_model"] == "lightgbm"

    # 5. Existing case is still intact!
    case_check = client.get(f"/api/v1/cases/{case_id}", headers=admin_headers)
    assert case_check.status_code == 200
    assert case_check.json()["id"] == case_id
