"""
TEST 2 (Raspberry Pi) - Vérifier le GPS NEO-6M branché sur le port série.

    python test_gps.py                     # port de config.py (/dev/serial0)
    python test_gps.py --brut              # affiche aussi les phrases NMEA reçues

Le premier "fix" (position) peut prendre de 1 à 15 minutes : place le GPS près
d'une fenêtre ou dehors. La LED du module clignote quand il a trouvé sa position.
"""
import argparse
import time

import serial

import config
from iot.gps import LecteurGPS

p = argparse.ArgumentParser()
p.add_argument("--port", default=config.GPS_PORT)
p.add_argument("--baud", type=int, default=config.GPS_BAUD)
p.add_argument("--brut", action="store_true")
p.add_argument("--duree", type=int, default=0, help="secondes (0 = jusqu'à Ctrl+C)")
args = p.parse_args()

if args.brut:
    print("Phrases NMEA brutes (10 lignes) :")
    with serial.serial_for_url(args.port, baudrate=args.baud, timeout=2) as ser:
        for _ in range(10):
            print("  ", ser.readline().decode("ascii", errors="ignore").strip())
    print()

gps = LecteurGPS(args.port, args.baud)
gps.start()
print(f"Lecture du GPS sur {args.port} ({args.baud} bauds) - Ctrl+C pour arrêter\n")
debut = time.monotonic()
try:
    while not args.duree or time.monotonic() - debut < args.duree:
        time.sleep(1)
        if gps.erreur:
            print(f"❌ Port série : {gps.erreur}")
            continue
        if gps.lignes_recues == 0:
            print("⏳ Aucune donnée reçue : vérifie TX/RX et que le port série est activé (raspi-config)")
            continue
        pos = gps.position_recente()
        if pos:
            print(f"✅ Position : {pos['latitude']}, {pos['longitude']} | "
                  f"{pos['satellites']} satellites | altitude {pos['altitude_m']} m")
        else:
            print(f"⏳ Recherche de la position... ({gps.satellites} satellites utilisés, "
                  f"{gps.lignes_recues} lignes reçues)")
except KeyboardInterrupt:
    pass
