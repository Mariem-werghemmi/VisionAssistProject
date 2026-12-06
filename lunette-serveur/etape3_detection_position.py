"""
ÉTAPE 3 (PC puis Pi 3) - Détection avec le modèle ONNX + position gauche/centre/droite.
N'utilise PAS Ultralytics : c'est exactement le code qui tournera sur la Raspberry Pi.

Exemples :
    python etape3_detection_position.py --source images_test/bus.jpg
    python etape3_detection_position.py --source images_test/          # tout un dossier
    python etape3_detection_position.py --source 0 --afficher          # webcam (PC)
"""
import argparse
import json
from pathlib import Path

import cv2

import config
from vision import YoloDetector, dessiner_detections

parser = argparse.ArgumentParser()
parser.add_argument("--source", default="images_test/bus.jpg")
parser.add_argument("--model", default=str(config.MODELE_ONNX))
parser.add_argument("--afficher", action="store_true", help="fenêtre OpenCV (PC uniquement)")
args = parser.parse_args()

det = YoloDetector(args.model, conf=config.SEUIL_CONFIANCE, iou=config.SEUIL_IOU,
                   threads=config.THREADS_CPU, seuil_proche=config.SEUIL_PROCHE_RATIO,
                   classes_autorisees=config.CLASSES_AUTORISEES)
print(f"Modèle chargé : {args.model} | entrée {det.imgsz} | {len(det.names)} classes")


def analyser(img, nom):
    detections, t_ms = det.detecter(img)
    print(f"\n[{nom}] {len(detections)} objet(s) - inférence {t_ms:.0f} ms")
    for d in detections:
        print(f"  - {d.label_fr:<14} {d.score:.2f}  {d.position:<7} "
              f"{'PROCHE ' if d.proche else ''}{'(obstacle)' if d.critique else ''}")
    return detections


source = args.source
if source.isdigit():
    cap = cv2.VideoCapture(int(source))
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        dets = analyser(frame, "webcam")
        if args.afficher:
            cv2.imshow("VisionAssist - etape 3", dessiner_detections(frame, dets))
            if cv2.waitKey(1) & 0xFF == ord("q"):
                break
    cap.release()
    cv2.destroyAllWindows()
else:
    chemins = sorted(Path(source).glob("*.jpg")) + sorted(Path(source).glob("*.png")) \
        if Path(source).is_dir() else [Path(source)]
    Path("resultats").mkdir(exist_ok=True)
    for p in chemins:
        img = cv2.imread(str(p))
        if img is None:
            print(f"Image illisible : {p}")
            continue
        dets = analyser(img, p.name)
        cv2.imwrite(f"resultats/{p.stem}_annote.jpg", dessiner_detections(img, dets))
        with open(f"resultats/{p.stem}.json", "w", encoding="utf-8") as f:
            json.dump([d.to_dict() for d in dets], f, ensure_ascii=False, indent=2)
    print("\nRésultats (images annotées + JSON) dans le dossier resultats/")
