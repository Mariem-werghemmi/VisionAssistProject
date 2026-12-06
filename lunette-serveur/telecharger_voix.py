"""
Télécharge une voix française Piper (fichiers .onnx + .onnx.json) dans le dossier voix/.

    python telecharger_voix.py                 # fr_FR-siwis-low  (rapide, idéal Pi 3)
    python telecharger_voix.py siwis medium    # plus naturelle (PC)
    python telecharger_voix.py upmc medium

Voix françaises disponibles : siwis (low, medium), upmc, tom, gilles, mls ...
Liste complète : https://huggingface.co/rhasspy/piper-voices/tree/main/fr/fr_FR
"""
import sys
import urllib.request
from pathlib import Path

nom = sys.argv[1] if len(sys.argv) > 1 else "siwis"
qualite = sys.argv[2] if len(sys.argv) > 2 else "low"
base = f"https://huggingface.co/rhasspy/piper-voices/resolve/main/fr/fr_FR/{nom}/{qualite}"
fichier = f"fr_FR-{nom}-{qualite}.onnx"

dossier = Path(__file__).resolve().parent / "voix"
dossier.mkdir(exist_ok=True)
for f in (fichier, fichier + ".json"):
    dest = dossier / f
    if dest.exists():
        print(f"Déjà présent : {dest}")
        continue
    print(f"Téléchargement de {f} ...")
    urllib.request.urlretrieve(f"{base}/{f}?download=true", dest)
print(f"\n✅ Voix prête : voix/{fichier}")
print(f"Dans config.py : VOIX_PIPER = BASE_DIR / 'voix' / '{fichier}'")
