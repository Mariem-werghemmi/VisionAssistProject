"""
VisionAssist - Configuration centrale (PC, serveur cloud et Raspberry Pi 3)
Modifie uniquement ce fichier pour changer le modèle, les seuils ou la voix.
"""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent

# ---------------------------------------------------------------------------
# MODULE 1 : VISION (YOLO)
# ---------------------------------------------------------------------------
# Modèle ONNX exporté par etape2_export_onnx.py (léger, sans PyTorch -> OK sur Pi 3)
MODELE_ONNX = BASE_DIR / "modeles" / "yolo11n_320.onnx"

# Taille d'entrée : 320 est un bon compromis vitesse/précision pour la Pi 3
IMGSZ = 320

SEUIL_CONFIANCE = 0.40       # on ignore les détections sous 40 %
SEUIL_IOU = 0.45             # pour la suppression des doublons (NMS)
THREADS_CPU = 4              # la Pi 3 a 4 coeurs

# Un objet est considéré "proche" si sa boîte occupe au moins 45 % de la hauteur de l'image
SEUIL_PROCHE_RATIO = 0.45

# Limites gauche / centre / droite (en fraction de la largeur de l'image)
LIMITE_GAUCHE = 1 / 3
LIMITE_DROITE = 2 / 3

# None = toutes les classes du modèle. Sinon, liste de noms anglais à garder.
CLASSES_AUTORISEES = None

# ---------------------------------------------------------------------------
# MODULE 2 : TEXTE -> VOIX (TTS)
# ---------------------------------------------------------------------------
# "auto" : Piper si la voix existe, sinon espeak-ng, sinon pyttsx3
MOTEUR_TTS = "auto"

# Voix Piper française. "low" = plus rapide (recommandé sur Pi 3), "medium" = plus naturelle (PC)
VOIX_PIPER = BASE_DIR / "voix" / "fr_FR-siwis-low.onnx"

VITESSE_VOIX = 1.0           # 1.0 normal, 1.2 plus rapide, 0.8 plus lent
DOSSIER_CACHE_AUDIO = BASE_DIR / "cache_audio"

# Anti-répétition
MAX_OBJETS_PAR_PHRASE = 2
COOLDOWN_SECONDES = 6.0           # ne pas répéter le même objet/position avant 6 s
COOLDOWN_CRITIQUE_SECONDES = 2.5  # un obstacle proche peut être répété plus vite
ANNONCER_SI_VIDE = True           # dire "Aucun objet détecté" (une seule fois)

# ---------------------------------------------------------------------------
# PIPELINE
# ---------------------------------------------------------------------------
DOSSIER_LOGS = BASE_DIR / "logs"
INTERVALLE_ANALYSE = 0.0     # secondes entre 2 analyses (0 = aussi vite que possible)
ID_DISPOSITIF = "visionassist-pi3-01"

# Optionnel : URL de ton API FastAPI pour enregistrer les détections (None = désactivé)
API_DETECTIONS_URL = None    # ex : "http://192.168.1.20:8000/api/detections"

# ---------------------------------------------------------------------------
# CLOUD (étape 8)
# ---------------------------------------------------------------------------
# Adresse du serveur qui fait tourner YOLO :
#   - phase de test : ton PC  -> "http://127.0.0.1:8000" ou "http://<IP du PC>:8000"
#   - phase finale  : le serveur cloud -> "http://<IP publique ou domaine>:8000"
SERVEUR_URL = "http://127.0.0.1:8000"
TIMEOUT_SERVEUR = 5          # secondes avant de considérer le serveur injoignable
QUALITE_JPEG = 80            # compression de l'image envoyée (plus bas = plus léger)
MODE_SECOURS_LOCAL = True    # si le serveur ne répond pas, YOLO tourne sur la Pi
REESSAI_SERVEUR_S = 10       # après une coupure, retenter le serveur toutes les 10 s
CLE_API = None               # ex : "change-moi" -> le serveur exige l'en-tête X-API-Key

# ---------------------------------------------------------------------------
# INTÉGRATION IOT
# ---------------------------------------------------------------------------
# Adresse de l'ESP32-CAM (nom mDNS, ou l'adresse IP affichée dans le moniteur série)
ESP32_URL = "http://visionassist-cam.local"     # ex : "http://192.168.1.50"
GPS_PORT = "/dev/serial0"                       # port série de la Raspberry Pi
GPS_BAUD = 9600

# Seuil du capteur ultrason (cm) : en dessous, la phrase donne la distance
SEUIL_OBSTACLE_CM = 150

# ---------------------------------------------------------------------------
# BACKEND WEB (tableau de bord du proche, port 8002)
# ---------------------------------------------------------------------------
# La Pi y envoie toutes les ~5 s : objets détectés, distance, GPS -> la lunette passe
# « connectée » sur le dashboard. None = envoi désactivé.
WEB_BACKEND_URL = None       # ex : "http://192.168.1.20:8002" (IP du PC qui fait tourner le backend web)
# Numéro de série et clé du dispositif, donnés par l'admin à la création (/admin/devices).
# La clé est un secret : de préférence, définis-la dans l'environnement de la Pi
#   export VISIONASSIST_DEVICE_KEY="..."
# plutôt que de l'écrire ici (ce fichier est versionné).
DEVICE_SERIAL = os.environ.get("VISIONASSIST_DEVICE_SERIAL", "")
DEVICE_KEY = os.environ.get("VISIONASSIST_DEVICE_KEY", "")
INTERVALLE_WEB_S = 5.0       # secondes entre deux envois
TIMEOUT_WEB_S = 3.0          # un envoi plus long est abandonné (n'affecte pas la vision)
