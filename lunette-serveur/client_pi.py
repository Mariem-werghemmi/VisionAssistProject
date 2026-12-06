"""
ÉTAPES 8 et 9 - Client de la lunette (tourne sur la Raspberry Pi, ou sur le PC pour tester).

    capture image -> envoi au serveur cloud -> reçoit la phrase -> la dit dans l'écouteur

Mode secours : si le serveur ne répond pas (pas de réseau), YOLO tourne en local sur la Pi
avec le même modèle ONNX, pour ne jamais laisser l'utilisateur sans information.

Exemples :
    python client_pi.py --source images_test/                       # test sur PC
    python client_pi.py --source 0 --intervalle 1                   # webcam USB
    python client_pi.py --source http://192.168.1.50/capture        # ESP32-CAM
    python client_pi.py --serveur http://203.0.113.10:8000          # serveur cloud
    python client_pi.py --esp32 --gps                               # lunette complète (ESP32-CAM + GPS)
    python client_pi.py --esp32 --web-backend http://192.168.1.20:8002   # + dashboard du proche

Dashboard du proche : si WEB_BACKEND_URL (ou --web-backend), DEVICE_SERIAL et DEVICE_KEY sont
définis, l'état de la lunette (objets, distance, GPS) est envoyé au backend web toutes les ~5 s.
"""
import argparse
import time

import cv2
import requests

import config
from etape6_pipeline import SourceImages
from iot import lire_distance, lire_etat, url_capture
from iot.backend_web import EnvoiBackendWeb
from voice import Annonceur, GenerateurPhrases, SyntheseVocale


class AnalyseLocale:
    """YOLO sur la Pi, chargé seulement si on en a besoin (économise la RAM)."""

    def __init__(self):
        from vision import YoloDetector
        self.detecteur = YoloDetector(config.MODELE_ONNX, conf=config.SEUIL_CONFIANCE,
                                      threads=config.THREADS_CPU,
                                      seuil_proche=config.SEUIL_PROCHE_RATIO)
        self.generateur = GenerateurPhrases(max_objets=config.MAX_OBJETS_PAR_PHRASE,
                                            cooldown=config.COOLDOWN_SECONDES,
                                            cooldown_critique=config.COOLDOWN_CRITIQUE_SECONDES)

    def analyser(self, img, distance_cm):
        detections, _ = self.detecteur.detecter(img)
        return self.generateur.construire(detections, distance_cm=distance_cm), detections


def envoyer_au_serveur(url, img, distance_cm, position=None):
    """Compresse l'image en JPEG et l'envoie à POST /api/detect. Retourne le JSON du serveur."""
    ok, jpeg = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, config.QUALITE_JPEG])
    if not ok:
        raise ValueError("Compression JPEG impossible")
    donnees = {"device_id": config.ID_DISPOSITIF}
    if distance_cm is not None:
        donnees["distance_cm"] = str(distance_cm)
    if position:
        donnees["latitude"] = str(position["latitude"])
        donnees["longitude"] = str(position["longitude"])
    entetes = {"X-API-Key": config.CLE_API} if config.CLE_API else {}
    r = requests.post(f"{url}/api/detect",
                      files={"image": ("frame.jpg", jpeg.tobytes(), "image/jpeg")},
                      data=donnees, headers=entetes, timeout=config.TIMEOUT_SERVEUR)
    r.raise_for_status()
    return r.json()


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--source", default="0")
    p.add_argument("--serveur", default=config.SERVEUR_URL)
    p.add_argument("--intervalle", type=float, default=1.0)
    p.add_argument("--distance-cm", type=float, default=None, help="simule le HC-SR04")
    p.add_argument("--muet", action="store_true")
    p.add_argument("--sans-secours", action="store_true", help="désactive YOLO local")
    p.add_argument("--max", type=int, default=0)
    p.add_argument("--esp32", nargs="?", const=config.ESP32_URL, default=None,
                   help="utiliser l'ESP32-CAM (photo + capteur ultrason) ; adresse optionnelle")
    p.add_argument("--gps", action="store_true", help="lire le GPS sur le port série")
    p.add_argument("--web-backend", default=getattr(config, "WEB_BACKEND_URL", None),
                   help="backend web du dashboard (ex : http://IP_DU_PC:8002) ; 'off' pour désactiver")
    args = p.parse_args()

    # Lunette réelle : les images et la distance viennent de l'ESP32-CAM
    if args.esp32:
        args.source = url_capture(args.esp32)
        print(f"ESP32-CAM : {args.esp32}")

    lecteur_gps = None
    if args.gps:
        from iot.gps import LecteurGPS          # import ici : pyserial n'est utile que sur la Pi
        lecteur_gps = LecteurGPS(config.GPS_PORT, config.GPS_BAUD)
        lecteur_gps.start()
        print(f"GPS : {config.GPS_PORT}")

    # Dashboard du proche : envoi en arrière-plan, sans jamais bloquer la vision
    envoi_web = None
    if args.web_backend and args.web_backend != "off":
        serie, cle = getattr(config, "DEVICE_SERIAL", ""), getattr(config, "DEVICE_KEY", "")
        if serie and cle:
            envoi_web = EnvoiBackendWeb(args.web_backend, serie, cle,
                                        intervalle=getattr(config, "INTERVALLE_WEB_S", 5.0),
                                        timeout=getattr(config, "TIMEOUT_WEB_S", 3.0),
                                        # Avec --esp32 : l'état de la caméra est joint à chaque envoi
                                        lire_esp32=(lambda: lire_etat(args.esp32, timeout=1.5)) if args.esp32 else None,
                                        ).demarrer()
            print(f"Backend web : {args.web_backend} (lunette {serie}, envoi toutes les {envoi_web.intervalle:g} s"
                  + (", état de l'ESP32-CAM inclus)" if args.esp32 else ")"))
        else:
            print("Backend web : DEVICE_SERIAL ou DEVICE_KEY manquant dans config.py -> envoi désactivé")

    annonceur = None
    if not args.muet:
        tts = SyntheseVocale(moteur=config.MOTEUR_TTS, voix_piper=config.VOIX_PIPER,
                             vitesse=config.VITESSE_VOIX, dossier_cache=config.DOSSIER_CACHE_AUDIO)
        annonceur = Annonceur(tts)

    def dire(texte):
        print(f"   🔊 « {texte} »")
        if annonceur:
            annonceur.dire(texte)

    # Après une coupure, on ne retente le serveur que toutes les N secondes :
    # entre-temps on analyse en local, sans perdre de temps à attendre le réseau.
    reessai_s = getattr(config, "REESSAI_SERVEUR_S", 10)
    secours = None
    en_ligne = True
    prochain_essai = 0.0

    # Vérifier le serveur au démarrage
    try:
        sante = requests.get(f"{args.serveur}/api/health", timeout=config.TIMEOUT_SERVEUR).json()
        print(f"Serveur OK : {args.serveur} (modèle {sante['modele']})")
        dire("VisionAssist est prêt.")
    except requests.RequestException:
        print(f"Serveur injoignable : {args.serveur}")
        dire("Serveur injoignable. Mode local.")
        en_ligne = False
        prochain_essai = time.monotonic() + reessai_s
    source = SourceImages(args.source)
    n = 0
    try:
        while True:
            t0 = time.perf_counter()
            img = source.lire()
            if img is False:
                break
            if img is None:
                dire(GenerateurPhrases.erreur("camera"))
                time.sleep(2)
                continue

            # Distance : capteur de l'ESP32 si disponible, sinon valeur simulée (--distance-cm)
            distance = args.distance_cm
            if args.esp32 and distance is None:
                distance = lire_distance(args.esp32)
            position = lecteur_gps.position_recente() if lecteur_gps else None

            res = None
            if en_ligne or time.monotonic() >= prochain_essai:
                try:
                    res = envoyer_au_serveur(args.serveur, img, distance, position)
                except requests.RequestException as e:
                    prochain_essai = time.monotonic() + reessai_s
                    if en_ligne:
                        en_ligne = False
                        print(f"[réseau] {e.__class__.__name__} - nouvel essai dans {reessai_s} s")
                        dire(GenerateurPhrases.erreur("reseau"))

            if res is not None:
                if not en_ligne:
                    en_ligne = True
                    dire("Connexion rétablie.")
                phrase, nb, mode = res["phrase"], res["nb_objets"], "cloud"
                objets = [o.get("label_fr") or o.get("classe", "") for o in res.get("objets", [])]
            else:
                if args.sans_secours or not config.MODE_SECOURS_LOCAL:
                    time.sleep(2)
                    continue
                if secours is None:
                    secours = AnalyseLocale()
                phrase, detections = secours.analyser(img, distance)
                nb, mode = len(detections), "local"
                objets = [d.label_fr for d in detections]

            if envoi_web:
                envoi_web.mettre_a_jour(objets, distance, position)

            n += 1
            t_ms = (time.perf_counter() - t0) * 1000
            infos = f"{nb} objet(s)"
            if distance is not None:
                infos += f" | {distance:.0f} cm"
            if lecteur_gps:
                infos += f" | GPS {position['latitude']}, {position['longitude']}" if position else " | GPS : recherche..."
            print(f"[{n:04d}] {mode:<5} {t_ms:5.0f} ms aller-retour | {infos}")
            if phrase:
                dire(phrase)
            if args.max and n >= args.max:
                break
            if args.intervalle > 0:
                time.sleep(max(0.0, args.intervalle - (time.perf_counter() - t0)))
    except KeyboardInterrupt:
        pass
    finally:
        source.fermer()
        if envoi_web:
            envoi_web.arreter()
        if annonceur:
            time.sleep(3)


if __name__ == "__main__":
    main()
