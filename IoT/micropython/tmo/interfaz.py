"""Interfaz del Stick: carita en pantalla, botones y red propia. Corre en su propio hilo para no frenar al puente.

La pantalla muestra una carita (caritas.py) en lugar de texto: parpadea en reposo, abre los ojos al escuchar, mira
arriba mientras piensa y mueve la boca al ritmo de la voz. El texto queda solo para lo imprescindible: el código de
vinculación, avisos de error cortos y, con el botón B, la última respuesta si se quiere leer.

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

from . import caritas, credenciales, estado, voz
from .pantalla import AMBAR, AZUL, BLANCO, GRIS, NEGRO, ROJO, VERDE, Pantalla
from .placa import Placa, a_estereo, amplitud, escala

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
PARPADEO_MS = 150
ENTRE_PARPADEOS_MS = (2500, 6000)
RETRASO_BOCA = 3  # trozos de audio que tarda en sonar lo que se escribe (búfer de la bocina): la boca va a la par
DIRECCION_PORTAL = "tmo.stick"  # cualquier nombre lleva al portal: el Stick responde el DNS de su red propia
NIVELES_BOCA = (600, 2500, 6000, 12000)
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
        self.respuesta = []  # líneas (texto, tinta) de la última respuesta: se leen con el botón B
        self.leyendo = False  # mostrando el texto de la respuesta en lugar de la carita
        self.linea = 0
        self.fase = 0
        self.proximo_parpadeo = time.ticks_add(time.ticks_ms(), 3000)
        self.parpadeando = False
        self.aviso_corto = None  # (texto, tinta) bajo la carita, p. ej. «Muy corto»
        try:
            self.dns = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            self.dns.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            self.dns.bind(("0.0.0.0", 53))
            self.dns.setblocking(False)
        except OSError:  # sin DNS propio el portal sigue funcionando; solo no se abre por nombre
            self.dns = None

    # ── Pantalla ─────────────────────────────────────────────────────────────────────
    def cara(self, estado_cara, boca=0, aviso=None):
        """Dibuja la carita elegida en la web en el estado indicado, con un aviso corto opcional abajo."""
        p = self.pantalla
        self.fase += 1
        caritas.dibujar(p.fb, credenciales.ajustes["carita"], estado_cara, self.fase, boca, self.parpadeando)
        if aviso:
            texto, tinta = aviso
            p.fb.fill_rect(0, 121, 240, 14, NEGRO)
            p.texto(max(0, (240 - 8 * len(texto)) // 2), 124, texto, tinta)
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

    def dibujar_codigo(self, codigo):
        """Pantalla de vinculación: el código grande para escribirlo en la web."""
        p = self.pantalla
        p.limpiar(NEGRO)
        p.fb.fill_rect(0, 0, 240, 26, AZUL)
        p.texto(8, 5, "Vincular", BLANCO, 2)
        p.texto(max(0, (240 - 32 * len(codigo)) // 2), 44, codigo, BLANCO, 4)
        p.texto(8, 96, "Escribelo en T-MO,", GRIS)
        p.texto(8, 110, "Agente > Dispositivos", GRIS)
        p.mostrar()

    def dibujar_red_propia(self):
        """Datos para configurar el Wi-Fi desde el celular. Sin direcciones IP: el DNS propio lleva al portal."""
        p = self.pantalla
        p.limpiar(NEGRO)
        p.fb.fill_rect(0, 0, 240, 26, AZUL)
        p.texto(8, 5, "Wi-Fi", BLANCO, 2)
        p.texto(8, 36, "Conectate a la red", GRIS)
        p.texto(8, 48, RED_PROPIA, VERDE, 2)
        p.texto(8, 72, "Clave: " + self.clave, BLANCO)
        p.texto(8, 90, "y abre en el navegador", GRIS)
        p.texto(8, 104, DIRECCION_PORTAL, BLANCO, 2)
        p.mostrar()

    def _bateria(self):
        p = self.pantalla
        if self.placa.con_usb():
            p.texto(206, 124, "USB", GRIS)
            return
        mv = self.placa.bateria_mv()
        nivel = max(0, min(4, (mv - 3300) * 4 // 900))  # 3.3 V vacía, 4.2 V llena
        p.fb.rect(212, 124, 20, 9, GRIS)
        p.fb.fill_rect(232, 126, 2, 5, GRIS)
        p.fb.fill_rect(214, 126, 4 * nivel, 5, VERDE if nivel > 1 else ROJO)

    def dibujar(self):
        codigo = estado.codigo
        if codigo:
            self.dibujar_codigo(codigo)
            return
        if self.leyendo and self.respuesta:
            self.dibujar_respuesta()
            return
        if self.pagina == 1:
            self.dibujar_red_propia()
            return
        if not self.sta.isconnected():
            self.cara("error", aviso=("Sin Wi-Fi: boton B", AMBAR))
            return
        if estado.puente == "Sin servidor" or estado.puente.startswith("Rechazado"):
            self.cara("error", aviso=("Sin conexion con T-MO", AMBAR))
            return
        if estado.puente == "Sin vincular":
            self.cara("pensando", aviso=("Pidiendo codigo...", GRIS))
            return
        p = self.pantalla
        self.fase += 1
        caritas.dibujar(p.fb, credenciales.ajustes["carita"], "reposo", self.fase, 0, self.parpadeando)
        if self.aviso_corto:
            texto, tinta = self.aviso_corto
            p.texto(4, 124, texto, tinta)
        self._bateria()
        p.mostrar()

    def despertar(self):
        self.actividad = time.ticks_ms()
        self.pantalla.brillo(BRILLO_ACTIVO)

    def botones(self):
        """Botón A: pulsación corta, pitido; mantenido, voz. Botón B: muestra la última respuesta en texto y la avanza;
        sin respuesta, alterna entre la carita y los datos de la red propia."""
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
            self.placa.tono(porcentaje=credenciales.ajustes["volumen"])
            cambio = True
        if previo_b == 1 and b == 0:
            self.despertar()
            self.pasar()
            cambio = True
        return cambio

    def pasar(self):
        self.aviso_corto = None
        if not self.respuesta:
            self.pagina = (self.pagina + 1) % PAGINAS
            return
        if not self.leyendo:
            self.leyendo, self.linea = True, 0
            return
        self.linea += LINEAS
        if self.linea >= len(self.respuesta):
            self.respuesta, self.linea, self.leyendo = [], 0, False

    # ── Voz ──────────────────────────────────────────────────────────────────────────
    def conversar(self):
        placa = self.placa
        volumen = credenciales.ajustes["volumen"]
        self.respuesta, self.linea, self.leyendo, self.pagina, self.aviso_corto = [], 0, False, 0, None
        self.parpadeando = False
        gc.collect()  # cada pregunta empieza con la memoria del audio anterior liberada
        if estado.codigo:
            return  # sin vincular no hay a quién preguntarle: la pantalla ya muestra el código
        # La carita de «escuchando» se dibuja una vez: redibujar mientras graba podría perder audio
        self.cara("escuchando")
        placa.tono(1200, 90, porcentaje=volumen)
        audio = placa.grabar(MAX_VOZ_MS, lambda: placa.boton_a.value() == 0)
        placa.tono(700, 90, porcentaje=volumen)
        if len(audio) < MIN_AUDIO_BYTES:
            self.cara("error", aviso=("Muy corto: manten el boton", AMBAR))
            time.sleep_ms(AVISO_MS)
            return
        self.cara("pensando")
        voz.esperando = lambda: self.cara("pensando")
        try:
            resultado = voz.enviar(audio)
        finally:
            voz.esperando = None
        del audio
        gc.collect()
        lineas = [("> " + l, GRIS) for l in _partir(resultado.get("texto") or "")]
        lineas += [(l, BLANCO) for l in _partir(resultado.get("respuesta") or "Sin respuesta.")]
        if resultado.get("confirmar"):
            lineas += [("Manten el boton: di si o no", VERDE)]
        self.respuesta, self.linea = lineas, 0
        if resultado.get("codigo") in SIN_HABLA + ("no_vinculado",) or not resultado.get("respuesta"):
            self.leyendo = True  # sin voz, la única forma de enterarse es leerlo
            self.dibujar_respuesta()
            placa.tono(990, 70, porcentaje=volumen)
            return
        hablo = self.decir(resultado["respuesta"])
        if hablo is None:  # la voz no llegó: se muestra el texto
            self.leyendo = True
            self.dibujar_respuesta()
            return
        self.aviso_corto = ("Di si o no: manten A", VERDE) if resultado.get("confirmar") else None
        self.dibujar()

    def decir(self, texto):
        """Lee la respuesta en voz alta con la boca de la carita al ritmo del audio. Cualquier botón la interrumpe.
        Regresa True si terminó, False si se interrumpió y None si la voz no llegó del servidor."""
        placa = self.placa
        estereo = bytearray(BLOQUE_HABLA * 2)
        nivel = escala(credenciales.ajustes["volumen"])
        bocas = [0] * RETRASO_BOCA
        cuadro = [0]
        interrumpido = [False]

        def escribir(trozo):
            for inicio in range(0, len(trozo), BLOQUE_HABLA):
                parte = trozo[inicio:inicio + BLOQUE_HABLA]
                muestras = len(parte) // 2
                pico = amplitud(parte, muestras)  # sin importar el volumen: con la bocina en 0 la boca se mueve
                boca = 0
                for umbral in NIVELES_BOCA:
                    if pico >= umbral:
                        boca += 1
                bocas.append(boca)
                if len(bocas) > RETRASO_BOCA + 1:
                    del bocas[0]  # bocas[0] es lo que está sonando ahora
                a_estereo(parte, estereo, muestras, nivel)
                salida.write(memoryview(estereo)[:len(parte) * 2])
                cuadro[0] += 1
                if cuadro[0] % 2 == 0:  # un cuadro cada ~90 ms: la animación no frena a la bocina
                    self.cara("hablando", bocas[0])

        def seguir():
            if placa.boton_a.value() == 1 and placa.boton_b.value() == 1:
                return True
            interrumpido[0] = True
            return False

        self.pantalla.brillo(BRILLO_BAJO)  # menos consumo mientras suena la bocina
        salida = placa.abrir_bocina()
        terminado = False
        try:
            terminado = voz.hablar(texto, escribir, seguir)
        finally:
            placa.cerrar_bocina(salida)
            estereo = None
            gc.collect()
            self.pantalla.brillo(BRILLO_ACTIVO)
        if terminado:
            return True
        return False if interrumpido[0] or cuadro[0] else None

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

    def responder_dns(self):
        """Responde cualquier consulta de la red propia con la dirección del Stick, para abrir el portal por nombre."""
        if self.dns is None:
            return
        try:
            consulta, origen = self.dns.recvfrom(512)
        except OSError:
            return
        if not origen[0].startswith(PREFIJO_RED_PROPIA) or len(consulta) < 12:
            return
        try:
            fin = 12
            while consulta[fin]:
                fin += consulta[fin] + 1
            pregunta = consulta[12:fin + 5]
            es_a = consulta[fin + 1:fin + 5] == b"\x00\x01\x00\x01"
            ip = bytes(int(n) for n in self.ap.ifconfig()[0].split("."))
            respuesta = consulta[:2] + b"\x81\x80" + b"\x00\x01" + (b"\x00\x01" if es_a else b"\x00\x00") + \
                b"\x00\x00\x00\x00" + pregunta
            if es_a:
                respuesta += b"\xc0\x0c\x00\x01\x00\x01\x00\x00\x00\x3c\x00\x04" + ip
            self.dns.sendto(respuesta, origen)
        except (IndexError, OSError, ValueError):
            pass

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
                self.responder_dns()
                ahora = time.ticks_ms()
                cambio = self.parpadear(ahora) or cambio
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


    def parpadear(self, ahora):
        """Parpadeo ocasional en reposo. Regresa True cuando hay que redibujar."""
        if self.parpadeando:
            if time.ticks_diff(ahora, self.proximo_parpadeo) >= PARPADEO_MS:
                self.parpadeando = False
                minimo, maximo = ENTRE_PARPADEOS_MS
                azar = int.from_bytes(os.urandom(2), "little") % (maximo - minimo)
                self.proximo_parpadeo = time.ticks_add(ahora, minimo + azar)
                return True
            return False
        if time.ticks_diff(ahora, self.proximo_parpadeo) >= 0:
            self.parpadeando = True
            self.proximo_parpadeo = ahora
            return True
        return False


def _hilo(archivo_intentos):
    try:
        Interfaz().ciclo(archivo_intentos)
    except Exception as error:
        print("Interfaz detenida:", type(error).__name__, error)


def iniciar(archivo_intentos=None):
    _thread.stack_size(PILA_HILO)
    _thread.start_new_thread(_hilo, (archivo_intentos,))
