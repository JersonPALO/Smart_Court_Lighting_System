#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>

// ===== 1. UPDATE THESE SETTINGS =====
const char* WIFI_SSID     = "Tessaisong_2.4G";
const char* WIFI_PASSWORD = "TBMP1846";

// Replace with your active ngrok URL (keep /api/public/state at the end)
const char* API_URL       = "https://stung-poking-grafting.ngrok-free.dev/api/public/state";

// ===== 2. RELAY PINS & LOGIC =====
const int RELAY_COVERED_LIGHT = 26; // IN1 -> Covered court floodlights
const int RELAY_OPEN_LIGHT    = 27; // IN2 -> Open court floodlights

// Most 5V relay modules are Active-LOW (LOW = ON, HIGH = OFF).
// If your relays work backwards, swap LOW and HIGH below.
const int RELAY_ON  = LOW;
const int RELAY_OFF = HIGH;

const unsigned long POLL_INTERVAL_MS = 3000; // Check server every 3 seconds
unsigned long lastPoll = 0;

void setup() {
  Serial.begin(115200);

  // Start with both floodlights OFF
  pinMode(RELAY_COVERED_LIGHT, OUTPUT);
  pinMode(RELAY_OPEN_LIGHT, OUTPUT);
  digitalWrite(RELAY_COVERED_LIGHT, RELAY_OFF);
  digitalWrite(RELAY_OPEN_LIGHT, RELAY_OFF);

  WiFi.mode(WIFI_STA);
  WiFi.setTxPower(WIFI_POWER_8_5dBm);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("Connecting to Wi-Fi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\nWi-Fi connected! IP: " + WiFi.localIP().toString());
}

void updateFloodlights() {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("Wi-Fi disconnected, reconnecting...");
    WiFi.reconnect();
    return;
  }

  WiFiClientSecure client;
  client.setInsecure(); // Allows HTTPS to ngrok without embedding root certificates

  HTTPClient http;
  if (!http.begin(client, API_URL)) {
    Serial.println("HTTP begin failed");
    return;
  }

  http.addHeader("ngrok-skip-browser-warning", "true");
  int httpCode = http.GET();

  if (httpCode == HTTP_CODE_OK) {
    String payload = http.getString();

    JsonDocument doc;
    DeserializationError err = deserializeJson(doc, payload);

    if (!err) {
      bool coveredLight = doc["courts"]["covered"]["lighting"] | false;
      bool openLight    = doc["courts"]["open"]["lighting"]    | false;

      digitalWrite(RELAY_COVERED_LIGHT, coveredLight ? RELAY_ON : RELAY_OFF);
      digitalWrite(RELAY_OPEN_LIGHT,    openLight    ? RELAY_ON : RELAY_OFF);

      Serial.printf("Floodlights -> Covered: %s | Open: %s\n",
                    coveredLight ? "ON" : "OFF",
                    openLight    ? "ON" : "OFF");
    } else {
      Serial.print("JSON parse error: ");
      Serial.println(err.c_str());
    }
  } else {
    Serial.printf("GET failed, HTTP code: %d\n", httpCode);
  }

  http.end();
}

void loop() {
  unsigned long now = millis();
  if (now - lastPoll >= POLL_INTERVAL_MS) {
    lastPoll = now;
    updateFloodlights();
  }
}