"""Puente de Tmo-T AI: este ESP32 lleva las peticiones del agente a la IA local del servidor (Ollama).

Ciclo:
1. Pregunta al servidor si hay trabajo (GET /api/dispositivo/puente/tomar/, espera larga de hasta 15 s).
2. Manda el cuerpo tal cual a Ollama por /puente-ia/<ruta> del mismo servidor (cabecera X-Puente-Clave).
3. Devuelve el «message» de Ollama, con sus tool_calls, y los tokens usados
   (POST /api/dispositivo/puente/entregar/).

Cada consulta le avisa al servidor que el puente está vivo. Si el ESP se apaga o se queda sin red,
el agente deja de atender en la web.

Vinculación sin terminal: si el Stick no tiene clave, pide un código (POST /api/dispositivo/vincular/iniciar/), lo
muestra en pantalla y consulta cada 3 s (POST /api/dispositivo/vincular/estado/) hasta que alguien lo escribe en la
web; entonces guarda la clave que entrega el servidor. Si el servidor deja de reconocer la clave (dos 401 seguidos),
la olvida y vuelve a pedir código.

Cada minuto manda la señal POST /api/dispositivo/conexion/ con la red a la que está conectado y los nombres de sus redes
guardadas (nunca la IP ni contraseñas); su respuesta trae los ajustes de la web (volumen, carita, colores, animaciones
y hora) y las redes que se agregaron o quitaron desde la web. Si la espera larga de puente/tomar/ responde 205, hay
cambios: manda la señal ya.

Red preferida: si desde la web se elige una red, el Stick se cambia a ella en cuanto la recibe y la prueba primero en
cada reconexión. Si no la encuentra, no conecta o no llega a T-MO por ella, vuelve a la conexión automática y lo
reporta en «red_error» para que la web lo muestre. Sin red preferida, elige la mejor señal como siempre.

Actualización por Wi-Fi: el Stick manda su versión (/version.txt) en cada señal. Si la respuesta trae «actualizar»,
descarga la lista de GET /api/dispositivo/firmware/ y cada archivo de /api/dispositivo/firmware/archivo/?ruta=...
por trozos a «<ruta>.nuevo», verificando tamaño y SHA-256. Solo si todos llegan bien los pone encima, escribe la
versión y se reinicia; si algo falla, borra lo descargado, sigue con su versión y lo reporta en la siguiente señal.

Todo va por HTTPS validando el certificado (raíces ISRG de Let's Encrypt en isrg_raiz.pem), así que
funciona desde cualquier red con internet.
"""

import binascii
import gc
import hashlib
import json
import os
import socket
import ssl
import time

import machine
import network
import ntptime

import secrets

from . import credenciales, estado, registro, saludo

RAIZ ="/tmo/isrg_raiz.pem"
WIFI_USB = "/wifi_usb.json"
REDES_QUITADAS = "/redes_quitadas.json"  # redes de secrets.py que se quitaron desde la web
RED_PREFERIDA = "/red_preferida.json"  # red elegida desde la web
EJEMPLO_WIFI = "nombre-de-la-red"  # valores de secrets.example.py que se ignoran si se copió tal cual
EJEMPLO_CLAVE_PUENTE = "clave-del-puente"
MAX_REDES = 10
VERSION = "/version.txt"
TROZO_DESCARGA = 4096
NO_ACTUALIZAR = ("secrets.py", "dispositivo.json", "ajustes.json", "wifi_usb.json")
SERVIDOR_LOCAL = "/servidor_local.json"
ESPERA_TOMAR = 25  # el servidor responde a más tardar en ~15 s
ESPERA_IA = 35  # el servidor deja de esperar a los 40 s
ESPERA_CONEXION = 45  # para abrir la conexión segura
ESPERA_REINTENTO = 15  # tras un error de red: si el servidor está bien, responde en 1 o 2 s
FALLOS_RECONECTAR = 3  # errores de red seguidos antes de rehacer el Wi-Fi desde cero
SIN_SERVIDOR_MS = 60000  # aviso en /eventos.txt mientras dure una caída, sin reiniciar
MAX_ESPERA_RED = 60  # la espera entre reintentos no pasa de un minuto
POTENCIA_WIFI_DBM = 11
INTENTOS_HORA = 1  # sin hora se atiende igual (la conexión segura no la necesita): se reintenta en segundo plano
REINTENTO_HORA_MS = 300000
REINTENTO_SALUDO_MS = 300000  # si la voz del servidor no está lista, el saludo se vuelve a pedir a los 5 min
SENAL_MS = 60000
CONSULTA_VINCULO_S = 3
MAX_RECHAZOS = 2  # 401 seguidos antes de olvidar la clave (uno solo puede ser un tropiezo del servidor)


def _servidor_local():
    """(host, puerto) del servidor de desarrollo para pruebas. Sin ese archivo, el puente atiende a PUENTE_HOST."""
    try:
        with open(SERVIDOR_LOCAL) as f:
            datos = json.load(f)
        return datos["host"], int(datos.get("puerto", 8000))
    except (OSError, ValueError, KeyError):
        return None


def _red_usb():
    """Redes guardadas en el Stick por el programa de la laptop, el instalador o la web. Acepta la lista
    {"redes": [{ssid, clave}, ...]} y el formato anterior de una sola red {ssid, clave}."""
    try:
        with open(WIFI_USB) as f:
            datos = json.load(f)
        redes = datos.get("redes") if "redes" in datos else [datos]
        return [(r["ssid"], r.get("clave") or None) for r in redes if r.get("ssid")]
    except (OSError, ValueError, KeyError, AttributeError, TypeError):
        return []


def _quitadas():
    try:
        with open(REDES_QUITADAS) as f:
            return set(json.load(f))
    except (OSError, ValueError, TypeError):
        return set()


def _redes():
    """Redes conocidas, en orden: la de la laptop o la web, REDES = [(ssid, clave), ...] y la de WIFI_SSID, sin las
    de secrets.py que se quitaron desde la web."""
    fijas = list(getattr(secrets, "REDES", []))
    if getattr(secrets, "WIFI_SSID", None) and secrets.WIFI_SSID != EJEMPLO_WIFI:
        fijas.append((secrets.WIFI_SSID, getattr(secrets, "WIFI_PASSWORD", None)))
    quitadas = _quitadas()
    redes, vistas = [], set()
    for ssid, clave in _red_usb() + [r for r in fijas if r[0] not in quitadas]:
        if ssid not in vistas:
            vistas.add(ssid)
            redes.append((ssid, clave))
    return redes


def leer_version():
    try:
        with open(VERSION) as f:
            return f.read().strip() or None
    except OSError:
        return None


def _ruta_valida(ruta):
    """Solo archivos del firmware: boot.py, main.py y tmo/<nombre>.py|.pem. Nunca datos propios del Stick."""
    if not isinstance(ruta, str) or ".." in ruta or ruta.startswith("/") or ruta in NO_ACTUALIZAR:
        return False
    if ruta in ("boot.py", "main.py"):
        return True
    partes = ruta.split("/")
    return len(partes) == 2 and partes[0] == "tmo" and (partes[1].endswith(".py") or partes[1].endswith(".pem"))


def _borrar(ruta):
    try:
        os.remove(ruta)
    except OSError:
        pass


def _leer_preferida():
    try:
        with open(RED_PREFERIDA) as f:
            return json.load(f).get("ssid") or None
    except (OSError, ValueError, AttributeError):
        return None


def _guardar_preferida(ssid):
    with open(RED_PREFERIDA, "w") as f:
        json.dump({"ssid": ssid}, f)


def aplicar_cambios_de_red(cambios):
    """Agrega o quita redes pedidas desde la web en /wifi_usb.json. La red actual sigue conectada hasta que se pierda.
    Regresa True si cambió algo."""
    if not cambios:
        return False
    try:
        with open(WIFI_USB) as f:
            guardado = json.load(f)
        redes = guardado.get("redes") if "redes" in guardado else [guardado]
        redes = [r for r in redes if isinstance(r, dict) and r.get("ssid")]
    except (OSError, ValueError, AttributeError):
        redes = []
    quitadas = _quitadas()
    for cambio in cambios:
        ssid = cambio.get("ssid") if isinstance(cambio, dict) else None
        if not ssid:
            continue
        redes = [r for r in redes if r["ssid"] != ssid]
        if cambio.get("accion") == "agregar":
            redes.insert(0, {"ssid": ssid, "clave": cambio.get("clave") or ""})
            quitadas.discard(ssid)
        elif cambio.get("accion") == "quitar":
            quitadas.add(ssid)
    with open(WIFI_USB, "w") as f:
        json.dump({"redes": redes[:MAX_REDES]}, f)
    with open(REDES_QUITADAS, "w") as f:
        json.dump(sorted(quitadas), f)
    print("Wi-Fi: redes actualizadas desde la web")
    return True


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
        # Solo el Stick puente lleva la clave; la de la plantilla no cuenta
        self.clave_puente = getattr(secrets, "PUENTE_CLAVE", "")
        if self.clave_puente == EJEMPLO_CLAVE_PUENTE:
            self.clave_puente = ""
        self.rechazos = 0
        self.fallos = 0  # errores de red seguidos
        self.inicio_fallos = None  # ticks del primer error de la racha
        self.ultimo_aviso = None  # último aviso de «sin servidor» para no escribir en cada reintento
        self.perro = None  # watchdog; se asigna al entrar a ejecutar()
        self.etapa = None  # última etapa de red: dns, tcp, tls, leer, escribir…
        self.preferida = _leer_preferida()
        self.red_error = None  # red preferida que falló; se reporta a la web
        self.saltar = None  # red preferida que falló en este arranque: la automática no la vuelve a intentar primero
        self.cambiar = False  # la web eligió otra red: cambiarse en cuanto se pueda
        self.actualizar = None  # versión del firmware que pidió el servidor
        self.saludo_pendiente = None  # versión del saludo de encendido por descargar
        self.saludo_reintento = None  # ticks a partir de los cuales se vuelve a intentar tras un fallo
        self.error_ota = None  # motivo del último fallo al actualizar; se reporta en la señal
        with open(RAIZ, "rb") as f:
            self.raiz = f.read()
        self.led = machine.Pin(getattr(secrets, "LED_PIN", 2), machine.Pin.OUT)
        self.sock = self.crudo = None

    # ── Red ──────────────────────────────────────────────────────────────────────────
    def _comer(self):
        """Alimenta el watchdog antes de una operación que puede tardar (scan, DNS, TLS, lectura)."""
        if self.perro is not None:
            self.perro.feed()

    def conectar(self):
        """Se conecta a la mejor red disponible: primero las conocidas que se ven (de mayor a menor señal), luego
        las conocidas ocultas y al final una red abierta. Así funciona en cualquier lugar con Wi-Fi, sin
        importar a qué computadora o cargador esté conectado el ESP (solo le da energía)."""
        self._comer()
        if self.wlan.isconnected():
            return True
        self._cerrar()  # la conexión TLS de la red anterior ya no sirve
        visibles = {}  # ssid -> (señal, abierta)
        try:
            for r in self.wlan.scan():
                self._comer()
                ssid = r[0].decode("utf-8", "ignore")
                if ssid and (ssid not in visibles or r[3] > visibles[ssid][0]):
                    visibles[ssid] = (r[3], r[4] == 0)
        except OSError:
            pass
        self._comer()
        conocidas = _redes()
        claves = dict(conocidas)
        cerca = sorted((s for s in claves if s in visibles), key=lambda s: -visibles[s][0])
        ocultas = [s for s, _ in conocidas if s not in visibles]
        abiertas = sorted((s for s, (_, abierta) in visibles.items() if abierta and s not in claves),
                          key=lambda s: -visibles[s][0])
        orden = cerca + ocultas + abiertas[:2]
        preferida = self.preferida if self.preferida in claves and self.preferida != self.saltar else None
        if preferida:  # la red elegida en la web va primero; si falla, sigue la automática
            orden = [preferida] + [s for s in orden if s != preferida]
        for ssid in orden:
            self._comer()
            if self._intentar(ssid, claves.get(ssid)):
                if ssid == preferida:
                    self.red_error = None
                return True
            if ssid == preferida:
                self._fallo_preferida()
        return False

    def _fallo_preferida(self):
        print("Wi-Fi: no se pudo usar la red preferida", self.preferida)
        self.red_error = self.saltar = self.preferida

    def _en_preferida(self):
        try:
            return bool(self.preferida) and self.wlan.isconnected() and self.wlan.config("essid") == self.preferida
        except (ValueError, OSError):
            return False

    def cambiar_red(self, perro):
        """Se cambia a la red preferida elegida en la web. Si no conecta o no llega a T-MO por ella, vuelve a la
        conexión automática y avisa a la web."""
        self.cambiar = False
        ssid = self.preferida
        if not ssid or self._en_preferida():
            return
        perro.feed()
        print("Wi-Fi: cambiando a la red elegida en la web:", ssid)
        self._cerrar()
        try:
            self.wlan.disconnect()
        except OSError:
            pass
        llego = False
        if ssid in dict(_redes()) and self._intentar(ssid, dict(_redes()).get(ssid)):
            perro.feed()
            try:
                llego = self.senal() == 200
            except (OSError, ValueError):
                llego = False
        if not llego:
            self._fallo_preferida()
            self._cerrar()
            try:
                self.wlan.disconnect()
            except OSError:
                pass
            perro.feed()
            if self.conectar():
                perro.feed()
                try:
                    self.senal()  # reporta red_error con la red automática
                except (OSError, ValueError):
                    pass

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
        for _ in range(40):  # hasta 10 s por red; se alimenta el watchdog por si hay varias redes
            self._comer()
            if self.wlan.isconnected():
                print("Wi-Fi: conectado a", ssid, self.wlan.ifconfig()[0])
                return True
            time.sleep_ms(250)
        self.wlan.disconnect()
        return False

    def hora(self):
        """Pone la hora del reloj con el servidor de hora de internet. Dos intentos rápidos: si no responde, el puente
        arranca igual y se reintenta más tarde (antes podía tardar hasta ~30 s en arrancar)."""
        for _ in range(2):
            self._comer()
            try:
                ntptime.settime()
                estado.con_hora = True
                return True
            except OSError:
                time.sleep_ms(500)
                self._comer()
        print("Hora: sin respuesta del servidor de hora")
        return False

    # ── HTTPS ────────────────────────────────────────────────────────────────────────
    # Una sola conexión TLS reutilizada (keep-alive): el handshake cuesta ~2 s en el ESP32.
    def _abrir(self, espera):
        self.etapa = "dns"
        self._comer()
        direccion = socket.getaddrinfo(self.host, 443, 0, socket.SOCK_STREAM)[0][-1]
        crudo = socket.socket()
        # La entrada pública (Funnel) a veces tarda en el saludo seguro: se le da más margen que a las lecturas
        crudo.settimeout(ESPERA_REINTENTO if self.fallos else max(espera, ESPERA_CONEXION))
        try:
            self.etapa = "tcp"
            self._comer()
            crudo.connect(direccion)
            self.etapa = "tls"
            self._comer()
            ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
            ctx.verify_mode = ssl.CERT_REQUIRED
            ctx.load_verify_locations(cadata=self.raiz)
            self.sock = ctx.wrap_socket(crudo, server_hostname=self.host)
            self._comer()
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
            self.etapa = "leer"
            self._comer()
            trozo = self.sock.read(min(falta, 2048))
            self._comer()
            if not trozo:
                raise OSError("conexión cerrada a media respuesta")
            partes.append(trozo)
            falta -= len(trozo)
        return b"".join(partes)

    def _intercambio(self, metodo, ruta, datos, espera):
        self.etapa = "escribir"
        self._comer()
        self.crudo.settimeout(espera)
        cabeza = "%s %s HTTP/1.1\r\nHost: %s\r\nUser-Agent: tmo-puente\r\n" % (metodo, ruta, self.host)
        for clave, valor in self._cabeceras():
            cabeza += "%s: %s\r\n" % (clave, valor)
        cabeza += "Content-Type: application/json\r\nContent-Length: %d\r\nConnection: keep-alive\r\n\r\n" % len(datos)
        self.sock.write(cabeza.encode() + datos)
        self._comer()
        self.etapa = "http"
        linea = self.sock.readline()
        if not linea:
            raise OSError("el servidor cerró la conexión")
        estado = int(linea.split()[1])
        largo, trozos, cerrar = None, False, False
        while True:
            self._comer()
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

    def _cabeceras(self):
        """La autorización se arma en cada petición: la clave cambia al vincular el Stick desde la web."""
        cabeceras = [("X-Puente-Clave", self.clave_puente)] if self.clave_puente else []
        if credenciales.clave():
            cabeceras.append(("Authorization", credenciales.autorizacion()))
        return cabeceras

    def pedir(self, metodo, ruta, cuerpo=None, espera=15):
        """Petición HTTPS verificada: (estado, cuerpo en bytes). Si la conexión guardada ya no sirve, abre otra
        y reintenta una vez."""
        datos = json.dumps(cuerpo).encode() if cuerpo is not None else b""
        self.etapa = None
        self._comer()
        for intento in (0, 1):
            nueva = self.sock is None
            try:
                if nueva:
                    self._abrir(espera)
                respuesta = self._intercambio(metodo, ruta, datos, espera)
                self.etapa = None
                return respuesta
            except (OSError, ValueError, IndexError):
                self._cerrar()
                if nueva or intento:
                    raise
        return 0, b""

    def _pedir_local(self, metodo, ruta, cuerpo, espera):
        """Petición HTTP al servidor de desarrollo. La clave del puente solo viaja por HTTPS hacia la IA."""
        datos = json.dumps(cuerpo).encode() if cuerpo is not None else b""
        host, puerto = self.local
        autorizacion = "Authorization: %s\r\n" % credenciales.autorizacion() if credenciales.clave() else ""
        cabeza = ("%s %s HTTP/1.1\r\nHost: %s:%d\r\nUser-Agent: tmo-puente\r\n%s"
                  "Content-Type: application/json\r\nContent-Length: %d\r\nConnection: close\r\n\r\n"
                  % (metodo, ruta, host, puerto, autorizacion, len(datos)))
        s = socket.socket()
        s.settimeout(espera)
        self.etapa = "dns"
        self._comer()
        try:
            self.etapa = "tcp"
            self._comer()
            s.connect(socket.getaddrinfo(host, puerto, 0, socket.SOCK_STREAM)[0][-1])
            self.etapa = "escribir"
            self._comer()
            s.sendall(cabeza.encode() + datos)
            self.etapa = "leer"
            partes = []
            while True:
                self._comer()
                trozo = s.recv(2048)
                if not trozo:
                    break
                partes.append(trozo)
            self.etapa = None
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

    # ── Vinculación y ajustes ─────────────────────────────────────────────────────────
    def vincular(self, perro):
        """Pide códigos hasta que alguien vincula el Stick en la web. Mientras, la pantalla muestra el código."""
        estado.puente = "Sin vincular"
        identificador = credenciales.identificador()
        print("Vinculación: esperando código para", identificador)
        while credenciales.clave() is None:
            perro.feed()
            if not self.conectar():
                time.sleep(3)
                continue
            try:
                codigo, cuerpo = self.servidor("POST", "/api/dispositivo/vincular/iniciar/",
                                               {"identificador": identificador})
                if codigo != 200:
                    print("Vinculación: el servidor respondió", codigo, cuerpo[:120])
                    time.sleep(10)
                    continue
                datos = json.loads(cuerpo)
                numero = str(datos["codigo"])
                fin = time.ticks_add(time.ticks_ms(), int(datos.get("expira_en", 600)) * 1000)
            except (OSError, ValueError, KeyError, TypeError) as e:
                print("Vinculación:", e)
                time.sleep(5)
                continue
            estado.codigo = numero
            try:
                if self._esperar_vinculo(perro, identificador, numero, fin):
                    print("Vinculación: listo")
                    self._cerrar()  # la conexión guardada se abrió sin autorización
                    self.rechazos = 0
                    estado.puente = "Iniciando"
                    return
            finally:
                estado.codigo = None

    def _esperar_vinculo(self, perro, identificador, numero, fin):
        """True cuando el servidor entrega la clave; False si el código expiró y hay que pedir otro."""
        while time.ticks_diff(fin, time.ticks_ms()) > 0:
            perro.feed()
            time.sleep(CONSULTA_VINCULO_S)
            try:
                codigo, cuerpo = self.servidor("POST", "/api/dispositivo/vincular/estado/",
                                               {"identificador": identificador, "codigo": numero})
                if codigo in (404, 410):
                    return False
                if codigo != 200:
                    continue
                datos = json.loads(cuerpo)
            except (OSError, ValueError) as e:
                print("Vinculación:", e)
                continue
            if datos.get("estado") == "vinculado" and datos.get("clave"):
                credenciales.guardar_clave(datos["clave"])
                return True
            if datos.get("estado") == "expirado":
                return False
        return False

    def _red(self):
        """Red actual para la web: nombre y señal en dBm. Sin IP."""
        try:
            return {"ssid": self.wlan.config("essid"), "senal": self.wlan.status("rssi")}
        except (ValueError, OSError):
            return None

    def senal(self):
        """Señal de cada minuto (o en cuanto el servidor avisa con 205): reporta la red y recibe ajustes y redes."""
        cuerpo = {"redes": [s for s, _ in _redes()], "red_error": self.red_error, "version": leer_version()}
        if self.error_ota:
            cuerpo["error_actualizacion"] = self.error_ota
        red = self._red()
        if red:
            cuerpo["red"] = red
        codigo, respuesta = self.servidor("POST", "/api/dispositivo/conexion/", cuerpo)
        if codigo == 200:
            self.error_ota = None  # ya quedó reportado
            try:
                datos = json.loads(respuesta)
                if credenciales.aplicar_ajustes(datos.get("ajustes")):
                    print("Ajustes:", credenciales.ajustes)
                    estado.reaccion = "feliz"  # la carita celebra el cambio que se hizo en la web
                    estado.actividad = time.ticks_ms()
                pedida = (datos.get("actualizar") or {}).get("version") if isinstance(datos.get("actualizar"),
                                                                                       dict) else None
                if pedida and pedida != leer_version():
                    self.actualizar = pedida
                version_saludo = datos.get("saludo_version")
                if isinstance(version_saludo, str) and version_saludo and version_saludo != saludo.version_guardada():
                    self.saludo_pendiente = version_saludo
                if aplicar_cambios_de_red(datos.get("redes")):
                    self.servidor("POST", "/api/dispositivo/conexion/", {"redes": [s for s, _ in _redes()]})
                if "red_preferida" in datos and datos["red_preferida"] != self.preferida:
                    self.preferida = datos["red_preferida"] or None
                    _guardar_preferida(self.preferida)
                    self.red_error = self.saltar = None
                    print("Wi-Fi: red preferida", self.preferida or "automática")
                    self.cambiar = bool(self.preferida) and not self._en_preferida()
            except (ValueError, AttributeError, OSError):
                pass
        return codigo

    # ── Actualización por Wi-Fi ──────────────────────────────────────────────────────
    def actualizar_firmware(self, perro):
        """Descarga la versión que pidió el servidor y, solo si todo llegó bien, la instala y reinicia."""
        pedida, self.actualizar = self.actualizar, None
        descargados = []
        estado.actualizando, estado.progreso = True, 0.0
        registro.anotar("ota_inicio", version=pedida, libre=gc.mem_free())
        print("Actualización: descargando", pedida)
        try:
            if self.local:
                raise ValueError("no disponible con servidor local")
            codigo, cuerpo = self.servidor("GET", "/api/dispositivo/firmware/", espera=20)
            if codigo != 200:
                raise ValueError("lista %d" % codigo)
            lista = json.loads(cuerpo)
            del cuerpo
            archivos = lista["archivos"]
            if not archivos:
                raise ValueError("lista vacía")
            for a in archivos:
                if not _ruta_valida(a.get("ruta")):
                    raise ValueError("ruta no permitida")
            gc.collect()
            for i, a in enumerate(archivos):
                perro.feed()
                destino = "/" + a["ruta"] + ".nuevo"
                descargados.append(destino)
                self._descargar(a["ruta"], destino, int(a["tamano"]), a["sha256"], perro)
                estado.progreso = (i + 1) / len(archivos)
            for a in archivos:  # todo llegó bien: se pone encima
                final = "/" + a["ruta"]
                if a["ruta"].startswith("tmo/"):
                    try:
                        os.mkdir("/tmo")
                    except OSError:
                        pass
                try:
                    os.rename(final + ".nuevo", final)
                except OSError:  # algunos sistemas de archivos no reemplazan al renombrar
                    _borrar(final)
                    os.rename(final + ".nuevo", final)
            with open(VERSION, "w") as f:
                f.write(lista.get("version") or pedida)
            print("Actualización: instalada", lista.get("version") or pedida, "; reiniciando")
            registro.anotar("ota_instalada", version=lista.get("version") or pedida)
            time.sleep_ms(300)
            machine.reset()
        except Exception as e:  # noqa: cualquier falla deja la versión actual intacta
            for ruta in descargados:
                _borrar(ruta)
            self.error_ota = ("%s" % e)[:80] or type(e).__name__
            registro.anotar("ota_fallo", error=self.error_ota)
            print("Actualización: falló:", self.error_ota)
            self._cerrar()
        finally:
            estado.actualizando = False
            gc.collect()

    def descargar_saludo(self, perro):
        """Descarga los audios del saludo de encendido y, solo si todos llegaron bien, los guarda. Si la voz del
        servidor no está lista (503) o algo falla, conserva el saludo anterior y lo vuelve a intentar en 5 minutos."""
        pedida, self.saludo_pendiente = self.saludo_pendiente, None
        descargados = []
        registro.anotar("saludo_descarga", version=pedida, libre=gc.mem_free())
        try:
            if self.local:
                return  # con servidor de desarrollo no se descarga
            perro.feed()
            codigo, cuerpo = self.servidor("GET", "/api/dispositivo/saludo/", espera=60)  # la 1.ª vez el servidor lo genera
            if codigo != 200:
                raise ValueError("lista %d" % codigo)
            lista = json.loads(cuerpo)
            del cuerpo
            nombres = []
            saludo.preparar_carpeta()
            for s in lista["saludos"]:
                nombre = s.get("franja")
                if nombre not in saludo.FRANJAS:
                    raise ValueError("franja no permitida")
                perro.feed()
                destino = "%s/%s.pcm.nuevo" % (saludo.CARPETA, nombre)
                descargados.append(destino)
                self._descargar(nombre, destino, int(s["tamano"]), s["sha256"], perro,
                                url="/api/dispositivo/saludo/audio/?franja=" + nombre)
                nombres.append(nombre)
            saludo.instalar(nombres, lista.get("version") or pedida)
            descargados = []
            registro.anotar("saludo_guardado", version=lista.get("version") or pedida)
            print("Saludo: guardado", lista.get("version") or pedida)
        except Exception as e:  # noqa: el saludo nunca debe tumbar al puente
            registro.anotar("saludo_fallo", error=str(e)[:80])
            print("Saludo: no se pudo descargar:", e)
            self.saludo_reintento = time.ticks_add(time.ticks_ms(), REINTENTO_SALUDO_MS)
            self.saludo_pendiente = pedida
            self._cerrar()
        finally:
            for ruta in descargados:
                saludo.borrar(ruta)
            gc.collect()

    def _descargar(self, ruta, destino, tamano, sha256, perro, url=None):
        """GET del archivo, escrito por trozos de 4 KB directo a `destino`, verificando tamaño y SHA-256. Sin `url`
        descarga un archivo del firmware; con `url`, esa ruta del servidor (p. ej. un audio del saludo)."""
        if self.sock is None:
            self._abrir(20)
        self.crudo.settimeout(20)
        cabeza = ("GET %s HTTP/1.1\r\nHost: %s\r\nUser-Agent: tmo-puente\r\n"
                  % (url or "/api/dispositivo/firmware/archivo/?ruta=" + ruta, self.host))
        for clave, valor in self._cabeceras():
            cabeza += "%s: %s\r\n" % (clave, valor)
        self.sock.write((cabeza + "Connection: keep-alive\r\n\r\n").encode())
        linea = self.sock.readline()
        if not linea:
            raise OSError("el servidor cerró la conexión")
        codigo = int(linea.split()[1])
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
        if codigo != 200:
            self._cerrar()
            raise ValueError("%s: %d" % (ruta, codigo))
        resumen = hashlib.sha256()
        total = 0
        bufer = bytearray(TROZO_DESCARGA)
        vista = memoryview(bufer)
        with open(destino, "wb") as f:

            def copiar(n):
                nonlocal total
                while n > 0:
                    leido = self.sock.readinto(vista[:min(n, TROZO_DESCARGA)])
                    if not leido:
                        raise OSError("descarga cortada")
                    f.write(vista[:leido])
                    resumen.update(vista[:leido])
                    total += leido
                    n -= leido
                    perro.feed()

            if trozos:
                while True:
                    tam = int(self.sock.readline().split(b";")[0].strip(), 16)
                    if tam == 0:
                        self.sock.readline()
                        break
                    copiar(tam)
                    self.sock.readline()
            elif largo is not None:
                copiar(largo)
            else:
                raise ValueError("%s: sin tamaño" % ruta)
        if cerrar:
            self._cerrar()
        if total != tamano:
            raise ValueError("%s: tamaño %d de %d" % (ruta, total, tamano))
        if binascii.hexlify(resumen.digest()).decode() != str(sha256).lower():
            raise ValueError("%s: no coincide el SHA-256" % ruta)

    def rechazado(self, codigo, perro):
        """Cuenta los 401: con MAX_RECHAZOS seguidos olvida la clave y vuelve a pedir código."""
        if codigo != 401:
            self.rechazos = 0
            return
        self.rechazos += 1
        if self.rechazos >= MAX_RECHAZOS:
            print("Vinculación: el servidor ya no reconoce la clave")
            credenciales.borrar_clave()
            saludo.olvidar()  # el saludo llevaba el nombre del dueño anterior
            self._cerrar()
            self.vincular(perro)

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
        # Se alimenta en cada etapa de red. Un cuelgue real sigue reiniciando, pero una red lenta ya no.
        self.perro = perro = machine.WDT(timeout=180000)
        registro.anotar("wdt_inicio", timeout=180)
        while not self.conectar():
            perro.feed()
            time.sleep(5)
        registro.anotar("red_conectada", host=self.host)
        con_hora = False
        for intento in range(INTENTOS_HORA):  # antes se esperaba la hora sin límite y el puente no arrancaba
            perro.feed()
            con_hora = self.hora()
            if con_hora:
                break
            if intento < INTENTOS_HORA - 1:
                time.sleep(5)
        ultimo_intento_hora = time.ticks_ms()
        if credenciales.clave() is None:
            self.vincular(perro)
        print("Puente de Tmo-T AI listo en", self.host, "" if con_hora else "(sin hora; se reintentará)")
        self.fallos = 0
        self.inicio_fallos = None
        ultima_senal = time.ticks_add(time.ticks_ms(), -SENAL_MS)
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
                if time.ticks_diff(time.ticks_ms(), ultima_senal) >= SENAL_MS:
                    ultima_senal = time.ticks_ms()
                    self.rechazado(self.senal(), perro)
                    perro.feed()
                if self.cambiar:
                    self.cambiar_red(perro)
                    continue
                # Descargar por Wi-Fi mientras la bocina suena suma corriente y puede reiniciar el Stick: se espera
                if self.actualizar and not estado.hablando:
                    self.actualizar_firmware(perro)
                    continue
                if self.saludo_pendiente and not estado.hablando and (self.saludo_reintento is None
                                              or time.ticks_diff(time.ticks_ms(), self.saludo_reintento) >= 0):
                    self.saludo_reintento = None
                    self.descargar_saludo(perro)
                    continue
                codigo, cuerpo = self.servidor("GET", "/api/dispositivo/puente/tomar/", espera=ESPERA_TOMAR)
                self.rechazado(codigo, perro)
                if self.fallos:
                    edad = (time.ticks_diff(time.ticks_ms(), self.inicio_fallos) // 1000
                            if self.inicio_fallos is not None else 0)
                    registro.anotar("red_recuperada", fallos=self.fallos, edad_s=edad)
                self.fallos = 0
                self.inicio_fallos = None
                self.ultimo_aviso = None
                self.etapa = None
                if codigo == 401:  # rechazado() ya decidió si hay que volver a vincular
                    estado.puente = "Sin vincular"
                    time.sleep(2)
                    continue
                # 403: el servidor lo reconoce pero no es el puente de la IA; para la pantalla está conectado
                estado.puente = "Conectado" if codigo in (200, 204, 403) else "Rechazado %d" % codigo
                if codigo == 200:
                    self.atender(json.loads(cuerpo))
                elif codigo == 205:  # cambiaron los ajustes o las redes en la web: se piden ya, sin esperar el minuto
                    ultima_senal = time.ticks_ms()
                    self.rechazado(self.senal(), perro)
                elif codigo not in (204, 403):  # 403 es normal en un Stick que no es puente: no se anota
                    print("Servidor:", codigo, cuerpo[:120])
                    time.sleep(5)
            except (OSError, ValueError) as e:
                estado.puente = "Sin servidor"
                ahora = time.ticks_ms()
                self.fallos += 1
                if self.inicio_fallos is None:
                    self.inicio_fallos = ahora
                    self.ultimo_aviso = None
                print("Error de red:", e)
                self._cerrar()
                if self.fallos in (1, FALLOS_RECONECTAR, 6, 12, 30):
                    registro.anotar("red_fallo", fallos=self.fallos, etapa=self.etapa or "?",
                                    error=str(e)[:80])
                if self.ultimo_aviso is None or time.ticks_diff(ahora, self.ultimo_aviso) >= SIN_SERVIDOR_MS:
                    registro.anotar("red_sin_servidor", fallos=self.fallos,
                                    edad_s=time.ticks_diff(ahora, self.inicio_fallos) // 1000,
                                    etapa=self.etapa or "?", error=str(e)[:80])
                    self.ultimo_aviso = ahora
                if self.fallos >= FALLOS_RECONECTAR:
                    if self._en_preferida():
                        self._fallo_preferida()  # la red preferida no llega a T-MO: se vuelve a la automática
                    print("Red: rehaciendo el Wi-Fi")
                    try:
                        self.wlan.disconnect()
                    except OSError:
                        pass
                    gc.collect()
                    continue  # conectar() vuelve a elegir red al inicio del ciclo
                time.sleep(min(2 * self.fallos, MAX_ESPERA_RED))


def ejecutar():
    Puente().ejecutar()
