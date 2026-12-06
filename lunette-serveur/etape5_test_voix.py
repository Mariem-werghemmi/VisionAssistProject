"""
ÉTAPE 5 (PC puis Pi 3) - Module 2 : texte -> voix.

1) Test du moteur TTS seul :
    python etape5_test_voix.py
    python etape5_test_voix.py --texte "Attention, chaise proche devant vous."
    python etape5_test_voix.py --moteur espeak          # forcer un moteur
2) Test complet image -> phrase -> voix :
    python etape5_test_voix.py --image images_test/bus.jpg
"""
import argparse

import config
from voice import GenerateurPhrases, SyntheseVocale

parser = argparse.ArgumentParser()
parser.add_argument("--texte", default=None)
parser.add_argument("--image", default=None)
parser.add_argument("--moteur", default=config.MOTEUR_TTS, choices=["auto", "piper", "espeak", "pyttsx3"])
parser.add_argument("--vitesse", type=float, default=config.VITESSE_VOIX)
args = parser.parse_args()

tts = SyntheseVocale(moteur=args.moteur, voix_piper=config.VOIX_PIPER,
                     vitesse=args.vitesse, dossier_cache=config.DOSSIER_CACHE_AUDIO)
print(f"Moteur TTS utilisé : {tts.moteur}")

if args.image:
    import cv2
    from vision import YoloDetector

    det = YoloDetector(config.MODELE_ONNX, conf=config.SEUIL_CONFIANCE,
                       seuil_proche=config.SEUIL_PROCHE_RATIO)
    detections, t_ms = det.detecter(cv2.imread(args.image))
    phrase = GenerateurPhrases(max_objets=config.MAX_OBJETS_PAR_PHRASE).construire(detections)
    print(f"Détection : {t_ms:.0f} ms -> phrase : « {phrase} »")
    phrases = [phrase] if phrase else []
else:
    phrases = [args.texte] if args.texte else [
        "Bonjour, je suis VisionAssist.",
        "Attention, personne proche devant vous.",
        "Chaise à gauche. Table à droite.",
    ]

for p in phrases:
    t = tts.parler(p)
    print(f"🔊 « {p} »  ({t:.0f} ms synthèse + lecture)")

# 2e lecture de la 1re phrase : elle vient du cache -> beaucoup plus rapide
if phrases and tts.moteur != "pyttsx3":
    t = tts.parler(phrases[0])
    print(f"🔊 (cache) « {phrases[0]} »  ({t:.0f} ms)")
