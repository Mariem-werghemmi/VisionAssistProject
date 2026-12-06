"""Diffusion en temps réel des positions vers les proches connectés (WebSocket).

Les abonnements sont gardés en mémoire : cela suffit pour un seul processus uvicorn.
Avec plusieurs workers, il faudrait un bus partagé (Redis, PostgreSQL LISTEN/NOTIFY…).
"""
import asyncio
from collections import defaultdict

from fastapi import WebSocket


class LiveHub:
    def __init__(self) -> None:
        self._subscribers: dict[int, set[WebSocket]] = defaultdict(set)
        self._lock = asyncio.Lock()

    async def subscribe(self, device_id: int, websocket: WebSocket) -> None:
        async with self._lock:
            self._subscribers[device_id].add(websocket)

    async def unsubscribe(self, device_id: int, websocket: WebSocket) -> None:
        async with self._lock:
            self._subscribers[device_id].discard(websocket)
            if not self._subscribers[device_id]:
                self._subscribers.pop(device_id, None)

    def count(self, device_id: int) -> int:
        return len(self._subscribers.get(device_id, ()))

    async def broadcast(self, device_id: int, message: dict) -> None:
        async with self._lock:
            targets = list(self._subscribers.get(device_id, ()))
        stale = []
        for websocket in targets:
            try:
                await websocket.send_json(message)
            except Exception:  # connexion fermée entre-temps
                stale.append(websocket)
        for websocket in stale:
            await self.unsubscribe(device_id, websocket)


hub = LiveHub()
