"""
VisionAssist - Module 2 (partie B) : synthèse vocale (Text-To-Speech) en français.

Trois moteurs, choisis automatiquement (MOTEUR_TTS = "auto") :
  1. Piper     : voix neuronale hors-ligne, naturelle (recommandé, PC et Pi 3)
  2. espeak-ng : très léger, voix robotique (secours sur Pi / Linux)
  3. pyttsx3   : voix du système (pratique sous Windows pour les premiers tests)

La lecture passe par la sortie audio par défaut du système :
sur la Raspberry Pi, c'est l'écouteur Bluetooth une fois appairé (voir le tuto, étape 9).
"""
from __future__ import annotations

import hashlib
import platform
import queue
import shutil
import subprocess
import threading
import wave
from pathlib import Path


class SyntheseVocale:
    def __init__(self, moteur="auto", voix_piper=None, vitesse=1.0, dossier_cache="cache_audio"):
        self.vitesse = vitesse
        self.dossier_cache = Path(dossier_cache)
        self.dossier_cache.mkdir(parents=True, exist_ok=True)
        self.voix_piper = Path(voix_piper) if voix_piper else None
        self._piper = None
        self._pyttsx3 = None
        self.moteur = self._choisir_moteur(moteur)

    # ------------------------------------------------------------------ choix du moteur
    def _choisir_moteur(self, moteur: str) -> str:
        if moteur != "auto":
            return moteur
        if self.voix_piper and self.voix_piper.exists():
            try:
                import piper  # noqa: F401
                return "piper"
            except ImportError:
                pass
        if shutil.which("espeak-ng") or shutil.which("espeak"):
            return "espeak"
        return "pyttsx3"

    # ------------------------------------------------------------------ synthèse -> fichier WAV
    def _chemin_cache(self, texte: str) -> Path:
        cle = hashlib.md5(f"{self.moteur}|{self.vitesse}|{texte}".encode("utf-8")).hexdigest()
        return self.dossier_cache / f"{cle}.wav"

    def synthese_wav(self, texte: str) -> Path:
        """Crée (ou réutilise depuis le cache) le fichier WAV de la phrase."""
        chemin = self._chemin_cache(texte)
        if chemin.exists():
            return chemin                      # phrase déjà générée -> instantané sur la Pi
        if self.moteur == "piper":
            self._synthese_piper(texte, chemin)
        elif self.moteur == "espeak":
            exe = shutil.which("espeak-ng") or shutil.which("espeak")
            subprocess.run([exe, "-v", "fr", "-s", str(int(160 * self.vitesse)),
                            "-w", str(chemin), texte], check=True)
        else:
            raise RuntimeError("pyttsx3 parle directement, pas de fichier WAV")
        return chemin

    def _synthese_piper(self, texte: str, chemin: Path):
        from piper import PiperVoice
        if self._piper is None:
            self._piper = PiperVoice.load(str(self.voix_piper))
        length_scale = 1.0 / self.vitesse      # plus petit = plus rapide
        with wave.open(str(chemin), "wb") as wav:
            try:                               # piper-tts >= 1.3
                from piper import SynthesisConfig
                self._piper.synthesize_wav(texte, wav, syn_config=SynthesisConfig(length_scale=length_scale))
            except ImportError:                # ancienne version 1.2
                self._piper.synthesize(texte, wav, length_scale=length_scale)

    # ------------------------------------------------------------------ lecture
    @staticmethod
    def jouer_wav(chemin: Path):
        systeme = platform.system()
        if systeme == "Windows":
            import winsound
            winsound.PlaySound(str(chemin), winsound.SND_FILENAME)
        elif systeme == "Darwin":
            subprocess.run(["afplay", str(chemin)], check=False)
        else:
            # paplay / pw-play -> PulseAudio/PipeWire -> écouteur Bluetooth par défaut
            for lecteur in ("paplay", "pw-play", "aplay"):
                if shutil.which(lecteur):
                    subprocess.run([lecteur, str(chemin)], check=False,
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    return
            print("[TTS] Aucun lecteur audio trouvé (installe pulseaudio-utils ou alsa-utils)")

    def _parler_pyttsx3(self, texte: str):
        import pyttsx3
        if self._pyttsx3 is None:
            self._pyttsx3 = pyttsx3.init()
            self._pyttsx3.setProperty("rate", int(170 * self.vitesse))
            for v in self._pyttsx3.getProperty("voices"):
                infos = f"{v.id} {v.name} {getattr(v, 'languages', '')}".lower()
                if "fr" in infos or "french" in infos or "hortense" in infos:
                    self._pyttsx3.setProperty("voice", v.id)
                    break
        self._pyttsx3.say(texte)
        self._pyttsx3.runAndWait()

    def parler(self, texte: str):
        """Dit la phrase (bloquant). Retourne le temps de synthèse + lecture en ms."""
        import time
        t0 = time.perf_counter()
        if self.moteur == "pyttsx3":
            self._parler_pyttsx3(texte)
        else:
            self.jouer_wav(self.synthese_wav(texte))
        return (time.perf_counter() - t0) * 1000


class Annonceur(threading.Thread):
    """
    Fil d'exécution séparé pour parler SANS bloquer la détection.
    Si une nouvelle phrase arrive pendant qu'une autre attend, on garde la plus récente
    (inutile d'annoncer une situation déjà dépassée).
    """

    def __init__(self, tts: SyntheseVocale):
        super().__init__(daemon=True)
        self.tts = tts
        self.file = queue.Queue(maxsize=1)
        self.start()

    def dire(self, texte: str):
        try:
            self.file.get_nowait()          # on jette l'ancienne phrase en attente
        except queue.Empty:
            pass
        self.file.put_nowait(texte)

    def run(self):
        while True:
            texte = self.file.get()
            if texte is None:
                break
            try:
                self.tts.parler(texte)
            except Exception as e:          # une erreur audio ne doit jamais arrêter la lunette
                print(f"[TTS] Erreur : {e}")

    def arreter(self):
        self.dire(None)
