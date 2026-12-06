# VisionAssist — lunette intelligente pour personnes malvoyantes

ESP32-CAM (caméra + capteur ultrason) → Raspberry Pi 3 → serveur YOLO (PC / cloud) → phrase en français
dite dans l'écouteur Bluetooth. Si le serveur ne répond pas, la Pi fait tourner YOLO elle-même (secours).

```text
[ESP32-CAM + SRF05] --Wi-Fi--> [Raspberry Pi] --HTTP--> [Serveur FastAPI + YOLO11n]
   alerte LED/moteur             client_pi.py             /api/detect
   immédiate                     voix Piper (Bluetooth)   (secours : YOLO local sur la Pi)
```

## Contenu du dossier

| Dossier / fichier | Rôle |
| --- | --- |
| `config.py` | Réglages centraux (seuils, serveur, ESP32, GPS, voix) |
| `vision/` | Détecteur YOLO en ONNX (sans PyTorch), position gauche/centre/droite, "proche" |
| `voice/` | Phrases en français + synthèse vocale (Piper, espeak-ng, pyttsx3) |
| `serveur/` | Serveur FastAPI + Dockerfile |
| `client_pi.py` | Programme de la Pi : image → serveur → voix (avec secours local) |
| `iot/` | Lecture de l'ESP32-CAM (distance, photo) et du GPS |
| `esp32/visionassist_cam/` | Programme Arduino de l'ESP32-CAM |
| `modeles/` | Modèles YOLO exportés (`yolo11n_320.onnx`, `yolo26n_320.onnx`) |
| `etape1…7_*.py` | Les étapes du tuto (test, export, détection, entraînement, voix, pipeline, benchmark) |
| `test_esp32.py`, `test_gps.py` | Tests du matériel |
| `installer_pi.sh`, `lancer_pi.sh` | Installation et lancement sur la Pi |
| `demarrer_serveur.ps1`, `autoriser_pare_feu.ps1`, `arreter_serveur.ps1` | Serveur Docker sur le PC |

## Lancer le projet (3 machines)

### 1. Le serveur, sur le PC (Windows)

1. Ouvre **Docker Desktop**.
2. Une seule fois, PowerShell **en administrateur** : `.\autoriser_pare_feu.ps1`
3. Dans PowerShell, dans ce dossier : `.\demarrer_serveur.ps1`
   Il affiche l'adresse à donner à la Pi, par exemple `http://10.91.43.12:8000`.
4. Vérifie : `http://127.0.0.1:8000/api/health` doit répondre `ok`.

### 2. L'ESP32-CAM

Arduino IDE → carte **AI Thinker ESP32-CAM**, Partition **Huge APP (3MB No OTA)**, vitesse 115200.
Ouvre `esp32/visionassist_cam/visionassist_cam.ino`, vérifie la liste `RESEAUX` (nom et mot de passe du Wi-Fi ou du partage de connexion, en 2,4 GHz), téléverse avec la carte MB, puis retire la MB.
Test : `http://visionassist-cam.local/` affiche la photo et la distance.

### 3. La Raspberry Pi

Depuis le PC (PowerShell), envoie le dossier `visionassist-pi` (ou le zip) :

```powershell
scp visionassist-pi.zip pi@pi.local:~/
ssh pi@pi.local
```

Sur la Pi :

```bash
python3 -m zipfile -e visionassist-pi.zip .
cd visionassist-pi
bash installer_pi.sh          # une seule fois (5-10 min)
bash lancer_pi.sh http://ADRESSE_DU_PC:8000
bash lancer_pi.sh http://ADRESSE_DU_PC:8000 --gps      # avec le GPS
bash lancer_pi.sh local                                  # sans serveur (YOLO sur la Pi, OS 64 bits)
```

## Relier la lunette au dashboard du proche (backend web, port 8002)

La Pi envoie toutes les ~5 s au backend web les objets détectés, la distance et le GPS. La lunette passe alors à « Connectées » sur le dashboard, en direct.

1. Dans `config.py`, mets `WEB_BACKEND_URL = "http://IP_DU_PC:8002"`.
2. Sur la Pi, définis le numéro de série et la clé donnés à la création dans `/admin/devices` :
   ```bash
   export VISIONASSIST_DEVICE_SERIAL="LUNETTE-001"
   export VISIONASSIST_DEVICE_KEY="la-cle-api-du-dispositif"
   ```
   Tu peux aussi les écrire dans `DEVICE_SERIAL` et `DEVICE_KEY` de `config.py`, mais ce fichier est versionné.
3. Lance la Pi comme d'habitude. Pour donner l'adresse sans toucher à `config.py` : `bash lancer_pi.sh http://IP_DU_PC:8000 --web-backend http://IP_DU_PC:8002`.

Avec l'ESP32-CAM (`--esp32`, déjà inclus dans `lancer_pi.sh`), la Pi joint aussi à chaque envoi l'état de la caméra, lu sur `/etat` : en ligne ou non, IP, signal Wi-Fi, durée de fonctionnement. Le dashboard l'affiche dans le module « Caméra ESP32-CAM » de la lunette correspondant à `DEVICE_SERIAL`.

Au démarrage, le terminal affiche `Backend web : ...`, puis `[backend web] OK, lunette marquée connectée`. Si le backend web ne répond pas, la vision et la voix continuent normalement : un seul message `[backend web] injoignable` s'affiche.

## Tests sur le PC

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements-pc.txt
python -m pytest tests/ -v                                   # 6 tests
python etape6_pipeline.py --source 0 --distance-cm 120       # webcam + voix
python client_pi.py --source images_test/ --serveur http://127.0.0.1:8000
```

## Câblage (sans moteur)

| De | Vers |
| --- | --- |
| Pi broche 2 (5 V) | ESP32-CAM 5V |
| Pi broche 14 (GND) | ESP32-CAM GND (côté 1) |
| Pi broche 4 (5 V) | SRF05 Vcc |
| Pi broche 20 (GND) | SRF05 GND |
| SRF05 Trig | ESP32-CAM IO14 |
| SRF05 Echo | R1 1 kΩ → IO13, puis R2 + R3 (1 kΩ chacune) vers GND (ESP32, côté 2) |
| Pi broche 1 (3,3 V) | GPS VCC |
| Pi broche 9 (GND) | GPS GND |
| Pi broche 10 (RXD) | GPS TX |
| Pi broche 8 (TXD) | GPS RX |

OUT du SRF05 : non branché. Numéros de broches = numérotation physique (BOARD) de la Pi.
Moteur vibrant (plus tard) : IO15 → 1 kΩ → base 2N2222 ; moteur entre 3V3 et collecteur ; diode 1N4148 en parallèle (trait côté 3V3) ; émetteur au GND ; puis `#define UTILISER_MOTEUR 1`.

## Dépannage rapide

| Symptôme | Solution |
| --- | --- |
| `pi.local` introuvable | Utilise l'adresse IP de la Pi (liste des appareils du partage) |
| ESP32 : "Wi-Fi introuvable" | Partage en 2,4 GHz, nom et mot de passe exacts, regarde le scan dans le moniteur série |
| `test_esp32.py` : distance toujours vide | Vérifie le pont diviseur et les fils Trig/Echo |
| Le client affiche "mode secours" | Serveur éteint, pare-feu, ou mauvaise adresse dans `lancer_pi.sh` |
| GPS : aucune ligne `$GP…` | Port série activé (`installer_pi.sh` puis `sudo reboot`), TX/RX croisés, GPS près d'une fenêtre |
| Pas de son | Jumelage Bluetooth : `bluetoothctl`, puis `pactl set-default-sink <bluez_output…>` |
