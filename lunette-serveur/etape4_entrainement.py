"""
ÉTAPE 4 (PC ou Google Colab) - Fine-tuning de YOLO sur ton dataset d'obstacles.

⚠ Sans carte graphique NVIDIA, l'entraînement est très lent : utilise Google Colab
   (Exécution > Modifier le type d'exécution > GPU T4), voir le tuto.

Exemples :
    python etape4_entrainement.py --data dataset/data.yaml --epochs 60
    python etape4_entrainement.py --data dataset/data.yaml --model yolo26n.pt
"""
import argparse

from ultralytics import YOLO

parser = argparse.ArgumentParser()
parser.add_argument("--data", default="dataset/data.yaml")
parser.add_argument("--model", default="yolo11n.pt", help="poids de départ (transfer learning)")
parser.add_argument("--epochs", type=int, default=60)
parser.add_argument("--imgsz", type=int, default=320, help="même taille que sur la Pi 3")
parser.add_argument("--batch", type=int, default=32)
parser.add_argument("--device", default=None, help="0 pour GPU, cpu sinon (auto par défaut)")
parser.add_argument("--name", default="visionassist_obstacles")
args = parser.parse_args()

model = YOLO(args.model)

resultats = model.train(
    data=args.data,
    epochs=args.epochs,
    imgsz=args.imgsz,
    batch=args.batch,
    device=args.device,
    name=args.name,
    patience=15,        # arrêt anticipé si plus d'amélioration pendant 15 epochs
    # Augmentations utiles pour une caméra portée sur la tête (mouvements, lumière)
    degrees=5.0, translate=0.1, scale=0.5, fliplr=0.5,
    hsv_v=0.4, mosaic=1.0,
)

# ---- Évaluation sur le jeu de validation (F19 du cahier des charges) ----
meilleur = YOLO(f"{resultats.save_dir}/weights/best.pt")
metriques = meilleur.val(data=args.data, imgsz=args.imgsz)
print("\n===== RÉSULTATS =====")
print(f"mAP50     : {metriques.box.map50:.3f}")
print(f"mAP50-95  : {metriques.box.map:.3f}")
print(f"Précision : {metriques.box.mp:.3f}")
print(f"Rappel    : {metriques.box.mr:.3f}")
print(f"\nMeilleur modèle : {resultats.save_dir}/weights/best.pt")
print("Étape suivante : python etape2_export_onnx.py --model <chemin vers best.pt>")
