# VisionAssist : comprendre, présenter et défendre le projet

> Document de préparation à la soutenance. Tout ce qui suit a été vérifié dans le code du dépôt (`lunette-serveur/`, `web/`, `mobile-tracker/`). Quand une fonctionnalité est seulement configurée, simulée ou absente, c'est écrit explicitement (repère ⚠️).

## Sommaire

1. [Présentation générale](#1-présentation-générale)
2. [Architecture globale](#2-architecture-globale)
3. [Explication technique par partie](#3-explication-technique-par-partie)
4. [Les flux de données et l'authentification](#4-les-flux-de-données-et-lauthentification)
5. [Scénario pas à pas](#5-scénario-pas-à-pas)
6. [Soutenance](#6-soutenance)
7. [Implémenté, simulé ou non terminé](#7-implémenté-simulé-ou-non-terminé)
8. [Notions techniques à maîtriser](#8-notions-techniques-à-maîtriser)
9. [Annexes : ports, commandes, glossaire](#9-annexes)

---

## 1. Présentation générale

### Le problème

Une personne malvoyante se déplace avec une canne ou un chien guide. Ces aides détectent les obstacles au sol, mais elles ne disent pas **ce qu'est** l'obstacle (une personne, une chaise, une voiture), ni **où** il se trouve (à gauche, devant, à droite). Les obstacles en hauteur (panneau, branche) passent souvent inaperçus. De leur côté, les proches s'inquiètent : où est la personne ? Est-elle sortie de son quartier ? Ses lunettes fonctionnent-elles ?

### La solution

VisionAssist est une **lunette intelligente** reliée à une **plateforme web** :

- La lunette **voit** grâce à une caméra (ESP32-CAM) et **mesure** la distance au premier obstacle grâce à un capteur à ultrasons. Une Raspberry Pi fait analyser chaque image par un modèle d'intelligence artificielle (YOLO). La Pi **parle** ensuite au porteur dans un écouteur Bluetooth, par exemple « Attention, chaise proche devant vous. ».
- Une **alerte immédiate** (LED aujourd'hui, moteur vibrant prévu) se déclenche directement sur l'ESP32 quand un obstacle est proche, sans attendre le réseau.
- Le **téléphone du porteur** envoie sa position GPS toutes les 4 secondes.
- Un **proche** suit en direct, sur un tableau de bord web : la position sur une carte, l'état des lunettes (connectées ou non), la dernière détection, la distance mesurée, l'état de la caméra. Il peut aussi définir une zone de sécurité et consulter le fil d'activité.

### Les 3 rôles

| Rôle | Qui | Compte ? | Ce qu'il fait dans le code |
|---|---|---|---|
| **Administrateur / fournisseur** | Celui qui fabrique et distribue les lunettes | Oui, `role = admin` (créé par `scripts/create_admin.py`) | Enregistre une lunette (`POST /admin/devices`) : il obtient un **numéro de série**, un **code de jumelage** et une **clé matérielle**. Il voit toute la flotte, peut désactiver ou supprimer une lunette, et voit les utilisateurs et l'activité. |
| **Proche / aidant** | Un membre de la famille | Oui, `role = caregiver` (inscription libre sur `/register`) | Associe une lunette avec le code de jumelage (`POST /devices/claim`). Suit la position, l'état et les alertes. Génère le jeton du téléphone du porteur. Définit une zone de sécurité. |
| **Porteur** | La personne malvoyante | **Non** : c'est un simple profil (`wearer_name`) rattaché à la lunette | Porte la lunette et garde son téléphone sur lui. Il n'a aucune action à faire : tout est automatique. |

Pourquoi le porteur n'a pas de compte : une personne malvoyante ne doit pas avoir à saisir un mot de passe. Les appareils qu'elle porte (lunette, téléphone) s'authentifient à sa place avec des secrets configurés une fois pour toutes (clé matérielle, jeton du téléphone).

---

## 2. Architecture globale

### 2.1 Schéma complet

```text
                                   CÔTÉ PORTEUR                                                        CÔTÉ PC / SERVEURS
 ┌───────────────────────────── LUNETTE ─────────────────────────────┐
 │                                                                    │
 │  Capteur ultrason HY-SRF05                                         │
 │     │ signal Trig/Echo (GPIO 14 / 13)                              │
 │     ▼                                                              │
 │  ESP32-CAM (Arduino) ── LED IO33 (alerte immédiate, sans réseau)   │
 │   serveur HTTP :80   /capture  /distance  /etat                    │
 │   nom mDNS : visionassist-cam.local                                │
 │     ▲                                                              │
 │     │ Wi-Fi · HTTP GET (la Pi va chercher image + distance)        │
 │     │                                                              │
 │  Raspberry Pi 3 (client_pi.py)                                     │         ┌──────────────────────────────┐
 │   • fil principal : image → serveur YOLO ─────────── HTTP POST ───────────►  │ Serveur YOLO (FastAPI)       │
 │                                          ◄── JSON {phrase, objets} ───────── │ port 8000, Docker            │
 │   • Annonceur : phrase → voix (Piper / espeak-ng)                  │         │ /api/detect, /api/health     │
 │        │ Bluetooth (A2DP via PipeWire)                             │         │ onnxruntime + YOLO11n 320    │
 │        ▼                                                           │         └──────────────────────────────┘
 │     Écouteur Bluetooth (Redmi Buds)                                │
 │   • GPS NEO-6M (option --gps) ── liaison série UART /dev/serial0   │
 │   • fil EnvoiBackendWeb : toutes les 5 s ──────────── HTTP POST ───────────►  ┌──────────────────────────────┐
 │        X-Device-Key + {objets, distance_cm, esp32, GPS}            │         │ Backend web (FastAPI)        │
 └────────────────────────────────────────────────────────────────────┘         │ port 8002                    │
                                                                                 │ REST + WebSocket /ws/...     │
 ┌──────────── TÉLÉPHONE DU PORTEUR ────────────┐                                │ JWT, bcrypt, SQLAlchemy      │
 │ VisionAssist Tracker (Flutter)               │                                └───────┬──────────────▲───────┘
 │ GPS du téléphone (geolocator)                │── HTTP POST /positions ───────►        │ SQL (psycopg2)│
 │ service d'arrière-plan, toutes les 4 s       │   Authorization: Bearer <jeton         ▼              │
 │ file d'attente hors ligne                    │   du téléphone>                ┌──────────────────┐   │
 └──────────────────────────────────────────────┘                                │ PostgreSQL 16    │   │
                                                                                 │ (image PostGIS)  │   │
                                                                                 │ Docker, port 5433│   │
                                                                                 └──────────────────┘   │
 ┌──────────── NAVIGATEUR DU PROCHE / DE L'ADMIN ────────────┐                                          │
 │ Frontend React (Vite, port 5173)                          │── HTTP REST (axios, Authorization: Bearer JWT)
 │ carte Leaflet (tuiles OpenStreetMap), 3D (three.js)       │◄─ WebSocket ws://…:8002/ws/devices/{id} ─┘
 └───────────────────────────────────────────────────────────┘    (positions et état poussés en direct)

 ⚠️ Mosquitto (MQTT, port 1883) tourne dans Docker mais n'est utilisé par aucun programme.
```

### 2.2 Protocoles et ports

| Lien | Protocole | Détail dans le code |
|---|---|---|
| Capteur ultrason → ESP32 | Signal numérique (impulsion) | `mesurerUneFois()` : impulsion de 10 µs sur Trig (IO14), mesure de la durée de l'écho sur IO13 avec `pulseIn` |
| ESP32 ↔ Raspberry Pi | **Wi-Fi + HTTP** (l'ESP32 est serveur, port 80) | `GET /capture` (JPEG), `GET /distance` (JSON), `GET /etat` (JSON) |
| Trouver l'ESP32 sur le réseau | **mDNS** | `MDNS.begin("visionassist-cam")`, donc `http://visionassist-cam.local` sans connaître l'IP |
| GPS → Raspberry Pi | **Série UART**, 9600 bauds, phrases texte **NMEA** | `iot/gps.py` : `serial.serial_for_url("/dev/serial0")`, `pynmea2.parse()` |
| Raspberry Pi → serveur YOLO | **HTTP POST multipart/form-data** | `envoyer_au_serveur()` dans `client_pi.py` vers `/api/detect` |
| Raspberry Pi → écouteur | **Bluetooth** (profil audio A2DP), via PipeWire/PulseAudio | `voice/tts.py` : `paplay` joue le WAV sur la sortie par défaut |
| Raspberry Pi → backend web | **HTTP POST JSON** + en-tête `X-Device-Key` | `iot/backend_web.py` vers `/devices/ingest/{numéro de série}` |
| Téléphone → backend web | **HTTP POST JSON** + `Authorization: Bearer <jeton>` | `position_sender.dart` vers `/positions` |
| Navigateur → backend web | **HTTP REST** (JSON) + JWT | `src/api/client.js` (axios) |
| Backend → navigateur | **WebSocket** (connexion permanente, le serveur pousse) | `app/routers/live.py`, `src/hooks/useLivePositions.js` |
| Backend → base | **SQL** sur TCP, port 5433 (le 5432 du conteneur) | SQLAlchemy 2 + psycopg2 |
| Navigateur → OpenStreetMap | HTTPS (tuiles de carte) | `GpsMap.jsx` : `TileLayer url="https://{s}.tile.openstreetmap.org/..."` |

| Port | Service | Machine |
|---|---|---|
| 80 | Serveur web de l'ESP32-CAM | ESP32 |
| 8000 | Serveur YOLO (FastAPI, Docker) | PC (ou cloud plus tard) |
| 8002 | Backend web (FastAPI) | PC |
| 5173 | Frontend React (serveur de développement Vite) | PC |
| 5433 | PostgreSQL (Docker) | PC |
| 1883 | Mosquitto MQTT (Docker) ⚠️ inutilisé | PC |

### 2.3 Le cheminement des données, en une phrase par flux

- **Vision** : capteur + caméra (ESP32) → Pi (`GET /capture`, `GET /distance`) → serveur YOLO (`POST /api/detect`) → phrase → Pi → voix dans l'écouteur.
- **Alerte immédiate** : capteur → ESP32 → LED (sans réseau, sans Pi).
- **Suivi** : GPS du téléphone → backend (`POST /positions`) → base → WebSocket → carte du proche.
- **État de la lunette** : Pi (toutes les 5 s) → backend (`POST /devices/ingest/...`) → base → WebSocket → dashboard (« Connectées », dernière détection, distance, ESP32).

### 2.4 Pourquoi deux serveurs FastAPI séparés ?

- Le **serveur YOLO** (port 8000) fait du **calcul lourd** (réseau de neurones). Il est sans état : il ne connaît ni les comptes ni la base. On peut le déplacer sur une machine puissante ou dans le cloud, ou le dupliquer, sans toucher au reste.
- Le **backend web** (port 8002) gère les **données et la sécurité** : comptes, lunettes, positions, temps réel. Il doit répondre vite et ne doit pas être ralenti par l'IA.

C'est le principe de **séparation des responsabilités** : chaque service fait une chose et peut évoluer seul.

---

## 3. Explication technique par partie

### 3.1 ESP32-CAM : `lunette-serveur/esp32/visionassist_cam/visionassist_cam.ino`

**Rôle** : c'est l'œil et le « réflexe » de la lunette. Elle prend les photos, mesure la distance et déclenche l'alerte locale. C'est un microcontrôleur programmé en C++ avec Arduino.

| Fonction | Ce qu'elle fait |
|---|---|
| `initialiserCamera()` | Configure la caméra OV2640 (broches de la carte AI-Thinker). Avec PSRAM : images VGA 640×480, qualité JPEG 12, 2 tampons, mode `CAMERA_GRAB_LATEST` (toujours l'image la plus récente). Sans PSRAM : QVGA 320×240. |
| `mesurerUneFois()` | Envoie une impulsion de 10 µs sur Trig, mesure la durée de l'écho (`pulseIn`, 30 ms max), puis calcule `d = durée × 0,0343 / 2`. On divise par 2 parce que le son fait l'aller-retour, et 0,0343 cm/µs est la vitesse du son. Rejette les valeurs < 2 cm ou > 450 cm. |
| `mettreAJourDistance()` | Une mesure toutes les 60 ms, puis **médiane des 3 dernières**, ce qui élimine une valeur aberrante isolée. |
| `mettreAJourAlerte()` | Au-delà de 150 cm : rien. En dessous de 40 cm : alerte continue. Entre les deux : clignotement de plus en plus rapide (`map()` de la distance vers une période de 900 ms à 120 ms). |
| `gererCapture()` | Route `/capture` : renvoie le JPEG. |
| `gererDistance()` | Route `/distance` : `{"distance_cm":85.3,"valide":true,"alerte":"proche"}`. |
| `gererEtat()` | Route `/etat` : `{"ip":"…","rssi_dbm":-58,"uptime_s":120,"psram":true,"moteur":false}`. |
| `gererAccueil()` | Route `/` : page de test (photo rafraîchie toutes les 2 s, distance toutes les 300 ms). |
| `connecterWifi()` | Mode station, `WiFi.setSleep(false)` pour des réponses plus rapides, puis démarre le **mDNS**. |
| `loop()` | Sert les requêtes HTTP, met à jour la distance et l'alerte, et retente le Wi-Fi toutes les 10 s s'il est tombé. |

**Choix techniques à savoir justifier :**
- **L'ESP32-CAM** coûte quelques euros, a le Wi-Fi intégré et une caméra : idéal pour un prototype embarqué.
- **Elle ne fait pas l'IA** : 520 Ko de RAM, c'est trop peu pour YOLO. Elle se contente de capturer et de servir l'image.
- **L'alerte locale est indépendante du réseau** : même si le Wi-Fi ou le serveur tombe, le porteur est prévenu d'un obstacle proche. C'est une exigence de sécurité.
- **Pont diviseur de tension sur Echo** : le capteur sort du 5 V, l'ESP32 accepte au plus 3,3 V. Le diviseur 1 kΩ / 2 kΩ ramène 5 V × 2/3 ≈ 3,3 V.

⚠️ `UTILISER_MOTEUR` vaut `0` : c'est la LED rouge qui sert d'alerte. Le code PWM du moteur vibrant est écrit mais pas activé. Le nom et le mot de passe Wi-Fi sont des valeurs à remplacer (`NOM_DU_WIFI`).

### 3.2 Raspberry Pi : `client_pi.py` et `iot/`

**Rôle** : c'est le chef d'orchestre de la lunette. Il récupère les données de l'ESP32, fait analyser l'image, fait parler le porteur, lit le GPS et informe le backend web.

**`client_pi.py`, fonction `main()`** :
1. Lit les options : `--esp32` (adresse de l'ESP32), `--serveur` (URL du serveur YOLO), `--gps`, `--web-backend`, `--intervalle`, `--muet`, `--sans-secours`.
2. Vérifie le serveur au démarrage (`GET /api/health`) et dit « VisionAssist est prêt. » ou « Serveur injoignable. Mode local. ».
3. Démarre `EnvoiBackendWeb` (si `WEB_BACKEND_URL`, `DEVICE_SERIAL` et `DEVICE_KEY` sont définis).
4. **Boucle** : lit une image (`SourceImages.lire()`, qui fait un `GET /capture` sur l'ESP32), lit la distance (`lire_distance()`), lit le GPS (`position_recente()`), envoie au serveur (`envoyer_au_serveur()`), fait dire la phrase (`dire()`), puis dépose objets et distance pour le backend web (`envoi_web.mettre_a_jour()`).

**Le mode secours** (`AnalyseLocale`) : si le serveur YOLO ne répond pas, la Pi charge le même modèle ONNX et analyse elle-même l'image, plus lentement. Elle ne retente le serveur que toutes les `REESSAI_SERVEUR_S = 10` secondes pour ne pas perdre de temps à attendre le réseau. Le porteur n'est donc jamais laissé sans information.

**`envoyer_au_serveur(url, img, distance_cm, position)`** : compresse l'image en JPEG (qualité 80) avec OpenCV, puis l'envoie en `multipart/form-data` avec `device_id`, `distance_cm`, et la latitude et longitude si le GPS en a une. Délai maximal : `TIMEOUT_SERVEUR = 5` s.

**`iot/esp32.py`** : `lire_distance()` (GET `/distance`, timeout 1 s, renvoie `None` si invalide), `lire_etat()` (GET `/etat`), `url_capture()`.

**`iot/gps.py`, classe `LecteurGPS(threading.Thread)`** : lit en continu les phrases NMEA sur `/dev/serial0` à 9600 bauds, dans un fil séparé. `analyser_ligne()` ne garde que les phrases **GGA** avec un « fix » (`gps_qual > 0`). `position_recente(age_max_s=10)` ne renvoie une position que si elle a moins de 10 s. Le fil se reconnecte tout seul si le port tombe.

**`iot/backend_web.py`, classe `EnvoiBackendWeb`** : le **battement de cœur** de la lunette.
- La boucle de vision appelle seulement `mettre_a_jour(objets, distance_cm, position)`, qui dépose l'état sous un verrou (`threading.Lock`) et ne fait **aucun accès réseau**.
- Un fil séparé (`_boucle`) envoie toutes les `INTERVALLE_WEB_S = 5` s un `POST /devices/ingest/{DEVICE_SERIAL}` avec l'en-tête `X-Device-Key`.
- Avec `--esp32`, il lit aussi `/etat` sur l'ESP32 (`lire_esp32`), et `etat_esp32()` filtre et vérifie les valeurs.
- **Il ne lève jamais d'exception** : en cas d'échec réseau, il affiche un seul message au changement d'état (`_signaler`). La vision continue donc quoi qu'il arrive.
- S'il n'y a pas de nouvelle détection, il envoie un battement simple `{"batterie": null}`, et la lunette reste « connectée ».

**Exemple concret de corps envoyé :**
```json
{ "objets": ["personne", "chaise"], "distance_cm": 85.0, "batterie": null,
  "esp32": {"en_ligne": true, "ip": "192.168.1.50", "rssi_dbm": -58, "uptime_s": 120} }
```

**`config.py`** : un seul fichier de réglages (modèle, seuils, voix, URL des serveurs, ESP32, GPS, backend web). `DEVICE_SERIAL` et `DEVICE_KEY` sont lus dans les variables d'environnement `VISIONASSIST_DEVICE_SERIAL` et `VISIONASSIST_DEVICE_KEY`, pour ne pas écrire de secret dans un fichier versionné.

**Bibliothèques de la Pi** (`requirements-pi.txt`) : `onnxruntime` (IA sans PyTorch), `opencv-python-headless` (images), `numpy`, `requests` (HTTP), `piper-tts` (voix), `pyserial` + `pynmea2` (GPS). **Pas de PyTorch** : il est trop lourd pour une Pi 3 (1 Go de RAM).

### 3.3 Vision : `vision/detector.py` et `vision/labels_fr.py`

**Rôle** : transformer une image en liste d'objets avec leur position.

**Classe `YoloDetector`** :
- `__init__` : ouvre le modèle `modeles/yolo11n_320.onnx` avec **onnxruntime** (CPU, 4 threads, optimisations du graphe activées). Il lit les noms des 80 classes dans les métadonnées ONNX.
- `_letterbox()` : redimensionne l'image à 320×320 **en gardant les proportions** et complète avec des bandes grises (114), comme Ultralytics.
- `_preparer()` : BGR vers RGB, format (1, 3, 320, 320), valeurs entre 0 et 1.
- `_decoder()` : lit la sortie du modèle, au format (1, 84, N) : 4 coordonnées + 80 scores par boîte candidate. Il garde la meilleure classe, applique le seuil de confiance (`SEUIL_CONFIANCE = 0.40`), puis la **NMS** (`cv2.dnn.NMSBoxes`, IoU 0,45) **par classe**, en décalant les boîtes de chaque classe de `classe × 4096`. Il gère aussi le format « end-to-end » (1, 300, 6) des modèles récents.
- `_position(cx, largeur)` : gauche si le centre est dans le premier tiers, droite dans le dernier, centre sinon.
- `detecter(img)` : enchaîne le tout et ramène les boîtes dans les coordonnées de l'image d'origine. Il renvoie des objets `Detection` (`classe`, `label_fr`, `score`, `box`, `position`, `ratio_hauteur`, `proche`, `critique`) et le temps d'inférence en ms.

**« Proche »** = la boîte occupe au moins 45 % de la hauteur de l'image (`SEUIL_PROCHE_RATIO`). C'est une estimation visuelle : la distance réelle vient du capteur ultrason.

**`labels_fr.py`** : `LABELS_FR` traduit les 80 classes COCO (« chair » devient « chaise »). `OBSTACLES_CRITIQUES` liste les objets dangereux sur le chemin (personne, vélo, voiture, chaise, banc, poteau…), et `est_critique()` indique si une classe en fait partie.

**Exemple** : une image avec une chaise au milieu, en gros plan, donne `Detection(classe="chair", label_fr="chaise", score=0.82, position="centre", ratio_hauteur=0.6, proche=True, critique=True)`.

### 3.4 Voix : `voice/phrases.py` et `voice/tts.py`

**`GenerateurPhrases.construire(detections, distance_cm)`** transforme la liste d'objets en **une phrase utile, courte et non répétitive** :
1. **Priorité** (`_priorite`) : 0 = obstacle critique proche, 1 = obstacle critique, 2 = simple information. Ensuite, les objets au centre (sur le chemin) passent avant les autres, puis les plus grands.
2. Au plus **2 objets** par phrase (`MAX_OBJETS_PAR_PHRASE`).
3. **Anti-répétition** : le même objet au même endroit n'est pas répété avant 6 s, ou 2,5 s s'il est critique et proche (`_derniere_annonce`).
4. **Fusion caméra + capteur** : si un objet critique est au centre et que le capteur mesure ≤ 150 cm, la phrase donne la distance (« Attention, chaise à 60 centimètres devant vous. »). Si la caméra ne reconnaît rien mais que le capteur voit un obstacle : « Attention, obstacle à 1 mètre devant vous. ».
5. « Aucun objet détecté devant vous. » n'est dit **qu'une fois**, jusqu'à la prochaine détection.

`distance_en_texte(cm)` arrondit : 60 donne « à 60 centimètres », 150 donne « à 1,5 mètre », 250 donne « à 2,5 mètres ».

**`SyntheseVocale`** (texte vers voix) choisit automatiquement le moteur : **Piper** (voix neuronale française hors ligne, naturelle) si la voix est présente, sinon **espeak-ng** (très léger, robotique), sinon **pyttsx3** (voix du système, pour Windows). Chaque phrase est transformée en fichier WAV **mis en cache** (nom = hachage MD5 du texte) : une phrase déjà dite est rejouée instantanément. La lecture passe par `paplay`, `pw-play` ou `aplay`, donc par la sortie audio par défaut : l'écouteur Bluetooth.

**`Annonceur`** : un fil séparé avec une file de **taille 1**. Si une nouvelle phrase arrive pendant qu'une autre attend, l'ancienne est jetée : on n'annonce pas une situation déjà dépassée. La voix ne bloque jamais la détection.

### 3.5 Serveur YOLO : `lunette-serveur/serveur/main.py` (port 8000)

- Le modèle est chargé **une seule fois** au démarrage (`detecteur = YoloDetector(...)`), et pas à chaque requête.
- `generateurs` : un `GenerateurPhrases` **par lunette** (`device_id`), pour que l'anti-répétition soit propre à chaque porteur.
- `analyser()` : vérifie l'image (vide : 400, plus de 5 Mo : 413, illisible : 400), la décode avec OpenCV, détecte, construit la phrase et renvoie un JSON (`nb_objets`, `objets`, `phrase`, `temps_inference_ms`, `temps_serveur_ms`…).
- Routes : `GET /api/health`, `POST /api/detect` (multipart, utilisée par la Pi), `POST /api/detect-raw` (octets JPEG bruts, prévue pour un envoi direct depuis l'ESP32).
- `verifier_cle()` : si `CLE_API` est défini dans `config.py`, l'en-tête `X-API-Key` est exigé.
- Livré en **image Docker** (`serveur/Dockerfile`, Python 3.12 slim). `demarrer_serveur.ps1` le lance sur le PC.

⚠️ `CLE_API = None` par défaut : le serveur YOLO accepte toutes les requêtes du réseau local. Il **n'enregistre rien** : le commentaire « À FAIRE » dans `analyser()` le dit. C'est la Pi qui transmet le résumé au backend web. `/api/detect-raw` existe mais l'ESP32 ne l'appelle pas : c'est la Pi qui va chercher les images.

### 3.6 Backend web : `web/backend/` (FastAPI, port 8002)

**Structure** : `app/main.py` (création de l'app, CORS, routeurs, `/health`), `app/core/` (configuration, base, sécurité, dépendances), `app/models/` (tables), `app/schemas/` (validation Pydantic), `app/routers/` (routes), `app/services/` (logique partagée), `alembic/` (migrations), `tests/` (pytest).

**Bibliothèques et raisons :**
- **FastAPI** : routes déclarées avec des annotations Python, validation automatique des entrées, documentation interactive `/docs` générée, WebSocket intégré.
- **Pydantic v2** : chaque entrée est validée (types, bornes). Par exemple `latitude: float = Field(ge=-90, le=90)` ; une valeur invalide renvoie une **422** automatiquement.
- **SQLAlchemy 2** (ORM) : on manipule des classes Python (`Device`, `User`) au lieu d'écrire du SQL à la main, ce qui protège aussi contre l'injection SQL.
- **Alembic** : migrations versionnées du schéma de la base (5 migrations, de `2715f884d5a9` à `e7c4a9d2b6f1`).
- **bcrypt** : hachage lent et salé des mots de passe et des clés matérielles.
- **python-jose** : création et vérification des JWT (HS256).
- **pydantic-settings** : lit `DATABASE_URL` et `SECRET_KEY` dans `.env`.

**Les tables** (`app/models/`) :

| Table | Contenu clé |
|---|---|
| `users` | `email` (unique), `full_name`, `hashed_password` (bcrypt), `role` (`caregiver` ou `admin`) |
| `devices` | `serial_number` (unique), `pairing_code` (unique), `api_key_hash` (bcrypt), `is_active`, `owner_id` (null = en stock), `name`, `wearer_name`, `status` (`connected`/`offline`/`error`), `battery_level`, `last_seen`, `last_objects` (JSON), `last_distance_cm`, `last_detection_at`, `esp32_state` (JSON), `esp32_checked_at`, `phone_token_version`, `phone_token_issued_at` |
| `device_positions` | `device_id`, `latitude`, `longitude`, `accuracy_m`, `source` (`phone` ou `glasses`), `recorded_at` ; index (`device_id`, `recorded_at`) |
| `device_events` | Fil d'activité : `kind` (`paired`, `connected`, `zone_exit`, `low_battery`, `camera_offline`, `phone_token`…), `severity`, `message` |
| `device_safety_zones` | Une zone par lunette : centre (latitude, longitude) + `radius_m` |
| `device_contacts` | ⚠️ Table prévue pour plusieurs proches par lunette, **utilisée par aucune fonctionnalité** (seulement vidée lors d'une suppression) |

**Les routes :**

| Routeur | Routes | Protection |
|---|---|---|
| `auth.py` | `POST /auth/register`, `POST /auth/login` (formulaire OAuth2 : `username` = email), `GET/PATCH /auth/me` | Login : mot de passe. Les autres : JWT |
| `devices.py` | `GET /devices` (mes lunettes), `POST /devices/claim`, `PATCH /devices/{id}`, `GET /devices/{id}/positions?hours=24`, `GET /devices/{id}/events`, `GET/PUT/DELETE /devices/{id}/safety-zone`, `POST/DELETE /devices/{id}/phone-token` | JWT + **propriétaire** (`owned_device()` renvoie 404 sinon) |
| `devices.py` | `POST /devices/ingest/{serial_number}` | **Clé matérielle** `X-Device-Key` |
| `positions.py` | `POST /positions` | **Jeton du téléphone** |
| `admin.py` | `GET /admin/overview`, `GET/POST /admin/devices`, `PATCH/DELETE /admin/devices/{id}`, `GET /admin/users`, `GET /admin/events` | JWT + `require_admin` (403 sinon) |
| `live.py` | `WS /ws/devices/{device_id}` | JWT envoyé dans le **premier message**, + propriétaire |

**Points de code à connaître :**
- **`claim_device()`** fait un `UPDATE … WHERE pairing_code = … AND owner_id IS NULL AND is_active … RETURNING id`. C'est **atomique** : si deux proches tapent le même code au même instant, un seul gagne.
- **`ingest()`** vérifie la clé avec bcrypt, crée l'événement « connected » si la lunette n'avait rien envoyé depuis plus de 2 min, gère l'alerte batterie faible (≤ 20 %, une seule fois), enregistre la détection, l'état de l'ESP32 et éventuellement une position GPS, puis diffuse l'état par WebSocket.
- **`record_position()`** (`services/tracking.py`) ajoute la position et crée un événement `zone_exit` **seulement au franchissement** : la position précédente était dans la zone et la nouvelle est dehors. La distance est calculée avec la **formule de haversine** (`distance_m`).
- **`post_position()`** refuse un horodatage dans le futur (plus de 2 min d'avance) ou vieux de plus de 24 h.
- **`LiveHub`** (`services/live.py`) garde en mémoire, pour chaque lunette, l'ensemble des WebSockets ouverts. `broadcast()` envoie le message à tous et retire les connexions mortes.
- **Statut « connectées »** : il n'y a pas de minuterie côté serveur. Le frontend affiche « Connectées » si `status = connected` **et** `last_seen` date de moins de 2 minutes, et « Données anciennes » sinon (`connectionState()` dans `format.js`).
- Les erreurs de base de données renvoient une **503** claire (`database_unavailable`).

**Tests** : 52 tests pytest sur une base SQLite en mémoire. Ils couvrent l'authentification, l'isolation entre comptes, l'admin, l'ingestion, les jetons du téléphone, le WebSocket et les migrations.

### 3.7 Frontend web : `web/frontend/` (React 19 + Vite, port 5173)

**Bibliothèques** : `react-router-dom` (pages), `axios` (appels HTTP), `leaflet` + `react-leaflet` (carte), `three` + `@react-three/fiber` (lunettes en 3D), `motion` (animations), `lucide-react` (icônes).

**Routes** (`src/App.jsx`) :
- Publiques : `/` (accueil), `/login`, `/register`.
- Proche (`ProtectedRoute`) : `/app` (vue d'ensemble), `/app/location`, `/app/devices` (Mes lunettes), `/app/alerts`, `/app/settings`, `/app/help`.
- Admin (`ProtectedRoute roles={["admin"]}`) : `/admin`, `/admin/devices`, `/admin/users`, `/admin/activity`, `/admin/settings`.

**Fichiers clés :**
- `src/api/client.js` : instance axios avec `baseURL = VITE_API_URL` (fichier `.env`) et un délai de 15 s. Un **intercepteur** ajoute `Authorization: Bearer <JWT>` à chaque requête. `getErrorMessage()` traduit les erreurs (par exemple `ERR_NETWORK` donne « Impossible de joindre l'API »).
- `src/context/AuthContext.jsx` : stocke le JWT dans `localStorage` (`va_token`), appelle `/auth/me` au chargement. `homePath()` envoie l'admin vers `/admin` et le proche vers `/app`.
- `src/hooks/useDevices.js` : charge la liste des lunettes, puis les positions, événements et zone de la lunette choisie, et **recharge toutes les 15 s**. Il expose `pushPosition` et `pushDevice` pour les mises à jour en direct.
- `src/hooks/useLivePositions.js` : ouvre `ws://…/ws/devices/{id}` (l'adresse est dérivée de `VITE_API_URL`, http devient ws), envoie `{"type":"auth","token":…}`, traite les messages `position` et `device`, envoie un `ping` toutes les 25 s, et se **reconnecte** avec un délai croissant (1 s, 2 s… jusqu'à 30 s).
- `src/pages/caregiver/CaregiverLayout.jsx` : les cartes « Mes lunettes (N) » pour choisir la lunette, et le calcul des états (`connectionState`, `batteryStatus`, `gpsStatus`, `detectionStatus`, `distanceStatus`, `esp32Status`).
- `src/components/dashboard/GpsMap.jsx` : carte Leaflet avec tuiles OpenStreetMap, marqueur du porteur, trajet (`Polyline`), zone de sécurité (`Circle`), cercle de précision.
- `src/components/dashboard/PhoneTokenPanel.jsx` : génère ou révoque le jeton du téléphone, et l'affiche **une seule fois**, en indiquant pour quel porteur.
- `src/pages/admin/AdminDevices.jsx` : enregistrement d'une lunette (affiche code de jumelage + clé une seule fois), désactivation, suppression (il faut retaper le numéro de série).
- `src/components/dashboard/format.js`, `currentAlerts()` : alertes calculées dans le navigateur (lunettes déconnectées, batterie faible, pas de GPS, GPS ancien de plus de 5 min, hors de la zone).
- `src/pages/caregiver/Location.jsx` : export du trajet en **CSV**.

⚠️ La scène 3D « perception » de la page d'accueil (`PerceptionStage.jsx`, `perception.js` : poteau, panneau, marche…) est une **démonstration illustrative**, pas des données réelles.

### 3.8 Application mobile : `mobile-tracker/` (Flutter)

**Rôle** : remplacer le GPS de la lunette par celui du téléphone, que le porteur a toujours sur lui.

| Fichier | Rôle |
|---|---|
| `lib/src/tracker_service.dart` | Service **en arrière-plan** (`flutter_background_service`, service de premier plan Android avec notification). Écoute le GPS (`Geolocator.getPositionStream`, haute précision, mise à jour toutes les 2 s) et envoie toutes les **4 s** (`sendInterval`). |
| `lib/src/position_queue.dart` | **File d'attente persistante** : si le réseau est coupé, les positions sont gardées (5000 au maximum) et envoyées dans l'ordre au retour du réseau (30 par cycle au maximum). |
| `lib/src/position_sender.dart` | `POST {URL}/positions` avec `Authorization: Bearer <jeton>`, délai de 10 s. Classe la réponse : 2xx OK, 401/403 « Token refusé », 400/422 position abandonnée, 404/5xx nouvel essai. |
| `lib/src/permissions.dart` | Demande la localisation « toujours », la position exacte, les notifications, et l'exemption d'optimisation de batterie. |
| `lib/src/settings_store.dart` | URL et jeton, dans `shared_preferences`. |
| `lib/src/home_screen.dart` | Écran unique : URL, jeton, bouton DÉMARRER/ARRÊTER, état et dernière position. |

**Corps envoyé** : `{"latitude": 35.864401, "longitude": 10.600867, "timestamp": "2026-12-05T22:24:49.000Z"}`. Le `timestamp` est l'heure **de la mesure** : une position envoyée en retard garde sa vraie date.

⚠️ L'application n'envoie pas `accuracy_m` : le cercle de précision de la carte n'apparaît donc pas pour les positions du téléphone. Le jeton est stocké sans chiffrement (`shared_preferences`).

---

## 4. Les flux de données et l'authentification

### (a) Flux vision : image → serveur YOLO → phrase → voix

```text
ESP32 /capture ─JPEG─► Pi SourceImages.lire()
ESP32 /distance ─JSON─► Pi lire_distance() = 85.0
Pi envoyer_au_serveur() ── POST /api/detect (multipart: image, device_id, distance_cm) ──► serveur YOLO
    serveur : cv2.imdecode → YoloDetector.detecter() → GenerateurPhrases.construire()
Pi ◄── {"nb_objets":1, "objets":[{"label_fr":"chaise","position":"centre",...}],
        "phrase":"Attention, chaise à 1 mètre devant vous.", "temps_inference_ms":48.3}
Pi Annonceur.dire(phrase) → SyntheseVocale.parler() → WAV (cache) → paplay → Bluetooth → écouteur
```
Si le serveur ne répond pas : `AnalyseLocale` fait la même chose sur la Pi (mode secours).
En parallèle et sans réseau, l'ESP32 fait clignoter la LED dès que l'obstacle est à moins de 150 cm.

### (b) Flux suivi : téléphone → backend → carte du proche

```text
Téléphone (geolocator) → file d'attente → POST /positions
     Authorization: Bearer <jeton du téléphone>   {"latitude", "longitude", "timestamp"}
Backend phone_device() : décode le jeton → device_id + version → vérifie la version, is_active, owner
        record_position() : INSERT device_positions (source="phone") + contrôle de la zone
        commit → réponse 201 → tâche de fond : hub.broadcast(device_id, {"type":"position", ...})
Navigateur du proche (WebSocket ouvert) → useLivePositions → pushPosition → le marqueur bouge sur la carte
```

### (c) Flux état des lunettes : Pi → backend → dashboard

```text
Pi EnvoiBackendWeb (toutes les 5 s) → POST /devices/ingest/LUNETTE-002
     X-Device-Key: <clé matérielle>   {"objets":[...], "distance_cm":..., "batterie":null, "esp32":{...}}
Backend ingest() : bcrypt.checkpw(clé, api_key_hash) → status=connected, last_seen=maintenant,
        last_objects, last_distance_cm, esp32_state → événements éventuels → commit
        → hub.broadcast(device_id, {"type":"device", "device":{...}})
Navigateur → pushDevice → « Connectées », « Détection : personne, chaise », « Distance : 85 cm », « ESP32-CAM : En ligne »
Si plus rien n'arrive pendant 2 min → le frontend affiche « Données anciennes ».
```

### L'authentification : trois mécanismes pour trois types de clients

| Qui | Secret | Comment il est créé | Comment il est vérifié | Pourquoi ce choix |
|---|---|---|---|---|
| **Proche / admin** (humain) | **JWT de compte** (HS256, valable **60 min**) | `POST /auth/login` après vérification bcrypt du mot de passe ; contenu : `{"sub": "<id utilisateur>", "exp": …}` | `get_current_user()` : signature + expiration, puis lecture de l'utilisateur en base ; `require_admin()` pour l'admin | Standard du web, sans état côté serveur, envoyé dans l'en-tête `Authorization: Bearer` |
| **Lunette** (Raspberry Pi) | **Clé matérielle** (`api_key`, 32 octets aléatoires `secrets.token_urlsafe`) | Générée à l'enregistrement par l'admin, **affichée une seule fois** ; seul le hash bcrypt est stocké (`api_key_hash`) | `ingest()` : `verify_password(x_device_key, device.api_key_hash)` + `is_active` | Un appareil ne « se connecte » pas : il présente une clé à chaque envoi. Si la base fuit, les clés restent inconnues. |
| **Téléphone du porteur** | **Jeton du téléphone** : un JWT spécial, valable **365 jours** | `POST /devices/{id}/phone-token` par le proche ; contenu : `{"sub": "device:2", "scope": "positions:write", "ver": 1}` | `phone_device()` : signature, `scope`, puis `ver` doit être égal à `device.phone_token_version` | Portée limitée (envoyer des positions pour **une** lunette). **Révocable** : on augmente `phone_token_version`, et tous les anciens jetons deviennent invalides. |

**Les jetons ne sont pas interchangeables** : un JWT de compte ne passe pas sur `/positions` (pas de `scope`), et un jeton de téléphone ne passe pas sur les routes des comptes (`sub = "device:2"` n'est pas un identifiant d'utilisateur, donc `int()` échoue).

**Le WebSocket** : le JWT n'est pas mis dans l'URL, sinon il apparaîtrait dans les journaux du serveur. Il est envoyé dans le **premier message**, avec 10 s maximum (`AUTH_TIMEOUT_S`). Ensuite, le serveur vérifie que la lunette appartient bien à ce compte. Codes de fermeture : 4401 (authentification refusée), 4404 (lunettes introuvables pour ce compte).

---

## 5. Scénario pas à pas

**Préparation (une fois)**
1. **L'admin** se connecte, ouvre **Flotte de lunettes** et enregistre `LUNETTE-002`. Le backend crée la ligne `devices` avec `owner_id = NULL`, génère `pairing_code` (12 caractères hexadécimaux) et la clé matérielle, et ne stocke que le hash de la clé. L'écran affiche le code de jumelage et la clé une seule fois.
2. **La clé** est configurée sur la Pi : `export VISIONASSIST_DEVICE_SERIAL="LUNETTE-002"` et `VISIONASSIST_DEVICE_KEY="…"`.
3. **Le proche** crée son compte (`/register`), se connecte (il reçoit un JWT), clique **Associer des lunettes** et saisit le code de jumelage, le nom des lunettes et le nom du porteur (« Mohamed »). `POST /devices/claim` affecte la lunette à son compte. Événement : « Lunettes associées ».
4. **Le proche** ouvre **Mes lunettes → Téléphone du porteur → Générer le jeton** (`phone_token_version` passe à 1). Le jeton est saisi dans l'application Flutter du téléphone de Mohamed, avec l'URL `http://IP_DU_PC:8002`.
5. **Le proche** peut définir une **zone de sécurité** (centre + rayon).

**Démarrage**
6. Sur le PC : `docker compose up -d` (PostgreSQL), lancement du backend web (8002), du frontend (5173) et du serveur YOLO (`demarrer_serveur.ps1`, port 8000).
7. L'**ESP32-CAM** démarre : caméra initialisée, Wi-Fi connecté, mDNS `visionassist-cam.local`, serveur HTTP prêt. Elle mesure la distance en continu et fait clignoter la LED si besoin.
8. La **Pi** démarre `lancer_pi.sh http://IP_DU_PC:8000 --web-backend http://IP_DU_PC:8002`. Elle vérifie le serveur YOLO et dit « VisionAssist est prêt. » dans l'écouteur Bluetooth. Elle lance `EnvoiBackendWeb`, qui fait un premier envoi immédiat et affiche `[backend web] OK, lunette marquée connectée`.
9. Le **téléphone** : DÉMARRER. Le service d'arrière-plan envoie une position toutes les 4 s.

**Fonctionnement**
10. Une chaise apparaît devant Mohamed à 90 cm. L'ESP32 mesure 90 cm, et la LED clignote vite.
11. La Pi récupère l'image et la distance, puis les envoie au serveur YOLO. Le serveur détecte « chair » au centre, critique, et la distance est ≤ 150 cm : il renvoie « Attention, chaise à 1 mètre devant vous. ». La Pi la dit dans l'écouteur.
12. La Pi dépose `objets=["chaise"]`, `distance_cm=90`. Au plus 5 s plus tard, `POST /devices/ingest/LUNETTE-002` part, le backend met à jour la lunette et diffuse `{"type":"device"}`.
13. Le téléphone envoie sa position. Le backend l'enregistre, vérifie la zone de sécurité et diffuse `{"type":"position"}`.

**Côté proche**
14. Le proche ouvre le dashboard. Le frontend charge `/devices`, puis les positions, les événements et la zone de la lunette sélectionnée. Il ouvre le WebSocket et envoie son JWT.
15. En direct : la carte **Mohamed** passe à « **Connectées** », la vue d'ensemble affiche « Détection : chaise » et « Distance : 90 cm ». Le marqueur bouge sur la carte, et « GPS · téléphone : GPS reçu » s'affiche.
16. Si Mohamed sort de la zone : un événement `zone_exit` apparaît dans le fil d'activité, et une alerte s'affiche sur la vue d'ensemble.
17. Si la Pi s'éteint : plus aucun envoi, et au bout de 2 min la lunette passe à « Données anciennes ». Si l'ESP32 tombe : la Pi le signale, et le module « Caméra ESP32-CAM » passe à « Injoignable » (événement `camera_offline`).

---

## 6. Soutenance

### 6.1 Discours de 5 minutes

> *Environ 700 mots, soit 5 minutes à l'oral. Les crochets indiquent quoi montrer.*

**[Introduction, 30 s]**
« Bonjour. Une personne malvoyante se déplace avec une canne, qui détecte les obstacles mais ne dit pas ce qu'ils sont, ni où ils sont. Et ses proches n'ont aucun moyen de savoir si tout va bien. VisionAssist répond à ces deux besoins : une lunette intelligente qui décrit l'environnement à voix haute, et une plateforme web qui permet à un proche de suivre la personne en temps réel. »

**[Les acteurs, 30 s]**
« Le système a trois rôles. L'administrateur, le fournisseur, enregistre chaque lunette : il obtient un numéro de série, un code de jumelage et une clé secrète. Le proche crée un compte et associe la lunette avec le code de jumelage. Le porteur, lui, n'a pas de compte : il n'a rien à saisir, ses appareils s'authentifient à sa place. »

**[Architecture matérielle, 1 min]** *[montrer le schéma]*
« La lunette repose sur une ESP32-CAM : un microcontrôleur avec caméra et Wi-Fi. Elle est reliée à un capteur à ultrasons qui mesure la distance au premier obstacle. Elle expose un petit serveur HTTP, trouvable grâce au mDNS à l'adresse visionassist-cam.local. Surtout, elle déclenche elle-même une alerte locale quand un obstacle est à moins d'un mètre cinquante : ce réflexe fonctionne même sans réseau. La Raspberry Pi est le chef d'orchestre : elle récupère l'image et la distance, envoie l'image à un serveur d'intelligence artificielle, et lit la réponse dans un écouteur Bluetooth. Si le serveur ne répond pas, la Pi analyse l'image elle-même : c'est le mode secours. »

**[L'intelligence artificielle, 1 min]**
« Le serveur de vision utilise YOLO 11 nano, exporté au format ONNX et exécuté avec onnxruntime, sans PyTorch, ce qui le rend assez léger pour tourner aussi sur la Pi. L'image est redimensionnée en 320 par 320 pixels. Le modèle propose des boîtes, je filtre avec un seuil de confiance de 40 %, puis j'élimine les doublons par suppression des non-maxima. Chaque objet est placé à gauche, au centre ou à droite. Ensuite, un générateur de phrases choisit ce qu'il faut dire : les obstacles dangereux et proches d'abord, deux objets maximum, sans répéter la même information pendant six secondes. Et il fusionne caméra et capteur : "Attention, chaise à un mètre devant vous." La voix est générée hors ligne par Piper. »

**[La plateforme web, 1 min]** *[montrer le dashboard]*
« Côté plateforme, un backend FastAPI sur le port 8002, une base PostgreSQL et un frontend React. Trois flux arrivent au backend. Le téléphone du porteur, avec une application Flutter, envoie sa position GPS toutes les quatre secondes, même écran verrouillé, avec une file d'attente en cas de coupure réseau. La Pi envoie toutes les cinq secondes un battement de cœur : la dernière détection, la distance et l'état de la caméra. Et le proche consulte tout cela. Plutôt que de faire interroger le serveur sans arrêt par le navigateur, j'utilise un WebSocket : dès qu'une donnée arrive, le serveur la pousse au proche, et le marqueur bouge sur la carte. La plateforme gère aussi une zone de sécurité : si le porteur en sort, un événement est créé. »

**[Sécurité, 40 s]**
« J'ai trois mécanismes d'authentification adaptés à trois clients. Les humains ont un jeton JWT valable une heure, obtenu avec un mot de passe haché par bcrypt. La lunette présente une clé matérielle à chaque envoi ; en base, on ne garde que son hash. Le téléphone a un jeton à portée limitée : il ne peut qu'envoyer des positions pour une lunette, et il est révocable grâce à un numéro de version. Enfin, chaque route vérifie que la lunette appartient bien au compte qui la demande. »

**[Honnêteté et perspectives, 40 s]**
« Le projet est testé : 52 tests automatisés pour le backend, des tests pour la Pi et le frontend. Certaines parties restent à terminer : le moteur vibrant est prévu dans le code mais c'est une LED qui sert d'alerte aujourd'hui, la batterie affichée est celle du téléphone du porteur (celle de la lunette n'est pas encore mesurée), tout fonctionne en HTTP sur réseau local, et le serveur n'est pas encore déployé dans le cloud. Les prochaines étapes sont le passage en HTTPS, le déploiement du serveur de vision, et l'entraînement du modèle sur des obstacles urbains comme les escaliers ou les poteaux. »

**[Conclusion, 10 s]**
« VisionAssist relie l'embarqué, l'intelligence artificielle et le web pour rendre la personne plus autonome et rassurer ses proches. Je vous propose maintenant une démonstration. »

### 6.2 Vingt-cinq questions probables et leurs réponses

1. **Pourquoi l'ESP32 ne fait-il pas la détection lui-même ?**
   Il n'a que 520 Ko de RAM et un processeur à 240 MHz, alors que YOLO a besoin de plusieurs dizaines de Mo et de beaucoup de calcul. L'ESP32 capture et mesure, et la Pi ou le serveur fait l'IA.

2. **Pourquoi YOLO ?**
   C'est un détecteur « en une passe » : il trouve tous les objets en un seul calcul, donc il est rapide, ce qui est indispensable en temps réel. La version **nano** (`yolo11n`) est la plus légère.

3. **Pourquoi ONNX et onnxruntime plutôt que PyTorch ?**
   PyTorch est très lourd et mal adapté à une Pi 3. ONNX est un format standard d'échange de modèles, et onnxruntime l'exécute efficacement sur CPU. Le même fichier `.onnx` sert sur le PC, le serveur et la Pi.

4. **Pourquoi des images de 320×320 ?**
   C'est un compromis : moins de pixels, donc plus rapide (environ 4 fois moins de calculs qu'en 640), avec une précision suffisante pour des obstacles proches. Le paramètre est `IMGSZ = 320`.

5. **Qu'est-ce que la NMS ?**
   Le modèle propose souvent plusieurs boîtes pour le même objet. La suppression des non-maxima garde la boîte au meilleur score et supprime celles qui la recouvrent trop (IoU > 0,45). Elle est appliquée par classe dans `_decoder()`.

6. **Comment savez-vous si un objet est à gauche ou à droite ?**
   On regarde le centre horizontal de la boîte : premier tiers à gauche, dernier tiers à droite, sinon au centre (`_position()`).

7. **Comment savez-vous qu'un objet est proche ?**
   De deux façons. Visuellement, si la boîte occupe au moins 45 % de la hauteur de l'image. Physiquement, avec le capteur ultrason. Quand les deux concordent pour un objet critique au centre, la phrase donne la distance.

8. **Comment le capteur ultrason mesure-t-il la distance ?**
   Il envoie un son inaudible et mesure le temps du retour de l'écho. Distance = temps × vitesse du son / 2 (aller-retour), soit `durée × 0,0343 / 2` en cm.

9. **Pourquoi une médiane sur 3 mesures ?**
   Une mesure ultrason peut être aberrante (écho parasite). La médiane ignore une valeur isolée, contrairement à la moyenne.

10. **Que se passe-t-il si le Wi-Fi ou le serveur tombe ?**
    L'alerte LED de l'ESP32 continue, car elle est locale. La Pi bascule en mode secours (YOLO local) et retente le serveur toutes les 10 s. Le téléphone garde ses positions en file d'attente. Le dashboard affiche « Données anciennes » après 2 min.

11. **Pourquoi la voix ne bloque-t-elle pas la détection ?**
    Elle tourne dans un fil séparé (`Annonceur`) avec une file de taille 1. Si une nouvelle phrase arrive, l'ancienne en attente est jetée : on ne décrit pas une situation passée.

12. **Pourquoi Piper ?**
    C'est une synthèse vocale neuronale qui fonctionne **hors ligne**, avec une voix française naturelle et assez légère pour la Pi. espeak-ng sert de secours.

13. **Comment la Pi trouve-t-elle l'ESP32 ?**
    Par le mDNS : l'ESP32 annonce le nom `visionassist-cam.local` sur le réseau local. Pas besoin de connaître son adresse IP, qui peut changer.

14. **Pourquoi FastAPI ?**
    Validation automatique des données avec Pydantic, documentation `/docs` générée, WebSocket intégré, bonnes performances, et c'est du Python comme le reste du projet.

15. **Qu'est-ce qu'un JWT et pourquoi l'utiliser ?**
    C'est un jeton signé qui contient des informations (`sub` = identifiant de l'utilisateur, `exp` = expiration). Le serveur vérifie la signature avec sa clé secrète, sans stocker de session. Il est envoyé dans l'en-tête `Authorization: Bearer`.

16. **Pourquoi hacher les mots de passe avec bcrypt ?**
    Pour qu'une fuite de la base ne révèle pas les mots de passe. bcrypt est **lent volontairement** et **salé** (un sel aléatoire par mot de passe), ce qui rend les attaques par force brute et par tables précalculées très coûteuses.

17. **Comment la lunette s'authentifie-t-elle ?**
    Avec sa clé matérielle, dans l'en-tête `X-Device-Key` de chaque envoi. Le backend la compare avec bcrypt au hash stocké. La clé n'est montrée qu'une fois, à l'enregistrement.

18. **Comment fonctionne le jumelage ?**
    L'admin génère un code unique. Le proche le saisit, et `POST /devices/claim` fait un `UPDATE` conditionnel : seulement si la lunette est active et sans propriétaire. C'est atomique, donc deux personnes ne peuvent pas réclamer la même lunette.

19. **Qu'est-ce qu'un WebSocket et pourquoi pas de simples requêtes ?**
    C'est une connexion qui reste ouverte, où le **serveur peut envoyer** des données quand il veut. Avec des requêtes classiques, le navigateur devrait demander sans arrêt « du nouveau ? » (polling), ce qui est lent et coûteux. Le dashboard garde quand même une actualisation toutes les 15 s, en filet de sécurité.

20. **Comment détectez-vous la sortie de la zone de sécurité ?**
    Pour chaque position, on calcule la distance au centre de la zone avec la formule de haversine. On crée un événement `zone_exit` seulement au **franchissement** (avant dedans, maintenant dehors), pour ne pas envoyer une alerte toutes les 4 s.

21. **Que contient la base de données ?**
    6 tables : `users`, `devices`, `device_positions`, `device_events`, `device_safety_zones` et `device_contacts` (prévue, non utilisée). Les positions ont un index (`device_id`, `recorded_at`) pour charger rapidement l'historique d'une lunette.

22. **À quoi sert Alembic ?**
    À faire évoluer la structure de la base de façon versionnée et réversible. Par exemple, la migration `d5b8e1f3a7c2` a ajouté les colonnes de la dernière détection. Chaque migration a un `upgrade()` et un `downgrade()`.

23. **Comment un proche est-il empêché de voir les lunettes d'un autre ?**
    Chaque route passe par `owned_device()`, qui cherche la lunette **et** vérifie `owner_id == utilisateur courant`. Sinon : 404. Un test automatisé le vérifie pour toutes les routes (`test_other_account_cannot_access_glasses`).

24. **Pourquoi le téléphone plutôt que le GPS de la lunette ?**
    Le téléphone a un GPS précis, une batterie et une connexion mobile. Un module GPS sur la Pi 3 utilise le même port série que le Bluetooth (conflit d'UART) et capte mal en intérieur. Le code GPS de la Pi existe quand même (`--gps`).

25. **Comment avez-vous testé ?**
    52 tests pytest pour le backend (base SQLite en mémoire, jamais la vraie base), 16 tests pour la Pi (phrases, envoi au backend sans réseau réel), 5 tests Node pour le frontend, 5 tests Dart pour l'application Flutter (format JSON, file d'attente, URL), plus des tests manuels sur le matériel.

### 6.3 Questions pièges

**Choix techniques**
- *« Pourquoi deux serveurs FastAPI ? C'est plus compliqué. »*
  Ils n'ont pas les mêmes contraintes : l'IA est lourde et sans état, le backend gère des données sensibles et doit rester rapide. Les séparer permet de déplacer ou de dupliquer le serveur de vision (sur une machine avec GPU, dans le cloud) sans toucher aux comptes ni à la base.
- *« Votre YOLO reconnaît-il les escaliers et les trous ? »*
  Le modèle utilisé est entraîné sur COCO (80 classes du quotidien). Les classes « door », « stairs », « pole » sont prévues dans `labels_fr.py` et le script `etape4_entrainement.py` existe, mais **le modèle livré n'a pas été réentraîné** sur ces classes. Le capteur ultrason compense en partie : il détecte n'importe quel obstacle physique devant.
- *« Pourquoi un JWT de 365 jours pour le téléphone ? »*
  Le porteur ne peut pas se reconnecter tout seul. En contrepartie, le jeton a une portée minimale (envoyer des positions pour une lunette) et il est **révocable immédiatement** grâce à `phone_token_version`, ce qu'un JWT classique ne permet pas.

**Protocoles**
- *« Pourquoi HTTP et pas MQTT, qui est fait pour l'IoT ? »*
  MQTT est adapté à beaucoup de capteurs qui publient vers un broker. Ici, il y a peu d'appareils, et le backend a déjà une API HTTP sécurisée. Un `POST` toutes les 5 s est simple, testable et suffisant. Mosquitto est présent dans le `docker-compose.yml` en prévision, mais **il n'est pas utilisé** : c'est à dire honnêtement.
- *« Pourquoi le capteur ne transmet-il pas directement au backend ? »*
  L'ESP32 n'a pas de clé matérielle et n'exécute que du code simple. La Pi centralise et authentifie l'envoi. Ça évite aussi de mettre un secret dans le firmware de l'ESP32.
- *« Pourquoi le jeton du WebSocket n'est-il pas dans l'URL ? »*
  Les URL apparaissent dans les journaux des serveurs et proxys. Le jeton est envoyé dans le premier message, avec un délai de 10 s.

**Base de données**
- *« Vous utilisez PostGIS ? »*
  L'image Docker est `postgis/postgis` et GeoAlchemy2 est installé, mais **aucune colonne n'est géographique** : latitude et longitude sont des `Float`, et les distances sont calculées en Python (`distance_m`) et en JavaScript (haversine). Avec beaucoup de données, il faudrait passer à des colonnes `geography` et à `ST_DWithin`, avec un index spatial.
- *« Les positions vont grossir indéfiniment ? »*
  Oui : une position toutes les 4 s, c'est environ 21 600 lignes par jour et par porteur. Il n'y a pas de purge aujourd'hui. Les solutions : supprimer les positions de plus de N jours, partitionner la table par date (ou utiliser TimescaleDB), ne garder qu'un point par minute pour l'historique.
- *« Que se passe-t-il si deux requêtes modifient la même lunette en même temps ? »*
  Le jumelage est protégé par un `UPDATE` conditionnel atomique. L'ingestion fait un `SELECT … FOR UPDATE`, qui verrouille la ligne de la lunette pendant la mise à jour.

**Sécurité**
- *« Tout passe en HTTP en clair ? »*
  Oui, sur le réseau local en développement : les jetons pourraient être interceptés sur le même Wi-Fi. En production, il faut du **HTTPS** (TLS), par exemple derrière un reverse proxy Nginx ou Caddy avec un certificat Let's Encrypt, et retirer `usesCleartextTraffic` de l'application Android.
- *« Le JWT est dans le localStorage : c'est vulnérable au XSS. »*
  C'est vrai : un script injecté pourrait le lire. React échappe le contenu affiché par défaut, ce qui limite le risque, et le jeton n'est valable que 60 min. Une version plus sûre utiliserait un cookie `HttpOnly`, `Secure`, `SameSite`.
- *« Quelqu'un peut-il deviner un code de jumelage ? »*
  Il fait 12 caractères hexadécimaux, soit 2⁴⁸ possibilités, et il ne sert qu'une fois. En revanche, il n'y a **pas de limite de tentatives** sur `/devices/claim` ni sur `/auth/login` : il faudrait ajouter du rate limiting.
- *« Le serveur YOLO est-il protégé ? »*
  Il peut exiger une clé (`CLE_API`), mais elle est désactivée par défaut (`None`). Sur un réseau local c'est acceptable ; dans le cloud, il faudrait l'activer et passer en HTTPS.

**Passage à l'échelle**
- *« Et avec 10 000 lunettes ? »*
  Le `LiveHub` est en mémoire : il ne fonctionne qu'avec **un seul processus** uvicorn. Avec plusieurs instances, il faudrait un bus partagé (Redis Pub/Sub, ou PostgreSQL `LISTEN/NOTIFY`). Le serveur YOLO se duplique facilement derrière un répartiteur de charge, idéalement avec un GPU. Il faudrait aussi purger ou partitionner les positions, et des index spatiaux.
- *« bcrypt à chaque envoi de la lunette, ce n'est pas coûteux ? »*
  Environ 0,1 à 0,3 s de CPU par vérification, toutes les 5 s par lunette : correct pour quelques dizaines de lunettes, trop pour des milliers. On pourrait alors utiliser un HMAC (hachage rapide d'une clé longue et aléatoire, qui n'a pas besoin d'être lent) ou un jeton de session court.

**Limites**
- *« Quelle est la latence entre l'obstacle et la voix ? »*
  Elle dépend du réseau : capture et envoi de l'image, inférence (quelques dizaines de ms sur PC), puis synthèse. Le serveur renvoie `temps_inference_ms` et `temps_serveur_ms`, et la Pi affiche le temps d'aller-retour à chaque analyse. C'est pour cela que l'alerte ultrason est locale et instantanée.
- *« Le porteur peut-il être perdu si la batterie du téléphone est vide ? »*
  Oui. La dernière position reste affichée, avec l'alerte « GPS ancien » après 5 min. Mais le proche est prévenu avant : le téléphone envoie son niveau de batterie avec chaque position, et une alerte « batterie faible » apparaît sous 20 %.

### 6.4 Démonstrations à faire devant le professeur

Préparation : PC allumé avec Docker Desktop, backend (8002), frontend (5173), serveur YOLO (8000). Pi, ESP32 et téléphone sur le **même Wi-Fi** que le PC. Écouteurs Bluetooth connectés.

| # | Démonstration | Ce qu'on montre | Comment |
|---|---|---|---|
| 1 | **Documentation de l'API** | Toutes les routes, leurs entrées et leurs protections | Ouvrir `http://localhost:8002/docs` puis `http://localhost:8000/docs` |
| 2 | **Page de test de l'ESP32** | La caméra et le capteur fonctionnent | Ouvrir `http://visionassist-cam.local/` et approcher la main : la distance change et la LED clignote plus vite |
| 3 | **Détection sur une image** | L'IA et la phrase | Sur `localhost:8000/docs`, `POST /api/detect` avec `images_test/bus.jpg` : montrer `objets`, `phrase`, `temps_inference_ms` |
| 4 | **La lunette complète** | Vision, voix et Bluetooth | Lancer `lancer_pi.sh`, poser une chaise devant la caméra : la phrase sort dans l'écouteur |
| 5 | **Mode secours** | Robustesse | Arrêter le serveur YOLO : la Pi dit « Connexion perdue » et continue en local. Le relancer : « Connexion rétablie. » |
| 6 | **Statut en direct** | WebSocket | Dashboard ouvert : lancer la Pi, la carte passe à « Connectées » en quelques secondes, puis la détection et la distance changent |
| 7 | **Suivi GPS** | Téléphone, backend, carte | DÉMARRER dans l'application : le marqueur bouge, « Afficher le trajet » montre l'historique, export CSV |
| 8 | **Zone de sécurité** | Logique métier | Définir une petite zone et marcher pour en sortir : un événement `zone_exit` apparaît dans le fil d'activité |
| 9 | **Révocation du jeton** | Sécurité | Révoquer le jeton : l'application affiche « Token refusé » immédiatement |
| 10 | **Mode hors ligne du téléphone** | File d'attente | Mode avion 1 min : « En attente d'envoi » augmente. Le désactiver : la file se vide et le trajet est complet |
| 11 | **Isolation des comptes** | Sécurité | Avec un deuxième compte proche, la lunette n'apparaît pas, et `GET /devices/{id}` renvoie 404 |
| 12 | **Espace admin** | Cycle de vie d'une lunette | Enregistrer une lunette (code + clé affichés une fois), la désactiver : la Pi reçoit « clé refusée » |
| 13 | **Tests automatisés** | Qualité | `cd web\backend` puis `.\venv\Scripts\python.exe -m pytest -q` : 52 tests réussis |

Garde un **plan B** : si le Wi-Fi de la salle pose problème, fais un partage de connexion depuis le téléphone (en 2,4 GHz pour l'ESP32), ou utilise `client_pi.py --source images_test/` sur le PC sans matériel.

---

## 7. Implémenté, simulé ou non terminé

| Fonctionnalité | État | Détail vérifié dans le code |
|---|---|---|
| Caméra ESP32-CAM + serveur HTTP + mDNS | ✅ Implémenté | `.ino` : `/capture`, `/distance`, `/etat`, `/` |
| Capteur ultrason + médiane + alerte LED | ✅ Implémenté | `mettreAJourDistance()`, `mettreAJourAlerte()` |
| **Moteur vibrant** | ⚠️ Code prêt, **désactivé** | `UTILISER_MOTEUR 0` : c'est la LED (IO33) qui sert d'alerte |
| Wi-Fi ESP32 | ⚠️ Un seul réseau, à configurer | `WIFI_SSID = "NOM_DU_WIFI"` (une version multi-réseaux existait dans un ancien dossier) |
| Détection YOLO (ONNX, onnxruntime) | ✅ Implémenté | `vision/detector.py`, modèles `yolo11n_320.onnx` et `yolo26n_320.onnx` |
| Classes d'obstacles personnalisées (escalier, poteau, trou…) | ⚠️ **Prévues, non entraînées** | Traductions dans `labels_fr.py`, script `etape4_entrainement.py`, mais le modèle livré est le modèle COCO |
| Génération des phrases + fusion caméra/capteur | ✅ Implémenté et testé | `voice/phrases.py`, 6 tests |
| Synthèse vocale (Piper / espeak / pyttsx3) + cache | ✅ Implémenté | `voice/tts.py` |
| Écouteur Bluetooth | ✅ Fonctionne (configuration système) | Appairage avec `bluetoothctl`, sortie avec `pactl` : pas de code spécifique |
| État du Bluetooth sur le dashboard | ❌ **Non remonté** | Le module « Bluetooth / audio » affiche « État non transmis » |
| Mode secours (YOLO sur la Pi) | ✅ Implémenté | `AnalyseLocale` dans `client_pi.py` |
| **Module GPS de la lunette (NEO-6M)** | ⚠️ Code présent, **dépendant du matériel** | `iot/gps.py` + `--gps`. Sur Pi 3, conflit d'UART avec le Bluetooth (`dtoverlay=miniuart-bt` nécessaire). En pratique, c'est le téléphone qui fournit la position. |
| Battement de cœur Pi → backend (détection, distance, ESP32) | ✅ Implémenté et testé | `iot/backend_web.py`, 10 tests |
| **Niveau de batterie** | ⚠️ **Celle du téléphone** | L'application Flutter lit la batterie du téléphone (`battery_plus`, au plus une fois par minute) et l'envoie avec chaque position (`battery_level`). Le site l'affiche dans « Batterie », avec l'alerte ≤ 20 %. La batterie de la lunette elle-même n'est pas mesurée : la Pi envoie toujours `"batterie": null`. |
| Serveur YOLO en Docker | ✅ Implémenté | `serveur/Dockerfile`, `demarrer_serveur.ps1` |
| **Déploiement cloud** | ❌ **Non fait** | Tout tourne sur le PC du réseau local. Le Dockerfile rend le déploiement possible. |
| Clé API du serveur YOLO | ⚠️ Prévue, désactivée | `CLE_API = None` |
| Enregistrement des détections par le serveur YOLO | ❌ Non fait (inutile aujourd'hui) | Commentaire « À FAIRE » : c'est la Pi qui transmet le résumé au backend |
| `POST /api/detect-raw` (envoi direct par l'ESP32) | ⚠️ Route prête, non utilisée | L'ESP32 n'envoie rien : c'est la Pi qui récupère les images |
| Comptes, JWT, rôles, admin | ✅ Implémenté et testé | `auth.py`, `deps.py`, `admin.py` |
| Jumelage, profil, zone de sécurité, événements | ✅ Implémenté et testé | `devices.py`, `services/tracking.py` |
| Positions du téléphone + jeton révocable | ✅ Implémenté et testé | `positions.py`, `security.py` |
| Temps réel WebSocket | ✅ Implémenté et testé | `live.py`, `useLivePositions.js` |
| **HTTPS** | ❌ **Non fait** | HTTP en clair sur le réseau local ; `usesCleartextTraffic="true"` sur Android |
| **MQTT (Mosquitto)** | ❌ **Configuré mais pas branché** | Conteneur dans `docker-compose.yml`, `MQTT_HOST` dans la configuration, `paho-mqtt` installé, mais aucun code ne publie ni ne s'abonne |
| **PostGIS** | ❌ **Non utilisé** | Image `postgis/postgis` et `geoalchemy2` installés, mais coordonnées en `Float` et distances calculées en Python et en JavaScript |
| Plusieurs proches par lunette | ❌ Non fait | Table `device_contacts` créée, aucune route ne l'utilise |
| Notifications push / SMS / email | ❌ Non fait | Les alertes ne sont visibles que dans le dashboard |
| Réinitialisation du mot de passe | ❌ Non fait | La page de connexion indique de contacter l'équipe |
| Limitation du nombre de tentatives (rate limiting) | ❌ Non fait | Ni sur `/auth/login` ni sur `/devices/claim` |
| Expiration du code de jumelage | ❌ Non fait | Le code reste valable tant qu'il n'a pas servi |
| Purge de l'historique des positions | ❌ Non fait | La table grossit sans limite |
| Précision GPS (`accuracy_m`) | ⚠️ Prévue, non envoyée | Ni le téléphone ni la Pi ne l'envoient : le cercle de précision ne s'affiche pas |
| Scène 3D « perception » de la page d'accueil | ⚠️ **Démonstration illustrative** | `PerceptionStage.jsx` : objets fictifs, pas des données réelles |
| Application mobile Android | ✅ Implémentée et utilisée | `mobile-tracker/` |
| Application mobile iOS | ⚠️ Prévue, configuration manuelle | Étapes Xcode et Info.plist décrites dans le README, non vérifiées ici |

**Comment le présenter** : « Le cœur du système fonctionne de bout en bout : vision, voix, suivi et dashboard en temps réel. J'ai préparé certaines briques pour la suite (moteur, MQTT, PostGIS, plusieurs proches), sans les activer, et je sais exactement ce qu'il reste à faire. » Un jury apprécie bien plus cette lucidité qu'une fonctionnalité annoncée qui ne marche pas.

---

## 8. Notions techniques à maîtriser

Chaque notion est présentée avec une intuition, puis un exemple tiré du projet.

**1. Client / serveur et API REST**
- *Intuition* : le client pose une question, le serveur répond. Une API REST organise ces questions autour de « ressources » (des URL) et de verbes HTTP : GET pour lire, POST pour créer, PATCH pour modifier, DELETE pour supprimer.
- *Chez nous* : `GET /devices` liste mes lunettes, `PUT /devices/2/safety-zone` enregistre la zone, `DELETE /admin/devices/2` supprime une lunette.

**2. Codes de statut HTTP**
- *Intuition* : le serveur répond avec un chiffre qui résume le résultat. 2xx : succès. 4xx : erreur du client. 5xx : erreur du serveur.
- *Chez nous* : 201 position créée, 204 envoi de la lunette accepté (sans contenu), 401 clé ou jeton invalide, 403 pas admin, 404 lunette qui n'est pas à vous, 409 code de jumelage déjà utilisé, 422 donnée invalide (latitude 91), 503 base de données indisponible.

**3. JSON**
- *Intuition* : un format texte pour échanger des données structurées, lisible par l'humain et par toutes les langues de programmation.
- *Chez nous* : `{"distance_cm":85.3,"valide":true,"alerte":"proche"}` renvoyé par l'ESP32.

**4. multipart/form-data**
- *Intuition* : la façon d'envoyer un fichier et des champs dans une même requête, comme un formulaire web avec une pièce jointe.
- *Chez nous* : la Pi envoie la photo JPEG + `device_id` + `distance_cm` au serveur YOLO.

**5. WebSocket**
- *Intuition* : une ligne téléphonique qui reste ouverte. Avec HTTP, il faut rappeler à chaque fois ; avec un WebSocket, le serveur peut parler en premier.
- *Chez nous* : `ws://…:8002/ws/devices/2`. Dès qu'une position arrive, `hub.broadcast()` l'envoie au navigateur, et le marqueur bouge sans recharger la page.

**6. Polling vs push**
- *Intuition* : le polling, c'est demander « du nouveau ? » toutes les X secondes. Le push, c'est être prévenu quand il y a du nouveau.
- *Chez nous* : les deux sont combinés. Le push par WebSocket donne le temps réel, et un polling toutes les 15 s (`useDevices`) sert de filet de sécurité si le WebSocket tombe.

**7. Battement de cœur (heartbeat)**
- *Intuition* : un signe de vie régulier. Si on ne l'entend plus, on considère l'appareil hors ligne.
- *Chez nous* : la Pi envoie toutes les 5 s. Sans envoi pendant 2 min, le dashboard affiche « Données anciennes ».

**8. mDNS**
- *Intuition* : un annuaire local sans serveur. L'appareil crie son nom sur le réseau, et les autres l'entendent.
- *Chez nous* : `visionassist-cam.local` au lieu de `192.168.1.50`, qui peut changer.

**9. Liaison série (UART) et NMEA**
- *Intuition* : deux fils (émission, réception) qui transportent des caractères un par un à une vitesse convenue (9600 bauds). Le GPS y écrit des lignes de texte au format NMEA.
- *Chez nous* : `$GPGGA,101530.00,3650.1234,N,01010.5678,E,1,07,…`, analysé par `pynmea2` dans `iot/gps.py`. Le chiffre après `E` (1) indique qu'une position est disponible (« fix »).

**10. Bluetooth A2DP**
- *Intuition* : le profil Bluetooth qui transporte de l'audio de bonne qualité vers un casque.
- *Chez nous* : la sortie `bluez_output.14_6C_27_79_06_43.1` (Redmi Buds), choisie comme sortie par défaut avec `pactl`. `paplay` y envoie la voix.

**11. Réseau de neurones de détection (YOLO)**
- *Intuition* : un modèle qui a appris, sur des milliers d'images annotées, à encadrer des objets et à les nommer, en un seul passage sur l'image.
- *Chez nous* : `yolo11n_320.onnx`, entraîné sur COCO (80 classes). Il renvoie des boîtes avec une classe et un score.

**12. Inférence, seuil de confiance, IoU, NMS**
- *Intuition* : l'inférence, c'est utiliser le modèle déjà entraîné. Le seuil élimine les détections peu sûres. L'IoU mesure le recouvrement de deux boîtes (intersection ÷ union). La NMS garde la meilleure boîte parmi celles qui se recouvrent.
- *Chez nous* : `SEUIL_CONFIANCE = 0.40`, `SEUIL_IOU = 0.45`, `cv2.dnn.NMSBoxes` dans `_decoder()`.

**13. Letterbox (redimensionnement avec bandes)**
- *Intuition* : faire entrer une image rectangulaire dans un carré sans la déformer, en ajoutant des bandes grises.
- *Chez nous* : une image 640×480 devient 320×240 + 2 bandes de 40 px. Ensuite, on retire le décalage pour remettre les boîtes à l'échelle de l'image d'origine.

**14. ONNX**
- *Intuition* : un format universel de modèle d'IA, comme le PDF pour les documents. On entraîne avec un outil, on exécute avec un autre.
- *Chez nous* : entraîné ou exporté avec Ultralytics (`etape2_export_onnx.py`), exécuté avec onnxruntime sans PyTorch.

**15. Synthèse vocale (TTS) et cache**
- *Intuition* : transformer un texte en son. Le cache évite de recalculer ce qui a déjà été dit.
- *Chez nous* : Piper génère un WAV nommé par le hachage MD5 de la phrase. « Attention, chaise proche devant vous. » n'est calculée qu'une fois.

**16. Fils d'exécution (threads) et file d'attente**
- *Intuition* : plusieurs tâches en parallèle dans le même programme. Une file permet de leur passer du travail sans attendre.
- *Chez nous* : 3 fils sur la Pi, ce qui fait qu'aucune tâche n'en bloque une autre. Le fil principal fait la vision, `Annonceur` la voix (file de taille 1), et `EnvoiBackendWeb` les envois (verrou `threading.Lock`). Il y a aussi `LecteurGPS` avec `--gps`.

**17. Hachage et sel (bcrypt)**
- *Intuition* : un hachage est une empreinte à sens unique. On peut vérifier un mot de passe, mais pas le retrouver à partir de l'empreinte. Le sel rend deux empreintes du même mot de passe différentes.
- *Chez nous* : `hash_password()` et `verify_password()` dans `security.py`, pour les mots de passe **et** les clés matérielles (`api_key_hash`).

**18. JWT (JSON Web Token)**
- *Intuition* : un badge signé. Il contient qui vous êtes et jusqu'à quand. Le serveur reconnaît sa signature sans consulter un registre.
- *Chez nous* : JWT de compte `{"sub":"1","exp":…}` (60 min), et jeton du téléphone `{"sub":"device:2","scope":"positions:write","ver":1}` (365 jours).

**19. Authentification vs autorisation**
- *Intuition* : l'authentification, c'est « qui êtes-vous ? ». L'autorisation, c'est « avez-vous le droit ? ».
- *Chez nous* : `get_current_user()` authentifie (401 sinon). `require_admin()` et `owned_device()` autorisent (403 ou 404 sinon).

**20. Révocation par version**
- *Intuition* : changer la serrure plutôt que courir après chaque clé distribuée.
- *Chez nous* : `phone_token_version` augmente à chaque génération ou révocation. Un jeton dont le `ver` ne correspond plus est refusé.

**21. CORS**
- *Intuition* : par sécurité, un navigateur interdit à une page d'un site d'appeler l'API d'un autre site, sauf si cette API l'autorise explicitement.
- *Chez nous* : le frontend (port 5173) et l'API (port 8002) sont deux origines différentes. `allow_origins=["http://localhost:5173", …]` dans `main.py` autorise le frontend.

**22. ORM et migrations**
- *Intuition* : l'ORM traduit des objets Python en lignes SQL. Les migrations sont l'historique versionné des changements de structure de la base.
- *Chez nous* : `class Device(Base)` devient la table `devices`. `alembic upgrade head` applique les 5 migrations.

**23. Clé primaire, clé étrangère, index, contrainte d'unicité**
- *Intuition* : un identifiant unique par ligne, un lien vers une autre table, un sommaire pour chercher vite, une interdiction de doublon.
- *Chez nous* : `devices.id` est la clé primaire, `device_positions.device_id` la clé étrangère vers `devices.id`, l'index `ix_positions_device_recorded` sert le sommaire, et `serial_number` est unique.

**24. Transaction et opération atomique**
- *Intuition* : tout ou rien. Et quand deux personnes agissent en même temps, une seule gagne.
- *Chez nous* : `db.commit()` valide tout ensemble. `claim_device()` fait un `UPDATE … WHERE owner_id IS NULL … RETURNING id`. `ingest()` fait `SELECT … FOR UPDATE`.

**25. Validation des entrées (Pydantic)**
- *Intuition* : ne jamais faire confiance à ce qui arrive de l'extérieur.
- *Chez nous* : `DeviceTelemetry` refuse `distance_cm = 5000`, une liste de plus de 30 objets, ou un champ inconnu (`extra="forbid"`). Résultat : 422 avant même d'exécuter le code.

**26. Formule de haversine**
- *Intuition* : la distance entre deux points GPS « à vol d'oiseau » sur une sphère (la Terre), pas sur un plan.
- *Chez nous* : `distance_m()` dans `services/tracking.py` (rayon 6 371 000 m), pour savoir si le porteur est sorti de la zone.

**27. Détection de franchissement (front)**
- *Intuition* : réagir au changement d'état, pas à l'état lui-même, pour ne pas répéter une alerte.
- *Chez nous* : `zone_exit` seulement si la position précédente était dans la zone ; `camera_offline` seulement au passage de « en ligne » à « hors ligne » ; `low_battery` seulement au passage sous 20 %.

**28. File d'attente hors ligne (store-and-forward)**
- *Intuition* : garder les lettres quand la poste est fermée, et tout envoyer dans l'ordre à la réouverture.
- *Chez nous* : `position_queue.dart` garde jusqu'à 5000 positions, chacune avec son vrai `timestamp`.

**29. Service en arrière-plan (Android)**
- *Intuition* : Android tue les applications inactives pour économiser la batterie. Un « service de premier plan » avec une notification visible a le droit de continuer.
- *Chez nous* : `flutter_background_service` + `foregroundServiceType="location"` : l'envoi continue écran verrouillé.

**30. Docker et docker compose**
- *Intuition* : une boîte qui contient un programme et tout ce dont il a besoin, et qui tourne de la même façon partout.
- *Chez nous* : `docker compose up -d` lance PostgreSQL (et Mosquitto). Le serveur YOLO a son `Dockerfile`.

**31. Variables d'environnement et secrets**
- *Intuition* : ne jamais écrire un mot de passe dans le code. On le donne au programme au moment de le lancer.
- *Chez nous* : `.env` du backend (`DATABASE_URL`, `SECRET_KEY`), ignoré par Git ; `VISIONASSIST_DEVICE_KEY` sur la Pi ; `VITE_API_URL` pour le frontend.

**32. Pont diviseur de tension**
- *Intuition* : deux résistances en série qui « partagent » une tension, pour l'abaisser.
- *Chez nous* : Echo (5 V) → 1 kΩ → IO13 → 2 kΩ → GND, soit 5 × 2/3 ≈ 3,3 V, ce que l'ESP32 peut recevoir sans être endommagé.

**33. PWM (modulation de largeur d'impulsion)**
- *Intuition* : allumer et éteindre très vite. La proportion de temps allumé règle l'intensité.
- *Chez nous* : prévu pour le moteur vibrant (`ledcWrite`, 5 kHz, 8 bits, intensité de 120 à 255 selon la distance) ; désactivé aujourd'hui.

**34. Tests automatisés et isolation**
- *Intuition* : du code qui vérifie le code, à relancer après chaque modification. Les tests ne doivent jamais toucher aux vraies données.
- *Chez nous* : `conftest.py` force `DATABASE_URL = "sqlite://"` (base en mémoire). `SessionFactice` simule le réseau dans les tests de la Pi.

---

## 9. Annexes

### 9.1 Commandes de lancement

```powershell
# Base de données (PC, Docker Desktop ouvert)
cd VisionAssistProject\web
docker compose up -d

# Backend web (port 8002)
cd VisionAssistProject\web\backend
.\venv\Scripts\python.exe -m alembic upgrade head
.\venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8002 --reload

# Frontend (port 5173)
cd VisionAssistProject\web\frontend
npm.cmd run dev

# Serveur YOLO (port 8000, Docker)
cd VisionAssistProject\lunette-serveur
.\demarrer_serveur.ps1
```

```bash
# Raspberry Pi
export VISIONASSIST_DEVICE_SERIAL="LUNETTE-002"
export VISIONASSIST_DEVICE_KEY="<clé matérielle>"
bash lancer_pi.sh http://IP_DU_PC:8000 --web-backend http://IP_DU_PC:8002
```

### 9.2 Où trouver quoi

| Question | Fichier |
|---|---|
| Comment l'ESP32 mesure et alerte | `lunette-serveur/esp32/visionassist_cam/visionassist_cam.ino` |
| La boucle principale de la lunette | `lunette-serveur/client_pi.py`, fonction `main()` |
| Le battement de cœur vers le backend | `lunette-serveur/iot/backend_web.py` |
| La détection YOLO | `lunette-serveur/vision/detector.py` |
| Les phrases et la voix | `lunette-serveur/voice/phrases.py`, `voice/tts.py` |
| Tous les réglages de la lunette | `lunette-serveur/config.py` |
| Les routes de l'API web | `web/backend/app/routers/` |
| Les tables | `web/backend/app/models/` |
| Les jetons et le hachage | `web/backend/app/core/security.py` |
| Le temps réel | `web/backend/app/routers/live.py`, `app/services/live.py`, `web/frontend/src/hooks/useLivePositions.js` |
| La carte | `web/frontend/src/components/dashboard/GpsMap.jsx` |
| Les états affichés (Connectées, Données anciennes…) | `web/frontend/src/components/dashboard/format.js`, `src/pages/caregiver/shared.jsx` |
| L'envoi GPS du téléphone | `mobile-tracker/lib/src/tracker_service.dart`, `position_sender.dart` |

### 9.3 Glossaire express

| Terme | Définition courte |
|---|---|
| **API** | Ensemble des « portes d'entrée » qu'un programme offre aux autres |
| **Endpoint / route** | Une porte précise : une URL + un verbe HTTP |
| **ASGI / uvicorn** | Le serveur qui exécute l'application FastAPI et gère HTTP et WebSocket |
| **COCO** | Jeu de données d'images annotées en 80 classes, utilisé pour entraîner YOLO |
| **Fix GPS** | Le moment où le GPS a assez de satellites pour donner une position |
| **RSSI** | Puissance du signal Wi-Fi reçu, en dBm (−50 : excellent, −80 : faible) |
| **PSRAM** | Mémoire supplémentaire de l'ESP32-CAM, qui permet des images plus grandes |
| **Proxy inverse** | Serveur placé devant l'API, qui gère par exemple le HTTPS (Nginx, Caddy) |
| **Rate limiting** | Limiter le nombre de requêtes par minute pour bloquer les attaques par essais répétés |
