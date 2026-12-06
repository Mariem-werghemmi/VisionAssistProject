"""
ÉTAPE 1 (PC) - Premier test de YOLO pré-entraîné (80 classes COCO) avec Ultralytics.

Exemples :
    python etape1_test_yolo.py                                  # image d'exemple (bus.jpg)
    python etape1_test_yolo.py --source mon_image.jpg           # une photo à toi
    python etape1_test_yolo.py --source 0                       # webcam du PC
    python etape1_test_yolo.py --source http://192.168.1.35:8080/video   # téléphone (app IP Webcam)
    python etape1_test_yolo.py --model yolo26n.pt               # comparer avec YOLO26
"""
import argparse

import cv2
from ultralytics import YOLO

parser = argparse.ArgumentParser()
parser.add_argument("--model", default="yolo11n.pt", help="yolo11n.pt (cahier des charges) ou yolo26n.pt")
parser.add_argument("--source", default="https://ultralytics.com/images/bus.jpg")
parser.add_argument("--imgsz", type=int, default=320)
parser.add_argument("--conf", type=float, default=0.4)
args = parser.parse_args()

model = YOLO(args.model)          # téléchargé automatiquement la 1re fois
print(f"Modèle : {args.model} - {len(model.names)} classes")

# Une source "vidéo" = un numéro de webcam, ou une adresse de flux (téléphone, ESP32-CAM)
est_image = args.source.lower().endswith((".jpg", ".jpeg", ".png", ".bmp", ".webp"))
est_flux = args.source.isdigit() or (args.source.startswith(("http://", "https://", "rtsp://")) and not est_image)

if est_flux:
    # ---------- Vidéo en direct : touche q pour quitter ----------
    cap = cv2.VideoCapture(int(args.source) if args.source.isdigit() else args.source)
    if not cap.isOpened():
        print(f"Impossible d'ouvrir la caméra ou le flux : {args.source}")
        raise SystemExit
    print("Vidéo en cours - clique sur la fenêtre puis appuie sur q pour quitter")
    while True:
        ok, frame = cap.read()
        if not ok:
            print("Plus d'image reçue (caméra déconnectée ?)")
            break
        r = model.predict(frame, imgsz=args.imgsz, conf=args.conf, verbose=False)[0]
        vitesse = r.speed["inference"]
        annotee = r.plot()
        cv2.putText(annotee, f"{vitesse:.0f} ms", (10, 25), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 255, 255), 2)
        cv2.imshow("VisionAssist - etape 1", annotee)
        if cv2.waitKey(1) & 0xFF == ord("q"):
            break
    cap.release()
    cv2.destroyAllWindows()
else:
    # ---------- Image ----------
    r = model.predict(args.source, imgsz=args.imgsz, conf=args.conf, verbose=False)[0]
    print(f"Temps d'inférence : {r.speed['inference']:.1f} ms")
    for box in r.boxes:
        cls = int(box.cls[0])
        print(f"  - {model.names[cls]:<15} confiance = {float(box.conf[0]):.2f}  "
              f"boîte = {[int(v) for v in box.xyxy[0].tolist()]}")
    cv2.imwrite("resultat_etape1.jpg", r.plot())
    print("Image annotée enregistrée : resultat_etape1.jpg")
