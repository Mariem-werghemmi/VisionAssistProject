"""Enregistrement des positions, commun aux lunettes et au téléphone du porteur."""
from datetime import datetime
from math import asin, cos, radians, sin, sqrt

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.device import Device
from app.models.tracking import DeviceEvent, DevicePosition, DeviceSafetyZone
from app.schemas.device import DeviceOut


def add_event(db: Session, device_id: int, kind: str, message: str, severity: str = "info") -> None:
    db.add(DeviceEvent(device_id=device_id, kind=kind, severity=severity, message=message))


def distance_m(latitude: float, longitude: float, zone) -> float:
    lat1, lat2 = radians(latitude), radians(zone.latitude)
    dlat, dlon = lat2 - lat1, radians(zone.longitude - longitude)
    value = sin(dlat / 2) ** 2 + cos(lat1) * cos(lat2) * sin(dlon / 2) ** 2
    return 6371000 * 2 * asin(sqrt(min(1, value)))


def record_position(db: Session, device: Device, latitude: float, longitude: float,
                    accuracy_m: float | None, recorded_at: datetime, source: str) -> DevicePosition:
    """Ajoute une position (sans commit) et signale une sortie de la zone de sécurité.

    Une alerte n'est créée qu'au franchissement : la position précédente était dans la zone
    (ou il n'y en avait pas) et la nouvelle est en dehors.
    """
    previous = db.scalar(select(DevicePosition).where(DevicePosition.device_id == device.id)
                         .order_by(DevicePosition.recorded_at.desc(), DevicePosition.id.desc()).limit(1))
    zone = db.get(DeviceSafetyZone, device.id)
    if zone and distance_m(latitude, longitude, zone) > zone.radius_m:
        if previous is None or distance_m(previous.latitude, previous.longitude, zone) <= zone.radius_m:
            add_event(db, device.id, "zone_exit", "Position reçue en dehors de la zone « " + zone.name + " ».", "warning")
    position = DevicePosition(device_id=device.id, latitude=latitude, longitude=longitude,
                              accuracy_m=accuracy_m, recorded_at=recorded_at, source=source)
    db.add(position)
    return position


def device_message(device: Device) -> dict:
    """Message WebSocket : état courant de la lunette (mêmes champs que DeviceOut)."""
    return {"type": "device", "device_id": device.id,
            "device": DeviceOut.model_validate(device).model_dump(mode="json")}


def position_message(device_id: int, position: DevicePosition) -> dict:
    """Message WebSocket diffusé aux proches (même champs que PositionOut)."""
    recorded_at = position.recorded_at
    return {
        "type": "position",
        "device_id": device_id,
        "position": {
            "id": position.id,
            "latitude": position.latitude,
            "longitude": position.longitude,
            "accuracy_m": position.accuracy_m,
            "recorded_at": recorded_at.isoformat() if recorded_at else None,
            "source": position.source,
        },
    }
