"""
VisionAssist - Module 2 (partie A) : génération des phrases en français.

Règles (cahier des charges §8.5) :
- obstacles proches annoncés en premier ("Attention, ...")
- au maximum N objets par phrase
- pas de répétition du même objet au même endroit pendant X secondes
- message si rien n'est détecté (une seule fois)
- message d'erreur clair, jamais trompeur
"""
from __future__ import annotations

import time

POSITIONS_TEXTE = {"gauche": "à gauche", "centre": "devant vous", "droite": "à droite"}


def distance_en_texte(cm: float) -> str:
    """150 -> 'à 1,5 mètre' ; 60 -> 'à 60 centimètres' ; 250 -> 'à 2,5 mètres'."""
    if cm < 100:
        return f"à {int(round(cm / 10.0) * 10)} centimètres"
    m = round(cm / 50.0) * 0.5          # arrondi au demi-mètre
    texte = f"{m:g}".replace(".", ",")
    return f"à {texte} mètre" if m < 2 else f"à {texte} mètres"


class GenerateurPhrases:
    def __init__(self, max_objets=2, cooldown=6.0, cooldown_critique=2.5,
                 annoncer_si_vide=True, seuil_obstacle_cm=150):
        self.max_objets = max_objets
        self.cooldown = cooldown
        self.cooldown_critique = cooldown_critique
        self.annoncer_si_vide = annoncer_si_vide
        self.seuil_obstacle_cm = seuil_obstacle_cm
        self._derniere_annonce: dict[tuple, float] = {}   # (classe, position) -> instant
        self._vide_deja_annonce = False

    @staticmethod
    def _priorite(d):
        # 0 = obstacle critique proche, 1 = obstacle critique, 2 = info contextuelle
        if d.critique and d.proche:
            return 0
        if d.critique:
            return 1
        return 2

    def construire(self, detections, distance_cm: float | None = None, maintenant=None):
        """
        detections : liste de Detection (module vision)
        distance_cm : distance mesurée par le HC-SR04 (None tant que le capteur n'est pas branché)
        Retourne la phrase à dire, ou None s'il n'y a rien de nouveau à annoncer.
        """
        t = maintenant if maintenant is not None else time.monotonic()
        obstacle_capteur = distance_cm is not None and distance_cm <= self.seuil_obstacle_cm

        if not detections:
            if obstacle_capteur:
                # Fusion (aperçu) : le capteur voit un obstacle que la caméra ne reconnaît pas
                return self._si_pas_recent(("obstacle", "centre"), t, True,
                                           f"Attention, obstacle {distance_en_texte(distance_cm)} devant vous.")
            if self.annoncer_si_vide and not self._vide_deja_annonce:
                self._vide_deja_annonce = True
                return "Aucun objet détecté devant vous."
            return None
        self._vide_deja_annonce = False

        # Un seul objet par couple (classe, position), le plus prioritaire d'abord
        uniques, vus = [], set()
        # Ordre : priorité, puis objet au centre (sur le chemin), puis le plus grand
        for d in sorted(detections, key=lambda d: (self._priorite(d), d.position != "centre",
                                                   -d.ratio_hauteur, -d.score)):
            cle = (d.classe, d.position)
            if cle not in vus:
                vus.add(cle)
                uniques.append(d)

        morceaux = []
        for d in uniques:
            if len(morceaux) >= self.max_objets:
                break
            critique_proche = self._priorite(d) == 0
            cle = (d.classe, d.position)
            delai = self.cooldown_critique if critique_proche else self.cooldown
            if t - self._derniere_annonce.get(cle, -1e9) < delai:
                continue
            self._derniere_annonce[cle] = t

            pos = POSITIONS_TEXTE[d.position]
            if d.critique and d.position == "centre" and obstacle_capteur:
                # Fusion : la caméra ET le capteur confirment -> on donne la distance
                morceaux.append(f"Attention, {d.label_fr} {distance_en_texte(distance_cm)} {pos}")
            elif critique_proche:
                morceaux.append(f"Attention, {d.label_fr} proche {pos}")
            else:
                morceaux.append(f"{d.label_fr} {pos}")

        if not morceaux:
            return None
        # "Attention" une seule fois, au début de la phrase
        for i in range(1, len(morceaux)):
            morceaux[i] = morceaux[i].replace("Attention, ", "")
        phrase = ". ".join(m[0].upper() + m[1:] for m in morceaux) + "."
        return phrase

    def _si_pas_recent(self, cle, t, critique, phrase):
        delai = self.cooldown_critique if critique else self.cooldown
        if t - self._derniere_annonce.get(cle, -1e9) < delai:
            return None
        self._derniere_annonce[cle] = t
        return phrase

    @staticmethod
    def erreur(type_erreur: str = "camera") -> str:
        messages = {
            "camera": "Caméra indisponible. Vérifiez la connexion.",
            "reseau": "Connexion perdue. Les vibrations restent actives.",
            "modele": "Analyse impossible pour le moment.",
        }
        return messages.get(type_erreur, "Erreur du système.")
