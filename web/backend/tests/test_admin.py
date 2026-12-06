import pytest

from app.core.security import create_access_token, verify_password
from app.models.device import Device
from app.models.user import User, UserRole
from tests.conftest import DEVICE_KEY

INGEST = "/devices/ingest/REAL-SERIAL-TEST"


@pytest.fixture
def admin_auth(database):
    database.add(User(id=9, email="admin@example.com", full_name="Admin Test",
                      hashed_password="unused", role=UserRole.ADMIN))
    database.commit()
    return {"Authorization": f"Bearer {create_access_token('9')}"}


@pytest.mark.parametrize("method,path", [
    ("get", "/admin/overview"), ("get", "/admin/devices"), ("get", "/admin/users"),
    ("get", "/admin/events"), ("post", "/admin/devices"), ("patch", "/admin/devices/1"),
    ("delete", "/admin/devices/1"),
])
def test_admin_routes_require_admin_role(client, auth, method, path):
    assert getattr(client, method)(path).status_code == 401
    assert getattr(client, method)(path, headers=auth).status_code == 403


def test_overview_reflects_real_data_only(client, admin_auth, auth, claimed):
    data = client.get("/admin/overview", headers=admin_auth).json()
    assert data["users_total"] == 3 and data["admins"] == 1 and data["caregivers"] == 2
    assert data["devices_total"] == 1 and data["devices_claimed"] == 1 and data["devices_in_stock"] == 0
    # Associées mais jamais transmises : aucune connexion inventée.
    assert data["devices_online"] == 0 and data["devices_never_seen"] == 1
    assert data["positions_24h"] == 0
    assert len(data["activity_7d"]) == 7
    assert sum(day["info"] for day in data["activity_7d"]) == 1  # l'événement d'association

    client.post(INGEST, headers={"X-Device-Key": DEVICE_KEY},
                json={"battery_level": 15, "latitude": 36.8, "longitude": 10.18})
    data = client.get("/admin/overview", headers=admin_auth).json()
    assert data["devices_online"] == 1 and data["devices_low_battery"] == 1
    assert data["positions_24h"] == 1 and data["warnings_24h"] == 1


def test_register_device_returns_secrets_once_and_hides_claimed_codes(client, admin_auth, database, auth):
    created = client.post("/admin/devices", headers=admin_auth, json={"serial_number": "NEW-SERIAL-01"})
    assert created.status_code == 201
    body = created.json()
    stored = database.get(Device, body["device"]["id"])
    assert stored.pairing_code == body["pairing_code"]
    assert verify_password(body["api_key"], stored.api_key_hash)
    assert "api_key_hash" not in body["device"]
    assert client.post("/admin/devices", headers=admin_auth, json={"serial_number": "NEW-SERIAL-01"}).status_code == 409

    # Le nouveau code permet bien au proche d'associer les lunettes.
    claim = client.post("/devices/claim", headers=auth, json={
        "pairing_code": body["pairing_code"], "name": "Lunettes", "wearer_name": "Porteur"})
    assert claim.status_code == 200
    listed = {d["serial_number"]: d for d in client.get("/admin/devices", headers=admin_auth).json()}
    assert listed["NEW-SERIAL-01"]["pairing_code"] is None
    assert listed["NEW-SERIAL-01"]["owner"]["email"] == "one@example.com"
    assert listed["REAL-SERIAL-TEST"]["pairing_code"] == "PAIR-ABC123"


def test_deactivation_blocks_telemetry_and_is_logged(client, admin_auth, claimed):
    response = client.patch("/admin/devices/1", headers=admin_auth, json={"is_active": False})
    assert response.status_code == 200 and response.json()["is_active"] is False
    assert client.post(INGEST, headers={"X-Device-Key": DEVICE_KEY}, json={"battery_level": 50}).status_code == 401
    kinds = [e["kind"] for e in client.get("/admin/events", headers=admin_auth).json()]
    assert kinds[0] == "deactivated"
    warnings = client.get("/admin/events?severity=warning", headers=admin_auth).json()
    assert [e["kind"] for e in warnings] == ["deactivated"]
    assert client.patch("/admin/devices/999", headers=admin_auth, json={"is_active": True}).status_code == 404


def test_users_list_counts_owned_devices(client, admin_auth, claimed):
    users = {u["email"]: u for u in client.get("/admin/users", headers=admin_auth).json()}
    assert users["one@example.com"]["device_count"] == 1
    assert users["two@example.com"]["device_count"] == 0
    assert users["admin@example.com"]["role"] == "admin"
    assert "hashed_password" not in users["one@example.com"]


def test_admin_deletes_glasses_and_all_their_data(client, admin_auth, auth, claimed, database):
    from sqlalchemy import select
    from app.models.device import DeviceContact
    from app.models.tracking import DeviceEvent, DevicePosition, DeviceSafetyZone

    zone = {"name": "Maison", "latitude": 36.8, "longitude": 10.18, "radius_m": 500}
    assert client.put("/devices/1/safety-zone", headers=auth, json=zone).status_code == 200
    hardware = {"X-Device-Key": DEVICE_KEY}
    assert client.post(INGEST, headers=hardware, json={"latitude": 36.9, "longitude": 10.18}).status_code == 204
    database.add(DeviceContact(device_id=1, user_id=2))
    database.commit()

    # Un proche ne peut pas supprimer, même ses propres lunettes.
    assert client.delete("/admin/devices/1", headers=auth).status_code == 403
    assert client.delete("/admin/devices/1", headers=admin_auth).status_code == 204

    assert client.get("/devices", headers=auth).json() == []
    assert all(d["id"] != 1 for d in client.get("/admin/devices", headers=admin_auth).json())
    for model in (DevicePosition, DeviceEvent, DeviceSafetyZone, DeviceContact):
        assert database.scalar(select(model).where(model.device_id == 1)) is None
    # La clé de la lunette supprimée ne permet plus de transmettre.
    assert client.post(INGEST, headers=hardware, json={"battery_level": 50}).status_code == 401
    assert client.delete("/admin/devices/1", headers=admin_auth).status_code == 404
    # Le numéro de série est de nouveau disponible.
    created = client.post("/admin/devices", headers=admin_auth, json={"serial_number": "REAL-SERIAL-TEST"})
    assert created.status_code == 201
