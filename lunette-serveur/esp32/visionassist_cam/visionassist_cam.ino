/*
 * VisionAssist - Programme de l'ESP32-CAM (carte AI-Thinker)
 * ---------------------------------------------------------------
 * 1. Caméra : envoie une photo JPEG sur      http://visionassist-cam.local/capture
 * 2. Capteur ultrason HY-SRF05 : distance sur http://visionassist-cam.local/distance
 * 3. Alerte de proximité :
 *      - phase de test : la petite LED rouge au dos de la carte (IO33) clignote
 *        d'autant plus vite que l'obstacle est proche
 *      - plus tard : le moteur vibrant (IO15, via transistor) -> mettre UTILISER_MOTEUR à 1
 * 4. Page de test dans le navigateur :         http://visionassist-cam.local/
 *
 * Branchements (carte MB retirée, alimentation par la Raspberry Pi) :
 *   ESP32 5V  <- Pi broche 2 (5 V)      ESP32 GND <- Pi broche 14 (GND)
 *   SRF05 Trig -> ESP32 IO14
 *   SRF05 Echo -> 1 kΩ -> ESP32 IO13, et IO13 -> 2 kΩ (2 x 1 kΩ) -> GND   (pont diviseur 5 V -> 3,3 V)
 *
 * Arduino IDE : carte "AI Thinker ESP32-CAM", vitesse du moniteur série 115200.
 */

#include "esp_camera.h"
#include <WiFi.h>
#include <WebServer.h>
#include <ESPmDNS.h>

// ===================== À MODIFIER =====================
const char* WIFI_SSID     = "NOM_DU_WIFI";
const char* WIFI_PASSWORD = "MOT_DE_PASSE_WIFI";
const char* NOM_RESEAU    = "visionassist-cam";   // -> http://visionassist-cam.local

#define UTILISER_MOTEUR 0        // 0 = LED rouge (test) ; 1 = moteur vibrant sur IO15
// ======================================================

// ---------- Broches ----------
#define PIN_TRIG   14
#define PIN_ECHO   13
#define PIN_LED    33            // LED rouge au dos de la carte (allumée quand on écrit LOW)
#define PIN_MOTEUR 15            // base du transistor (via 1 kΩ)

// ---------- Seuils de distance (cm) ----------
#define SEUIL_TRES_PROCHE 40     // en dessous : alerte continue
#define SEUIL_ALERTE      150    // au-dessus : pas d'alerte
#define DISTANCE_MAX      450    // portée maximale du capteur

// ---------- Moteur (PWM) ----------
#define MOTEUR_CANAL      2      // canal 2 : le canal 0 est utilisé par la caméra
#define MOTEUR_FREQ       5000
#define MOTEUR_RESOLUTION 8      // intensité de 0 à 255

// ---------- Broches de la caméra AI-Thinker ----------
#define PWDN_GPIO_NUM  32
#define RESET_GPIO_NUM -1
#define XCLK_GPIO_NUM   0
#define SIOD_GPIO_NUM  26
#define SIOC_GPIO_NUM  27
#define Y9_GPIO_NUM    35
#define Y8_GPIO_NUM    34
#define Y7_GPIO_NUM    39
#define Y6_GPIO_NUM    36
#define Y5_GPIO_NUM    21
#define Y4_GPIO_NUM    19
#define Y3_GPIO_NUM    18
#define Y2_GPIO_NUM     5
#define VSYNC_GPIO_NUM 25
#define HREF_GPIO_NUM  23
#define PCLK_GPIO_NUM  22

WebServer server(80);

// Dernières mesures (médiane sur 3 pour éliminer les valeurs aberrantes)
float mesures[3] = {-1, -1, -1};
int indexMesure = 0;
float distanceCm = -1;            // -1 = pas de mesure valide
unsigned long derniereMesure = 0;

// État de l'alerte (clignotement)
bool alerteAllumee = false;
unsigned long dernierBasculement = 0;

// =====================================================================
// CAMÉRA
// =====================================================================
bool initialiserCamera() {
  camera_config_t config;
  config.ledc_channel = LEDC_CHANNEL_0;
  config.ledc_timer   = LEDC_TIMER_0;
  config.pin_d0 = Y2_GPIO_NUM;
  config.pin_d1 = Y3_GPIO_NUM;
  config.pin_d2 = Y4_GPIO_NUM;
  config.pin_d3 = Y5_GPIO_NUM;
  config.pin_d4 = Y6_GPIO_NUM;
  config.pin_d5 = Y7_GPIO_NUM;
  config.pin_d6 = Y8_GPIO_NUM;
  config.pin_d7 = Y9_GPIO_NUM;
  config.pin_xclk  = XCLK_GPIO_NUM;
  config.pin_pclk  = PCLK_GPIO_NUM;
  config.pin_vsync = VSYNC_GPIO_NUM;
  config.pin_href  = HREF_GPIO_NUM;
  config.pin_sccb_sda = SIOD_GPIO_NUM;
  config.pin_sccb_scl = SIOC_GPIO_NUM;
  config.pin_pwdn  = PWDN_GPIO_NUM;
  config.pin_reset = RESET_GPIO_NUM;
  config.xclk_freq_hz = 20000000;
  config.pixel_format = PIXFORMAT_JPEG;

  if (psramFound()) {
    config.frame_size   = FRAMESIZE_VGA;     // 640 x 480 : suffisant pour YOLO en 320
    config.jpeg_quality = 12;                // 10 = meilleure qualité, 63 = plus léger
    config.fb_count     = 2;
    config.fb_location  = CAMERA_FB_IN_PSRAM;
    config.grab_mode    = CAMERA_GRAB_LATEST; // toujours l'image la plus récente
  } else {
    config.frame_size   = FRAMESIZE_QVGA;    // 320 x 240 sans PSRAM
    config.jpeg_quality = 15;
    config.fb_count     = 1;
    config.fb_location  = CAMERA_FB_IN_DRAM;
    config.grab_mode    = CAMERA_GRAB_WHEN_EMPTY;
  }

  esp_err_t err = esp_camera_init(&config);
  if (err != ESP_OK) {
    Serial.printf("Erreur caméra 0x%x\n", err);
    return false;
  }
  return true;
}

// =====================================================================
// CAPTEUR ULTRASON
// =====================================================================
float mesurerUneFois() {
  digitalWrite(PIN_TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(PIN_TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(PIN_TRIG, LOW);
  unsigned long duree = pulseIn(PIN_ECHO, HIGH, 30000UL);   // 30 ms max (environ 5 m)
  if (duree == 0) return -1;
  float d = duree * 0.0343f / 2.0f;                          // vitesse du son : 343 m/s
  if (d < 2 || d > DISTANCE_MAX) return -1;
  return d;
}

float mediane3(float a, float b, float c) {
  if ((a <= b && b <= c) || (c <= b && b <= a)) return b;
  if ((b <= a && a <= c) || (c <= a && a <= b)) return a;
  return c;
}

void mettreAJourDistance() {
  // Le SRF05 a besoin d'environ 50 ms entre deux mesures
  if (millis() - derniereMesure < 60) return;
  derniereMesure = millis();

  mesures[indexMesure] = mesurerUneFois();
  indexMesure = (indexMesure + 1) % 3;

  int valides = 0;
  float v[3];
  for (int i = 0; i < 3; i++) {
    if (mesures[i] > 0) v[valides++] = mesures[i];
  }
  if (valides == 0)      distanceCm = -1;
  else if (valides == 1) distanceCm = v[0];
  else if (valides == 2) distanceCm = (v[0] + v[1]) / 2.0f;
  else                   distanceCm = mediane3(v[0], v[1], v[2]);
}

// =====================================================================
// ALERTE (LED aujourd'hui, moteur plus tard)
// =====================================================================
void appliquerSortie(bool allume, int intensite) {
#if UTILISER_MOTEUR
  #if ESP_ARDUINO_VERSION_MAJOR >= 3
    ledcWrite(PIN_MOTEUR, allume ? intensite : 0);
  #else
    ledcWrite(MOTEUR_CANAL, allume ? intensite : 0);
  #endif
#endif
  digitalWrite(PIN_LED, allume ? LOW : HIGH);   // LED : LOW = allumée
}

void mettreAJourAlerte() {
  // Pas d'obstacle (ou mesure invalide) : tout éteint
  if (distanceCm < 0 || distanceCm > SEUIL_ALERTE) {
    alerteAllumee = false;
    appliquerSortie(false, 0);
    return;
  }
  // Très proche : alerte continue à pleine puissance
  if (distanceCm <= SEUIL_TRES_PROCHE) {
    alerteAllumee = true;
    appliquerSortie(true, 255);
    return;
  }
  // Entre les deux : impulsions de plus en plus rapides et fortes
  long periode   = map((long)distanceCm, SEUIL_TRES_PROCHE, SEUIL_ALERTE, 120, 900);   // ms
  int  intensite = map((long)distanceCm, SEUIL_TRES_PROCHE, SEUIL_ALERTE, 255, 120);
  if (millis() - dernierBasculement >= (unsigned long)(periode / 2)) {
    dernierBasculement = millis();
    alerteAllumee = !alerteAllumee;
    appliquerSortie(alerteAllumee, intensite);
  }
}

// =====================================================================
// SERVEUR WEB
// =====================================================================
void gererCapture() {
  camera_fb_t* fb = esp_camera_fb_get();
  if (!fb) {
    server.send(503, "text/plain", "Capture impossible");
    return;
  }
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Cache-Control", "no-store");
  server.setContentLength(fb->len);
  server.send(200, "image/jpeg", "");
  WiFiClient client = server.client();
  client.write(fb->buf, fb->len);
  esp_camera_fb_return(fb);
}

void gererDistance() {
  String json = "{\"distance_cm\":";
  json += (distanceCm < 0) ? String("null") : String(distanceCm, 1);
  json += ",\"valide\":";
  json += (distanceCm < 0) ? "false" : "true";
  json += ",\"alerte\":\"";
  if (distanceCm < 0 || distanceCm > SEUIL_ALERTE) json += "aucune";
  else if (distanceCm <= SEUIL_TRES_PROCHE)        json += "tres_proche";
  else                                             json += "proche";
  json += "\"}";
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.send(200, "application/json", json);
}

void gererEtat() {
  String json = "{\"ip\":\"" + WiFi.localIP().toString() + "\"";
  json += ",\"rssi_dbm\":" + String(WiFi.RSSI());
  json += ",\"uptime_s\":" + String(millis() / 1000);
  json += ",\"psram\":" + String(psramFound() ? "true" : "false");
  json += ",\"moteur\":" + String(UTILISER_MOTEUR ? "true" : "false");
  json += "}";
  server.send(200, "application/json", json);
}

void gererAccueil() {
  // Page de test : photo rafraîchie toutes les 2 s + distance toutes les 300 ms
  String html =
    "<!DOCTYPE html><html><head><meta charset='utf-8'>"
    "<meta name='viewport' content='width=device-width,initial-scale=1'>"
    "<title>VisionAssist - ESP32-CAM</title>"
    "<style>body{font-family:sans-serif;text-align:center;background:#111;color:#eee}"
    "img{max-width:95%;border:2px solid #444;border-radius:8px}"
    "#d{font-size:2em;margin:12px}</style></head><body>"
    "<h2>VisionAssist - ESP32-CAM</h2>"
    "<div id='d'>Distance : ...</div>"
    "<img id='cam' src='/capture'>"
    "<script>"
    "setInterval(()=>{document.getElementById('cam').src='/capture?t='+Date.now()},2000);"
    "setInterval(async()=>{try{const r=await fetch('/distance');const j=await r.json();"
    "document.getElementById('d').textContent=j.valide?('Distance : '+j.distance_cm+' cm ('+j.alerte+')'):'Distance : hors portée';}catch(e){}},300);"
    "</script></body></html>";
  server.send(200, "text/html", html);
}

// =====================================================================
// WI-FI
// =====================================================================
void connecterWifi() {
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);            // réponses plus rapides
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("Connexion au Wi-Fi");
  unsigned long debut = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - debut < 20000) {
    delay(500);
    Serial.print(".");
    digitalWrite(PIN_LED, !digitalRead(PIN_LED));   // la LED clignote pendant la connexion
  }
  Serial.println();
  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("Connecté ! Adresse : http://");
    Serial.println(WiFi.localIP());
    if (MDNS.begin(NOM_RESEAU)) {
      Serial.printf("Aussi accessible sur : http://%s.local\n", NOM_RESEAU);
    }
  } else {
    Serial.println("Wi-Fi introuvable : vérifie le nom et le mot de passe (réseau 2,4 GHz).");
  }
  digitalWrite(PIN_LED, HIGH);
}

// =====================================================================
void setup() {
  Serial.begin(115200);
  Serial.println("\n=== VisionAssist ESP32-CAM ===");

  pinMode(PIN_TRIG, OUTPUT);
  pinMode(PIN_ECHO, INPUT);
  pinMode(PIN_LED, OUTPUT);
  digitalWrite(PIN_LED, HIGH);     // LED éteinte

#if UTILISER_MOTEUR
  #if ESP_ARDUINO_VERSION_MAJOR >= 3
    ledcAttachChannel(PIN_MOTEUR, MOTEUR_FREQ, MOTEUR_RESOLUTION, MOTEUR_CANAL);
  #else
    ledcSetup(MOTEUR_CANAL, MOTEUR_FREQ, MOTEUR_RESOLUTION);
    ledcAttachPin(PIN_MOTEUR, MOTEUR_CANAL);
  #endif
  appliquerSortie(false, 0);
#endif

  if (!initialiserCamera()) {
    Serial.println("Caméra non détectée : vérifie la nappe de la caméra. Redémarrage dans 5 s...");
    delay(5000);
    ESP.restart();
  }

  connecterWifi();

  server.on("/", gererAccueil);
  server.on("/capture", gererCapture);
  server.on("/distance", gererDistance);
  server.on("/etat", gererEtat);
  server.begin();
  Serial.println("Serveur prêt.");
}

void loop() {
  server.handleClient();
  mettreAJourDistance();
  mettreAJourAlerte();

  // Reconnexion automatique si le Wi-Fi tombe
  static unsigned long dernierControle = 0;
  if (millis() - dernierControle > 10000) {
    dernierControle = millis();
    if (WiFi.status() != WL_CONNECTED) {
      Serial.println("Wi-Fi perdu, reconnexion...");
      WiFi.reconnect();
    }
  }
}
