"""Comprehensive tests for Step 3 backend features."""

import csv
import io
import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.db.models import BatchJob, Prediction
from app.db.session import SessionLocal
from app.ml.features import FIELD_TO_UCI_COLUMN, UCI_COLUMN_TO_FIELD

NN_PARITY_PATH = Path(__file__).resolve().parent / "fixtures" / "nn_parity_samples.json"


def _sample_payload(idx: int = 0) -> dict:
    samples = json.loads(NN_PARITY_PATH.read_text(encoding="utf-8"))
    return {UCI_COLUMN_TO_FIELD[k]: v for k, v in samples[idx]["features"].items()}


def _build_csv_bytes(rows: list[dict], *, use_uci_headers: bool = False) -> bytes:
    field_names = list(FIELD_TO_UCI_COLUMN.keys())
    headers = (
        ["external_student_id"] + [FIELD_TO_UCI_COLUMN[f] for f in field_names]
        if use_uci_headers
        else ["external_student_id"] + field_names
    )
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(headers)
    for i, r in enumerate(rows, start=1):
        ext_id = r.get("external_student_id", f"STU-CSV-{i:03d}")
        writer.writerow([ext_id] + [r[f] for f in field_names])
    return buf.getvalue().encode("utf-8")


def test_compare_and_whatif_predictions(
    client: TestClient, advisor_headers: dict[str, str]
) -> None:
    base = _sample_payload(0)

    # Compare all 4 models
    comp = client.post("/api/v1/predict/compare", json=base, headers=advisor_headers)
    assert comp.status_code == 200, comp.text
    comp_data = comp.json()
    assert len(comp_data["results"]) == 4
    assert {r["model"] for r in comp_data["results"]} == {
        "lightgbm",
        "ensemble",
        "mlp",
        "tabular_resnet",
    }
    assert comp_data["agreement"]["dropout_votes"] + comp_data["agreement"]["not_dropout_votes"] == 4

    # What-if simulator (stateless, never saved)
    with SessionLocal() as db:
        before_count = db.query(Prediction).count()

    high_risk_base = dict(base)
    high_risk_base["cu_2nd_sem_enrolled"] = 6
    high_risk_base["cu_2nd_sem_approved"] = 0
    high_risk_base["cu_2nd_sem_grade"] = 0.0
    high_risk_base["tuition_fees_up_to_date"] = 0
    high_risk_base["debtor"] = 1

    whatif = client.post(
        "/api/v1/predict/whatif",
        json={
            "model": "lightgbm",
            "base": high_risk_base,
            "overrides": {
                "cu_2nd_sem_approved": 5,
                "cu_2nd_sem_grade": 13.5,
                "tuition_fees_up_to_date": 1,
                "debtor": 0,
            },
        },
        headers=advisor_headers,
    )
    assert whatif.status_code == 200, whatif.text
    w_data = whatif.json()
    assert w_data["delta_probability"] < 0
    assert w_data["delta_points"] < 0
    assert w_data["after"]["dropout_probability"] < w_data["before"]["dropout_probability"]

    with SessionLocal() as db:
        after_count = db.query(Prediction).count()
    assert after_count == before_count

    # Unknown override field returns 422
    bad_whatif = client.post(
        "/api/v1/predict/whatif",
        json={"model": "lightgbm", "base": base, "overrides": {"nonexistent_col": 1}},
        headers=advisor_headers,
    )
    assert bad_whatif.status_code == 422


def test_csv_validation_batch_screening_export_students_and_analytics(
    client: TestClient, advisor_headers: dict[str, str], admin_headers: dict[str, str]
) -> None:
    # 1. Create cohort
    c_resp = client.post(
        "/api/v1/cohorts",
        json={"name": "Fall 2026 Engineering", "academic_year": "2026-2027"},
        headers=advisor_headers,
    )
    assert c_resp.status_code == 201, c_resp.text
    cohort_id = c_resp.json()["id"]

    # 2. Invalid CSV (missing columns)
    bad_header_csv = b"external_student_id,course\nSTU-1,171\n"
    err_resp = client.post(
        f"/api/v1/cohorts/{cohort_id}/upload",
        files={"file": ("bad.csv", bad_header_csv, "text/csv")},
        headers=advisor_headers,
    )
    assert err_resp.status_code == 200
    assert err_resp.json()["valid"] is False
    assert len(err_resp.json()["errors"]) >= 30

    # 3. Invalid row values -> exact row/column/reason reported
    bad_row = _sample_payload(0)
    bad_row["debtor"] = 9
    bad_row["cu_2nd_sem_grade"] = 25.0
    bad_row_csv = _build_csv_bytes([bad_row])
    row_err_resp = client.post(
        f"/api/v1/cohorts/{cohort_id}/upload",
        files={"file": ("bad_row.csv", bad_row_csv, "text/csv")},
        headers=advisor_headers,
    )
    assert row_err_resp.status_code == 200
    row_err_body = row_err_resp.json()
    assert row_err_body["valid"] is False
    assert row_err_body["inserted_count"] == 0
    err_cols = {e["column"] for e in row_err_body["errors"]}
    assert {"debtor", "cu_2nd_sem_grade"}.issubset(err_cols)
    assert all(e["row"] == 2 for e in row_err_body["errors"])

    # 4. Valid CSV using exact UCI 697 headers
    valid_rows = [_sample_payload(i) for i in range(4)]
    valid_csv = _build_csv_bytes(valid_rows, use_uci_headers=True)
    up_resp = client.post(
        f"/api/v1/cohorts/{cohort_id}/upload",
        files={"file": ("fall2026.csv", valid_csv, "text/csv")},
        headers=advisor_headers,
    )
    assert up_resp.status_code == 200, up_resp.text
    assert up_resp.json()["valid"] is True
    assert up_resp.json()["inserted_count"] == 4

    # 5. Start batch screening (TestClient executes BackgroundTasks synchronously)
    screen_resp = client.post(
        f"/api/v1/cohorts/{cohort_id}/screen",
        json={"model_name": "lightgbm"},
        headers=advisor_headers,
    )
    assert screen_resp.status_code == 202, screen_resp.text
    job_id = screen_resp.json()["id"]

    job_resp = client.get(f"/api/v1/batch-jobs/{job_id}", headers=advisor_headers)
    assert job_resp.status_code == 200
    job_data = job_resp.json()
    assert job_data["status"] == "done"
    assert job_data["processed"] == 4
    assert job_data["total"] == 4

    # Verify batch never computes SHAP and links batch_job_id
    with SessionLocal() as db:
        batch_preds = db.query(Prediction).filter(Prediction.batch_job_id == job_id).all()
        assert len(batch_preds) == 4
        assert all(p.feature_contributions is None for p in batch_preds)

    # 6. Cancel a queued job directly
    with SessionLocal() as db:
        queued = BatchJob(cohort_id=cohort_id, model_name="lightgbm", status="queued", total=4)
        db.add(queued)
        db.commit()
        queued_id = queued.id
    cancel_resp = client.post(f"/api/v1/batch-jobs/{queued_id}/cancel", headers=advisor_headers)
    assert cancel_resp.status_code == 200
    assert cancel_resp.json()["status"] == "cancelled"

    # 7. List students & save a second prediction (immutable history + trends)
    st_resp = client.get(
        f"/api/v1/students?cohort_id={cohort_id}&sort=risk_desc", headers=advisor_headers
    )
    assert st_resp.status_code == 200
    students = st_resp.json()["items"]
    assert len(students) == 4
    target_student = students[0]

    # Re-predict and save for target_student with explain=false
    save_pred = client.post(
        f"/api/v1/predict/ensemble?save=true&student_id={target_student['id']}",
        json=_sample_payload(1),
        headers=advisor_headers,
    )
    assert save_pred.status_code == 200, save_pred.text
    assert save_pred.json()["saved"] is True
    assert save_pred.json()["feature_contributions"] is None

    hist_resp = client.get(
        f"/api/v1/students/{target_student['id']}/predictions", headers=advisor_headers
    )
    assert hist_resp.status_code == 200
    assert len(hist_resp.json()) == 2

    # 8. Export outreach CSV
    exp_resp = client.get(f"/api/v1/cohorts/{cohort_id}/export", headers=advisor_headers)
    assert exp_resp.status_code == 200
    assert "text/csv" in exp_resp.headers["content-type"]
    lines = [ln for ln in exp_resp.text.strip().splitlines() if ln]
    assert len(lines) == 5  # header + 4 students

    # 9. Analytics overview & trends
    ov_resp = client.get(
        f"/api/v1/analytics/overview?cohort_id={cohort_id}", headers=advisor_headers
    )
    assert ov_resp.status_code == 200
    ov = ov_resp.json()
    assert ov["total_students"] == 4
    assert ov["screened_students"] == 4
    assert ov["active_model"]["name"] == "lightgbm"

    tr_resp = client.get(
        f"/api/v1/analytics/trends?cohort_id={cohort_id}", headers=advisor_headers
    )
    assert tr_resp.status_code == 200
    assert tr_resp.json()["students_with_history"] == 1

    # 10. Cases lifecycle: create, duplicate 409, bulk, status transitions, notes
    case_resp = client.post(
        "/api/v1/cases",
        json={"student_id": target_student["id"]},
        headers=advisor_headers,
    )
    assert case_resp.status_code == 201, case_resp.text
    case_id = case_resp.json()["id"]

    dup_case = client.post(
        "/api/v1/cases",
        json={"student_id": target_student["id"]},
        headers=advisor_headers,
    )
    assert dup_case.status_code == 409
    assert dup_case.json()["code"] == "ACTIVE_CASE_EXISTS"

    bulk_resp = client.post(
        "/api/v1/cases/bulk",
        json={"student_ids": [students[0]["id"], students[1]["id"]]},
        headers=advisor_headers,
    )
    assert bulk_resp.status_code == 201
    assert len(bulk_resp.json()["created"]) == 1
    assert bulk_resp.json()["skipped_student_ids"] == [students[0]["id"]]

    note_resp = client.post(
        f"/api/v1/cases/{case_id}/notes",
        json={"body": "Reached out via email to schedule advising session."},
        headers=advisor_headers,
    )
    assert note_resp.status_code == 201

    st1 = client.patch(
        f"/api/v1/cases/{case_id}/status",
        json={"status": "contacted"},
        headers=advisor_headers,
    )
    assert st1.status_code == 200
    assert st1.json()["resolved_at"] is None

    st2 = client.patch(
        f"/api/v1/cases/{case_id}/status",
        json={"status": "resolved"},
        headers=advisor_headers,
    )
    assert st2.status_code == 200
    assert st2.json()["resolved_at"] is not None

    detail = client.get(f"/api/v1/cases/{case_id}", headers=advisor_headers)
    assert detail.status_code == 200
    assert len(detail.json()["notes"]) == 1
    assert [e["to_status"] for e in detail.json()["events"]] == ["new", "contacted", "resolved"]

    # 11. Soft delete requires confirm=true; permanent purge is admin-only
    no_confirm = client.delete(f"/api/v1/cohorts/{cohort_id}", headers=advisor_headers)
    assert no_confirm.status_code == 400

    adv_purge = client.delete(
        f"/api/v1/cohorts/{cohort_id}?confirm=true&permanent=true", headers=advisor_headers
    )
    assert adv_purge.status_code == 403

    soft_del = client.delete(
        f"/api/v1/cohorts/{cohort_id}?confirm=true", headers=advisor_headers
    )
    assert soft_del.status_code == 200
    assert soft_del.json()["status"] == "deleted"

    admin_purge = client.delete(
        f"/api/v1/cohorts/{cohort_id}?confirm=true&permanent=true", headers=admin_headers
    )
    assert admin_purge.status_code == 200
    assert admin_purge.json()["status"] == "purged"


def test_models_registry_and_admin_endpoints(
    client: TestClient, admin_headers: dict[str, str], advisor_headers: dict[str, str]
) -> None:
    # Per Task 3 RBAC: only Admin sees model details & chooses active model
    assert client.get("/api/v1/models", headers=advisor_headers).status_code == 403
    assert client.get("/api/v1/models/lightgbm/metrics", headers=advisor_headers).status_code == 403

    models_resp = client.get("/api/v1/models", headers=admin_headers)
    assert models_resp.status_code == 200
    models_list = models_resp.json()
    assert len(models_list) >= 9
    assert any(m["name"] == "lightgbm" and m["is_production"] for m in models_list)
    assert any(m["name"] == "confirmed_ensemble" for m in models_list)

    lgb_metrics = client.get("/api/v1/models/lightgbm/metrics", headers=admin_headers)
    assert lgb_metrics.status_code == 200
    assert lgb_metrics.json()["confusion_matrix"] == [[570, 31], [62, 222]]
    assert lgb_metrics.json()["roc_curve"] is None
    assert "TODO" in (lgb_metrics.json()["roc_curve_todo"] or "")

    # Advisor cannot access admin endpoints
    assert client.get("/api/v1/users", headers=advisor_headers).status_code == 403
    assert client.get("/api/v1/audit-log", headers=advisor_headers).status_code == 403

    # Advisor CAN list assignable users
    assignable = client.get("/api/v1/users/assignable", headers=advisor_headers)
    assert assignable.status_code == 200
    assert len(assignable.json()) >= 3

    # Admin creates, updates user, and inspects audit log
    new_u = client.post(
        "/api/v1/users",
        json={
            "name": "Prof. Omar Tariq",
            "email": "omar.tariq@acadion.edu",
            "password": "TempPassword123!",
            "role": "viewer",
        },
        headers=admin_headers,
    )
    assert new_u.status_code == 201, new_u.text
    uid = new_u.json()["id"]

    upd = client.patch(
        f"/api/v1/users/{uid}",
        json={"role": "advisor", "is_active": False},
        headers=admin_headers,
    )
    assert upd.status_code == 200
    assert upd.json()["role"] == "advisor"
    assert upd.json()["is_active"] is False

    audit = client.get("/api/v1/audit-log?page_size=20", headers=admin_headers)
    assert audit.status_code == 200
    assert audit.json()["total"] > 0
