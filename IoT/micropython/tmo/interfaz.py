"""Interfaz del Stick: pantalla, botones y red propia. Corre en su propio hilo para no frenar al puente.

Si algo de este módulo falla, el puente sigue atendiendo: los errores se quedan aquí.
"""
import binascii
import gc
import json
import os
import socket
import time

import _thread
import network

from . import estado, voz
from .pantalla import AMBAR, AZUL, BLANCO, GRIS, NEGRO, ROJO, VERDE, Pantalla
from .placa import Placa, a_estereo

RED_PROPIA = "TMO-StickS3"
ARCHIVO_CLAVE = "/ap.json"
WIFI_USB = "/wifi_usb.json"
MAX_REDES = 10
PREFIJO_RED_PROPIA = "192.168.4."
PILA_HILO = 24576  # la conexión segura de la voz necesita más pila
PAUSA_MS = 50
UMBRAL_VOZ_MS = 400
MAX_VOZ_MS = 8000
MIN_AUDIO_BYTES = 16000
AVISO_MS = 1500
COLUMNAS, LINEAS = 29, 8
BLOQUE_HABLA = 2048
SIN_HABLA = ("sin_conexion", "voz_no_instalada", "voz_ocupada", "voz_en_pausa", "voz_error")
REFRESCO_MS = 2000
ATENUAR_MS = 45000
ESTABLE_MS = 60000
BRILLO_ACTIVO, BRILLO_BAJO = 70, 12
PAGINAS = 2
FORMULARIO = """<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>T-MO Stick</title><body style="font-family:sans-serif;max-width:420px;margin:32px auto;padding:0 16px">
<h2>T-MO Stick</h2><p>{aviso}</p><form method=post action=/guardar>
<p><label>Red Wi-Fi<br><input name=ssid required maxlength=32 style="width:100%;padding:8px"></label></p>
<p><label>Contrase&ntilde;a<br><input name=clave type=password maxlength=63 style="width:100%;padding:8px"></label></p>
<button style="padding:10px 18px">Guardar y reiniciar</button></form>"""


def _clave_propia():
    try:
        with open(ARCHIVO_CLAVE) as f:
            return json.load(f)["clave"]
    except (OSError, ValueError, KeyError):
        clave = binascii.hexlify(os.urandom(5)).decode()
        with open(ARCHIVO_CLAVE, "w") as f:
            json.dump({"clave": clave}, f)
        return clave


def _decodificar(valor):
    salida, i = bytearray(), 0
    crudo = valor.replace("+", " ").encode()
    while i < len(crudo):
        if crudo[i] == 37 and i + 2 < len(crudo):
            try:
                salida.append(int(crudo[i + 1:i + 3], 16))
                i += 3
                continue
            except ValueError:
                pass
        salida.append(crudo[i])
        i += 1
    return salida.decode("utf-8", "ignore")


def _partir(texto):
    """Divide el texto en líneas que caben a lo ancho de la pantalla."""
    lineas, actual = [], ""
    for palabra in str(texto).replace("**", "").split():
        while len(palabra) > COLUMNAS:
            if actual:
                lineas.append(actual)
                actual = ""
            lineas.append(palabra[:COLUMNAS])
            palabra = palabra[COLUMNAS:]
        if actual and len(actual) + 1 + len(palabra) > COLUMNAS:
            lineas.append(actual)
            actual = palabra
        else:
            actual = actual + " " + palabra if actual else palabra
    return lineas + [actual] if actual else lineas


class Interfaz:
    def __init__(self):
        self.placa = Placa()
        self.pantalla = Pantalla()
        self.sta = network.WLAN(network.STA_IF)
        self.clave = _clave_propia()
        self.ap = network.WLAN(network.AP_IF)
        self.ap.active(True)
        self.ap.config(essid=RED_PROPIA, password=self.clave, authmode=network.AUTH_WPA2_PSK)
        self.servidor = socket.socket()
        self.servidor.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self.servidor.bind(("0.0.0.0", 80))
        self.servidor.listen(2)
        self.servidor.setblocking(False)
        self.pagina = 0
        self.actividad = time.ticks_ms()
        self.anterior = (1, 1)
        self.pulsado_desde = None
        self.respuesta = []  # líneas (texto, tinta) de la última respuesta de voz
        self.linea = 0

    # ── Pantalla ─────────────────────────────────────────────────────────────────────
    def aviso(self, titulo, detalle, tinta):
        p = self.pantalla
        p.limpiar(NEGRO)
        p.fb.fill_rect(0, 0, 240, 26, AZUL)
        p.texto(8, 5, "T-MO", BLANCO, 2)
        p.texto(8, 50, titulo, tinta, 3)
        p.texto(8, 96, detalle, GRIS)
        p.mostrar()

    def dibujar_respuesta(self):
        p = self.pantalla
        p.limpiar(NEGRO)
        p.fb.fill_rect(0, 0, 240, 22, AZUL)
        p.texto(8, 7, "Respuesta", BLANCO)
        total = max(1, (len(self.respuesta) + LINEAS - 1) // LINEAS)
        p.texto(190, 7, "%d/%d" % (self.linea // LINEAS + 1, total), BLANCO)
        for i, (texto, tinta) in enumerate(self.respuesta[self.linea:self.linea + LINEAS]):
            p.texto(4, 28 + i * 13, texto, tinta)
        p.mostrar()

    def dibujar(self):
        if self.respuesta:
            self.dibujar_respuesta()
            return
        p = self.pantalla
        p.limpiar(NEGRO)
        p.fb.fill_rect(0, 0, 240, 26, AZUL)
        p.texto(8, 5, "T-MO", BLANCO, 2)
        mv = self.placa.bateria_mv()
        p.texto(150, 9, "USB" if self.placa.con_usb() else "%d.%dV" % (mv // 1000, mv // 100 % 10), BLANCO)
        if self.pagina == 0:
            conectado = self.sta.isconnected()
            p.texto(8, 36, "Wi-Fi", GRIS)
            p.texto(8, 48, self.sta.config("ssid") if conectado else "Sin conexion", VERDE if conectado else ROJO, 2)
            p.texto(8, 72, self.sta.ifconfig()[0] if conectado else "-", BLANCO)
            p.texto(8, 90, "Agente", GRIS)
            tinta = VERDE if estado.puente == "Conectado" else AMBAR
            p.texto(8, 102, estado.puente, tinta, 2)
        else:
            p.texto(8, 36, "Red propia", GRIS)
            p.texto(8, 48, RED_PROPIA, VERDE, 2)
            p.texto(8, 72, "Clave: " + self.clave, BLANCO)
            p.texto(8, 90, "Configura en", GRIS)
            p.texto(8, 102, self.ap.ifconfig()[0], BLANCO, 2)
        p.mostrar()

    def despertar(self):
        self.actividad = time.ticks_ms()
        self.pantalla.brillo(BRILLO_ACTIVO)

    def botones(self):
        """Botón A: pulsación corta, pitido; mantenido, voz. Botón B: cambia de página o avanza la respuesta."""
        a, b = self.placa.boton_a.value(), self.placa.boton_b.value()
        previo_a, previo_b = self.anterior
        self.anterior = (a, b)
        cambio = False
        if previo_a == 1 and a == 0:
            self.pulsado_desde = time.ticks_ms()
        elif a == 0 and self.pulsado_desde is not None:
            if time.ticks_diff(time.ticks_ms(), self.pulsado_desde) >= UMBRAL_VOZ_MS:
                self.pulsado_desde = None
                self.despertar()
                self.conversar()
                self.anterior = (self.placa.boton_a.value(), self.placa.boton_b.value())
                return True
        elif previo_a == 0 and a == 1 and self.pulsado_desde is not None:
            self.pulsado_desde = None
            self.despertar()
            self.placa.tono()
            cambio = True
        if previo_b == 1 and b == 0:
            self.despertar()
            self.pasar()
            cambio = True
        return cambio

    def pasar(self):
        if not self.respuesta:
            self.pagina = (self.pagina + 1) % PAGINAS
            return
        self.linea += LINEAS
        if self.linea >= len(self.respuesta):
            self.respuesta, self.linea = [], 0

    # ── Voz ──────────────────────────────────────────────────────────────────────────
    def conversar(self):
        placa = self.placa
        self.respuesta, self.linea = [], 0
        gc.collect()  # cada pregunta empieza con la memoria del audio anterior liberada
        self.aviso("Escuchando", "Suelta el boton al terminar", VERDE)
        placa.tono(1200, 90)
        audio = placa.grabar(MAX_VOZ_MS, lambda: placa.boton_a.value() == 0)
        placa.tono(700, 90)
        if len(audio) < MIN_AUDIO_BYTES:
            self.aviso("Muy corto", "Manten el boton mientras hablas", AMBAR)
            time.sleep_ms(AVISO_MS)
            return
        self.aviso("Pensando", "Un momento...", AMBAR)
        resultado = voz.enviar(audio)
        del audio
        gc.collect()
        lineas = [("> " + l, GRIS) for l in _partir(resultado.get("texto") or "")]
        lineas += [(l, BLANCO) for l in _partir(resultado.get("respuesta") or "Sin respuesta.")]
        if resultado.get("confirmar"):
            lineas += [("Manten el boton: di si o no", VERDE)]
        self.respuesta, self.linea = lineas, 0
        self.dibujar_respuesta()
        if resultado.get("codigo") in SIN_HABLA or not resultado.get("respuesta"):
            placa.tono(990, 70)
            return
        self.decir(resultado["respuesta"])

    def decir(self, texto):
        """Lee la respuesta en voz alta mientras llega. Cualquier botón la interrumpe."""
        placa = self.placa
        estereo = bytearray(BLOQUE_HABLA * 2)

        def escribir(trozo):
            for inicio in range(0, len(trozo), BLOQUE_HABLA):
                parte = trozo[inicio:inicio + BLOQUE_HABLA]
                a_estereo(parte, estereo, len(parte) // 2)
                salida.write(memoryview(estereo)[:len(parte) * 2])

        def seguir():
            return placa.boton_a.value() == 1 and placa.boton_b.value() == 1

        self.pantalla.brillo(BRILLO_BAJO)  # menos consumo mientras suena la bocina
        salida = placa.abrir_bocina()
        try:
            voz.hablar(texto, escribir, seguir)
        finally:
            placa.cerrar_bocina(salida)
            estereo = None
            gc.collect()
            self.pantalla.brillo(BRILLO_ACTIVO)

    # ── Portal de configuración ──────────────────────────────────────────────────────
    def portal(self):
        try:
            cliente, origen = self.servidor.accept()
        except OSError:
            return
        try:
            cliente.settimeout(3)
            if origen[0].startswith(PREFIJO_RED_PROPIA):  # solo desde la red propia del Stick
                self._atender(cliente)
        except (OSError, ValueError):
            pass
        finally:
            cliente.close()

    def _atender(self, cliente):
        datos = cliente.recv(1500).decode("utf-8", "ignore")
        cabeza, _, cuerpo = datos.partition("\r\n\r\n")
        if not cabeza.startswith("POST /guardar"):
            self._html(cliente, FORMULARIO.format(aviso="Conecta el Stick a una red con internet."))
            return
        campos = dict(par.split("=", 1) for par in cuerpo.split("&") if "=" in par)
        ssid = _decodificar(campos.get("ssid", "")).strip()
        if not ssid:
            self._html(cliente, FORMULARIO.format(aviso="Escribe el nombre de la red."))
            return
        # Se agrega a las redes guardadas (la más reciente primero), sin borrar las que ya conocía
        try:
            with open(WIFI_USB) as f:
                guardado = json.load(f)
            redes = guardado.get("redes") if "redes" in guardado else [guardado]
        except (OSError, ValueError, AttributeError):
            redes = []
        redes = [{"ssid": ssid, "clave": _decodificar(campos.get("clave", ""))}] + \
            [r for r in redes if isinstance(r, dict) and r.get("ssid") and r["ssid"] != ssid]
        with open(WIFI_USB, "w") as f:
            json.dump({"redes": redes[:MAX_REDES]}, f)
        self._html(cliente, "<!doctype html><meta charset=utf-8><p>Guardado. El Stick se reinicia.</p>")
        cliente.close()
        time.sleep_ms(500)
        import machine
        machine.reset()

    @staticmethod
    def _html(cliente, contenido):
        cuerpo = contenido.encode()
        cliente.send(b"HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nConnection: close\r\n"
                     b"Content-Length: %d\r\n\r\n" % len(cuerpo))
        cliente.send(cuerpo)

    # ── Ciclo ────────────────────────────────────────────────────────────────────────
    def ciclo(self, archivo_intentos):
        inicio = time.ticks_ms()
        ultimo = time.ticks_add(inicio, -REFRESCO_MS)
        while True:
            try:
                cambio = self.botones()
                self.portal()
                ahora = time.ticks_ms()
                if archivo_intentos and time.ticks_diff(ahora, inicio) > ESTABLE_MS:
                    os.remove(archivo_intentos)  # arrancó bien: se reinicia la cuenta de intentos
                    archivo_intentos = None
                if time.ticks_diff(ahora, self.actividad) > ATENUAR_MS:
                    self.pantalla.brillo(BRILLO_BAJO)
                if cambio or time.ticks_diff(ahora, ultimo) >= REFRESCO_MS:
                    self.dibujar()
                    ultimo = ahora
            except Exception:  # la interfaz nunca debe tumbar al puente
                time.sleep_ms(1000)
            time.sleep_ms(PAUSA_MS)


def _hilo(archivo_intentos):
    try:
        Interfaz().ciclo(archivo_intentos)
    except Exception as error:
        print("Interfaz detenida:", type(error).__name__, error)


def iniciar(archivo_intentos=None):
    _thread.stack_size(PILA_HILO)
    _thread.start_new_thread(_hilo, (archivo_intentos,))
