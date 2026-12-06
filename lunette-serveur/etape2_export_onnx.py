"""
ÉTAPE 2 (PC) - Export du modèle en ONNX pour la Raspberry Pi 3.

Pourquoi ONNX ? Sur la Pi 3 (1 Go de RAM), installer PyTorch + Ultralytics est lourd.
Avec ONNX, la Pi n'a besoin que de onnxruntime + OpenCV + numpy (quelques dizaines de Mo).

Exemples :
    python etape2_export_onnx.py                                   # yolo11n pré-entraîné COCO
    python etape2_export_onnx.py --model runs/detect/visionassist_obstacles/weights/best.pt
    python etape2_export_onnx.py --model yolo26n.pt
"""
import argparse
import shutil
from pathlib import Path

import cv2
import numpy as np
from ultralytics import YOLO

parser = argparse.ArgumentParser()
parser.add_argument("--model", default="yolo11n.pt")
parser.add_argument("--imgsz", type=int, default=320)
parser.add_argument("--sortie", default=None, help="nom du fichier .onnx final")
args = parser.parse_args()

model = YOLO(args.model)
chemin_onnx = Path(model.export(format="onnx", imgsz=args.imgsz, simplify=True, dynamic=False))

Path("modeles").mkdir(exist_ok=True)
nom = args.sortie or f"{Path(args.model).stem}_{args.imgsz}.onnx"
destination = Path("modeles") / nom
shutil.copy(chemin_onnx, destination)
print(f"\n✅ Modèle exporté : {destination}  ({destination.stat().st_size / 1e6:.1f} Mo)")

# ---- Ce que contient le fichier ONNX (entrée / sortie) ----
import onnxruntime as ort  # noqa: E402

session = ort.InferenceSession(str(destination), providers=["CPUExecutionProvider"])
print(f"Entrée : {session.get_inputs()[0].shape}   Sortie : {session.get_outputs()[0].shape}")

# ---- Vérification avec NOTRE détecteur (disponible après l'étape 3) ----
try:
    from vision.detector import YoloDetector  # noqa: E402
except ImportError:
    print("\n(vision/detector.py n'existe pas encore : relance ce script après l'étape 3 pour la vérification)")
    raise SystemExit

det = YoloDetector(destination, conf=0.4)
img = cv2.imread("images_test/bus.jpg") if Path("images_test/bus.jpg").exists() else None
if img is None:
    img = np.full((480, 640, 3), 127, dtype=np.uint8)
detections, t = det.detecter(img)
print(f"Test du détecteur ONNX : {len(detections)} objet(s) en {t:.0f} ms")
for d in detections:
    print(f"  - {d.label_fr:<12} {d.score:.2f}  position={d.position}  proche={d.proche}")
print(f"\nPense à mettre MODELE_ONNX = BASE_DIR / 'modeles' / '{nom}' dans config.py")
