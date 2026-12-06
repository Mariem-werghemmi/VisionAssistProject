from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from app.models.device import Device
from app.models.tracking import DevicePosition
from app.services.live import hub
from tests.conftest import DEVICE_KEY

INGEST = "/devices/ingest/REAL-SERIAL-TEST"
HARDWARE = {"X-Device-Key": DEVICE_KEY}


def test_account_authentication_required(client):
    assert client.get("/devices").status_code == 401
    assert client.get("/devices/1/positions").status_code == 401


def test_claim_is_real_and_does_not_connect_hardware(client, auth, other_auth, claimed):
    assert claimed["status"] == "offline"
    assert claimed["last_seen"] is None
    assert claimed["battery_level"] is None
    assert "api_key_hash" not in claimed
    assert "pairing_code" not in claimed
    assert len(client.get("/devices", headers=auth).json()) == 1
    assert client.get("/devices", headers=other_auth).json() == []
    payload = {"pairing_code": "PAIR-ABC123", "name": "Autres lunettes", "wearer_name": "Autre personne"}
    assert client.post("/devices/claim", headers=other_auth, json=payload).status_code == 409
    assert client.post("/devices/claim", headers=auth, json=payload).status_code == 409


@pytest.mark.parametrize("method,path,payload", [
    ("get", "/devices/1/positions", None), ("get", "/devices/1/events", None),
    ("get", "/devices/1/safety-zone", None),
    ("patch", "/devices/1", {"name": "Other", "wearer_name": "Other"}),
    ("put", "/devices/1/safety-zone", {"name": "Maison", "latitude": 36, "longitude": 10, "radius_m": 500}),
    ("delete", "/devices/1/safety-zone", None),
])
def test_other_account_cannot_access_glasses(client, other_auth, claimed, method, path, payload):
    kwargs = {"headers": other_auth}
    if payload is not None:
        kwargs["json"] = payload
    assert getattr(client, method)(path, **kwargs).status_code == 404


def test_claim_rejects_unknown_inactive_and_blank_profiles(client, auth, database):
    payload = {"pairing_code": "UNKNOWN", "name": "Lunettes", "wearer_name": "Porteur"}
    assert client.post("/devices/claim", headers=auth, json=payload).status_code == 409
    database.get(Device, 1).is_active = False
    database.commit()
    payload["pairing_code"] = "PAIR-ABC123"
    assert client.post("/devices/claim", headers=auth, json=payload).status_code == 409
    payload["wearer_name"] = "   "
    assert client.post("/devices/claim", headers=auth, json=payload).status_code == 422


def test_device_key_and_payload_validation(client, auth, claimed):
    assert client.post(INGEST, headers={"X-Device-Key": "incorrect-key"}, json={"battery_level": 80}).status_code == 401
    assert client.post(INGEST, json={}).status_code == 422
    for payload in [{"latitude": 36}, {"longitude": 10}, {"battery_level": 101},
                    {"latitude": 91, "longitude": 10}, {"accuracy_m": 5}, {"status": "invented"}]:
        assert client.post(INGEST, headers=HARDWARE, json=payload).status_code == 422
    assert client.get("/devices/1/positions", headers=auth).json() == []


def test_telemetry_stores_gps_battery_and_deduplicates_alerts(client, auth, claimed):
    payload = {"battery_level": 15, "latitude": 36.8, "longitude": 10.18, "accuracy_m": 8}
    assert client.post(INGEST, headers=HARDWARE, json=payload).status_code == 204
    assert client.post(INGEST, headers=HARDWARE, json=payload).status_code == 204
    device = client.get("/devices", headers=auth).json()[0]
    assert device["status"] == "connected"
    assert device["battery_level"] == 15 and device["last_seen"] is not None
    points = client.get("/devices/1/positions", headers=auth).json()
    assert len(points) == 2 and points[0]["latitude"] == 36.8
    events = client.get("/devices/1/events", headers=auth).json()
    assert sum(e["kind"] == "low_battery" for e in events) == 1
    assert sum(e["kind"] == "connected" for e in events) == 1
    assert client.post(INGEST, headers=HARDWARE, json={"status": "error"}).status_code == 204
    assert client.get("/devices", headers=auth).json()[0]["battery_level"] == 15
    assert client.get("/devices/1/events", headers=auth).json()[0]["kind"] == "device_error"


def test_zone_exit_history_and_profile_persist(client, auth, claimed):
    zone = {"name": "Maison", "latitude": 36.8, "longitude": 10.18, "radius_m": 500}
    assert client.put("/devices/1/safety-zone", headers=auth, json=zone).status_code == 200
    assert client.get("/devices/1/safety-zone", headers=auth).json() == zone
    for latitude in [36.8, 36.9, 36.91, 36.8, 36.9]:
        assert client.post(INGEST, headers=HARDWARE, json={"latitude": latitude, "longitude": 10.18}).status_code == 204
    events = client.get("/devices/1/events", headers=auth).json()
    assert sum(e["kind"] == "zone_exit" for e in events) == 2
    response = client.patch("/devices/1", headers=auth, json={"name": "Nouveau nom", "wearer_name": "Nom modifié"})
    assert response.json()["wearer_name"] == "Nom modifié"
    assert client.delete("/devices/1/safety-zone", headers=auth).status_code == 204
    assert client.get("/devices/1/safety-zone", headers=auth).json() is None


def test_recent_history_retains_latest_old_fix_and_respects_limit(client, auth, claimed, database):
    database.add(DevicePosition(device_id=1, latitude=36, longitude=10,
                                recorded_at=datetime.now(timezone.utc) - timedelta(days=8)))
    database.commit()
    points = client.get("/devices/1/positions?hours=24", headers=auth).json()
    assert len(points) == 1
    assert client.get("/devices/1/positions?hours=1000", headers=auth).status_code == 422
    client.post(INGEST, headers=HARDWARE, json={"latitude": 37, "longitude": 10})
    assert len(client.get("/devices/1/positions?limit=1", headers=auth).json()) == 1
    assert client.get("/devices/1/positions", headers=auth).json()[0]["latitude"] == 37


def test_inactive_hardware_cannot_transmit(client, database, claimed):
    database.get(Device, 1).is_active = False
    database.commit()
    assert client.post(INGEST, headers=HARDWARE, json={"battery_level": 50}).status_code == 401
    assert database.scalar(select(DevicePosition)) is None


def test_pi_heartbeat_stores_detection_and_pushes_live_status(client, auth, claimed, monkeypatch):
    """Format envoyé par la Raspberry Pi : objets, distance, batterie (alias français)."""
    sent = []

    async def fake_broadcast(device_id, message):
        sent.append((device_id, message))

    monkeypatch.setattr(hub, "broadcast", fake_broadcast)
    payload = {"objets": ["personne", "chaise"], "distance_cm": 85.5, "batterie": None}
    assert client.post(INGEST, headers=HARDWARE, json=payload).status_code == 204

    device = client.get("/devices", headers=auth).json()[0]
    assert device["status"] == "connected" and device["last_seen"] is not None
    assert device["last_objects"] == ["personne", "chaise"]
    assert device["last_distance_cm"] == 85.5 and device["last_detection_at"] is not None
    assert device["battery_level"] is None
    # Le proche reçoit immédiatement le nouvel état, sans attendre l'actualisation.
    assert sent == [(1, {"type": "device", "device_id": 1, "device": device})]

    # Rien devant la caméra : la liste vide remplace l'ancienne détection.
    assert client.post(INGEST, headers=HARDWARE, json={"objets": [], "batterie": 64}).status_code == 204
    device = client.get("/devices", headers=auth).json()[0]
    assert device["last_objects"] == [] and device["last_distance_cm"] is None
    assert device["battery_level"] == 64

    # Simple battement sans détection : la dernière détection est conservée.
    assert client.post(INGEST, headers=HARDWARE, json={}).status_code == 204
    assert client.get("/devices", headers=auth).json()[0]["last_objects"] == []


def test_detection_payload_validation(client, claimed):
    for payload in [{"objets": "personne"}, {"objets": [""]}, {"objets": ["x" * 51]},
                    {"objets": ["a"] * 31}, {"distance_cm": -1}, {"distance_cm": 5000}]:
        assert client.post(INGEST, headers=HARDWARE, json=payload).status_code == 422
    assert client.post(INGEST, json={"objets": ["personne"]}).status_code == 422
    assert client.post(INGEST, headers={"X-Device-Key": "mauvaise-cle"}, json={"objets": []}).status_code == 401


def test_pi_reports_esp32_camera_state(client, auth, claimed):
    online = {"en_ligne": True, "ip": "192.168.1.50", "rssi_dbm": -58, "uptime_s": 120}
    assert client.post(INGEST, headers=HARDWARE, json={"objets": [], "esp32": online}).status_code == 204
    device = client.get("/devices", headers=auth).json()[0]
    assert device["esp32_state"] == online and device["esp32_checked_at"] is not None

    # Battement sans information caméra : le dernier état est conservé.
    assert client.post(INGEST, headers=HARDWARE, json={}).status_code == 204
    assert client.get("/devices", headers=auth).json()[0]["esp32_state"] == online

    # La caméra tombe : état mis à jour et une seule alerte pour le proche.
    for _ in range(2):
        assert client.post(INGEST, headers=HARDWARE, json={"esp32": {"en_ligne": False}}).status_code == 204
    device = client.get("/devices", headers=auth).json()[0]
    assert device["esp32_state"]["en_ligne"] is False
    events = client.get("/devices/1/events", headers=auth).json()
    assert sum(e["kind"] == "camera_offline" for e in events) == 1

    for bad in [{"ip": "x"}, {"en_ligne": True, "rssi_dbm": 10}, {"en_ligne": True, "uptime_s": -1},
                {"en_ligne": True, "inconnu": 1}]:
        assert client.post(INGEST, headers=HARDWARE, json={"esp32": bad}).status_code == 422
