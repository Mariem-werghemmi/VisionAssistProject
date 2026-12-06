# Tableau de bord du proche

Le tableau de bord remplace la page de compte minimale à `/app`. La page d’accueil, l’inscription, le JWT et les routes protégées existantes sont conservés. Aucun mode démonstration n’est activé et aucune lunette n’est créée automatiquement.

## Démarrer sous Windows

Depuis la racine `visionassist`, avec Docker Desktop ouvert :

```powershell
docker compose up -d
cd backend
.\venv\Scripts\python.exe -m pip install -r requirements.txt
.\venv\Scripts\python.exe -m alembic upgrade head
.\venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Le fichier `backend/.env` existant doit définir `DATABASE_URL` (PostgreSQL du compose sur le port 5433) et `SECRET_KEY`.

Dans un second terminal, depuis `visionassist` :

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

Ouvrir `http://localhost:5173`, puis se connecter. `npm.cmd` et l’exécutable Python du venv fonctionnent sans activer de script PowerShell. La configuration CORS existante autorise le frontend à cette adresse.

Si le bouton d’inscription reste sur « Création… », vérifier en priorité `docker compose ps` : le backend peut répondre à `/health` alors que PostgreSQL est arrêté. Démarrer la base avec `docker compose up -d db`. Les appels frontend sont désormais limités à 15 secondes, la connexion initiale à PostgreSQL est bornée, et une indisponibilité de la base renvoie une erreur explicite `503`. Si le compte est créé mais que la connexion automatique échoue, le formulaire permet de réessayer la connexion sans soumettre une deuxième inscription.

La nouvelle migration `9ab124c56def` ajoute les tables `device_positions`, `device_events` et `device_safety_zones`. Elle ne crée pas de données de suivi.

## Préparer de vraies lunettes

Le modèle de stock existant est réutilisé. Pour enregistrer un dispositif physique qui n’est pas encore dans la base, depuis `backend` :

```powershell
.\venv\Scripts\python.exe -m scripts.create_device
```

Ce script d’administration local demande le numéro de série et une clé matérielle, ou en génère une. La clé est hachée avec le mécanisme bcrypt du projet. Conserver la clé dans le matériel et remettre uniquement le code de jumelage au proche. Ces identifiants sont affichés par le script pour leur configuration initiale et ne sont pas renvoyés par l’API du proche.

L’utilisateur associe les lunettes dans « Mes lunettes », avec le code, le nom de la personne et un nom de dispositif. Le code correspond exactement à celui enregistré ; un dispositif désactivé ou déjà associé est refusé. L’association atomique ne modifie ni la batterie, ni le statut de connexion, ni la dernière transmission.

## Raccorder le matériel

Le dépôt ne contient actuellement aucun firmware de transmission ni consommateur MQTT. Cette évolution ajoute une entrée HTTP pour que le matériel, ou une passerelle future, envoie ses mesures réelles :

```http
POST /devices/ingest/{serial_number}
X-Device-Key: <clé configurée dans les lunettes>
Content-Type: application/json
```

Corps attendu :

```json
{
  "status": "connected",
  "battery_level": 82,
  "latitude": 36.8065,
  "longitude": 10.1815,
  "accuracy_m": 8
}
```

**Cet exemple décrit le format de l’API ; il ne doit pas être envoyé comme une mesure réelle.** Remplacer les valeurs par les mesures du matériel. `status` accepte `connected`, `offline` et `error`, avec `connected` par défaut. La batterie est facultative ; son absence conserve le dernier niveau reçu. Les coordonnées sont facultatives mais doivent être fournies ensemble ; un heartbeat sans GPS ne déplace pas le marqueur. La précision est facultative et exige des coordonnées. Les dates correspondent à la réception UTC par le serveur ; l’envoi de positions historiques différées n’est pas pris en charge. Utiliser HTTPS pour un accès au serveur hors de la machine locale.

Une réponse `204` confirme l’enregistrement, `401` refuse une clé erronée ou un dispositif désactivé, et `422` signale des mesures invalides. Les positions transmises alimentent réellement la carte et l’historique. L’absence de matériel raccordé laisse les états d’attente visibles.

## Vues et comportements

| Route protégée | Fonctionnalités |
| --- | --- |
| `/app` | Vue d’ensemble, connexion, dernier niveau de batterie, carte, activité, zone de sécurité |
| `/app/location` | Marqueur humain, recentrage, précision GPS, trajet reçu, historique 24 h / 3 j / 7 j, export CSV |
| `/app/devices` | Un formulaire de jumelage, informations du dispositif, profil du porteur et zone de sécurité |
| `/app/alerts` | Points à vérifier et journal filtrable des événements |
| `/app/settings` | Paramètres du compte : nom, email et déconnexion |
| `/app/help` | Aide, dépannage et indications pour contacter le fournisseur réel |

- Plusieurs dispositifs peuvent être associés. Le sélecteur détermine le proche suivi ; leurs données restent séparées.
- L’association est proposée une seule fois dans la bannière de la vue d’ensemble, et une seule fois dans « Mes lunettes ». Le sélecteur global, la carte du dispositif et les autres pages ne dupliquent plus cette action.
- « Paramètres du compte » remplace « Mon proche ». L’ancienne adresse `/app/profile` redirige vers `/app/settings`. Le profil du porteur et la zone se gèrent désormais dans « Mes lunettes ».
- Les paramètres personnels sont enregistrés avec `PATCH /auth/me`. Un changement d’email exige le mot de passe actuel et une adresse non utilisée ; le nom peut être modifié seul. Le rôle du compte ne peut pas être changé par ce formulaire.
- Les lectures sont authentifiées par le JWT existant et limitées au propriétaire, y compris pour les positions, événements et zones. Les clés matérielles ne sont jamais fournies au navigateur.
- Actualisation par polling toutes les 15 secondes, sans requêtes de polling superposées. Une expiration du JWT ramène à la connexion. Un échec réseau conserve les dernières informations avec un avertissement et un état non vérifié.
- Connexion récente : dernière transmission datant de moins de 2 minutes. Au-delà, les données sont signalées comme anciennes. Ce seuil n’est pas une preuve de présence physique ou de connectivité continue.
- Position ancienne : plus de 5 minutes. Une dernière position connue est conservée sur la carte même si elle est antérieure à la période de l’historique.
- Si aucune position n’a jamais été reçue, le GPS reste en attente ; après 5 minutes suivant l’association, cette absence devient un point à vérifier.
- Historique : jusqu’à 500 positions récentes dans la période choisie ; l’API autorise jusqu’à 2000 via `limit`. L’export concerne uniquement les points de la période actuellement chargés.
- Batterie faible : dernier niveau reçu inférieur ou égal à 20 %. Les niveaux inconnus sont affichés avec un tiret.
- Les transmissions alimentent un journal persistant : association, connexion ou reprise de transmission, erreurs signalées, batterie faible et sorties de zone. Les alertes de batterie basse ne sont pas répétées à chaque heartbeat. L’écran affiche les 100 événements récents.
- La zone de sécurité utilise une distance géographique entre les coordonnées et un centre configuré (rayon de 100 à 50 000 m). Une sortie est enregistrée lors du passage d’une position reçue dans la zone à une position hors zone ; une première position hors zone génère aussi un événement. Le tableau de bord indique également si la dernière position reçue est hors zone.
- Les avertissements de données anciennes sont calculés dans l’interface et ne sont pas ajoutés périodiquement au journal. Les notifications restent dans l’application ; aucun envoi push, SMS ou email n’est implémenté.
- Le fond de carte utilise OpenStreetMap et nécessite Internet. Sans position, sa vue générale de la Tunisie est explicitement identifiée et ne représente pas la localisation du porteur. L’application ne demande pas la position du navigateur.
- L’adresse approximative, les lieux fréquents et les canaux de contact externes restent des évolutions possibles. Aucune adresse ni aucun contact fictif n’est affiché.

## Vérifier les changements

Depuis `backend` :

```powershell
.\venv\Scripts\python.exe -m pytest -q
```

Les tests utilisent des bases SQLite isolées et des dispositifs de test. Ils vérifient les permissions, le jumelage, l’ingestion, les alertes, les zones et l’application/retrait de la migration sans toucher à la base de développement. Ils ne remplacent pas une validation sur PostgreSQL et sur du matériel réel.

Depuis `frontend` :

```powershell
node --test tests/device-status.test.js
npm.cmd run build
```

Un contrôle navigateur sans dépendance supplémentaire est également disponible sur Windows avec Chrome installé. Démarrer le frontend avec `npm.cmd run dev -- --host 127.0.0.1 --port 15173 --strictPort`, puis lancer `node tests/browser-smoke.mjs` dans un autre terminal depuis `frontend`. Il utilise exclusivement des réponses API de test interceptées dans Chrome sans fenêtre visible, vérifie les parcours et quatre largeurs d’écran, et écrit des captures dans `.qa/` (ignorées par Git). Il ne contacte pas le backend pour écrire des données. `QA_ORIGIN` et `QA_BROWSER` permettent de changer l’adresse et le chemin du navigateur. Un profil temporaire de navigateur est conservé dans le répertoire temporaire système après chaque exécution.
