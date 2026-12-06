# mobile-tracker : VisionAssist Tracker (Flutter)

Application installée sur le **téléphone du porteur**. Toutes les 4 s, même écran verrouillé, elle envoie la position GPS au **backend web** ([../web/backend](../web/backend), port **8002**). Le proche voit ensuite le porteur se déplacer en direct sur la carte du dashboard.

```text
Téléphone du porteur ──POST /positions (jeton du porteur)──> Backend web :8002 ──WebSocket──> Dashboard du proche
```

Le téléphone remplace le GPS de la lunette. La Raspberry Pi peut aussi envoyer une position (`--gps`), mais elle n'est pas nécessaire si le porteur a son téléphone sur lui.

## Le jeton du porteur

Chaque lunette a **son propre jeton de téléphone**. Ce jeton détermine sur quelle lunette, et donc sur quel porteur, les positions s'affichent.

1. Sur le dashboard du proche (http://localhost:5173), clique sur la carte du porteur concerné en haut de la page.
2. Va dans **Mes lunettes**, encadré **Téléphone du porteur (GPS)**, puis **Générer le jeton du téléphone**.
3. Vérifie que l'encadré indique bien « Jeton pour *<porteur>* · *<lunettes>* (*<numéro de série>*) », puis copie le jeton.

Le jeton n'est affiché qu'une fois. En générer un nouveau désactive l'ancien. Le bouton **Révoquer** du même encadré le coupe immédiatement.

Pour savoir à quelle lunette appartient un jeton, colle-le dans PowerShell :
```powershell
$t = "colle-le-jeton-ici"; $p = $t.Split('.')[1].Replace('-','+').Replace('_','/'); $p += '=' * ((4 - $p.Length % 4) % 4); [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($p))
```
`"sub":"device:2"` désigne la lunette d'identifiant 2.

## Requête envoyée

```
POST {URL}/positions
Authorization: Bearer {jeton du porteur}
Content-Type: application/json

{ "latitude": 36.806512, "longitude": 10.181531, "timestamp": "2026-12-05T14:03:22.000Z" }
```

`timestamp` est l'heure de la mesure GPS, en UTC (ISO 8601). Une position envoyée en retard, après une coupure réseau, garde donc sa vraie date.

## Structure

| Fichier | Rôle |
|---|---|
| `lib/main.dart` | Point d'entrée, déclaration du service |
| `lib/src/home_screen.dart` | Écran unique : URL, jeton, bouton, état |
| `lib/src/permissions.dart` | Demandes d'autorisation, avec explications |
| `lib/src/tracker_service.dart` | Service d'arrière-plan : GPS, cycle de 4 s, notification |
| `lib/src/position_queue.dart` | File d'attente persistante (hors ligne) |
| `lib/src/position_sender.dart` | Requête HTTP et classement des erreurs |
| `lib/src/settings_store.dart` | URL et jeton |
| `lib/src/tracker_state.dart` | État transmis du service à l'écran |
| `android/`, `ios/` | Projets natifs (manifeste Android avec les permissions de localisation en arrière-plan) |
| `test/` | Tests unitaires (`flutter test`) |

### Comportement hors ligne

- À chaque cycle, la dernière position est ajoutée à une file, envoyée dans l'ordre, de la plus ancienne à la plus récente.
- Réseau coupé, délai dépassé (10 s), 404 ou 5xx : la position reste dans la file et l'envoi est retenté au cycle suivant. Au retour du réseau, l'application rattrape au plus 30 positions par cycle.
- 401 ou 403 : les positions sont conservées et l'écran affiche « Token refusé » (jeton révoqué, remplacé, ou lunette désactivée).
- 400 ou 422 : la position est retirée de la file, pour ne pas bloquer celles qui suivent.
- La file est enregistrée sur le disque, au plus toutes les 20 s et à chaque arrêt. Elle contient au maximum 5000 positions (environ 5 h 30) ; au-delà, les plus anciennes sont supprimées.

## Lancer l'application

### 1. Prérequis

- Flutter 3.24 ou plus récent (`flutter doctor` doit être vert pour Android et/ou iOS).
- Un **vrai téléphone**. Sur un émulateur, le GPS et l'arrière-plan sont simulés et peu fiables.
- Le backend web lancé sur le PC, sur le port 8002 (voir [../web/backend/README.md](../web/backend/README.md)), avec le port 8002 ouvert dans le pare-feu Windows (PowerShell en administrateur, une seule fois) :
  ```powershell
  New-NetFirewallRule -DisplayName "VisionAssist backend web 8002" -Direction Inbound -Protocol TCP -LocalPort 8002 -Action Allow -Profile Any
  ```

### 2. Installer les dépendances

```bash
cd mobile-tracker
flutter pub get
```

Les fichiers générés propres à chaque machine (`build/`, `.dart_tool/`, `android/local.properties`, `gradlew`…) ne sont pas versionnés. Si Flutter en réclame un après un clonage, régénère-les sans écraser le code :
```bash
flutter create --project-name visionassist_tracker --org com.visionassist --platforms android,ios .
```
Vérifie ensuite que `android/app/src/main/AndroidManifest.xml` contient toujours les permissions `ACCESS_BACKGROUND_LOCATION` et `FOREGROUND_SERVICE_LOCATION`.

### 3. Android

- Le manifeste déclare les permissions INTERNET, FINE/COARSE/BACKGROUND_LOCATION, FOREGROUND_SERVICE(+_LOCATION), POST_NOTIFICATIONS, WAKE_LOCK et REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, ainsi que le service `BackgroundService` avec `foregroundServiceType="location"`.
- Si Gradle réclame un `compileSdk` plus récent, modifie `android/app/build.gradle(.kts)` : `compileSdk = 36`.
- `android:usesCleartextTraffic="true"` autorise le `http://` en réseau local. **En production**, retire-le et utilise uniquement `https://`.

### 4. iOS

1. `ios/Runner/Info.plist` : ajoute dans `<dict>` les clés `NSLocationWhenInUseUsageDescription` et `NSLocationAlwaysAndWhenInUseUsageDescription`, puis `UIBackgroundModes` (`location`, `fetch`) et `BGTaskSchedulerPermittedIdentifiers` (`dev.flutter.background.refresh`).
2. `ios/Podfile` : dans le bloc `post_install`, active `PERMISSION_LOCATION=1` et `PERMISSION_NOTIFICATIONS=1` (`GCC_PREPROCESSOR_DEFINITIONS`) pour `permission_handler`.
3. Dans Xcode (Runner → Signing & Capabilities), ajoute **Background Modes**, coche *Location updates* et *Background fetch*, puis choisis ton équipe de signature.

Sur iOS, il n'y a pas de notification permanente : iOS signale le suivi par la pastille bleue de localisation. Le suivi continue écran verrouillé, mais **s'arrête si l'utilisateur ferme l'application** en la balayant.

### 5. Installer sur le téléphone

```bash
flutter devices
flutter run --release        # ou : flutter build apk --release
```

### 6. Configurer l'application

1. **URL du serveur** : l'adresse du backend web, **port 8002**, sans `/positions`. Elle doit être joignable depuis le téléphone :
   - téléphone réel sur le même Wi-Fi que le PC : `http://IP_DU_PC:8002`, par exemple `http://10.237.125.224:8002` (pas `localhost`) ;
   - émulateur Android : `http://10.0.2.2:8002`.
2. **Token du porteur** : le jeton généré sur le dashboard (voir plus haut).
3. **DÉMARRER**, puis accepte les autorisations comme expliqué à l'écran : « Toujours autoriser » et « Position exacte ».

Pour changer de jeton (autre porteur, jeton régénéré) : **ARRÊTER**, colle le nouveau jeton, puis **DÉMARRER**.

## Vérifier

- L'application affiche « État : OK – Position envoyée », avec la dernière position et son heure.
- Sur le dashboard, la carte du porteur affiche **« GPS · téléphone : GPS reçu »** et son point se déplace en direct.
- Verrouille l'écran pendant 5 min : les envois doivent continuer.
- Active le mode avion pendant 1 min : l'état passe à HORS LIGNE et « En attente d'envoi » augmente. Désactive-le : la file se vide en quelques secondes.
- Tests unitaires : `flutter test`.

## Dépannage

| Symptôme | Cause probable |
|---|---|
| Les positions s'affichent sur le mauvais porteur | Le jeton est celui d'une autre lunette : vérifie-le avec la commande PowerShell ci-dessus, puis génère le bon jeton. |
| « Token refusé » | Jeton révoqué ou remplacé, lunette désactivée ou supprimée par l'admin. |
| HORS LIGNE alors que le Wi-Fi marche | Mauvaise IP ou mauvais port (doit être **8002**), ou port bloqué par le pare-feu du PC. |
| Le suivi s'arrête écran verrouillé (Xiaomi, Huawei, Oppo…) | Autorise l'application dans « Démarrage automatique » et désactive l'optimisation de batterie pour elle. |

## Limites connues

- Le jeton est stocké dans les préférences de l'application : elles sont privées à l'application, mais pas chiffrées. Pour une version de production, utilise `flutter_secure_storage`.
- Même immobile, la position est envoyée à chaque cycle : c'est un signe de vie pour le backend. Plusieurs envois peuvent alors porter le même `timestamp` si le GPS n'a pas fourni de nouvelle mesure.
- L'exemple d'URL affiché par l'application en cas d'erreur de saisie mentionne encore le port 8000 (`lib/src/settings_store.dart`) : le bon port est **8002**.
