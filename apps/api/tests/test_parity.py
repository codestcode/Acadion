"""10-sample notebook parity suite (< 1e-5) for all 4 verified models plus edge cases."""

import json
import math
from pathlib import Path

from fastapi.testclient import TestClient

from app.ml.features import UCI_COLUMN_TO_FIELD

FIXTURES_DIR = Path(__file__).resolve().parent / "fixtures"
NN_PARITY_PATH = FIXTURES_DIR / "nn_parity_samples.json"
TRAD_PARITY_PATH = FIXTURES_DIR / "traditional_parity_samples.json"
CONFIRMED_PARITY_PATH = FIXTURES_DIR / "confirmed_parity_samples.json"
PARITY_TOLERANCE = 1e-5


def _uci_to_api_payload(uci_features: dict) -> dict:
    return {UCI_COLUMN_TO_FIELD[k]: v for k, v in uci_features.items()}


def test_parity_with_notebook_mlp_and_tabular_resnet(
    client: TestClient, advisor_headers: dict[str, str]
) -> None:
    assert NN_PARITY_PATH.exists(), f"Missing NN parity samples at {NN_PARITY_PATH}"
    samples = json.loads(NN_PARITY_PATH.read_text(encoding="utf-8"))
    assert len(samples) >= 10

    for sample in samples:
        payload = _uci_to_api_payload(sample["features"])

        # 1. MLP parity
        r_mlp = client.post("/predict/mlp", json=payload, headers=advisor_headers)
        assert r_mlp.status_code == 200, r_mlp.text
        d_mlp = r_mlp.json()
        assert d_mlp["model"] == "mlp"
        assert math.isfinite(d_mlp["dropout_probability"])
        assert 0.0 <= d_mlp["dropout_probability"] <= 1.0
        assert 0.0 <= d_mlp["not_dropout_probability"] <= 1.0
        assert abs(d_mlp["dropout_probability"] - sample["mlp"]["dropout_probability"]) < PARITY_TOLERANCE
        assert d_mlp["predicted_class"] == sample["mlp"]["predicted_class"]
        assert d_mlp["predicted_label"] == ("Dropout" if d_mlp["predicted_class"] == 1 else "Not Dropout")

        # 2. Tabular ResNet parity
        r_res = client.post("/predict/tabular-resnet", json=payload, headers=advisor_headers)
        assert r_res.status_code == 200, r_res.text
        d_res = r_res.json()
        assert d_res["model"] == "tabular_resnet"
        assert math.isfinite(d_res["dropout_probability"])
        assert 0.0 <= d_res["dropout_probability"] <= 1.0
        assert 0.0 <= d_res["not_dropout_probability"] <= 1.0
        assert (
            abs(d_res["dropout_probability"] - sample["tabular_resnet"]["dropout_probability"])
            < PARITY_TOLERANCE
        )
        assert d_res["predicted_class"] == sample["tabular_resnet"]["predicted_class"]
        assert d_res["predicted_label"] == ("Dropout" if d_res["predicted_class"] == 1 else "Not Dropout")


def test_parity_with_notebook_lightgbm_and_ensemble(
    client: TestClient, advisor_headers: dict[str, str]
) -> None:
    assert TRAD_PARITY_PATH.exists(), f"Missing traditional parity samples at {TRAD_PARITY_PATH}"
    samples = json.loads(TRAD_PARITY_PATH.read_text(encoding="utf-8"))
    assert len(samples) >= 10

    for sample in samples:
        payload = _uci_to_api_payload(sample["features"])
        for endpoint, key in [("/predict/lightgbm", "lightgbm"), ("/predict/ensemble", "ensemble")]:
            resp = client.post(endpoint, json=payload, headers=advisor_headers)
            assert resp.status_code == 200, resp.text
            data = resp.json()
            assert data["model"] == key
            assert abs(data["dropout_probability"] - sample["expected"][key]["dropout_probability"]) < PARITY_TOLERANCE
            assert data["predicted_class"] == sample["expected"][key]["predicted_class"]


def test_parity_with_notebook_confirmed_models(
    client: TestClient, advisor_headers: dict[str, str]
) -> None:
    assert CONFIRMED_PARITY_PATH.exists(), f"Missing confirmed parity samples at {CONFIRMED_PARITY_PATH}"
    samples = json.loads(CONFIRMED_PARITY_PATH.read_text(encoding="utf-8"))
    assert len(samples) >= 5

    for sample in samples:
        payload = _uci_to_api_payload(sample["features"])
        for endpoint, key in [
            ("/predict/confirmed/lightgbm", "confirmed_lightgbm"),
            ("/predict/confirmed/ensemble", "confirmed_ensemble"),
            ("/api/v1/predict/confirmed/lightgbm", "confirmed_lightgbm"),
            ("/api/v1/predict/confirmed/ensemble", "confirmed_ensemble"),
        ]:
            resp = client.post(endpoint, json=payload, headers=advisor_headers)
            assert resp.status_code == 200, resp.text
            data = resp.json()
            assert data["model"] == key
            expected = sample["expected"][key]
            assert abs(data["dropout_probability"] - expected["dropout_probability"]) < PARITY_TOLERANCE
            assert data["predicted_class"] == expected["predicted_class"]
            assert data["predicted_label"] == ("Dropout" if data["predicted_class"] == 1 else "Graduate")


def test_edge_case_zero_enrolled_and_unseen_categories(
    client: TestClient, advisor_headers: dict[str, str]
) -> None:
    samples = json.loads(NN_PARITY_PATH.read_text(encoding="utf-8"))
    payload = _uci_to_api_payload(samples[0]["features"])

    payload["cu_1st_sem_enrolled"] = 0
    payload["cu_1st_sem_evaluations"] = 0
    payload["cu_1st_sem_approved"] = 0
    payload["cu_1st_sem_grade"] = 0.0
    payload["cu_2nd_sem_enrolled"] = 0
    payload["cu_2nd_sem_evaluations"] = 0
    payload["cu_2nd_sem_approved"] = 0
    payload["cu_2nd_sem_grade"] = 0.0

    payload["course"] = 999999
    payload["application_mode"] = 9999
    payload["nationality"] = 9999
    payload["mothers_occupation"] = 9999
    payload["fathers_occupation"] = 9999

    for endpoint in ["/predict/mlp", "/predict/tabular-resnet", "/predict/lightgbm", "/predict/ensemble"]:
        resp = client.post(endpoint, json=payload, headers=advisor_headers)
        assert resp.status_code == 200, resp.text
        data = resp.json()
        assert math.isfinite(data["dropout_probability"])
        assert 0.0 <= data["dropout_probability"] <= 1.0
        assert data["predicted_class"] in (0, 1)


def test_invalid_input_returns_422_with_uniform_error_envelope(
    client: TestClient, advisor_headers: dict[str, str]
) -> None:
    resp_missing = client.post("/predict/mlp", json={"marital_status": 1}, headers=advisor_headers)
    assert resp_missing.status_code == 422
    body = resp_missing.json()
    assert body["code"] == "VALIDATION_ERROR"
    assert isinstance(body["details"], list)

    samples = json.loads(NN_PARITY_PATH.read_text(encoding="utf-8"))
    bad_payload = _uci_to_api_payload(samples[0]["features"])
    bad_payload["debtor"] = 5
    resp_bad = client.post("/predict/tabular-resnet", json=bad_payload, headers=advisor_headers)
    assert resp_bad.status_code == 422
