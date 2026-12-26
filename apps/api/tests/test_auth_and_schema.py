"""Tests for auth, refresh rotation/revocation, RBAC, risk thresholds, and DB constraints."""

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.core.config import get_settings
from app.core.risk import classify_risk, compute_pass_rate
from app.core.security import hash_password
from app.db.models import (
    Case,
    CaseEvent,
    CaseNote,
    Cohort,
    Prediction,
    RefreshToken,
    Student,
    User,
)
from app.db.session import SessionLocal
from app.ml.features import UCI_COLUMN_TO_FIELD

NN_PARITY_PATH = Path(__file__).resolve().parent / "fixtures" / "nn_parity_samples.json"


def test_health_and_config_endpoints(client: TestClient) -> None:
    for path in ("/health", "/api/v1/health"):
        resp = client.get(path)
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] == "ok"
        assert data["database"] == "ok"
        assert all(data["models_loaded"].values())

    cfg = client.get("/api/v1/config")
    assert cfg.status_code == 200
    body = cfg.json()
    assert body["risk_thresholds"] == {"low_max": 0.40, "high_min": 0.70}
    assert body["default_model"] == "lightgbm"


def test_risk_thresholds_and_pass_rate() -> None:
    assert classify_risk(0.0) == "low"
    assert classify_risk(0.3999) == "low"
    assert classify_risk(0.40) == "medium"
    assert classify_risk(0.6999) == "medium"
    assert classify_risk(0.70) == "high"
    assert classify_risk(1.0) == "high"

    assert compute_pass_rate(0, 0) == 0.0
    assert compute_pass_rate(3, 0) == 0.0
    assert compute_pass_rate(3, 6) == 0.5
    assert compute_pass_rate(6, 6) == 1.0


def test_login_refresh_rotation_reuse_detection_and_logout(client: TestClient) -> None:
    settings = get_settings()
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "ADMIN@ACADION.EDU", "password": "AdminPassword123!"},
    )
    assert login_resp.status_code == 200
    login_data = login_resp.json()
    assert login_data["user"]["role"] == "admin"
    assert login_data["user"]["last_login_at"] is not None

    cookie_1 = login_resp.cookies.get(settings.refresh_cookie_name)
    assert cookie_1 is not None

    # Verify raw token is NOT stored in DB
    with SessionLocal() as db:
        tokens = db.scalars(select(RefreshToken)).all()
        assert all(t.token_hash != cookie_1 for t in tokens)

    # Refresh rotates the cookie
    client.cookies.set(settings.refresh_cookie_name, cookie_1)
    refresh_resp = client.post("/api/v1/auth/refresh")
    assert refresh_resp.status_code == 200
    cookie_2 = refresh_resp.cookies.get(settings.refresh_cookie_name)
    assert cookie_2 is not None and cookie_2 != cookie_1

    # Replaying revoked cookie_1 triggers reuse detection and fails
    client.cookies.set(settings.refresh_cookie_name, cookie_1)
    replay_resp = client.post("/api/v1/auth/refresh")
    assert replay_resp.status_code == 401
    assert replay_resp.json()["code"] == "REFRESH_TOKEN_REUSED"

    # Because reuse revoked all active tokens, cookie_2 is also rejected
    client.cookies.set(settings.refresh_cookie_name, cookie_2)
    after_reuse_resp = client.post("/api/v1/auth/refresh")
    assert after_reuse_resp.status_code == 401

    # Fresh login + logout revokes cookie
    login2 = client.post(
        "/api/v1/auth/login",
        json={"email": "advisor1@acadion.edu", "password": "AdvisorPassword123!"},
    )
    assert login2.status_code == 200
    token2 = login2.json()["access_token"]
    cookie_3 = login2.cookies.get(settings.refresh_cookie_name)
    assert cookie_3 is not None

    client.cookies.set(settings.refresh_cookie_name, cookie_3)
    me_resp = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token2}"})
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == "advisor1@acadion.edu"

    logout_resp = client.post("/api/v1/auth/logout", headers={"Authorization": f"Bearer {token2}"})
    assert logout_resp.status_code == 200

    client.cookies.set(settings.refresh_cookie_name, cookie_3)
    post_logout_refresh = client.post("/api/v1/auth/refresh")
    assert post_logout_refresh.status_code == 401


def test_login_rate_limiting(client: TestClient) -> None:
    settings = get_settings()
    for _ in range(settings.login_rate_limit_max_attempts):
        resp = client.post(
            "/api/v1/auth/login",
            json={"email": "advisor2@acadion.edu", "password": "wrong-password"},
        )
        assert resp.status_code == 401

    blocked = client.post(
        "/api/v1/auth/login",
        json={"email": "advisor2@acadion.edu", "password": "AdvisorPassword123!"},
    )
    assert blocked.status_code == 429
    assert blocked.json()["code"] == "RATE_LIMITED"


def test_rbac_on_prediction_endpoints(
    client: TestClient, viewer_headers: dict[str, str], advisor_headers: dict[str, str]
) -> None:
    samples = json.loads(NN_PARITY_PATH.read_text(encoding="utf-8"))
    payload = {UCI_COLUMN_TO_FIELD[k]: v for k, v in samples[0]["features"].items()}

    unauth = client.post("/predict/lightgbm", json=payload)
    assert unauth.status_code == 401

    viewer = client.post("/predict/lightgbm", json=payload, headers=viewer_headers)
    assert viewer.status_code == 403
    assert viewer.json()["code"] == "FORBIDDEN"

    advisor = client.post("/predict/lightgbm", json=payload, headers=advisor_headers)
    assert advisor.status_code == 200


def test_db_constraints_email_case_active_case_and_cascade_purge(client: TestClient) -> None:
    with SessionLocal() as db:
        # 1. Case-insensitive email uniqueness
        dup = User(
            name="Duplicate",
            email="Admin@Acadion.EDU",
            password_hash=hash_password("TestPassword123!"),
            role="advisor",
        )
        db.add(dup)
        with pytest.raises(IntegrityError):
            db.flush()
        db.rollback()

        # 2. Partial unique index on active cases + permanent purge cascade
        admin = db.scalar(select(User).where(User.email == "admin@acadion.edu"))
        assert admin is not None

        cohort = Cohort(name="Cascade Test", academic_year="2026-2027", created_by=admin.id)
        db.add(cohort)
        db.flush()

        student = Student(
            external_student_id="STU-TEST-001",
            cohort_id=cohort.id,
            features={"course": 171},
            course=171,
            debtor=0,
            tuition_fees_up_to_date=1,
            scholarship_holder=0,
            age_at_enrollment=19,
            sem1_pass_rate=0.5,
            sem2_pass_rate=0.5,
        )
        db.add(student)
        db.flush()

        pred = Prediction(
            student_id=student.id,
            model_name="lightgbm",
            model_version="1.0.0",
            dropout_probability=0.82,
            predicted_label="Dropout",
            risk_level="high",
            input_snapshot={"course": 171},
            created_by=admin.id,
        )
        db.add(pred)
        db.flush()
        student.latest_prediction_id = pred.id
        db.flush()

        case1 = Case(
            student_id=student.id,
            status="new",
            recommended_interventions=["Urgent Advisor Follow-Up"],
            risk_at_creation=0.82,
            created_by=admin.id,
        )
        db.add(case1)
        db.flush()

        # Second active case for same student must fail
        case2 = Case(
            student_id=student.id,
            status="in_progress",
            recommended_interventions=[],
            created_by=admin.id,
        )
        db.add(case2)
        with pytest.raises(IntegrityError):
            db.flush()
        db.rollback()

        # Re-create cleanly, resolve first case, and confirm second active case succeeds
        cohort = Cohort(name="Cascade Test 2", academic_year="2026-2027", created_by=admin.id)
        db.add(cohort)
        db.flush()
        student = Student(
            external_student_id="STU-TEST-002",
            cohort_id=cohort.id,
            features={"course": 171},
            course=171,
            debtor=0,
            tuition_fees_up_to_date=1,
            scholarship_holder=0,
            age_at_enrollment=19,
            sem1_pass_rate=0.5,
            sem2_pass_rate=0.5,
        )
        db.add(student)
        db.flush()

        pred = Prediction(
            student_id=student.id,
            model_name="lightgbm",
            model_version="1.0.0",
            dropout_probability=0.82,
            predicted_label="Dropout",
            risk_level="high",
            input_snapshot={"course": 171},
            created_by=admin.id,
        )
        db.add(pred)
        db.flush()
        student.latest_prediction_id = pred.id

        resolved_case = Case(
            student_id=student.id,
            status="resolved",
            recommended_interventions=[],
            created_by=admin.id,
        )
        active_case = Case(
            student_id=student.id,
            status="new",
            recommended_interventions=["Urgent Advisor Follow-Up"],
            created_by=admin.id,
        )
        db.add_all([resolved_case, active_case])
        db.flush()

        db.add(CaseNote(case_id=active_case.id, author_id=admin.id, body="Initial outreach"))
        db.add(CaseEvent(case_id=active_case.id, from_status=None, to_status="new", actor_id=admin.id))
        db.commit()

        cohort_id = cohort.id
        student_id = student.id
        pred_id = pred.id
        case_id = active_case.id

        # Permanent purge of cohort must cascade to student, prediction, cases, notes, events
        db.delete(cohort)
        db.commit()

        assert db.get(Cohort, cohort_id) is None
        assert db.get(Student, student_id) is None
        assert db.get(Prediction, pred_id) is None
        assert db.get(Case, case_id) is None
        assert db.scalars(select(CaseNote).where(CaseNote.case_id == case_id)).all() == []
        assert db.scalars(select(CaseEvent).where(CaseEvent.case_id == case_id)).all() == []


def test_signup_pending_approval_reject_and_rate_limit(
    client: TestClient,
    admin_headers: dict[str, str],
) -> None:
    from app.core.security import signup_rate_limiter

    signup_rate_limiter.clear_all()

    # 1. Client cannot choose their role (extra="forbid" -> 422)
    tampered = client.post(
        "/api/v1/auth/signup",
        json={
            "name": "Sneaky User",
            "email": "sneaky@acadion.edu",
            "password": "StrongPassword123!",
            "role": "admin",
        },
    )
    assert tampered.status_code == 422

    # 2. Valid signup creates PENDING user with no access
    res = client.post(
        "/api/v1/auth/signup",
        json={
            "name": "Dr. Sara Pending",
            "email": "sara.pending@acadion.edu",
            "password": "StrongPassword123!",
        },
    )
    assert res.status_code == 201, res.text
    created = res.json()
    assert created["status"] == "pending"
    assert "access_token" not in created

    # 3. Pending user cannot log in yet
    blocked = client.post(
        "/api/v1/auth/login",
        json={"email": "sara.pending@acadion.edu", "password": "StrongPassword123!"},
    )
    assert blocked.status_code == 403
    assert blocked.json()["code"] == "ACCOUNT_PENDING"

    # 4. Admin lists pending users and approves with advisor role
    pending_list = client.get("/api/v1/users?status=pending", headers=admin_headers)
    assert pending_list.status_code == 200
    assert any(u["id"] == created["id"] for u in pending_list.json())

    approved = client.post(
        f"/api/v1/users/{created['id']}/approve",
        json={"role": "advisor"},
        headers=admin_headers,
    )
    assert approved.status_code == 200, approved.text
    assert approved.json()["status"] == "active"
    assert approved.json()["is_active"] is True
    assert approved.json()["role"] == "advisor"

    # 5. Approved user can now log in
    ok_login = client.post(
        "/api/v1/auth/login",
        json={"email": "sara.pending@acadion.edu", "password": "StrongPassword123!"},
    )
    assert ok_login.status_code == 200
    assert ok_login.json()["user"]["role"] == "advisor"

    # 6. Second signup rejected by admin cannot log in
    res2 = client.post(
        "/api/v1/auth/signup",
        json={
            "name": "Rejected Applicant",
            "email": "rejected@acadion.edu",
            "password": "StrongPassword123!",
        },
    )
    assert res2.status_code == 201
    rej_id = res2.json()["id"]

    rej = client.post(f"/api/v1/users/{rej_id}/reject", headers=admin_headers)
    assert rej.status_code == 200
    assert rej.json()["status"] == "rejected"
    assert rej.json()["is_active"] is False

    rej_login = client.post(
        "/api/v1/auth/login",
        json={"email": "rejected@acadion.edu", "password": "StrongPassword123!"},
    )
    assert rej_login.status_code == 403
    assert rej_login.json()["code"] == "ACCOUNT_DISABLED"

    # 7. Rate limiting after 5 requests from same IP -> 429
    for idx in range(3):
        r_extra = client.post(
            "/api/v1/auth/signup",
            json={
                "name": f"Applicant {idx}",
                "email": f"applicant{idx}@acadion.edu",
                "password": "StrongPassword123!",
            },
        )
        assert r_extra.status_code == 201

    r_limited = client.post(
        "/api/v1/auth/signup",
        json={
            "name": "Too Many",
            "email": "toomany@acadion.edu",
            "password": "StrongPassword123!",
        },
    )
    assert r_limited.status_code == 429
    assert r_limited.json()["code"] == "RATE_LIMITED"
    signup_rate_limiter.clear_all()
