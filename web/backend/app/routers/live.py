"""WebSocket temps réel : le proche reçoit chaque nouvelle position de ses lunettes.

Protocole :
  1. le client ouvre ws://…/ws/devices/{device_id}
  2. il envoie {"type": "auth", "token": "<JWT du proche>"} dans les 10 secondes
     (le jeton n'apparaît pas dans l'URL, donc pas dans les journaux du serveur)
  3. le serveur répond {"type": "ready", "device_id": …}
  4. puis pousse {"type": "position", "device_id": …, "position": {…}} à chaque position reçue
     et {"type": "device", "device_id": …, "device": {…}} (statut, batterie, dernière détection)
     à chaque transmission des lunettes
  Le client peut envoyer {"type": "ping"} : le serveur répond {"type": "pong"}.
Codes de fermeture : 4401 authentification refusée, 4404 lunettes introuvables pour ce compte.
"""
import asyncio

from fastapi import APIRouter, Depends, WebSocket, WebSocketDisconnect
from jose import JWTError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import decode_token
from app.models.device import Device
from app.models.user import User
from app.services.live import hub

router = APIRouter(tags=["temps réel"])
AUTH_TIMEOUT_S = 10


@router.websocket("/ws/devices/{device_id}")
async def device_stream(websocket: WebSocket, device_id: int, db: Session = Depends(get_db)):
    await websocket.accept()
    try:
        message = await asyncio.wait_for(websocket.receive_json(), timeout=AUTH_TIMEOUT_S)
        if not isinstance(message, dict) or message.get("type") != "auth":
            raise ValueError("message d'authentification attendu")
        user = db.get(User, int(decode_token(str(message.get("token", "")))["sub"]))
        if user is None:
            raise ValueError("utilisateur inconnu")
    except (asyncio.TimeoutError, JWTError, KeyError, ValueError, TypeError):
        await websocket.close(code=4401, reason="Authentification requise")
        return
    except WebSocketDisconnect:
        return

    owned = db.scalar(select(Device.id).where(Device.id == device_id, Device.owner_id == user.id))
    # La session n'est plus utile : on libère la connexion à la base pendant toute la durée du flux.
    db.close()
    if owned is None:
        await websocket.close(code=4404, reason="Lunettes introuvables")
        return

    await hub.subscribe(device_id, websocket)
    try:
        await websocket.send_json({"type": "ready", "device_id": device_id})
        while True:
            incoming = await websocket.receive_json()
            if isinstance(incoming, dict) and incoming.get("type") == "ping":
                await websocket.send_json({"type": "pong"})
    except (WebSocketDisconnect, ValueError):
        pass
    finally:
        await hub.unsubscribe(device_id, websocket)
