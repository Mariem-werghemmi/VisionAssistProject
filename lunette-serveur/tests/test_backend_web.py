"""Envoi de l'état de la lunette au backend web : format, clé, et robustesse réseau (sans réseau réel)."""
import time

import requests

from iot.backend_web import EnvoiBackendWeb


class Reponse:
    def __init__(self, code=204, texte=""):
        self.status_code, self.text = code, texte

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(f"{self.status_code}")


class SessionFactice:
    def __init__(self, reponses=None, erreur=None):
        self.appels, self.reponses, self.erreur = [], list(reponses or []), erreur

    def post(self, url, json=None, headers=None, timeout=None):
        self.appels.append({"url": url, "json": json, "headers": headers, "timeout": timeout})
        if self.erreur:
            raise self.erreur
        return self.reponses.pop(0) if self.reponses else Reponse()


def creer(session, journal=None):
    return EnvoiBackendWeb("http://pc:8002/", "VA-0001", "cle-secrete-123", intervalle=0.05,
                           timeout=1.5, session=session, journal=journal or (lambda m: None))


def test_envoi_format_attendu_par_le_backend():
    session = SessionFactice()
    envoi = creer(session)
    envoi.mettre_a_jour(["personne", "chaise", "personne", " "], 85.04,
                        {"latitude": 36.8, "longitude": 10.18})
    assert envoi.envoyer_maintenant() is True
    appel = session.appels[0]
    assert appel["url"] == "http://pc:8002/devices/ingest/VA-0001"
    assert appel["headers"] == {"X-Device-Key": "cle-secrete-123"}
    assert appel["timeout"] == 1.5
    assert appel["json"] == {"objets": ["personne", "chaise"], "distance_cm": 85.0, "batterie": None,
                             "latitude": 36.8, "longitude": 10.18}


def test_sans_nouvelle_detection_simple_battement():
    session = SessionFactice()
    envoi = creer(session)
    envoi.mettre_a_jour([], None)
    envoi.envoyer_maintenant()
    envoi.envoyer_maintenant()
    assert session.appels[0]["json"] == {"objets": [], "distance_cm": None, "batterie": None}
    assert session.appels[1]["json"] == {"batterie": None}


def test_distance_hors_portee_ignoree():
    session = SessionFactice()
    envoi = creer(session)
    envoi.mettre_a_jour(["mur"], 5000)
    envoi.envoyer_maintenant()
    assert session.appels[0]["json"]["distance_cm"] is None


def test_panne_reseau_ne_leve_jamais_et_ne_spamme_pas():
    messages = []
    envoi = creer(SessionFactice(erreur=requests.ConnectionError("refusé")), messages.append)
    for _ in range(3):
        assert envoi.envoyer_maintenant() is False
    assert len(messages) == 1 and "injoignable" in messages[0]
    envoi.session = SessionFactice()
    assert envoi.envoyer_maintenant() is True
    assert len(messages) == 2 and "connectée" in messages[1]


def test_cle_refusee_signalee():
    messages = []
    envoi = creer(SessionFactice([Reponse(401)]), messages.append)
    assert envoi.envoyer_maintenant() is False
    assert "DEVICE_KEY" in messages[0]


def test_fil_envoie_regulierement_et_s_arrete():
    session = SessionFactice()
    envoi = creer(session).demarrer()
    time.sleep(0.3)
    envoi.arreter()
    nb = len(session.appels)
    assert nb >= 3
    time.sleep(0.15)
    assert len(session.appels) == nb


def test_etat_esp32_joint_a_chaque_envoi():
    session = SessionFactice()
    etat = {"ip": "192.168.1.50", "rssi_dbm": -58, "uptime_s": 120, "psram": True, "moteur": False}
    envoi = EnvoiBackendWeb("http://pc:8002", "VA-0001", "cle-secrete-123", session=session,
                            journal=lambda m: None, lire_esp32=lambda: etat)
    envoi.envoyer_maintenant()
    assert session.appels[0]["json"]["esp32"] == {"en_ligne": True, "ip": "192.168.1.50",
                                                  "rssi_dbm": -58, "uptime_s": 120}


def test_esp32_injoignable_ou_en_panne_signale_hors_ligne():
    for lecture in (lambda: None, lambda: (_ for _ in ()).throw(OSError("panne"))):
        session = SessionFactice()
        envoi = EnvoiBackendWeb("http://pc:8002", "VA-0001", "cle-secrete-123", session=session,
                                journal=lambda m: None, lire_esp32=lecture)
        assert envoi.envoyer_maintenant() is True
        assert session.appels[0]["json"]["esp32"] == {"en_ligne": False}


def test_sans_esp32_pas_de_champ_camera():
    session = SessionFactice()
    creer(session).envoyer_maintenant()
    assert "esp32" not in session.appels[0]["json"]


def test_valeurs_esp32_aberrantes_ignorees():
    from iot.backend_web import etat_esp32
    assert etat_esp32({"ip": "10.0.0.2", "rssi_dbm": 31, "uptime_s": "abc"}) == {
        "en_ligne": True, "ip": "10.0.0.2", "rssi_dbm": None, "uptime_s": None}
