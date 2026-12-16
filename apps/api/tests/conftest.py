"""Shared pytest fixtures for ACADION backend tests."""

from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.security import login_rate_limiter
from app.db.base import Base
from app.db.session import SessionLocal, configure_database
from app.main import app
from app.scripts.seed import seed_model_registry, seed_users


@pytest.fixture(scope="session")
def test_db_path(tmp_path_factory: pytest.TempPathFactory) -> Path:
    db_dir = tmp_path_factory.mktemp("acadion_test_db")
    return db_dir / "test.db"


@pytest.fixture(scope="session")
def client(test_db_path: Path) -> Generator[TestClient, None, None]:
    engine = configure_database(f"sqlite:///{test_db_path.as_posix()}")
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        seed_users(db)
        seed_model_registry(db)
        db.commit()

    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(autouse=True)
def _reset_rate_limiter() -> None:
    login_rate_limiter.clear_all()


def login_and_get_headers(client: TestClient, email: str, password: str) -> dict[str, str]:
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="session")
def admin_headers(client: TestClient) -> dict[str, str]:
    return login_and_get_headers(client, "admin@acadion.edu", "AdminPassword123!")


@pytest.fixture(scope="session")
def advisor_headers(client: TestClient) -> dict[str, str]:
    return login_and_get_headers(client, "advisor1@acadion.edu", "AdvisorPassword123!")


@pytest.fixture(scope="session")
def viewer_headers(client: TestClient) -> dict[str, str]:
    return login_and_get_headers(client, "dean@acadion.edu", "ViewerPassword123!")
