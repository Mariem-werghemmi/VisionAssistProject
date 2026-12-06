"""Espace administrateur : supervision de la plateforme et préparation des lunettes.

Toutes les routes exigent le rôle admin. Les chiffres sont calculés à partir
des données réelles ; rien n'est estimé ni simulé.
"""
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session, selectinload

from app.core.database import get_db
from app.core.deps import require_admin
from app.core.security import hash_password
from app.models.device import Device, DeviceContact, DeviceStatus
from app.models.tracking import DeviceEvent, DevicePosition, DeviceSafetyZone
from app.models.user import User, UserRole
from app.schemas.admin import (
    AdminDeviceCreate, AdminDeviceCreated, AdminDeviceOut, AdminDeviceUpdate,
    AdminEventOut, AdminOverview, AdminUserOut, DailyActivity,
)

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_admin)])

ONLINE_WINDOW = timedelta(minutes=2)


def aware(value: datetime | None) -> datetime | None:
    # SQLite renvoie des dates naïves : on les considère en UTC.
    if value is not None and value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def device_out(device: Device) -> AdminDeviceOut:
    out = AdminDeviceOut.model_validate(device)
    if device.owner_id is not None:
        out.pairing_code = None
    return out


@router.get("/overview", response_model=AdminOverview)
def overview(db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    since_24h = now - timedelta(hours=24)
    roles = dict(db.execute(select(User.role, func.count()).group_by(User.role)).all())
    devices = db.scalars(select(Device)).all()

    online = sum(
        1 for d in devices
        if d.is_active and d.status == DeviceStatus.CONNECTED
        and d.last_seen and now - aware(d.last_seen) <= ONLINE_WINDOW
    )

    start = (now - timedelta(days=6)).replace(hour=0, minute=0, second=0, microsecond=0)
    days = {(start + timedelta(days=i)).date().isoformat(): {"info": 0, "warning": 0} for i in range(7)}
    for created_at, severity in db.execute(
        select(DeviceEvent.created_at, DeviceEvent.severity).where(DeviceEvent.created_at >= start)
    ).all():
        key = aware(created_at).date().isoformat()
        if key in days:
            days[key]["warning" if severity == "warning" else "info"] += 1

    return AdminOverview(
        users_total=sum(roles.values()),
        caregivers=roles.get(UserRole.CAREGIVER, 0),
        admins=roles.get(UserRole.ADMIN, 0),
        devices_total=len(devices),
        devices_in_stock=sum(1 for d in devices if d.owner_id is None),
        devices_claimed=sum(1 for d in devices if d.owner_id is not None),
        devices_inactive=sum(1 for d in devices if not d.is_active),
        devices_online=online,
        devices_never_seen=sum(1 for d in devices if d.last_seen is None),
        devices_low_battery=sum(1 for d in devices if d.battery_level is not None and d.battery_level <= 20),
        positions_24h=db.scalar(select(func.count()).select_from(DevicePosition)
                                .where(DevicePosition.recorded_at >= since_24h)) or 0,
        events_24h=db.scalar(select(func.count()).select_from(DeviceEvent)
                             .where(DeviceEvent.created_at >= since_24h)) or 0,
        warnings_24h=db.scalar(select(func.count()).select_from(DeviceEvent)
                               .where(DeviceEvent.created_at >= since_24h, DeviceEvent.severity == "warning")) or 0,
        activity_7d=[DailyActivity(day=day, **counts) for day, counts in days.items()],
    )


@router.get("/devices", response_model=list[AdminDeviceOut])
def list_devices(db: Session = Depends(get_db)):
    devices = db.scalars(select(Device).options(selectinload(Device.owner)).order_by(Device.id)).all()
    return [device_out(device) for device in devices]


@router.post("/devices", response_model=AdminDeviceCreated, status_code=201)
def register_device(payload: AdminDeviceCreate, db: Session = Depends(get_db)):
    """Même logique que scripts/create_device.py, accessible depuis l'interface."""
    if db.scalar(select(Device).where(Device.serial_number == payload.serial_number)):
        raise HTTPException(409, "Ce numéro de série existe déjà.")
    api_key = payload.api_key or secrets.token_urlsafe(32)
    if len(api_key.encode()) > 72:
        raise HTTPException(422, "La clé matérielle ne doit pas dépasser 72 octets UTF-8.")
    pairing_code = secrets.token_hex(6).upper()
    while db.scalar(select(Device).where(Device.pairing_code == pairing_code)):
        pairing_code = secrets.token_hex(6).upper()
    device = Device(serial_number=payload.serial_number, pairing_code=pairing_code,
                    api_key_hash=hash_password(api_key))
    db.add(device)
    db.commit()
    db.refresh(device)
    return AdminDeviceCreated(device=device_out(device), pairing_code=pairing_code, api_key=api_key)


@router.patch("/devices/{device_id}", response_model=AdminDeviceOut)
def update_device(device_id: int, payload: AdminDeviceUpdate, db: Session = Depends(get_db)):
    device = db.get(Device, device_id)
    if device is None:
        raise HTTPException(404, "Lunettes introuvables")
    if device.is_active != payload.is_active:
        device.is_active = payload.is_active
        db.add(DeviceEvent(
            device_id=device.id,
            kind="activated" if payload.is_active else "deactivated",
            severity="info" if payload.is_active else "warning",
            message="Lunettes réactivées par l'administration." if payload.is_active
            else "Lunettes désactivées par l'administration.",
        ))
        db.commit()
        db.refresh(device)
    return device_out(device)


@router.delete("/devices/{device_id}", status_code=204)
def delete_device(device_id: int, db: Session = Depends(get_db)):
    """Supprime définitivement une lunette et toutes ses données (positions, événements,
    zone de sécurité, liens avec les proches). Sa clé matérielle ne fonctionne plus ensuite.
    Irréversible : pour une simple mise à l'écart, préférer la désactivation (PATCH)."""
    device = db.get(Device, device_id)
    if device is None:
        raise HTTPException(404, "Lunettes introuvables")
    for model in (DevicePosition, DeviceEvent, DeviceSafetyZone, DeviceContact):
        db.execute(delete(model).where(model.device_id == device_id))
    db.delete(device)
    db.commit()
    return Response(status_code=204)


@router.get("/users", response_model=list[AdminUserOut])
def list_users(db: Session = Depends(get_db)):
    counts = dict(db.execute(
        select(Device.owner_id, func.count()).where(Device.owner_id.is_not(None)).group_by(Device.owner_id)
    ).all())
    return [
        AdminUserOut(id=u.id, full_name=u.full_name, email=u.email, role=u.role,
                     created_at=u.created_at, device_count=counts.get(u.id, 0))
        for u in db.scalars(select(User).order_by(User.id)).all()
    ]


@router.get("/events", response_model=list[AdminEventOut])
def list_events(limit: int = Query(100, ge=1, le=500), severity: str | None = Query(None, pattern="^(info|warning)$"),
                db: Session = Depends(get_db)):
    query = (select(DeviceEvent, Device.serial_number, Device.wearer_name)
             .join(Device, Device.id == DeviceEvent.device_id)
             .order_by(DeviceEvent.created_at.desc(), DeviceEvent.id.desc()).limit(limit))
    if severity:
        query = query.where(DeviceEvent.severity == severity)
    return [
        AdminEventOut(id=e.id, kind=e.kind, severity=e.severity, message=e.message, created_at=e.created_at,
                      device_id=e.device_id, serial_number=serial, wearer_name=wearer)
        for e, serial, wearer in db.execute(query).all()
    ]
