"""
ÉTAPE 6 (PC puis Pi 3) - Pipeline complet : image -> YOLO -> phrase -> voix (+ log, + API).

Sources possibles (--source) :
    0                              webcam du PC (ou caméra USB sur la Pi)
    images_test/bus.jpg            une image
    images_test/                   un dossier d'images (simulation)
    http://192.168.1.50/capture    photo de l'ESP32-CAM (sketch CameraWebServer) -> intégration IoT
    http://192.168.1.50:81/stream  flux vidéo MJPEG de l'ESP32-CAM

Exemples :
    python etape6_pipeline.py --source 0 --afficher
    python etape6_pipeline.py --source images_test/ --intervalle 2
    python etape6_pipeline.py --source 0 --distance-cm 90       # simule le HC-SR04 à 90 cm
    python etape6_pipeline.py --source http://192.168.1.50/capture --intervalle 1
"""
import argparse
import csv
import json
import threading
import time
from datetime import datetime
from pathlib import Path

import cv2
import numpy as np

import config
from voice import Annonceur, GenerateurPhrases, SyntheseVocale


# ============================================================================ sources d'images
class SourceImages:
    def __init__(self, source: str):
        self.source = source
        self.fichiers = None
        self.cap = None
        if source.isdigit():
            self.cap = cv2.VideoCapture(int(source))
        elif source.startswith("http") and "capture" not in source:
            self.cap = cv2.VideoCapture(source)            # flux MJPEG
        elif Path(source).is_dir():
            self.fichiers = sorted(list(Path(source).glob("*.jpg")) + list(Path(source).glob("*.png")))
            self.i = 0
        elif not source.startswith("http"):
            self.fichiers = [Path(source)]
            self.i = 0

    def lire(self):
        """Retourne une image BGR, ou None si erreur, ou False si plus d'images."""
        if self.cap is not None:
            ok, frame = self.cap.read()
            return frame if ok else None
        if self.fichiers is not None:
            if self.i >= len(self.fichiers):
                return False
            img = cv2.imread(str(self.fichiers[self.i]))
            self.i += 1
            return img
        # Photo unique depuis l'ESP32-CAM (http://IP/capture)
        import requests
        try:
            r = requests.get(self.source, timeout=3)
            r.raise_for_status()
            return cv2.imdecode(np.frombuffer(r.content, np.uint8), cv2.IMREAD_COLOR)
        except Exception as e:
            print(f"[Caméra] {e}")
            return None

    def fermer(self):
        if self.cap is not None:
            self.cap.release()


# ============================================================================ envoi vers l'API
def envoyer_api(url: str, donnees: dict):
    """Envoi en arrière-plan : une API lente ou absente ne bloque jamais la lunette."""
    def _envoi():
        import requests
        try:
            requests.post(url, json=donnees, timeout=3)
        except Exception as e:
            print(f"[API] envoi impossible : {e}")
    threading.Thread(target=_envoi, daemon=True).start()


# ============================================================================ programme principal
def main():
    p = argparse.ArgumentParser()
    p.add_argument("--source", default="0")
    p.add_argument("--model", default=str(config.MODELE_ONNX))
    p.add_argument("--intervalle", type=float, default=config.INTERVALLE_ANALYSE)
    p.add_argument("--afficher", action="store_true", help="fenêtre OpenCV (PC uniquement)")
    p.add_argument("--muet", action="store_true", help="pas de voix (tests)")
    p.add_argument("--distance-cm", type=float, default=None, help="simule le capteur HC-SR04")
    p.add_argument("--api", default=config.API_DETECTIONS_URL)
    p.add_argument("--max", type=int, default=0, help="nombre max d'analyses (0 = infini)")
    args = p.parse_args()

    # Import ici : client_pi.py réutilise SourceImages sans avoir besoin d'onnxruntime
    from vision import YoloDetector, dessiner_detections

    detecteur = YoloDetector(args.model, conf=config.SEUIL_CONFIANCE, iou=config.SEUIL_IOU,
                             threads=config.THREADS_CPU, seuil_proche=config.SEUIL_PROCHE_RATIO,
                             limite_gauche=config.LIMITE_GAUCHE, limite_droite=config.LIMITE_DROITE,
                             classes_autorisees=config.CLASSES_AUTORISEES)
    generateur = GenerateurPhrases(max_objets=config.MAX_OBJETS_PAR_PHRASE,
                                   cooldown=config.COOLDOWN_SECONDES,
                                   cooldown_critique=config.COOLDOWN_CRITIQUE_SECONDES,
                                   annoncer_si_vide=config.ANNONCER_SI_VIDE,
                                   seuil_obstacle_cm=config.SEUIL_OBSTACLE_CM)
    annonceur = None
    if not args.muet:
        tts = SyntheseVocale(moteur=config.MOTEUR_TTS, voix_piper=config.VOIX_PIPER,
                             vitesse=config.VITESSE_VOIX, dossier_cache=config.DOSSIER_CACHE_AUDIO)
        print(f"Voix : moteur {tts.moteur}")
        annonceur = Annonceur(tts)
        annonceur.dire("VisionAssist est prêt.")

    # Journal CSV (temps de traitement = F18, historique = F14)
    config.DOSSIER_LOGS.mkdir(exist_ok=True)
    chemin_csv = config.DOSSIER_LOGS / f"detections_{datetime.now():%Y%m%d_%H%M%S}.csv"
    f_csv = open(chemin_csv, "w", newline="", encoding="utf-8")
    log = csv.writer(f_csv, delimiter=";")
    log.writerow(["horodatage", "nb_objets", "objets", "phrase", "inference_ms", "total_ms"])

    source = SourceImages(args.source)
    temps_total, n = [], 0
    erreurs_camera = 0
    print(f"Démarrage (source = {args.source}) - Ctrl+C pour arrêter\n")
    try:
        while True:
            t0 = time.perf_counter()
            img = source.lire()
            if img is False:
                break                                         # fin du dossier d'images
            if img is None:
                erreurs_camera += 1
                if erreurs_camera == 3 and annonceur:
                    annonceur.dire(GenerateurPhrases.erreur("camera"))
                time.sleep(1)
                continue
            erreurs_camera = 0

            detections, t_inf = detecteur.detecter(img)
            phrase = generateur.construire(detections, distance_cm=args.distance_cm)
            if phrase and annonceur:
                annonceur.dire(phrase)
            t_tot = (time.perf_counter() - t0) * 1000
            temps_total.append(t_tot)
            n += 1

            objets = [f"{d.label_fr}:{d.position}:{d.score:.2f}" for d in detections]
            print(f"[{n:04d}] {t_inf:5.0f} ms inf | {t_tot:5.0f} ms total | "
                  f"{', '.join(objets) or '-'}" + (f'  ->  « {phrase} »' if phrase else ""))
            log.writerow([datetime.now().isoformat(timespec="seconds"), len(detections),
                          json.dumps(objets, ensure_ascii=False), phrase or "",
                          round(t_inf, 1), round(t_tot, 1)])

            if args.api:
                envoyer_api(args.api, {
                    "device_id": config.ID_DISPOSITIF,
                    "timestamp": datetime.now().isoformat(),
                    "objets": [d.to_dict() for d in detections],
                    "description": phrase,
                    "distance_cm": args.distance_cm,
                    "temps_inference_ms": round(t_inf, 1),
                    "temps_total_ms": round(t_tot, 1),
                })

            if args.afficher:
                cv2.imshow("VisionAssist", dessiner_detections(img, detections))
                if cv2.waitKey(1) & 0xFF == ord("q"):
                    break
            if args.max and n >= args.max:
                break
            if args.intervalle > 0:
                time.sleep(max(0.0, args.intervalle - (time.perf_counter() - t0)))
    except KeyboardInterrupt:
        pass
    finally:
        source.fermer()
        f_csv.close()
        cv2.destroyAllWindows()
        if temps_total:
            moy = sum(temps_total) / len(temps_total)
            print(f"\n{n} analyses - temps moyen {moy:.0f} ms ({1000 / moy:.1f} images/s)")
        print(f"Journal : {chemin_csv}")
        if annonceur:
            time.sleep(3)                                     # laisser finir la dernière phrase


if __name__ == "__main__":
    main()
