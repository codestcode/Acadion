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
