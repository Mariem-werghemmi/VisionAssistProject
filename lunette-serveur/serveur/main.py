"""
ÉTAPE 8 - Serveur cloud VisionAssist (FastAPI).
YOLO tourne ICI ; la lunette (Raspberry Pi / ESP32-CAM) envoie seulement l'image.

Lancer en local (depuis le dossier visionassist-yolo) :
    uvicorn serveur.main:app --host 0.0.0.0 --port 8000 --reload
Documentation interactive (tester sans écrire de code) :
    http://localhost:8000/docs
"""
from datetime import datetime
from typing import Optional
import time

import cv2
import numpy as np
from fastapi import FastAPI, File, Form, Header, HTTPException, Request, UploadFile

import config
from vision import YoloDetector
from voice import GenerateurPhrases

TAILLE_MAX_OCTETS = 5 * 1024 * 1024   # 5 Mo : au-delà, l'image est refusée

app = FastAPI(title="VisionAssist API", version="1.0",
              description="Détection d'objets YOLO + description en français")

# Le modèle est chargé UNE seule fois au démarrage du serveur (et pas à chaque requête)
detecteur = YoloDetector(
    config.MODELE_ONNX, conf=config.SEUIL_CONFIANCE, iou=config.SEUIL_IOU,
    threads=config.THREADS_CPU, seuil_proche=config.SEUIL_PROCHE_RATIO,
    limite_gauche=config.LIMITE_GAUCHE, limite_droite=config.LIMITE_DROITE,
    classes_autorisees=config.CLASSES_AUTORISEES,
)

# Un générateur de phrases par lunette : l'anti-répétition est propre à chaque utilisateur
generateurs: dict[str, GenerateurPhrases] = {}


def generateur_pour(device_id: str) -> GenerateurPhrases:
    if device_id not in generateurs:
        generateurs[device_id] = GenerateurPhrases(
            max_objets=config.MAX_OBJETS_PAR_PHRASE,
            cooldown=config.COOLDOWN_SECONDES,
            cooldown_critique=config.COOLDOWN_CRITIQUE_SECONDES,
            annoncer_si_vide=config.ANNONCER_SI_VIDE,
            seuil_obstacle_cm=config.SEUIL_OBSTACLE_CM,
        )
    return generateurs[device_id]


def verifier_cle(cle_recue: Optional[str]):
    """Si CLE_API est définie dans config.py, seules les requêtes avec la bonne clé passent."""
    if config.CLE_API and cle_recue != config.CLE_API:
        raise HTTPException(status_code=401, detail="Clé API invalide ou absente")


def analyser(donnees: bytes, device_id: str, distance_cm: Optional[float],
             latitude: Optional[float] = None, longitude: Optional[float] = None) -> dict:
    """Cœur du serveur : octets JPEG -> détections -> phrase -> JSON."""
    t0 = time.perf_counter()
    if not donnees:
        raise HTTPException(status_code=400, detail="Image vide")
    if len(donnees) > TAILLE_MAX_OCTETS:
        raise HTTPException(status_code=413, detail="Image trop lourde (max 5 Mo)")

    img = cv2.imdecode(np.frombuffer(donnees, np.uint8), cv2.IMREAD_COLOR)
    if img is None:                                   # test T06 : image invalide
        raise HTTPException(status_code=400, detail="Fichier reçu illisible : ce n'est pas une image")

    detections, t_inf = detecteur.detecter(img)
    phrase = generateur_pour(device_id).construire(detections, distance_cm=distance_cm)
    t_total = (time.perf_counter() - t0) * 1000

    resultat = {
        "device_id": device_id,
        "timestamp": datetime.now().isoformat(timespec="seconds"),
        "largeur": img.shape[1],
        "hauteur": img.shape[0],
        "nb_objets": len(detections),
        "objets": [d.to_dict() for d in detections],
        "phrase": phrase,                # None = rien de nouveau à dire
        "distance_cm": distance_cm,
        "latitude": latitude,
        "longitude": longitude,
        "temps_inference_ms": round(t_inf, 1),
        "temps_serveur_ms": round(t_total, 1),
    }
    # À FAIRE (ta partie backend) : enregistrer `resultat` dans PostgreSQL
    # et le pousser au tableau de bord React par WebSocket.
    print(f"[{device_id}] {len(detections)} objet(s) en {t_total:.0f} ms -> {phrase}")
    return resultat


@app.get("/api/health")
def sante():
    """Vérifier que le serveur tourne (utilisé aussi par la lunette au démarrage)."""
    return {"status": "ok", "modele": config.MODELE_ONNX.name, "nb_classes": len(detecteur.names)}


@app.post("/api/detect")
def detect(
    image: UploadFile = File(..., description="Photo JPEG ou PNG"),
    device_id: str = Form("inconnu"),
    distance_cm: Optional[float] = Form(None),
    latitude: Optional[float] = Form(None),
    longitude: Optional[float] = Form(None),
    x_api_key: Optional[str] = Header(None),
):
    """Envoi classique en multipart/form-data (Raspberry Pi, Postman, page /docs)."""
    verifier_cle(x_api_key)
    return analyser(image.file.read(), device_id, distance_cm, latitude, longitude)


@app.post("/api/detect-raw")
async def detect_raw(
    request: Request,
    device_id: str = "inconnu",
    distance_cm: Optional[float] = None,
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
    x_api_key: Optional[str] = Header(None),
):
    """Envoi simplifié : le corps de la requête = les octets JPEG bruts (pratique depuis l'ESP32-CAM).
    Exemple : POST /api/detect-raw?device_id=lunette-01&distance_cm=120"""
    verifier_cle(x_api_key)
    donnees = await request.body()
    return analyser(donnees, device_id, distance_cm, latitude, longitude)
