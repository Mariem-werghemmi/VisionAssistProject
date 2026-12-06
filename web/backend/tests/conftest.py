import os

# Use a separate in-memory database; never connect tests to the developer's database.
os.environ["DATABASE_URL"] = "sqlite://"
os.environ["SECRET_KEY"] = "visionassist-test-key-not-for-production"

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.core.security import create_access_token, hash_password
from app.main import app
from app.models.device import Device
from app.models.user import User

DEVICE_KEY = "test-hardware-key-123456"
DEVICE_HASH = hash_password(DEVICE_KEY)


@pytest.fixture
def database():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        db.add_all([
            User(id=1, email="one@example.com", full_name="Premier Proche", hashed_password="unused"),
            User(id=2, email="two@example.com", full_name="Autre Proche", hashed_password="unused"),
            Device(id=1, serial_number="REAL-SERIAL-TEST", pairing_code="PAIR-ABC123", api_key_hash=DEVICE_HASH),
        ])
        db.commit()
        yield db
    engine.dispose()


@pytest.fixture
def client(database):
    def override_db():
        yield database
    app.dependency_overrides[get_db] = override_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture
def auth():
    return {"Authorization": f"Bearer {create_access_token('1')}"}


@pytest.fixture
def other_auth():
    return {"Authorization": f"Bearer {create_access_token('2')}"}


@pytest.fixture
def claimed(client, auth):
    response = client.post("/devices/claim", headers=auth, json={
        "pairing_code": "PAIR-ABC123", "name": "Lunettes de test", "wearer_name": "Porteur de test",
    })
    assert response.status_code == 200
    return response.json()
