"""
VisionAssist - Communication avec l'ESP32-CAM (par Wi-Fi).

L'ESP32-CAM expose :
    /capture   -> photo JPEG
    /distance  -> {"distance_cm": 123.4, "valide": true, "alerte": "proche"}
    /etat      -> {"ip": "...", "rssi_dbm": -55, "uptime_s": 120, ...}
"""
from __future__ import annotations

import requests


def lire_distance(base_url: str, timeout: float = 1.0):
    """Distance mesurée par le capteur ultrason, en cm (None si hors portée ou ESP32 injoignable)."""
    try:
        r = requests.get(f"{base_url}/distance", timeout=timeout)
        r.raise_for_status()
        donnees = r.json()
        return float(donnees["distance_cm"]) if donnees.get("valide") else None
    except (requests.RequestException, ValueError, KeyError, TypeError):
        return None


def lire_etat(base_url: str, timeout: float = 2.0):
    try:
        r = requests.get(f"{base_url}/etat", timeout=timeout)
        r.raise_for_status()
        return r.json()
    except (requests.RequestException, ValueError):
        return None


def url_capture(base_url: str) -> str:
    return f"{base_url}/capture"
