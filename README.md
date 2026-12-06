# VisionAssist

Lunette intelligente pour personnes malvoyantes. Elle détecte les obstacles et les décrit à voix haute, et un proche suit le porteur depuis une application web.

## Architecture

```text
            LUNETTE (porteur)                                   PC / serveur
┌──────────────────────────┐   Wi-Fi   ┌──────────────┐  HTTP  ┌──────────────────────────┐
│ ESP32-CAM + capteur SRF05│ ────────> │ Raspberry Pi │ ─────> │ Serveur YOLO (FastAPI)   │
│ photo, distance, alerte  │           │ client_pi.py │ <───── │ :8000  /api/detect       │
└──────────────────────────┘           │ voix Piper → │ phrase └──────────────────────────┘
                                       │ écouteur BT  │
                                       │ GPS (option) │
                                       └──────────────┘

     TÉLÉPHONE DU PORTEUR                                      APPLICATION WEB (proche)
┌──────────────────────────┐   HTTP    ┌──────────────────────────┐      ┌──────────────────┐
│ mobile-tracker (Flutter) │ ────────> │ Backend FastAPI          │ <──> │ Frontend React   │
│ envoie la position GPS   │  positions│ + PostgreSQL/PostGIS     │      │ (Vite) :5173     │
└──────────────────────────┘           │ + MQTT (Mosquitto)       │      │ carte en direct  │
                                       └──────────────────────────┘      └──────────────────┘
```

| Dossier | Rôle |
| --- | --- |
| [lunette-serveur/](lunette-serveur/) | Vision YOLO (ONNX), voix en français, serveur de détection, code de la Raspberry Pi, ESP32-CAM et GPS, scripts d'entraînement (`etape1…7_*.py`) |
| [web/](web/) | Application web du proche : `backend/` (FastAPI, Alembic, JWT), `frontend/` (React + Vite), `docker-compose.yml` (PostgreSQL + Mosquitto) |
| [mobile-tracker/](mobile-tracker/) | Application Flutter du téléphone du porteur : envoie sa position GPS toutes les 4 s au backend web (jeton du porteur) |
| [docs/](docs/) | Guide complet (PDF) et documentation de l'application web |

## Lancer chaque partie

| Partie | Machine | Commande (depuis le dossier indiqué) | Port |
| --- | --- | --- | --- |
| Serveur YOLO | PC Windows (Docker Desktop) | `lunette-serveur\` : `.\demarrer_serveur.ps1` (une fois en admin : `.\autoriser_pare_feu.ps1`) | **8000** |
| ESP32-CAM | ESP32-CAM, flashée depuis le PC (Arduino IDE) | téléverser `lunette-serveur/esp32/visionassist_cam/visionassist_cam.ino` | 80 (`http://visionassist-cam.local`) |
| Client lunette | Raspberry Pi | `bash installer_pi.sh` (une fois), puis `bash lancer_pi.sh http://IP_DU_PC:8000 [--gps]` | client seulement |
| Base + MQTT | PC (Docker Desktop) | `web\` : `docker compose up -d` | PostgreSQL **5433**, MQTT **1883** |
| Backend web | PC (Python 3.14) | `web\backend\` : voir [web/backend/README.md](web/backend/README.md), qui donne la procédure venv + lancement | **8002** |
| Frontend web | PC | `web\frontend\` : `npm.cmd install` puis `npm.cmd run dev` | **5173** |
| Tracker mobile | Téléphone du porteur (Android/iOS) | `mobile-tracker\` : `flutter pub get`, puis `flutter run --release` ; dans l'app, URL `http://IP_DU_PC:8002` + jeton du porteur | envoie vers **8002** |

Le détail de chaque partie se trouve dans [lunette-serveur/README.md](lunette-serveur/README.md) et dans [docs/web/tableau-de-bord-proche.md](docs/web/tableau-de-bord-proche.md).

### Ports

Le serveur YOLO garde le port 8000 et le backend web passe sur le port **8002**. Le frontend doit donc avoir `VITE_API_URL=http://localhost:8002` dans `web/frontend/.env`.

## Fichiers non copiés

Les dossiers régénérables n'ont pas été recopiés : `node_modules/`, `venv/`, `dist/`, `__pycache__/` et `.pytest_cache/`. Recrée-les avec `npm install` et `python -m venv venv`. Les fichiers `.env` sont présents en local mais ignorés par Git.
