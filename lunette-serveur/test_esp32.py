"""
TEST 1 (PC ou Pi) - Vérifier l'ESP32-CAM : connexion, distance du capteur, photo.

    python test_esp32.py                                   # adresse de config.py
    python test_esp32.py --esp32 http://192.168.1.50       # avec l'adresse IP
    python test_esp32.py --detecter                        # + analyse YOLO de la photo
"""
import argparse
import time
from pathlib import Path

import requests

import config
from iot import lire_distance, lire_etat, url_capture

p = argparse.ArgumentParser()
p.add_argument("--esp32", default=config.ESP32_URL)
p.add_argument("--n", type=int, default=20, help="nombre de mesures de distance")
p.add_argument("--detecter", action="store_true")
args = p.parse_args()

print(f"ESP32-CAM : {args.esp32}")
etat = lire_etat(args.esp32)
if etat is None:
    print("❌ ESP32-CAM injoignable. Vérifie : alimentation, Wi-Fi (même réseau), adresse IP.")
    raise SystemExit(1)
print(f"✅ Connectée : IP {etat['ip']} | Wi-Fi {etat['rssi_dbm']} dBm | allumée depuis {etat['uptime_s']} s")

print(f"\nDistance ({args.n} mesures) - approche ta main du capteur :")
for i in range(args.n):
    d = lire_distance(args.esp32)
    barre = "█" * int(min(d, 200) / 10) if d is not None else ""
    print(f"  {i + 1:2d}. " + (f"{d:6.1f} cm  {barre}" if d is not None else "  hors portée"))
    time.sleep(0.3)

print("\nPhoto :")
t0 = time.perf_counter()
r = requests.get(url_capture(args.esp32), timeout=5)
t_ms = (time.perf_counter() - t0) * 1000
Path("resultats").mkdir(exist_ok=True)
chemin = Path("resultats") / "esp32_capture.jpg"
chemin.write_bytes(r.content)
print(f"✅ {len(r.content) / 1024:.0f} Ko reçus en {t_ms:.0f} ms -> {chemin}")

if args.detecter:
    import cv2
    from vision import YoloDetector
    det = YoloDetector(config.MODELE_ONNX, conf=config.SEUIL_CONFIANCE)
    dets, t_inf = det.detecter(cv2.imread(str(chemin)))
    print(f"\nYOLO : {len(dets)} objet(s) en {t_inf:.0f} ms")
    for d in dets:
        print(f"  - {d.label_fr:<14} {d.score:.2f}  {d.position}")
