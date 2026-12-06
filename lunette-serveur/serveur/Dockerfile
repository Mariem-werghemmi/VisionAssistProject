# syntax=docker/dockerfile:1
# Image Docker du serveur VisionAssist
# Construire (depuis le dossier visionassist-yolo) :
#   docker build -f serveur/Dockerfile -t visionassist-api .
# Lancer :
#   docker run -d --name visionassist-api -p 8000:8000 --restart unless-stopped visionassist-api

FROM python:3.12-slim

WORKDIR /app

# 1) Dépendances d'abord : Docker garde cette étape en cache tant que ce fichier ne change pas.
#    --mount=type=cache garde aussi les paquets déjà téléchargés entre deux essais :
#    si la connexion coupe, le build suivant ne retélécharge pas ce qui est déjà arrivé.
#    --default-timeout / --retries : patience pour les connexions lentes.
COPY serveur/requirements-serveur.txt .
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install --default-timeout=300 --retries 10 -r requirements-serveur.txt

# 2) Le code et le modèle
COPY config.py .
COPY vision/ vision/
COPY voice/ voice/
COPY serveur/ serveur/
COPY modeles/ modeles/

EXPOSE 8000
CMD ["uvicorn", "serveur.main:app", "--host", "0.0.0.0", "--port", "8000"]
