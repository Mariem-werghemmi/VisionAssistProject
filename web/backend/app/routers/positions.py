"""Positions GPS envoyées par le téléphone du porteur.

Le porteur n'a pas de compte : le téléphone s'authentifie avec le jeton téléphone
généré par le proche (POST /devices/{id}/phone-token). Ce jeton ne permet que d'envoyer
des positions pour UNE paire de lunettes, et il est révocable.
"""
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import decode_phone_token
from app.models.device import Device
from app.schemas.device import PhonePositionIn, PositionOut
from app.services.live import hub
from app.services.tracking import add_event, device_message, position_message, record_position

router = APIRouter(tags=["positions"])
bearer = HTTPBearer(auto_error=False, description="Jeton du téléphone du porteur")

MAX_CLOCK_SKEW = timedelta(minutes=2)
MAX_AGE = timedelta(hours=24)


def phone_device(credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
                 db: Session = Depends(get_db)) -> Device:
    """Déduit les lunettes (donc le porteur) du jeton téléphone."""
    unauthorized = HTTPException(status.HTTP_401_UNAUTHORIZED, "Jeton du téléphone invalide ou révoqué",
                                 headers={"WWW-Authenticate": "Bearer"})
    if credentials is None:
        raise unauthorized
    try:
        device_id, version = decode_phone_token(credentials.credentials)
    except (JWTError, KeyError, ValueError, TypeError):
        raise unauthorized
    device = db.get(Device, device_id)
    if device is None or device.phone_token_issued_at is None or device.phone_token_version != version:
        raise unauthorized
    if not device.is_active or device.owner_id is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Lunettes désactivées ou non associées")
    return device


@router.post("/positions", response_model=PositionOut, status_code=status.HTTP_201_CREATED)
def post_position(payload: PhonePositionIn, background_tasks: BackgroundTasks,
                  device: Device = Depends(phone_device), db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    recorded_at = payload.timestamp or now
    if recorded_at.tzinfo is None:
        recorded_at = recorded_at.replace(tzinfo=timezone.utc)
    if recorded_at > now + MAX_CLOCK_SKEW:
        raise HTTPException(422, "Horodatage dans le futur : vérifiez l'heure du téléphone.")
    if recorded_at < now - MAX_AGE:
        raise HTTPException(422, "Position trop ancienne (plus de 24 h).")

    position = record_position(db, device, payload.latitude, payload.longitude,
                               payload.accuracy_m, recorded_at, source="phone")
    if payload.battery_level is not None:
        # Batterie du téléphone du porteur : remplit la batterie affichée de la lunette.
        # Ne touche ni au statut ni à last_seen (le téléphone n'est pas la lunette).
        if payload.battery_level <= 20 and (device.battery_level is None or device.battery_level > 20):
            add_event(db, device.id, "low_battery",
                      "Batterie faible : pensez à recharger le téléphone du porteur.", "warning")
        device.battery_level = payload.battery_level
    db.commit()
    db.refresh(position)
    # Diffusion après la réponse, dans la boucle d'événements (proches abonnés en WebSocket).
    background_tasks.add_task(hub.broadcast, device.id, position_message(device.id, position))
    if payload.battery_level is not None:
        background_tasks.add_task(hub.broadcast, device.id, device_message(device))
    return position
