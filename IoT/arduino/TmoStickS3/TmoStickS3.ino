#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <M5Unified.h>
#include <Preferences.h>
#include <WiFiClientSecure.h>
#include <WiFiManager.h>
#include <time.h>

#include "Certificado.h"

constexpr uint32_t FRECUENCIA = 16000;
constexpr size_t BLOQUE = 320;
constexpr size_t MUESTRAS = FRECUENCIA * 6;
constexpr char INICIO_WAV[] = "--tmoStickAudio\r\nContent-Disposition: form-data; name=\"audio\"; filename=\"voz.wav\"\r\n"
                              "Content-Type: audio/wav\r\n\r\n";
constexpr char FIN_WAV[] = "\r\n--tmoStickAudio--\r\n";
constexpr size_t CABECERA_WAV = 44;

Preferences ajustes;
String servidor, identificador, clave, tokenVinculacion, codigoVinculacion;
String respuesta;
size_t pagina = 0;
uint32_t proximaConsulta = 0, vence = 0;
bool enConfiguracion = false;

void pantalla(const String& titulo, const String& detalle = "") {
  M5.Display.fillScreen(TFT_BLACK);
  M5.Display.setTextColor(TFT_CYAN);
  M5.Display.setCursor(6, 6);
  M5.Display.println(titulo);
  M5.Display.setTextColor(TFT_WHITE);
  M5.Display.setCursor(6, 28);
  M5.Display.println(detalle);
}

bool urlValida(const String& url) {
  bool tls = url.startsWith("https://");
  if (!tls && !url.startsWith("http://")) return false;
  String destino = url.substring(tls ? 8 : 7);
  if (!destino.length() || destino.indexOf('/') >= 0 || destino.indexOf('@') >= 0
      || destino.indexOf(' ') >= 0 || destino.indexOf('?') >= 0 || destino.indexOf('#') >= 0) return false;
  if (tls) return true;
  int separador = destino.indexOf(':');
  IPAddress ip;
  if (!ip.fromString(separador < 0 ? destino : destino.substring(0, separador))) return false;
  return ip[0] == 10 || (ip[0] == 192 && ip[1] == 168) || (ip[0] == 172 && ip[1] >= 16 && ip[1] <= 31);
}

String espacioCredencial() {
  uint64_t huella = 14695981039346656037ULL;
  for (size_t i = 0; i < servidor.length(); ++i) {
    huella = (huella ^ static_cast<uint8_t>(servidor[i])) * 1099511628211ULL;
  }
  char campo[14];
  snprintf(campo, sizeof(campo), "k%012llX", static_cast<unsigned long long>(huella & 0xFFFFFFFFFFFFULL));
  return campo;
}

void configurarWifi() {
  enConfiguracion = true;
  WiFiManager wifi;
  wifi.setDebugOutput(false);
  wifi.setConfigPortalTimeout(180);
  WiFiManagerParameter url("tmo", "URL de T-MO", servidor.c_str(), 127);
  wifi.addParameter(&url);
  String red = "TMO-" + identificador.substring(13);
  char contrasena[12];
  snprintf(contrasena, sizeof(contrasena), "%010lu", static_cast<unsigned long>(esp_random()));
  pantalla("Configurar Wi-Fi", red + "\nClave: " + contrasena + "\nAbrir 192.168.4.1");
  if (wifi.startConfigPortal(red.c_str(), contrasena)) {
    String nueva = url.getValue();
    nueva.trim();
    while (nueva.endsWith("/")) nueva.remove(nueva.length() - 1);
    if (urlValida(nueva)) {
      ajustes.putString("servidor", nueva);
      ESP.restart();
    }
    pantalla("URL incorrecta", "Usa HTTPS o una IP privada\npara la demostracion local.");
  } else {
    pantalla("Sin configuracion", "Mantén B para volver a intentar.");
  }
  enConfiguracion = false;
}

int post(const char* ruta, const char* tipo, uint8_t* datos, size_t bytes, JsonDocument& salida, bool autenticar = false) {
  if (WiFi.status() != WL_CONNECTED) return -1;
  WiFiClient plano;
  WiFiClientSecure seguro;
  HTTPClient http;
  String url = servidor + ruta;
  bool tls = servidor.startsWith("https://");
  if (tls) {
    if (time(nullptr) < 1700000000) return -2;
    seguro.setCACert(CERTIFICADO_TMO);
  }
  if (!(tls ? http.begin(seguro, url) : http.begin(plano, url))) return -1;
  http.setConnectTimeout(7000);
  http.setTimeout(65000);
  http.setFollowRedirects(HTTPC_DISABLE_FOLLOW_REDIRECTS);
  http.addHeader("Content-Type", tipo);
  if (autenticar) http.addHeader("Authorization", "Dispositivo " + identificador + ":" + clave);
  int estado = http.POST(datos, bytes);
  if (estado > 0 && estado != 204) {
    String cuerpo = http.getString();
    deserializeJson(salida, cuerpo);
  }
  http.end();
  return estado;
}

int jsonPost(const char* ruta, const JsonDocument& doc, JsonDocument& salida, bool autenticar = false) {
  String json;
  serializeJson(doc, json);
  return post(ruta, "application/json", reinterpret_cast<uint8_t*>(const_cast<char*>(json.c_str())), json.length(),
              salida, autenticar);
}

String errorServidor(int estado, JsonDocument& salida) {
  if (estado == -2) return "Esperando fecha por internet.\nIntenta nuevamente.";
  if (estado <= 0) return "Revisa el Wi-Fi y la URL.";
  if (salida["detail"].is<const char*>()) return salida["detail"].as<String>();
  if (salida["audio"][0].is<const char*>()) return salida["audio"][0].as<String>();
  return "Error HTTP " + String(estado);
}

void pedirCodigo() {
  pantalla("Conectando a T-MO");
  JsonDocument solicitud, salida;
  solicitud["identificador"] = identificador;
  int estado = jsonPost("/api/dispositivo/m5/iniciar/", solicitud, salida);
  if (estado != 201) {
    pantalla("No se obtuvo el código", errorServidor(estado, salida) + "\nA: intentar de nuevo");
    return;
  }
  tokenVinculacion = salida["token"].as<String>();
  codigoVinculacion = salida["codigo"].as<String>();
  vence = millis() + 300000;
  proximaConsulta = millis() + 2000;
  pantalla("Vincular en T-MO", "Mis dispositivos\nCódigo: " + codigoVinculacion + "\nVálido por 5 minutos");
}

void consultarVinculacion() {
  if (tokenVinculacion.isEmpty() || static_cast<int32_t>(millis() - proximaConsulta) < 0) return;
  proximaConsulta = millis() + 3000;
  JsonDocument solicitud, salida;
  solicitud["token"] = tokenVinculacion;
  int estado = jsonPost("/api/dispositivo/m5/estado/", solicitud, salida);
  if (estado == 200 && salida["clave"].is<const char*>()) {
    clave = salida["clave"].as<String>();
    ajustes.putString(espacioCredencial().c_str(), clave);
    tokenVinculacion = "";
    proximaConsulta = millis() + 25000;
    pantalla("M5StickS3 vinculado", "Mantén A para hablar.\nB: ver respuesta");
  } else if (estado == 404 || static_cast<int32_t>(millis() - vence) >= 0) {
    tokenVinculacion = "";
    pantalla("Código vencido", "Pulsa A para generar otro.");
  }
}

void revisarConexion() {
  if (static_cast<int32_t>(millis() - proximaConsulta) < 0) return;
  proximaConsulta = millis() + 25000;
  if (WiFi.status() != WL_CONNECTED) return;
  JsonDocument solicitud, salida;
  if (jsonPost("/api/dispositivo/m5/conexion/", solicitud, salida, true) == 401) {
    ajustes.remove(espacioCredencial().c_str());
    clave = "";
    respuesta = "";
    pantalla("Dispositivo desvinculado", "Pulsa A para vincular de nuevo.");
  }
}

void littleEndian(uint8_t* destino, uint32_t valor, size_t bytes) {
  for (size_t i = 0; i < bytes; ++i) destino[i] = static_cast<uint8_t>(valor >> (i * 8));
}

void escribirWav(uint8_t* h, size_t bytes) {
  memcpy(h, "RIFF", 4);
  littleEndian(h + 4, 36 + bytes, 4);
  memcpy(h + 8, "WAVEfmt ", 8);
  littleEndian(h + 16, 16, 4);
  littleEndian(h + 20, 1, 2);
  littleEndian(h + 22, 1, 2);
  littleEndian(h + 24, FRECUENCIA, 4);
  littleEndian(h + 28, FRECUENCIA * 2, 4);
  littleEndian(h + 32, 2, 2);
  littleEndian(h + 34, 16, 2);
  memcpy(h + 36, "data", 4);
  littleEndian(h + 40, bytes, 4);
}

void verRespuesta() {
  constexpr size_t TAM = 200;
  if (pagina >= respuesta.length()) pagina = 0;
  size_t hasta = min(pagina + TAM, respuesta.length());
  if (hasta < respuesta.length()) {
    while (hasta > pagina && (static_cast<uint8_t>(respuesta[hasta]) & 0xC0) == 0x80) --hasta;
    int corte = respuesta.lastIndexOf(' ', hasta - 1);
    if (corte > static_cast<int>(pagina + 70)) hasta = corte + 1;
  }
  pantalla(hasta < respuesta.length() ? "Tmo-T AI · B: siguiente" : "Tmo-T AI", respuesta.substring(pagina, hasta));
  pagina = hasta;
}

void reproducirRespuesta(uint32_t turno) {
  if (!turno) return;
  WiFiClient plano;
  WiFiClientSecure seguro;
  HTTPClient http;
  String url = servidor + "/api/dispositivo/m5/audio/" + String(turno) + "/";
  bool tls = servidor.startsWith("https://");
  if (tls) seguro.setCACert(CERTIFICADO_TMO);
  if (!(tls ? http.begin(seguro, url) : http.begin(plano, url))) return;
  http.setConnectTimeout(7000);
  http.setTimeout(18000);
  http.addHeader("Authorization", "Dispositivo " + identificador + ":" + clave);
  http.addHeader("Accept-Encoding", "identity");
  const int estado = http.GET();
  const int bytes = http.getSize();
  uint8_t* audio = nullptr;
  if (estado == 200 && bytes > 44 && bytes <= 1000044) {
    audio = static_cast<uint8_t*>(psramFound() ? ps_malloc(bytes) : malloc(bytes));
    if (audio && http.getStream().readBytes(audio, bytes) != static_cast<size_t>(bytes)) {
      free(audio);
      audio = nullptr;
    }
  }
  http.end();
  if (!audio) return;
  if (M5.Speaker.begin()) {
    M5.Speaker.setVolume(120);
    if (M5.Speaker.playWav(audio, bytes)) {
      while (M5.Speaker.isPlaying()) {
        M5.update();
        if (M5.BtnA.wasPressed()) {
          M5.Speaker.stop();
          break;
        }
        if (M5.BtnB.wasReleased()) verRespuesta();
        delay(10);
      }
    }
    M5.Speaker.end();
  }
  free(audio);
}

void hablar() {
  // A ocho bytes de alineación para que el micrófono reciba un buffer int16_t alineado.
  constexpr size_t PREFIJO = sizeof(INICIO_WAV) - 1;
  constexpr size_t RELLENO = (8 - ((PREFIJO + CABECERA_WAV) % 8)) % 8;
  const size_t capacidad = psramFound() ? MUESTRAS : FRECUENCIA * 2;
  const size_t tam = RELLENO + PREFIJO + CABECERA_WAV + capacidad * 2 + sizeof(FIN_WAV) - 1;
  uint8_t* memoria = static_cast<uint8_t*>(psramFound() ? ps_malloc(tam) : malloc(tam));
  if (!memoria || !M5.Mic.begin()) {
    free(memoria);
    pantalla("Micrófono no disponible");
    return;
  }
  uint8_t* cuerpo = memoria + RELLENO;
  uint8_t* wav = cuerpo + PREFIJO;
  auto* muestras = reinterpret_cast<int16_t*>(wav + CABECERA_WAV);
  pantalla("Escuchando…", "Suelta A para enviar.");
  size_t total = 0;
  bool grabando = true;
  while (total + BLOQUE <= capacidad && (grabando = M5.Mic.record(muestras + total, BLOQUE, FRECUENCIA))) {
    while (M5.Mic.isRecording()) delay(1);
    total += BLOQUE;
    M5.update();
    if (!M5.BtnA.isPressed()) break;
  }
  M5.Mic.end();

  if (grabando && total >= FRECUENCIA / 4) {
    pantalla("Consultando T-MO", "Esto puede tomar unos segundos.");
    memcpy(cuerpo, INICIO_WAV, PREFIJO);
    escribirWav(wav, total * 2);
    memcpy(wav + CABECERA_WAV + total * 2, FIN_WAV, sizeof(FIN_WAV) - 1);
    JsonDocument salida;
    int estado = post("/api/dispositivo/m5/voz/", "multipart/form-data; boundary=tmoStickAudio", cuerpo,
                      PREFIJO + CABECERA_WAV + total * 2 + sizeof(FIN_WAV) - 1, salida, true);
    if (estado == 200 && salida["respuesta"].is<const char*>()) {
      respuesta = salida["respuesta"].as<String>();
      pagina = 0;
      verRespuesta();
      free(memoria);
      reproducirRespuesta(salida["turno_id"].as<uint32_t>());
      return;
    } else if (estado == 401) {
      ajustes.remove(espacioCredencial().c_str());
      clave = "";
      respuesta = "";
      pantalla("Dispositivo desvinculado", "Pulsa A para vincular de nuevo.");
    } else {
      pantalla("No se pudo consultar", errorServidor(estado, salida));
    }
  } else {
    pantalla("Grabación demasiado corta", "Mantén A mientras hablas.");
  }
  free(memoria);
}

void setup() {
  auto cfg = M5.config();
  cfg.internal_mic = true;
  cfg.internal_spk = true;
  M5.begin(cfg);
  M5.Speaker.end();
  M5.Display.setRotation(1);
  M5.Display.setTextSize(1.4);
  M5.Display.setTextWrap(true);
  ajustes.begin("tmo-m5", false);
  servidor = ajustes.getString("servidor");
  clave = ajustes.getString(espacioCredencial().c_str());
  char id[18];
  snprintf(id, sizeof(id), "M5S3-%012llX", static_cast<unsigned long long>(ESP.getEfuseMac() & 0xFFFFFFFFFFFFULL));
  identificador = id;
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin();
  pantalla("Conectando al Wi-Fi");
  uint32_t inicio = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - inicio < 12000 && urlValida(servidor)) {
    M5.update();
    if (M5.BtnB.isPressed()) break;
    delay(50);
  }
  if (WiFi.status() != WL_CONNECTED || !urlValida(servidor) || M5.BtnB.isPressed()) configurarWifi();
  if (servidor.startsWith("https://")) configTime(0, 0, "pool.ntp.org", "time.cloudflare.com");
  if (urlValida(servidor)) pantalla(clave.isEmpty() ? "Vincular M5StickS3" : "Tmo-T AI", "A: vincular o hablar\nMantén B: configurar Wi-Fi");
}

void loop() {
  M5.update();
  if (!enConfiguracion && M5.BtnB.pressedFor(2200)) {
    configurarWifi();
    while (M5.BtnB.isPressed()) { M5.update(); delay(20); }
  }
  if (!urlValida(servidor)) { delay(20); return; }
  if (clave.isEmpty()) {
    if (M5.BtnA.wasPressed() && tokenVinculacion.isEmpty()) pedirCodigo();
    consultarVinculacion();
  } else {
    if (M5.BtnA.wasPressed()) hablar();
    if (M5.BtnB.wasReleased() && !respuesta.isEmpty()) verRespuesta();
    revisarConexion();
  }
  delay(10);
}
