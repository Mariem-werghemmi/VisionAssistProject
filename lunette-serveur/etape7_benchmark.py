"""
ÉTAPE 7 (PC et Pi 3) - Mesure des performances (F18 / F19 du cahier des charges).

Vitesse (onnxruntime, comme sur la lunette) :
    python etape7_benchmark.py --image images_test/bus.jpg
    python etape7_benchmark.py --model modeles/yolo26n_320.onnx      # comparer 2 modèles
Précision sur ton dataset (PC uniquement, nécessite ultralytics) :
    python etape7_benchmark.py --val dataset/data.yaml --pt runs/detect/visionassist_obstacles/weights/best.pt
"""
import argparse
import platform
import statistics
import time

import cv2
import numpy as np

import config

p = argparse.ArgumentParser()
p.add_argument("--model", default=str(config.MODELE_ONNX))
p.add_argument("--image", default="images_test/bus.jpg")
p.add_argument("--n", type=int, default=30)
p.add_argument("--val", default=None, help="data.yaml pour calculer mAP / précision / rappel")
p.add_argument("--pt", default="yolo11n.pt")
args = p.parse_args()

if args.val:
    from ultralytics import YOLO
    m = YOLO(args.pt).val(data=args.val, imgsz=config.IMGSZ)
    print(f"mAP50={m.box.map50:.3f} | mAP50-95={m.box.map:.3f} | "
          f"précision={m.box.mp:.3f} | rappel={m.box.mr:.3f}")
    raise SystemExit

from vision import YoloDetector  # noqa: E402

det = YoloDetector(args.model, conf=config.SEUIL_CONFIANCE, threads=config.THREADS_CPU)
img = cv2.imread(args.image)
if img is None:
    img = np.random.randint(0, 255, (480, 640, 3), dtype=np.uint8)

for _ in range(3):                      # préchauffage
    det.detecter(img)

t_inf, t_tot = [], []
for _ in range(args.n):
    t0 = time.perf_counter()
    _, ti = det.detecter(img)
    t_tot.append((time.perf_counter() - t0) * 1000)
    t_inf.append(ti)

t_tot.sort()
print(f"Machine   : {platform.machine()} / {platform.system()}")
print(f"Modèle    : {args.model}  (entrée {det.imgsz})")
print(f"Inférence : moyenne {statistics.mean(t_inf):.0f} ms | médiane {statistics.median(t_inf):.0f} ms")
print(f"Total     : moyenne {statistics.mean(t_tot):.0f} ms | p95 {t_tot[int(0.95 * (len(t_tot) - 1))]:.0f} ms")
print(f"Débit     : {1000 / statistics.mean(t_tot):.1f} images/seconde")
