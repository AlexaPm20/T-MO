"""Envía al servidor el audio dictado en el Stick y regresa la respuesta del agente."""
import gc
import json
import select
import socket
import ssl
import time
import _thread

import secrets

from . import credenciales
from .puente import RAIZ

VOZ_LOCAL = "/voz_local.json"  # solo para pruebas: {"host": "<IP>", "puerto": 8000}
RUTA = "/api/dispositivo/voz/"
RUTA_NUEVA = "/api/dispositivo/conversacion/nueva/"
RUTA_ESCUCHANDO = "/api/dispositivo/escuchando/"
ESPERA = 75
BLOQUE = 2048
PAUSA_ESPERA_MS = 30
MAX_AUDIO_HABLA = 22050 * 2 * 90  # hasta 90 s de voz (mono, 16 bits), unos 4 MB de la PSRAM
BLOQUE_REPRODUCIR = 4096

conversacion = None
esperando = None  # función que la interfaz pone para animar la carita mientras llega la respuesta
LATIDO_MS = 150


def _esperar(crudo):
    """Espera a que llegue la respuesta durmiendo a ratos. Una lectura bloqueante no suelta el turno y el puente,
    que corre en el otro hilo, no podría llevar a la IA la pregunta que este mismo Stick acaba de hacer."""
    sondeo = select.poll()
    sondeo.register(crudo, select.POLLIN)
    fin = time.ticks_add(time.ticks_ms(), ESPERA * 1000)
    latido = time.ticks_ms()
    while not sondeo.poll(0):
        if time.ticks_diff(fin, time.ticks_ms()) <= 0:
            raise OSError("sin respuesta del servidor")
        if esperando is not None and time.ticks_diff(time.ticks_ms(), latido) >= LATIDO_MS:
            latido = time.ticks_ms()
            try:
                esperando()
            except Exception:  # la animación nunca debe cortar la petición
                pass
        time.sleep_ms(PAUSA_ESPERA_MS)


def _destino_local():
    try:
        with open(VOZ_LOCAL) as f:
            datos = json.load(f)
        return datos["host"], int(datos.get("puerto", 8000))
    except (OSError, ValueError, KeyError):
        return None


def _aviso_escuchando(activo):
    """Aviso ligero al servidor, en su propio hilo: el botón y la grabación no esperan a la red."""
    try:
        conexion, host, crudo = _abrir(_destino_local())
        try:
            datos = json.dumps({"activo": activo}).encode()
            cabeza = ("POST %s HTTP/1.1\r\nHost: %s\r\nUser-Agent: tmo-stick\r\nAuthorization: %s\r\n"
                      "Content-Type: application/json\r\nContent-Length: %d\r\nConnection: close\r\n\r\n"
                      % (RUTA_ESCUCHANDO, host, credenciales.autorizacion(), len(datos)))
            conexion.write(cabeza.encode() + datos)
        finally:
            conexion.close()
    except Exception:
        pass


def avisar_escuchando(activo=True):
    """Arranca el aviso sin bloquear; si el Stick no puede abrir el hilo, la voz sigue funcionando igual."""
    try:
        _thread.start_new_thread(_aviso_escuchando, (activo,))
    except Exception:
        pass


_certificado = None


def _raiz():
    """Certificados raíz, leídos de la flash una sola vez (antes en cada pregunta y cada respuesta en voz)."""
    global _certificado
    if _certificado is None:
        with open(RAIZ, "rb") as f:
            _certificado = f.read()
    return _certificado


def _abrir(local):
    host, puerto = local or (secrets.PUENTE_HOST, 443)
    crudo = socket.socket()
    crudo.settimeout(ESPERA)
    try:
        crudo.connect(socket.getaddrinfo(host, puerto, 0, socket.SOCK_STREAM)[0][-1])
        if local:
            return crudo, "%s:%d" % (host, puerto), crudo
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        ctx.verify_mode = ssl.CERT_REQUIRED
        ctx.load_verify_locations(cadata=_raiz())
        return ctx.wrap_socket(crudo, server_hostname=host), host, crudo
    except Exception:
        crudo.close()
        raise


def _sin_trozos(cuerpo):
    partes = []
    while cuerpo:
        linea, _, resto = cuerpo.partition(b"\r\n")
        tam = int(linea.split(b";")[0], 16)
        if tam == 0:
            break
        partes.append(resto[:tam])
        cuerpo = resto[tam + 2:]
    return b"".join(partes)


def _intercambio(audio, ruta=RUTA):
    conexion, host, crudo = _abrir(_destino_local())
    try:
        if ruta == RUTA and conversacion:
            ruta = RUTA + ("?conversacion=%s" % conversacion)
        cabeza = ("POST %s HTTP/1.1\r\nHost: %s\r\nUser-Agent: tmo-stick\r\nAuthorization: %s\r\n"
                  "Content-Type: application/octet-stream\r\nContent-Length: %d\r\nConnection: close\r\n\r\n"
                  % (ruta, host, credenciales.autorizacion(), len(audio)))
        conexion.write(cabeza.encode())
        vista = memoryview(audio)
        for i in range(0, len(vista), BLOQUE):
            conexion.write(vista[i:i + BLOQUE])
        _esperar(crudo)
        partes = []
        while True:
            try:
                trozo = conexion.read(BLOQUE)
            except OSError:
                if partes:  # el servidor ya cerró la conexión segura
                    break
                raise
            if not trozo:
                break
            partes.append(trozo)
    finally:
        conexion.close()
    encabezados, _, cuerpo = b"".join(partes).partition(b"\r\n\r\n")
    estado = int(encabezados.split(None, 2)[1])
    if b"chunked" in encabezados.lower():
        cuerpo = _sin_trozos(cuerpo)
    return estado, cuerpo


def _recibir(conexion):
    """Entrega el cuerpo de la respuesta conforme llega, con o sin codificación por trozos."""
    bufer = b""
    while b"\r\n\r\n" not in bufer:
        trozo = conexion.read(512)
        if not trozo:
            return 0, iter(())
        bufer += trozo
    encabezados, _, resto = bufer.partition(b"\r\n\r\n")
    estado = int(encabezados.split(None, 2)[1])
    por_trozos = b"chunked" in encabezados.lower()

    def leer():
        try:
            return conexion.read(BLOQUE)
        except OSError:  # el servidor cerró la conexión segura
            return b""

    def directo():
        if resto:
            yield resto
        while True:
            trozo = leer()
            if not trozo:
                return
            yield trozo

    def sin_trozos():
        pendiente = resto
        while True:
            while b"\r\n" not in pendiente:
                trozo = leer()
                if not trozo:
                    return
                pendiente += trozo
            linea, _, pendiente = pendiente.partition(b"\r\n")
            tam = int(linea.split(b";")[0], 16)
            if tam == 0:
                return
            while len(pendiente) < tam + 2:
                trozo = leer()
                if not trozo:
                    if pendiente[:tam]:
                        yield pendiente[:tam]
                    return
                pendiente += trozo
            yield pendiente[:tam]
            pendiente = pendiente[tam + 2:]

    return estado, (sin_trozos() if por_trozos else directo())


def _descargar(texto, seguir):
    """Descarga completa la respuesta en voz. Regresa el audio (bytearray) o None si se interrumpió o falló."""
    conexion = None
    audio = bytearray()
    try:
        conexion, host, crudo = _abrir(_destino_local())
        datos = json.dumps({"texto": texto}).encode()
        cabeza = ("POST %s HTTP/1.1\r\nHost: %s\r\nUser-Agent: tmo-stick\r\nAuthorization: %s\r\n"
                  "Content-Type: application/json\r\nContent-Length: %d\r\nConnection: close\r\n\r\n"
                  % (RUTA + "hablar/", host, credenciales.autorizacion(), len(datos)))
        conexion.write(cabeza.encode() + datos)
        _esperar(crudo)
        estado, cuerpo = _recibir(conexion)
        if estado != 200:
            return None
        for trozo in cuerpo:
            if not seguir():
                return None
            audio.extend(trozo)
            if len(audio) >= MAX_AUDIO_HABLA:
                break
    except (OSError, ValueError, IndexError):
        if not audio:  # si se cortó a la mitad, se reproduce lo que alcanzó a llegar
            return None
    finally:
        if conexion is not None:
            conexion.close()
    return audio


def hablar(texto, escribir, seguir):
    """Descarga completa la respuesta en voz y después la pasa a `escribir`. Así el Wi-Fi ya terminó cuando suena la
    bocina (juntos piden más corriente de la que llega y el Stick se reiniciaba) y la voz no se corta si la red se
    atrasa. Se interrumpe cuando `seguir()` regresa False. Regresa True si terminó de hablar. Al salir, el audio se
    libera de la memoria."""
    audio = _descargar(texto, seguir)
    if not audio:
        gc.collect()
        return False
    try:
        vista = memoryview(audio)
        fin = len(audio) & ~1  # las muestras son de 2 bytes
        for inicio in range(0, fin, BLOQUE_REPRODUCIR):
            if not seguir():
                return False
            escribir(vista[inicio:min(inicio + BLOQUE_REPRODUCIR, fin)])
        return True
    finally:
        vista = audio = None
        gc.collect()


def nueva_conversacion():
    """Pide al servidor una conversación nueva para el botón B; la anterior queda en el historial."""
    global conversacion
    try:
        estado, cuerpo = _intercambio(b"", RUTA_NUEVA)
    except (OSError, ValueError, IndexError):
        return False
    if estado != 200:
        return False
    try:
        nueva = json.loads(cuerpo).get("conversacion")
    except (TypeError, ValueError):
        return False
    if not nueva:
        return False
    conversacion = nueva
    return True


def enviar(audio):
    """Regresa {texto, respuesta, confirmar, codigo}. Los fallos de red se devuelven como una respuesta para mostrar."""
    global conversacion
    try:
        estado, cuerpo = _intercambio(audio)
    except (OSError, ValueError, IndexError):
        return {"texto": "", "respuesta": "Sin conexion con T-MO. Intenta de nuevo.", "confirmar": False,
                "codigo": "sin_conexion"}
    try:
        datos = json.loads(cuerpo)
    except ValueError:
        mensaje = "La voz aun no esta instalada en el servidor." if estado == 404 else "Error del servidor: %d" % estado
        return {"texto": "", "respuesta": mensaje, "confirmar": False, "codigo": "voz_no_instalada"}
    if estado == 401:  # el puente lo confirma con el servidor y, si sigue igual, vuelve a pedir código
        datos["respuesta"] = "El dispositivo no esta vinculado."
        datos["codigo"] = "no_vinculado"
    conversacion = datos.get("conversacion") or conversacion
    return datos
