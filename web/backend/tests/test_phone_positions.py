from datetime import datetime, timedelta, timezone

import pytest
from starlette.websockets import WebSocketDisconnect

from app.core.security import create_access_token, create_phone_token
from app.models.device import Device
from app.models.tracking import DevicePosition
from tests.conftest import DEVICE_KEY

POSITION = {"latitude": 36.8065, "longitude": 10.1815, "accuracy_m": 6}


@pytest.fixture
def phone(client, auth, claimed):
    response = client.post("/devices/1/phone-token", headers=auth)
    assert response.status_code == 201
    return {"Authorization": f"Bearer {response.json()['token']}"}


def test_only_the_owner_can_issue_or_revoke_a_phone_token(client, auth, other_auth, claimed):
    assert client.post("/devices/1/phone-token").status_code == 401
    assert client.post("/devices/1/phone-token", headers=other_auth).status_code == 404
    assert client.delete("/devices/1/phone-token", headers=other_auth).status_code == 404
    body = client.post("/devices/1/phone-token", headers=auth).json()
    assert body["endpoint"] == "/positions" and body["token"]
    assert client.get("/devices", headers=auth).json()[0]["phone_token_issued_at"] is not None


def test_phone_position_is_stored_as_phone_source(client, auth, phone, database):
    response = client.post("/positions", headers=phone, json=POSITION)
    assert response.status_code == 201
    body = response.json()
    assert body["source"] == "phone" and body["latitude"] == POSITION["latitude"]
    listed = client.get("/devices/1/positions", headers=auth).json()
    assert listed[-1]["source"] == "phone"
    # Une position du téléphone ne fait pas croire que les lunettes sont connectées.
    device = database.get(Device, 1)
    assert device.last_seen is None and device.status.value == "offline"


@pytest.mark.parametrize("headers", [
    {},
    {"Authorization": "Bearer pas-un-jeton"},
])
def test_positions_require_a_phone_token(client, claimed, headers):
    assert client.post("/positions", headers=headers, json=POSITION).status_code == 401


def test_user_tokens_and_revoked_tokens_are_rejected(client, auth, phone):
    # Le JWT d'un compte ne permet pas d'envoyer des positions…
    assert client.post("/positions", headers=auth, json=POSITION).status_code == 401
    # …et un jeton téléphone ne permet pas d'utiliser les routes du proche.
    assert client.get("/devices", headers=phone).status_code == 401
    # Régénérer révoque l'ancien jeton ; révoquer coupe tout.
    new_token = client.post("/devices/1/phone-token", headers=auth).json()["token"]
    assert client.post("/positions", headers=phone, json=POSITION).status_code == 401
    renewed = {"Authorization": f"Bearer {new_token}"}
    assert client.post("/positions", headers=renewed, json=POSITION).status_code == 201
    assert client.delete("/devices/1/phone-token", headers=auth).status_code == 204
    assert client.post("/positions", headers=renewed, json=POSITION).status_code == 401
    # Un jeton forgé avec une ancienne version reste refusé.
    forged = {"Authorization": f"Bearer {create_phone_token(1, 0)}"}
    assert client.post("/positions", headers=forged, json=POSITION).status_code == 401


def test_deactivated_glasses_cannot_receive_phone_positions(client, phone, database):
    database.get(Device, 1).is_active = False
    database.commit()
    assert client.post("/positions", headers=phone, json=POSITION).status_code == 403


@pytest.mark.parametrize("payload", [
    {"latitude": 91, "longitude": 10},
    {"latitude": 36, "longitude": -181},
    {"latitude": 36},
    {"latitude": 36, "longitude": 10, "extra": 1},
    {"latitude": 36, "longitude": 10, "battery_level": 101},
    {"latitude": 36, "longitude": 10, "battery_level": -1},
    {"latitude": 36, "longitude": 10, "timestamp": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()},
    {"latitude": 36, "longitude": 10, "timestamp": (datetime.now(timezone.utc) - timedelta(days=2)).isoformat()},
])
def test_invalid_positions_are_rejected(client, phone, payload):
    assert client.post("/positions", headers=phone, json=payload).status_code == 422


def test_timestamp_from_the_phone_is_kept(client, phone, database):
    measured = datetime.now(timezone.utc) - timedelta(minutes=3)
    client.post("/positions", headers=phone, json={**POSITION, "timestamp": measured.isoformat()})
    stored = database.query(DevicePosition).one()
    recorded = stored.recorded_at if stored.recorded_at.tzinfo else stored.recorded_at.replace(tzinfo=timezone.utc)
    assert abs((recorded - measured).total_seconds()) < 1


def test_phone_positions_trigger_zone_exit_alerts(client, auth, phone):
    client.put("/devices/1/safety-zone", headers=auth, json={"name": "Maison", "latitude": 36.8065, "longitude": 10.1815, "radius_m": 200})
    client.post("/positions", headers=phone, json=POSITION)
    client.post("/positions", headers=phone, json={"latitude": 36.83, "longitude": 10.2})
    client.post("/positions", headers=phone, json={"latitude": 36.84, "longitude": 10.21})
    kinds = [e["kind"] for e in client.get("/devices/1/events", headers=auth).json()]
    assert kinds.count("zone_exit") == 1


def test_owner_receives_live_positions_over_websocket(client, auth, phone):
    token = auth["Authorization"].removeprefix("Bearer ")
    with client.websocket_connect("/ws/devices/1") as ws:
        ws.send_json({"type": "auth", "token": token})
        assert ws.receive_json() == {"type": "ready", "device_id": 1}
        client.post("/positions", headers=phone, json=POSITION)
        message = ws.receive_json()
        assert message["type"] == "position" and message["device_id"] == 1
        assert message["position"]["source"] == "phone"
        assert message["position"]["latitude"] == POSITION["latitude"]
        # Les positions des lunettes passent par le même canal.
        client.post("/devices/ingest/REAL-SERIAL-TEST", headers={"X-Device-Key": DEVICE_KEY},
                    json={"latitude": 36.81, "longitude": 10.19})
        assert ws.receive_json()["position"]["source"] == "glasses"
        # Puis l'état de la lunette (statut, dernière transmission), sans attendre l'actualisation.
        state = ws.receive_json()
        assert state["type"] == "device" and state["device_id"] == 1
        assert state["device"]["status"] == "connected" and state["device"]["last_seen"] is not None
        # Une détection envoyée par la Pi arrive aussi en direct.
        client.post("/devices/ingest/REAL-SERIAL-TEST", headers={"X-Device-Key": DEVICE_KEY},
                    json={"objets": ["personne"], "distance_cm": 120})
        state = ws.receive_json()
        assert state["type"] == "device" and state["device"]["last_objects"] == ["personne"]
        assert state["device"]["last_distance_cm"] == 120
        ws.send_json({"type": "ping"})
        assert ws.receive_json() == {"type": "pong"}


@pytest.mark.parametrize("token,code", [
    ("pas-un-jeton", 4401),
    (None, 4404),  # jeton valide d'un autre compte
])
def test_websocket_refuses_strangers(client, claimed, token, code):
    token = token or create_access_token("2")
    with client.websocket_connect("/ws/devices/1") as ws:
        ws.send_json({"type": "auth", "token": token})
        with pytest.raises(WebSocketDisconnect) as closed:
            ws.receive_json()
    assert closed.value.code == code


def test_phone_battery_fills_the_glasses_battery(client, auth, phone, database):
    # Sans niveau envoyé : rien ne change (anciennes versions de l'application).
    client.post("/positions", headers=phone, json=POSITION)
    assert database.get(Device, 1).battery_level is None
    assert client.post("/positions", headers=phone, json={**POSITION, "battery_level": 78}).status_code == 201
    assert client.get("/devices", headers=auth).json()[0]["battery_level"] == 78
    # Passage sous 20 % : une seule alerte de batterie faible.
    client.post("/positions", headers=phone, json={**POSITION, "battery_level": 15})
    client.post("/positions", headers=phone, json={**POSITION, "battery_level": 12})
    kinds = [e["kind"] for e in client.get("/devices/1/events", headers=auth).json()]
    assert kinds.count("low_battery") == 1
    # Le téléphone ne fait toujours pas croire que les lunettes sont connectées.
    device = database.get(Device, 1)
    assert device.last_seen is None and device.status.value == "offline"


def test_phone_battery_is_pushed_live(client, auth, phone):
    token = auth["Authorization"].removeprefix("Bearer ")
    with client.websocket_connect("/ws/devices/1") as ws:
        ws.send_json({"type": "auth", "token": token})
        assert ws.receive_json()["type"] == "ready"
        client.post("/positions", headers=phone, json={**POSITION, "battery_level": 64})
        assert ws.receive_json()["type"] == "position"
        state = ws.receive_json()
        assert state["type"] == "device" and state["device"]["battery_level"] == 64
