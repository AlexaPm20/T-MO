"""Puente de Tmo-T AI: este ESP32 lleva las peticiones del agente a la IA local del servidor (Ollama).

Ciclo:
1. Pregunta al servidor si hay trabajo (GET /api/dispositivo/puente/tomar/, espera larga de hasta 15 s).
2. Manda el cuerpo tal cual a Ollama por /puente-ia/<ruta> del mismo servidor (cabecera X-Puente-Clave).
3. Devuelve el «message» de Ollama, con sus tool_calls, y los tokens usados
   (POST /api/dispositivo/puente/entregar/).

Cada consulta le avisa al servidor que el puente está vivo. Si el ESP se apaga o se queda sin red,
el agente deja de atender en la web.

Todo va por HTTPS validando el certificado (raíces ISRG de Let's Encrypt en isrg_raiz.pem), así que
funciona desde cualquier red con internet.
"""

import gc
import json
import socket
import ssl
import time

import machine
import network
import ntptime

import secrets

from . import estado

RAIZ ="/tmo/isrg_raiz.pem"
WIFI_USB = "/wifi_usb.json"
SERVIDOR_LOCAL = "/servidor_local.json"
ESPERA_TOMAR = 25  # el servidor responde a más tardar en ~15 s
ESPERA_IA = 35  # el servidor deja de esperar a los 40 s
ESPERA_CONEXION = 45  # para abrir la conexión segura
POTENCIA_WIFI_DBM = 11
INTENTOS_HORA = 3  # sin hora se atiende igual: la conexión segura con T-MO no la necesita
REINTENTO_HORA_MS = 600000


def _servidor_local():
    """(host, puerto) del servidor de desarrollo para pruebas. Sin ese archivo, el puente atiende a PUENTE_HOST."""
    try:
        with open(SERVIDOR_LOCAL) as f:
            datos = json.load(f)
        return datos["host"], int(datos.get("puerto", 8000))
    except (OSError, ValueError, KeyError):
        return None


def _red_usb():
    """Redes guardadas en el Stick por la laptop (IoT/sincronizar_wifi.py) o por su red propia. Acepta la lista
    {"redes": [{ssid, clave}, ...]} y el formato anterior de una sola red {ssid, clave}."""
    try:
        with open(WIFI_USB) as f:
            datos = json.load(f)
        redes = datos.get("redes") if "redes" in datos else [datos]
        return [(r["ssid"], r.get("clave") or None) for r in redes if r.get("ssid")]
    except (OSError, ValueError, KeyError, AttributeError, TypeError):
        return []


def _redes():
    """Redes conocidas, en orden: la de la laptop, REDES = [(ssid, clave), ...] y la de WIFI_SSID."""
    redes = _red_usb() + list(getattr(secrets, "REDES", []))
    if getattr(secrets, "WIFI_SSID", None):
        redes.append((secrets.WIFI_SSID, secrets.WIFI_PASSWORD))
    return redes


class Puente:
    def __init__(self):
        self.wlan = network.WLAN(network.STA_IF)
        self.wlan.active(True)
        try:  # menos potencia de transmisión: menos picos de corriente cuando la bocina también suena
            self.wlan.config(txpower=POTENCIA_WIFI_DBM)
        except (ValueError, OSError):
            pass
        self.host = secrets.PUENTE_HOST
        self.local = _servidor_local()
        self.cabeceras = {
            "X-Puente-Clave": secrets.PUENTE_CLAVE,
            "Authorization": "Dispositivo %s:%s" % (secrets.DISPOSITIVO, secrets.CLAVE_DISPOSITIVO),
        }
        with open(RAIZ, "rb") as f:
            self.raiz = f.read()
        self.led = machine.Pin(getattr(secrets, "LED_PIN", 2), machine.Pin.OUT)
        self.sock = self.crudo = None

    # ── Red ──────────────────────────────────────────────────────────────────────────
    def conectar(self):
        """Se conecta a la mejor red disponible: primero las conocidas que se ven (de mayor a menor señal), luego
        las conocidas ocultas y al final una red abierta. Así funciona en cualquier lugar con Wi-Fi, sin
        importar a qué computadora o cargador esté conectado el ESP (solo le da energía)."""
        if self.wlan.isconnected():
            return True
        self._cerrar()  # la conexión TLS de la red anterior ya no sirve
        visibles = {}  # ssid -> (señal, abierta)
        try:
            for r in self.wlan.scan():
                ssid = r[0].decode("utf-8", "ignore")
                if ssid and (ssid not in visibles or r[3] > visibles[ssid][0]):
                    visibles[ssid] = (r[3], r[4] == 0)
        except OSError:
            pass
        conocidas = _redes()
        claves = dict(conocidas)
        cerca = sorted((s for s in claves if s in visibles), key=lambda s: -visibles[s][0])
        ocultas = [s for s, _ in conocidas if s not in visibles]
        abiertas = sorted((s for s, (_, abierta) in visibles.items() if abierta and s not in claves),
                          key=lambda s: -visibles[s][0])
        for ssid in cerca + ocultas + abiertas[:2]:
            if self._intentar(ssid, claves.get(ssid)):
                return True
        return False

    def _intentar(self, ssid, clave):
        print("Wi-Fi: conectando a", ssid)
        try:
            if clave:
                self.wlan.connect(ssid, clave)
            else:
                self.wlan.connect(ssid)
        except OSError as e:
            print("Wi-Fi:", e)
            return False
        for _ in range(40):  # hasta 10 s por red (todo el recorrido cabe en el watchdog de 120 s)
            if self.wlan.isconnected():
                print("Wi-Fi: conectado a", ssid, self.wlan.ifconfig()[0])
                return True
            time.sleep_ms(250)
        self.wlan.disconnect()
        return False

    def hora(self):
        """Pone la hora del reloj con el servidor de hora de internet."""
        for _ in range(5):
            try:
                ntptime.settime()
                return True
            except OSError:
                time.sleep(1)
        print("Hora: sin respuesta del servidor de hora")
        return False

    # ── HTTPS ────────────────────────────────────────────────────────────────────────
    # Una sola conexión TLS reutilizada (keep-alive): el handshake cuesta ~2 s en el ESP32.
    def _abrir(self, espera):
        direccion = socket.getaddrinfo(self.host, 443, 0, socket.SOCK_STREAM)[0][-1]
        crudo = socket.socket()
        # La entrada pública (Funnel) a veces tarda en el saludo seguro: se le da más margen que a las lecturas
        crudo.settimeout(max(espera, ESPERA_CONEXION))
        try:
            crudo.connect(direccion)
            ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
            ctx.verify_mode = ssl.CERT_REQUIRED
            ctx.load_verify_locations(cadata=self.raiz)
            self.sock = ctx.wrap_socket(crudo, server_hostname=self.host)
            crudo.settimeout(espera)
            self.crudo = crudo
        except Exception:
            crudo.close()
            raise

    def _cerrar(self):
        if self.sock is not None:
            try:
                self.sock.close()
            except OSError:
                pass
        self.sock = self.crudo = None

    def _leer(self, n):
        partes, falta = [], n
        while falta > 0:
            trozo = self.sock.read(min(falta, 2048))
            if not trozo:
                raise OSError("conexión cerrada a media respuesta")
            partes.append(trozo)
            falta -= len(trozo)
        return b"".join(partes)

    def _intercambio(self, metodo, ruta, datos, espera):
        self.crudo.settimeout(espera)
        cabeza = "%s %s HTTP/1.1\r\nHost: %s\r\nUser-Agent: tmo-puente\r\n" % (metodo, ruta, self.host)
        for clave, valor in self.cabeceras.items():
            cabeza += "%s: %s\r\n" % (clave, valor)
        cabeza += "Content-Type: application/json\r\nContent-Length: %d\r\nConnection: keep-alive\r\n\r\n" % len(datos)
        self.sock.write(cabeza.encode() + datos)
        linea = self.sock.readline()
        if not linea:
            raise OSError("el servidor cerró la conexión")
        estado = int(linea.split()[1])
        largo, trozos, cerrar = None, False, False
        while True:
            h = self.sock.readline()
            if not h or h == b"\r\n":
                break
            clave, _, valor = h.decode().partition(":")
            clave, valor = clave.strip().lower(), valor.strip().lower()
            if clave == "content-length":
                largo = int(valor)
            elif clave == "transfer-encoding" and "chunked" in valor:
                trozos = True
            elif clave == "connection" and valor == "close":
                cerrar = True
        if trozos:
            partes = []
            while True:
                tam = int(self.sock.readline().split(b";")[0].strip(), 16)
                if tam == 0:
                    self.sock.readline()
                    break
                partes.append(self._leer(tam))
                self.sock.readline()
            cuerpo = b"".join(partes)
        elif largo is not None:
            cuerpo = self._leer(largo)
        elif estado in (204, 304):
            cuerpo = b""
        else:  # sin largo: el cuerpo termina cuando el servidor cierra
            partes = []
            while True:
                trozo = self.sock.read(2048)
                if not trozo:
                    break
                partes.append(trozo)
            cuerpo, cerrar = b"".join(partes), True
        if cerrar:
            self._cerrar()
        return estado, cuerpo

    def pedir(self, metodo, ruta, cuerpo=None, espera=15):
        """Petición HTTPS verificada: (estado, cuerpo en bytes). Si la conexión guardada ya no sirve, abre otra
        y reintenta una vez."""
        datos = json.dumps(cuerpo).encode() if cuerpo is not None else b""
        for intento in (0, 1):
            nueva = self.sock is None
            try:
                if nueva:
                    self._abrir(espera)
                return self._intercambio(metodo, ruta, datos, espera)
            except (OSError, ValueError, IndexError):
                self._cerrar()
                if nueva or intento:
                    raise
        return 0, b""

    def _pedir_local(self, metodo, ruta, cuerpo, espera):
        """Petición HTTP al servidor de desarrollo. La clave del puente solo viaja por HTTPS hacia la IA."""
        datos = json.dumps(cuerpo).encode() if cuerpo is not None else b""
        host, puerto = self.local
        cabeza = ("%s %s HTTP/1.1\r\nHost: %s:%d\r\nUser-Agent: tmo-puente\r\nAuthorization: %s\r\n"
                  "Content-Type: application/json\r\nContent-Length: %d\r\nConnection: close\r\n\r\n"
                  % (metodo, ruta, host, puerto, self.cabeceras["Authorization"], len(datos)))
        s = socket.socket()
        s.settimeout(espera)
        try:
            s.connect(socket.getaddrinfo(host, puerto, 0, socket.SOCK_STREAM)[0][-1])
            s.sendall(cabeza.encode() + datos)
            partes = []
            while True:
                trozo = s.recv(2048)
                if not trozo:
                    break
                partes.append(trozo)
        finally:
            s.close()
        encabezados, _, respuesta = b"".join(partes).partition(b"\r\n\r\n")
        try:
            return int(encabezados.split(None, 2)[1]), respuesta
        except IndexError:
            raise ValueError("respuesta incompleta del servidor local")

    def servidor(self, metodo, ruta, cuerpo=None, espera=15):
        """Cola de trabajos: el servidor de desarrollo si está configurado; si no, PUENTE_HOST."""
        if self.local:
            return self._pedir_local(metodo, ruta, cuerpo, espera)
        return self.pedir(metodo, ruta, cuerpo, espera)

    # ── Ciclo ────────────────────────────────────────────────────────────────────────
    def atender(self, trabajo):
        inicio = time.ticks_ms()
        self.led.value(1)
        mensaje, error, entrada, salida = None, None, 0, 0
        try:
            estado, cuerpo = self.pedir("POST", "/puente-ia" + trabajo["ruta"], trabajo["cuerpo"], espera=ESPERA_IA)
            if estado == 200:
                r = json.loads(cuerpo)
                mensaje = r.get("message")
                entrada, salida = r.get("prompt_eval_count", 0), r.get("eval_count", 0)
                if not mensaje:
                    error = r.get("error") or "La IA no devolvió mensaje"
            else:
                error = "La IA respondió %d" % estado
        except (OSError, ValueError) as e:
            error = "Sin respuesta de la IA: %s" % e
        finally:
            self.led.value(0)
        print("IA:", time.ticks_diff(time.ticks_ms(), inicio), "ms,", entrada, "+", salida, "tokens",
              "(error: %s)" % error if error else "")
        self.servidor("POST", "/api/dispositivo/puente/entregar/", {
            "id": trabajo["id"], "mensaje": mensaje, "error": error,
            "tokens_entrada": entrada, "tokens_salida": salida,
        })

    def ejecutar(self):
        perro = machine.WDT(timeout=120000)  # si algo se cuelga, el ESP se reinicia solo
        while not self.conectar():
            perro.feed()
            time.sleep(5)
        con_hora = False
        for intento in range(INTENTOS_HORA):  # antes se esperaba la hora sin límite y el puente no arrancaba
            perro.feed()
            con_hora = self.hora()
            if con_hora:
                break
            if intento < INTENTOS_HORA - 1:
                time.sleep(5)
        ultimo_intento_hora = time.ticks_ms()
        print("Puente de Tmo-T AI listo en", self.host, "" if con_hora else "(sin hora; se reintentará)")
        fallos = 0
        while True:
            perro.feed()
            gc.collect()
            if not con_hora and time.ticks_diff(time.ticks_ms(), ultimo_intento_hora) > REINTENTO_HORA_MS:
                con_hora = self.hora()
                ultimo_intento_hora = time.ticks_ms()
            if not self.conectar():
                time.sleep(3)
                continue
            try:
                codigo, cuerpo = self.servidor("GET", "/api/dispositivo/puente/tomar/", espera=ESPERA_TOMAR)
                fallos = 0
                estado.puente = "Conectado" if codigo in (200, 204) else "Rechazado %d" % codigo
                if codigo == 200:
                    self.atender(json.loads(cuerpo))
                elif codigo != 204:
                    print("Servidor:", codigo, cuerpo[:120])
                    time.sleep(5)
            except (OSError, ValueError) as e:
                estado.puente = "Sin servidor"
                fallos += 1
                print("Error de red:", e)
                time.sleep(min(30, 2 * fallos))
                if fallos >= 10:
                    machine.reset()


def ejecutar():
    Puente().ejecutar()
