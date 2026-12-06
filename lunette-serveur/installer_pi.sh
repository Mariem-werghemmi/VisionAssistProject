#!/usr/bin/env bash
# VisionAssist - installation automatique sur la Raspberry Pi (à lancer UNE fois)
#   bash installer_pi.sh
set -u
cd "$(dirname "$0")"

echo "=== 1/6  Système ==="
ARCH=$(uname -m)
echo "Architecture : $ARCH"
LOCAL=1
if [ "$ARCH" != "aarch64" ]; then
  LOCAL=0
  echo "ATTENTION : système 32 bits. YOLO local (onnxruntime) ne sera pas installé :"
  echo "            la Pi fonctionnera en mode serveur seulement (option --sans-secours)."
fi

echo "=== 2/6  Paquets système ==="
sudo apt-get update -y
sudo apt-get install -y python3-venv python3-pip alsa-utils pulseaudio-utils bluez espeak-ng

echo "=== 3/6  Port série du GPS ==="
sudo raspi-config nonint do_serial_cons 1 2>/dev/null || sudo raspi-config nonint do_serial 1 2>/dev/null || true
sudo raspi-config nonint do_serial_hw 0 2>/dev/null || true
ls -l /dev/serial0 2>/dev/null || echo "(/dev/serial0 apparaîtra après le redémarrage)"

echo "=== 4/6  Environnement Python ==="
python3 -m venv .venv
. .venv/bin/activate
pip install --upgrade pip
if [ "$LOCAL" = "1" ]; then
  pip install -r requirements-pi.txt
else
  grep -v -i "onnxruntime" requirements-pi.txt > /tmp/req-sans-ort.txt
  pip install -r /tmp/req-sans-ort.txt
fi

echo "=== 5/6  Voix française (Piper) ==="
python telecharger_voix.py || echo "Voix non téléchargée (vérifie Internet), le moteur espeak-ng servira de secours."

echo "=== 6/6  Test de l'ESP32-CAM ==="
python test_esp32.py --esp32 http://visionassist-cam.local --n 5 \
  || echo "ESP32 injoignable : vérifie qu'il est alimenté et sur le même partage Wi-Fi."

echo
echo "Installation terminée."
echo "Si le GPS est branché, redémarre une fois :  sudo reboot"
echo "Puis :  bash lancer_pi.sh http://<IP du PC>:8000"
