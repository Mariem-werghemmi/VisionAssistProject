"""
VisionAssist - Lecture du GPS NEO-6M sur la Raspberry Pi (port série).

Le GPS envoie en continu des phrases texte "NMEA", par exemple :
    $GPGGA,101530.00,3650.1234,N,01010.5678,E,1,07,1.2,15.3,M,...
On lit ces lignes dans un fil d'exécution séparé et on garde la dernière position valide.

Branchement : GPS TX -> Pi broche 10 (RXD), GPS RX -> Pi broche 8 (TXD),
              GPS VCC -> Pi broche 1 (3,3 V), GPS GND -> Pi broche 9.
"""
from __future__ import annotations

import threading
import time

import pynmea2
import serial


def analyser_ligne(ligne: str):
    """Analyse une phrase NMEA. Retourne un dict de position si c'est un GGA avec fix, sinon None."""
    if not ligne.startswith("$"):
        return None
    try:
        msg = pynmea2.parse(ligne)
    except pynmea2.ParseError:
        return None
    if msg.sentence_type != "GGA":
        return None
    try:
        qualite = int(msg.gps_qual or 0)
    except ValueError:
        qualite = 0
    if qualite == 0:                       # 0 = pas encore de position (pas de "fix")
        return {"fix": False, "satellites": int(msg.num_sats or 0)}
    return {
        "fix": True,
        "latitude": round(msg.latitude, 6),
        "longitude": round(msg.longitude, 6),
        "satellites": int(msg.num_sats or 0),
        "altitude_m": float(msg.altitude) if msg.altitude not in (None, "") else None,
    }


class LecteurGPS(threading.Thread):
    def __init__(self, port: str = "/dev/serial0", baud: int = 9600):
        super().__init__(daemon=True)
        self.port = port
        self.baud = baud
        self.position = None          # dernière position valide
        self.satellites = 0
        self.lignes_recues = 0        # pour vérifier le câblage, même sans position
        self.derniere_maj = 0.0
        self.erreur = None
        self._arret = threading.Event()

    def run(self):
        while not self._arret.is_set():
            try:
                with serial.serial_for_url(self.port, baudrate=self.baud, timeout=1) as ser:
                    self.erreur = None
                    while not self._arret.is_set():
                        brut = ser.readline()
                        if not brut:
                            continue
                        self.lignes_recues += 1
                        info = analyser_ligne(brut.decode("ascii", errors="ignore").strip())
                        if info is None:
                            continue
                        self.satellites = info["satellites"]
                        if info["fix"]:
                            self.position = info
                            self.derniere_maj = time.monotonic()
            except (serial.SerialException, OSError) as e:
                self.erreur = str(e)
                time.sleep(3)              # on réessaie (GPS débranché, port occupé...)

    def position_recente(self, age_max_s: float = 10.0):
        """Position si elle a moins de age_max_s secondes, sinon None."""
        if self.position and time.monotonic() - self.derniere_maj <= age_max_s:
            return self.position
        return None

    def arreter(self):
        self._arret.set()
