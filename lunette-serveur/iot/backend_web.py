"""
VisionAssist - Envoi de l'état de la lunette au backend web (tableau de bord du proche).

Toutes les ~5 s, un fil séparé envoie au backend web :
    POST {WEB_BACKEND_URL}/devices/ingest/{DEVICE_SERIAL}
    en-tête  X-Device-Key: {DEVICE_KEY}
    corps    {"objets": ["personne", ...], "distance_cm": 85.0, "batterie": null,
              "latitude": ..., "longitude": ...,       # position seulement si le GPS en a une
              "esp32": {"en_ligne": true, "ip": ..., "rssi_dbm": ..., "uptime_s": ...}}
                                                        # seulement si la lunette utilise l'ESP32-CAM

Chaque envoi marque la lunette « connectée » sur le dashboard. La boucle de vision ne fait
que déposer le dernier état (mettre_a_jour) : elle n'attend jamais le réseau, et une panne
du backend web ne fait qu'afficher un message.
"""
from __future__ import annotations

import threading
import time

import requests

MAX_OBJETS = 30            # limite acceptée par le backend
DISTANCE_MAX_CM = 1000     # au-delà, la mesure est ignorée (hors portée du capteur)


def etat_esp32(etat):
    """Résumé de /etat pour le backend : seulement les champs attendus, valeurs vérifiées."""
    if not isinstance(etat, dict):
        return {"en_ligne": False}

    def entier(valeur, mini, maxi):
        try:
            valeur = int(valeur)
        except (TypeError, ValueError):
            return None
        return valeur if mini <= valeur <= maxi else None

    ip = etat.get("ip")
    return {
        "en_ligne": True,
        "ip": str(ip)[:45] if ip else None,
        "rssi_dbm": entier(etat.get("rssi_dbm"), -127, 0),
        "uptime_s": entier(etat.get("uptime_s"), 0, 10**9),
    }


class EnvoiBackendWeb:
    def __init__(self, url_base: str, numero_serie: str, cle: str,
                 intervalle: float = 5.0, timeout: float = 3.0, session=None, journal=print,
                 lire_esp32=None):
        self.url = f"{url_base.rstrip('/')}/devices/ingest/{numero_serie}"
        self.entetes = {"X-Device-Key": cle}
        self.intervalle = intervalle
        self.timeout = timeout
        self.session = session or requests.Session()
        self.journal = journal
        # Fonction qui lit /etat sur l'ESP32-CAM (None si la lunette n'en utilise pas).
        # Appelée dans le fil d'envoi : la boucle de vision n'attend jamais la caméra.
        self.lire_esp32 = lire_esp32
        self.joignable = None          # None = pas encore essayé
        self._detection = None         # dernière détection pas encore envoyée
        self._position = None
        self._verrou = threading.Lock()
        self._arret = threading.Event()
        self._fil = threading.Thread(target=self._boucle, name="envoi-backend-web", daemon=True)

    # --- appelé par la boucle de vision -----------------------------------------------------
    def mettre_a_jour(self, objets, distance_cm=None, position=None):
        """Dépose la dernière détection (libellés français) ; elle partira au prochain envoi."""
        uniques = list(dict.fromkeys(str(o).strip()[:50] for o in objets if str(o).strip()))
        if distance_cm is not None and not 0 <= distance_cm <= DISTANCE_MAX_CM:
            distance_cm = None
        with self._verrou:
            self._detection = {"objets": uniques[:MAX_OBJETS],
                               "distance_cm": None if distance_cm is None else round(float(distance_cm), 1)}
            if position:
                self._position = position

    def demarrer(self):
        self._fil.start()
        return self

    def arreter(self):
        self._arret.set()
        if self._fil.is_alive():
            self._fil.join(timeout=self.timeout + 1)

    # --- fil d'envoi ------------------------------------------------------------------------
    def _boucle(self):
        while not self._arret.is_set():
            debut = time.monotonic()
            self.envoyer_maintenant()
            self._arret.wait(max(0.0, self.intervalle - (time.monotonic() - debut)))

    def _corps(self):
        with self._verrou:
            detection, self._detection = self._detection, None
            position, self._position = self._position, None
        # Sans nouvelle détection : simple battement de cœur (la lunette reste « connectée »,
        # la dernière détection affichée est conservée par le backend).
        corps = dict(detection) if detection else {}
        corps["batterie"] = None       # pas de jauge de batterie sur la Pi pour l'instant
        if position and position.get("latitude") is not None and position.get("longitude") is not None:
            corps["latitude"] = position["latitude"]
            corps["longitude"] = position["longitude"]
        if self.lire_esp32 is not None:
            corps["esp32"] = etat_esp32(self._lire_esp32_sans_erreur())
        return corps

    def _lire_esp32_sans_erreur(self):
        try:
            return self.lire_esp32()
        except Exception:      # une caméra en panne ne doit jamais arrêter les envois
            return None

    def envoyer_maintenant(self) -> bool:
        """Un envoi. Ne lève jamais d'exception : retourne True si le backend l'a accepté."""
        corps = self._corps()
        try:
            r = self.session.post(self.url, json=corps, headers=self.entetes, timeout=self.timeout)
            if r.status_code == 401:
                self._signaler(False, "clé ou numéro de série refusé (vérifie DEVICE_SERIAL et DEVICE_KEY)")
                return False
            if r.status_code == 422:
                self._signaler(False, f"données refusées : {r.text[:200]}")
                return False
            r.raise_for_status()
        except requests.RequestException as e:
            self._signaler(False, f"injoignable ({e.__class__.__name__})")
            return False
        self._signaler(True, "OK, lunette marquée connectée")
        return True

    def _signaler(self, ok: bool, message: str):
        # Un message seulement quand l'état change : pas de spam toutes les 5 s.
        if ok != self.joignable:
            self.journal(f"[backend web] {message}")
        self.joignable = ok
