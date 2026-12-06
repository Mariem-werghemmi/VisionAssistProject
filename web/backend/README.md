# Backend VisionAssist (FastAPI)

API de l'application web du proche : comptes et authentification JWT, lunettes, positions GPS en temps réel. Elle tourne sur le **port 8002** pour ne pas entrer en conflit avec le serveur YOLO, qui utilise le port 8000.

## Prérequis

- **Python 3.14** (version d'origine du projet) : `py -3.14 --version` doit répondre.
- **Docker Desktop** ouvert, pour PostgreSQL (port 5433) et Mosquitto (port 1883).
- Un fichier `backend/.env` qui définit `DATABASE_URL`, `SECRET_KEY`, `MQTT_HOST` et `MQTT_PORT`. Il n'est jamais commité.

## (Ré)installer le venv : PowerShell, depuis `VisionAssistProject\web\backend`

```powershell
if (Test-Path venv) { Remove-Item -Recurse -Force venv }
py -3.14 -m venv venv
.\venv\Scripts\python.exe -m pip install --upgrade pip
.\venv\Scripts\python.exe -m pip install -r requirements.txt
```

## Lancer le serveur : PowerShell, depuis `VisionAssistProject\web\backend`

```powershell
docker compose -f ..\docker-compose.yml up -d
.\venv\Scripts\python.exe -m alembic upgrade head
.\venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8002 --reload
```

Vérifier : http://127.0.0.1:8002/docs (documentation de l'API) et http://127.0.0.1:8002/health, qui doit renvoyer `{"status":"ok"}`.

Aucune activation du venv n'est nécessaire : on appelle directement `.\venv\Scripts\python.exe`, ce qui évite les blocages de scripts PowerShell.

## Tests

```powershell
.\venv\Scripts\python.exe -m pytest -q
```

## Frontend

Le frontend doit pointer vers ce port : dans `web/frontend/.env`, mettre `VITE_API_URL=http://localhost:8002`. Le CORS du backend (`app/main.py`) autorise `http://localhost:5173`, le port du serveur de dev Vite.
