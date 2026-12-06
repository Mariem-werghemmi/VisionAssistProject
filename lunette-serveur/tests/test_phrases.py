"""Tests unitaires du générateur de phrases :  python -m pytest tests/ -v"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from vision.detector import Detection          # noqa: E402
from voice.phrases import GenerateurPhrases, distance_en_texte  # noqa: E402


def det(classe, label, position, ratio=0.2, critique=True, score=0.8):
    return Detection(classe, label, score, (0, 0, 10, 10), (5, 5), position, ratio, ratio >= 0.45, critique)


def test_obstacle_proche_au_centre_en_premier():
    g = GenerateurPhrases()
    p = g.construire([det("person", "personne", "gauche", 0.6), det("chair", "chaise", "centre", 0.5)], maintenant=0)
    assert p == "Attention, chaise proche devant vous. Personne proche à gauche."


def test_pas_de_repetition():
    g = GenerateurPhrases(cooldown=6, cooldown_critique=2.5)
    d = [det("bottle", "bouteille", "droite", critique=False)]
    assert g.construire(d, maintenant=0) == "Bouteille à droite."
    assert g.construire(d, maintenant=3) is None        # trop tôt
    assert g.construire(d, maintenant=7) == "Bouteille à droite."


def test_aucun_objet_une_seule_fois():
    g = GenerateurPhrases()
    assert g.construire([], maintenant=0) == "Aucun objet détecté devant vous."
    assert g.construire([], maintenant=1) is None


def test_fusion_capteur_distance():
    g = GenerateurPhrases(seuil_obstacle_cm=150)
    p = g.construire([det("person", "personne", "centre", 0.3)], distance_cm=100, maintenant=0)
    assert p == "Attention, personne à 1 mètre devant vous."
    g2 = GenerateurPhrases()
    assert g2.construire([], distance_cm=60, maintenant=0) == "Attention, obstacle à 60 centimètres devant vous."


def test_distance_texte():
    assert distance_en_texte(150) == "à 1,5 mètre"
    assert distance_en_texte(250) == "à 2,5 mètres"
    assert distance_en_texte(42) == "à 40 centimètres"


def test_max_objets():
    g = GenerateurPhrases(max_objets=2)
    d = [det("cup", "tasse", "gauche", critique=False), det("book", "livre", "centre", critique=False),
         det("tv", "télévision", "droite", critique=False)]
    assert g.construire(d, maintenant=0).count(".") == 2
