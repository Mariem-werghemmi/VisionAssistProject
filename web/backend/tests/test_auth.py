import pytest
from sqlalchemy.exc import OperationalError, TimeoutError

from app.core.database import get_db
from app.main import app
from app.core.security import hash_password
from app.models.user import User


def test_account_settings_update_only_the_authenticated_user(client, auth, other_auth):
    payload = {"full_name": "  Nouveau Nom  ", "email": "one@example.com"}
    assert client.patch("/auth/me", json=payload).status_code == 401
    response = client.patch("/auth/me", headers=auth, json=payload)
    assert response.status_code == 200
    assert response.json()["full_name"] == "Nouveau Nom"
    assert client.get("/auth/me", headers=other_auth).json()["full_name"] == "Autre Proche"
    assert client.patch("/auth/me", headers=auth, json={**payload, "role": "admin"}).status_code == 422
    assert client.patch("/auth/me", headers=auth, json={**payload, "full_name": "  "}).status_code == 422


def test_account_email_change_requires_password_and_unique_email(client, auth, database):
    password = " password-with-spaces "
    database.get(User, 1).hashed_password = hash_password(password)
    database.commit()
    payload = {"full_name": "Premier Proche", "email": "new-email@example.com"}
    assert client.patch("/auth/me", headers=auth, json=payload).status_code == 403
    assert client.patch("/auth/me", headers=auth, json={**payload, "current_password": "incorrect"}).status_code == 403
    assert client.get("/auth/me", headers=auth).json()["email"] == "one@example.com"
    conflict = client.patch("/auth/me", headers=auth, json={**payload, "email": "two@example.com", "current_password": password})
    assert conflict.status_code == 409
    changed = client.patch("/auth/me", headers=auth, json={**payload, "current_password": password})
    assert changed.status_code == 200
    assert changed.json()["email"] == payload["email"]
    assert "current_password" not in changed.json()
    assert "hashed_password" not in changed.json()
    assert client.post("/auth/login", data={"username": "one@example.com", "password": password}).status_code == 401
    assert client.post("/auth/login", data={"username": payload["email"], "password": password}).status_code == 200


def test_register_then_login_and_read_profile(client):
    payload = {"email": "signup-test@example.com", "full_name": "Inscription Test", "password": "Password-test-123"}
    response = client.post("/auth/register", json=payload)
    assert response.status_code == 201
    assert response.json()["role"] == "caregiver"
    assert "hashed_password" not in response.json()
    assert client.post("/auth/register", json=payload).status_code == 409
    token = client.post("/auth/login", data={"username": payload["email"], "password": payload["password"]})
    assert token.status_code == 200
    profile = client.get("/auth/me", headers={"Authorization": "Bearer " + token.json()["access_token"]})
    assert profile.status_code == 200
    assert profile.json()["full_name"] == payload["full_name"]


@pytest.mark.parametrize("failure", [
    OperationalError("SELECT users", {}, Exception("private database error")),
    TimeoutError("private pool error"),
])
def test_signup_database_failure_returns_actionable_error(client, failure):
    def unavailable_database():
        raise failure
        yield  # Keep the override a generator dependency like get_db.
    app.dependency_overrides[get_db] = unavailable_database
    try:
        response = client.post("/auth/register", json={
            "email": "signup-test@example.com", "full_name": "Inscription Test", "password": "Password-test-123",
        }, headers={"Origin": "http://localhost:5173"})
        assert response.status_code == 503
        assert "PostgreSQL" in response.json()["detail"]
        assert "private" not in response.text
        assert response.headers["access-control-allow-origin"] == "http://localhost:5173"
    finally:
        app.dependency_overrides.pop(get_db, None)
