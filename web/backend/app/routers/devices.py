from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Query, Response
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.core.security import create_phone_token, verify_password
from app.models.device import Device, DeviceStatus
from app.models.tracking import DeviceEvent, DevicePosition, DeviceSafetyZone
from app.models.user import User
from app.schemas.device import (
    DeviceClaim, DeviceOut, DeviceProfile, DeviceTelemetry,
    EventOut, PhoneTokenOut, PositionOut, SafetyZoneIn, SafetyZoneOut,
)
from app.services.live import hub
from app.services.tracking import add_event, device_message, position_message, record_position

router = APIRouter(prefix="/devices", tags=["devices"])


def owned_device(device_id: int, db: Session, user: User) -> Device:
    device = db.scalar(select(Device).where(Device.id == device_id, Device.owner_id == user.id))
    if device is None:
        raise HTTPException(404, "Lunettes introuvables")
    return device


@router.get("", response_model=list[DeviceOut])
def list_devices(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return db.scalars(select(Device).where(Device.owner_id == user.id).order_by(Device.id)).all()


@router.post("/claim", response_model=DeviceOut)
def claim_device(payload: DeviceClaim, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    # Conditional UPDATE prevents two concurrent requests from claiming the same glasses.
    device_id = db.scalar(
        update(Device)
        .where(Device.pairing_code == payload.pairing_code, Device.owner_id.is_(None), Device.is_active.is_(True))
        .values(owner_id=user.id, name=payload.name, wearer_name=payload.wearer_name,
                claimed_at=datetime.now(timezone.utc))
        .returning(Device.id)
    )
    if device_id is None:
        raise HTTPException(409, "Code invalide, lunettes désactivées ou déjà associées à un compte.")
    add_event(db, device_id, "paired", "Lunettes associées au compte. En attente des données du dispositif.")
    db.commit()
    return db.get(Device, device_id)


@router.patch("/{device_id}", response_model=DeviceOut)
def update_profile(device_id: int, payload: DeviceProfile, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    device = owned_device(device_id, db, user)
    device.name, device.wearer_name = payload.name, payload.wearer_name
    db.commit()
    db.refresh(device)
    return device


@router.get("/{device_id}/positions", response_model=list[PositionOut])
def positions(device_id: int, hours: int = Query(24, ge=1, le=168), limit: int = Query(500, ge=1, le=2000),
              db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    owned_device(device_id, db, user)
    # Return the latest position even when it is older than the selected history period.
    latest = db.scalar(select(DevicePosition).where(DevicePosition.device_id == device_id)
                       .order_by(DevicePosition.recorded_at.desc(), DevicePosition.id.desc()).limit(1))
    result = list(db.scalars(select(DevicePosition).where(
        DevicePosition.device_id == device_id,
        DevicePosition.recorded_at >= datetime.now(timezone.utc) - timedelta(hours=hours),
    ).order_by(DevicePosition.recorded_at.desc(), DevicePosition.id.desc()).limit(limit)).all())
    if not result and latest:
        result.append(latest)
    return list(reversed(result))


@router.get("/{device_id}/events", response_model=list[EventOut])
def events(device_id: int, limit: int = Query(100, ge=1, le=500),
           db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    owned_device(device_id, db, user)
    return db.scalars(select(DeviceEvent).where(DeviceEvent.device_id == device_id)
                      .order_by(DeviceEvent.created_at.desc(), DeviceEvent.id.desc()).limit(limit)).all()


@router.get("/{device_id}/safety-zone", response_model=SafetyZoneOut | None)
def get_zone(device_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    owned_device(device_id, db, user)
    return db.get(DeviceSafetyZone, device_id)


@router.put("/{device_id}/safety-zone", response_model=SafetyZoneOut)
def save_zone(device_id: int, payload: SafetyZoneIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    owned_device(device_id, db, user)
    zone = db.get(DeviceSafetyZone, device_id)
    if zone is None:
        zone = DeviceSafetyZone(device_id=device_id, **payload.model_dump())
        db.add(zone)
    else:
        for key, value in payload.model_dump().items():
            setattr(zone, key, value)
    add_event(db, device_id, "zone_updated", "Zone de sécurité enregistrée : " + payload.name)
    db.commit()
    db.refresh(zone)
    return zone


@router.delete("/{device_id}/safety-zone", status_code=204)
def delete_zone(device_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    owned_device(device_id, db, user)
    zone = db.get(DeviceSafetyZone, device_id)
    if zone:
        db.delete(zone)
        add_event(db, device_id, "zone_removed", "Zone de sécurité supprimée.")
        db.commit()
    return Response(status_code=204)


@router.post("/{device_id}/phone-token", response_model=PhoneTokenOut, status_code=201)
def issue_phone_token(device_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Génère le jeton à configurer sur le téléphone du porteur. Tout jeton précédent est révoqué."""
    device = owned_device(device_id, db, user)
    device.phone_token_version += 1
    device.phone_token_issued_at = datetime.now(timezone.utc)
    add_event(db, device.id, "phone_token", "Nouveau jeton généré pour le téléphone du porteur.")
    db.commit()
    db.refresh(device)
    return PhoneTokenOut(token=create_phone_token(device.id, device.phone_token_version),
                         issued_at=device.phone_token_issued_at)


@router.delete("/{device_id}/phone-token", status_code=204)
def revoke_phone_token(device_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    device = owned_device(device_id, db, user)
    if device.phone_token_issued_at is not None:
        device.phone_token_version += 1
        device.phone_token_issued_at = None
        add_event(db, device.id, "phone_token_revoked", "Jeton du téléphone du porteur révoqué.", "warning")
        db.commit()
    return Response(status_code=204)


@router.post("/ingest/{serial_number}", status_code=204)
def ingest(serial_number: str, payload: DeviceTelemetry, background_tasks: BackgroundTasks,
           x_device_key: str = Header(min_length=8, max_length=72), db: Session = Depends(get_db)):
    """HTTP telemetry entry point for provisioned glasses, authenticated by their device key."""
    device = db.scalar(select(Device).where(Device.serial_number == serial_number).with_for_update())
    valid = False
    if device is not None and device.is_active:
        try:
            valid = verify_password(x_device_key, device.api_key_hash)
        except (ValueError, TypeError):
            pass
    if not valid:
        raise HTTPException(401, "Identifiants du dispositif invalides")

    now = datetime.now(timezone.utc)
    previous_seen = device.last_seen
    if previous_seen and previous_seen.tzinfo is None:
        previous_seen = previous_seen.replace(tzinfo=timezone.utc)
    if payload.status == DeviceStatus.CONNECTED and (
        device.status != DeviceStatus.CONNECTED or previous_seen is None
        or now - previous_seen > timedelta(minutes=2)
    ):
        add_event(db, device.id, "connected", "Une transmission des lunettes a été reçue.")
    elif payload.status != device.status:
        add_event(db, device.id, "device_error" if payload.status == DeviceStatus.ERROR else "offline",
                  "Les lunettes signalent une erreur technique." if payload.status == DeviceStatus.ERROR
                  else "Les lunettes signalent leur déconnexion.", "warning")
    if payload.battery_level is not None:
        if payload.battery_level <= 20 and (device.battery_level is None or device.battery_level > 20):
            add_event(db, device.id, "low_battery", "Batterie faible : pensez à recharger les lunettes.", "warning")
        device.battery_level = payload.battery_level
    if payload.objets is not None or payload.distance_cm is not None:
        # Une détection est un tout : un champ absent signifie « rien mesuré », pas « inchangé ».
        device.last_objects = payload.objets or []
        device.last_distance_cm = payload.distance_cm
        device.last_detection_at = now
    if payload.esp32 is not None:
        if device.esp32_state and device.esp32_state.get("en_ligne") and not payload.esp32.en_ligne:
            add_event(db, device.id, "camera_offline", "La caméra ESP32-CAM des lunettes ne répond plus.", "warning")
        device.esp32_state = payload.esp32.model_dump()
        device.esp32_checked_at = now

    position = None
    if payload.latitude is not None:
        position = record_position(db, device, payload.latitude, payload.longitude,
                                   payload.accuracy_m, now, source="glasses")
    device.last_seen, device.status = now, payload.status
    db.commit()
    if position is not None:
        background_tasks.add_task(hub.broadcast, device.id, position_message(device.id, position))
    # Statut, batterie et dernière détection poussés en direct au proche (WebSocket).
    background_tasks.add_task(hub.broadcast, device.id, device_message(device))
    return Response(status_code=204)
