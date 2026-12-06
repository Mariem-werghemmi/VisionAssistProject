#!/usr/bin/env bash
# VisionAssist - lancement sur la Raspberry Pi
#   bash lancer_pi.sh http://10.91.43.12:8000           # serveur sur le PC, sans GPS
#   bash lancer_pi.sh http://10.91.43.12:8000 --gps     # avec le GPS
#   bash lancer_pi.sh local                             # sans serveur (YOLO sur la Pi)
cd "$(dirname "$0")"
. .venv/bin/activate
SERVEUR="${1:-http://127.0.0.1:8000}"
shift 2>/dev/null
if [ "$SERVEUR" = "local" ]; then SERVEUR="http://127.0.0.1:9"; fi
python client_pi.py --esp32 --serveur "$SERVEUR" --intervalle 1 "$@"
