"""Interfaz del Stick: carita en pantalla y botones. Corre en su propio hilo para no frenar al puente.

La pantalla solo muestra la carita elegida en la web (caritas.py), con los colores de fondo y de cara de la web. En
reposo parpadea, mira a los lados, sonríe, bosteza o baila un poco, y a los 3 minutos sin uso se duerme. Reacciona a
los botones y al terminar de hablar. No hay textos en uso normal: solo avisos de problema grandes («Sin Wi-Fi», «Sin
conexion», «Actualizando»), el código de vinculación y la hora pequeña en reposo.

El Stick ya no tiene red propia ni portal: solo se conecta a redes guardadas (las copia el programa de la laptop o el
instalador por USB, o se agregan desde la web).

Si algo de este módulo falla, el puente sigue atendiendo: los errores se quedan aquí.
"""
import gc
import os
import time

import _thread
import network

from . import caritas, credenciales, estado, registro, saludo, voz
from .pantalla import AMBAR, GRIS, ROJO, VERDE, Pantalla, color_hex
from .placa import Placa, a_estereo, amplitud, escala

PILA_HILO = 24576  # la conexión segura de la voz necesita más pila
PAUSA_MS = 40
CUADRO_MS = 90  # ritmo de las animaciones
UMBRAL_VOZ_MS = 400
UMBRAL_NUEVA_MS = 1500  # mantener B: nueva conversación
MAX_VOZ_MS = 15000
MIN_AUDIO_BYTES = 16000
BLOQUE_HABLA = 2048
SIN_HABLA = ("sin_conexion", "voz_no_instalada", "voz_ocupada", "voz_en_pausa", "voz_error", "no_vinculado")
ATENUAR_MS = 45000
DORMIR_MS = 180000
ESTABLE_MS = 60000
ESPERA_HORA_SALUDO_MS = 8000  # al encender: hasta cuánto se espera la hora para elegir «buenos días/tardes/noches»
ESPERA_WIFI_SALUDO_MS = 15000  # y hasta cuánto se espera el Wi-Fi: la bocina y la conexión juntas piden más corriente
VOLUMEN_SALUDO = 45  # tope del saludo de encendido, aunque la web tenga más: es lo primero que suena al arrancar
RAMPA_SALUDO_BLOQUES = 10  # el saludo empieza al 25 % y sube en estos bloques (unos 0.4 s)
SIN_WIFI_MS = 20000  # al arrancar, «Iniciando» hasta este tiempo; después, «Sin Wi-Fi» si no encontró red
BATERIA_MS = 30000
BRILLO_ACTIVO, BRILLO_BAJO = 70, 12
PARPADEO_MS = 150
ENTRE_PARPADEOS_MS = (2500, 6000)
ENTRE_GESTOS_MS = (7000, 15000)
GESTOS = (("mirar_izq", 1200), ("mirar_der", 1200), ("sonrisa", 1600), ("baile", 2200), ("bostezo", 1800))
RETRASO_BOCA = 3  # trozos de audio que tarda en sonar lo que se escribe (búfer de la bocina): la boca va a la par
NIVELES_BOCA = (600, 2500, 6000, 12000)
BAILE = ((-6, 0), (0, -4), (6, 0), (0, -4))
ANIMADOS = ("pensando", "dormido", "hablando")  # estados que cambian con cada cuadro aunque nada más cambie


def _azar(minimo, maximo):
    return minimo + int.from_bytes(os.urandom(2), "little") % (maximo - minimo)


def _domingo(anio, mes, numero):
    """Día del mes del n-ésimo domingo."""
    primero = time.localtime(time.mktime((anio, mes, 1, 0, 0, 0, 0, 0)))[6]  # 0 = lunes
    return 1 + (6 - primero) % 7 + 7 * (numero - 1)


def _desfase_minutos(utc):
    """Minutos respecto a UTC: la zona fija de la web si la hay; si no, hora del Pacífico con horario de verano
    (del segundo domingo de marzo al primer domingo de noviembre, a las 2:00 locales)."""
    fija = credenciales.ajustes.get("zona_minutos")
    if isinstance(fija, int):
        return fija
    anio = time.localtime(utc)[0]
    inicio = time.mktime((anio, 3, _domingo(anio, 3, 2), 10, 0, 0, 0, 0))
    fin = time.mktime((anio, 11, _domingo(anio, 11, 1), 9, 0, 0, 0, 0))
    return -420 if inicio <= utc < fin else -480


def hora_del_dia():
    """Hora local (0–23), o None si el reloj aún no tiene la hora de internet."""
    if not estado.con_hora:
        return None
    utc = time.time()
    return time.localtime(utc + _desfase_minutos(utc) * 60)[3]


def hora_local():
    """«HH:MM» local, o None si el reloj aún no tiene la hora de internet."""
    if not estado.con_hora:
        return None
    utc = time.time()
    t = time.localtime(utc + _desfase_minutos(utc) * 60)
    return "%02d:%02d" % (t[3], t[4])


class Interfaz:
    def __init__(self, saludar=True):
        self.placa = Placa()
        self.pantalla = Pantalla()
        try:
            bateria, usb, bateria_valida = self.placa.energia()
        except OSError:
            bateria, usb, bateria_valida = None, None, False
        registro.anotar("interfaz", saludar=saludar, bateria=bateria, bateria_valida=bateria_valida, usb=usb,
                        libre=gc.mem_free())
        self.sta = network.WLAN(network.STA_IF)
        try:  # sin red propia: si quedó encendida de una versión anterior, se apaga
            network.WLAN(network.AP_IF).active(False)
        except OSError:
            pass
        try:
            os.remove("/ap.json")  # la clave de la red propia ya no se usa
        except OSError:
            pass
        ahora = time.ticks_ms()
        self.inicio = self.actividad = ahora
        self.actividad_puente = estado.actividad
        self.anterior = (1, 1)
        self.pulsado_desde = None
        self.b_pulsado_desde = None
        self.parpadeando = False
        self.proximo_parpadeo = time.ticks_add(ahora, 3000)
        self.gesto = None  # (nombre, termina_ms)
        self.proximo_gesto = time.ticks_add(ahora, _azar(*ENTRE_GESTOS_MS))
        self.dormido = False
        self.aviso = None  # (texto, termina_ms): aviso grande temporal, p. ej. «Sin conexion» al fallar la voz
        self.clave = None  # lo último que se dibujó: si no cambia, no se redibuja
        self._colores = (None, 0, 0)
        self._bateria = (time.ticks_add(ahora, -BATERIA_MS), None)
        self.permitir_saludo = saludar  # tras varios reinicios se arranca sin saludo para no repetir la caída
        self.saludado = not saludar  # el saludo de encendido suena una sola vez

    def _wifi_lista(self):
        try:
            return self.sta.isconnected()
        except OSError:
            return False

    # ── Colores, batería y hora ──────────────────────────────────────────────────────
    def colores(self):
        ajustes = credenciales.ajustes
        clave = (ajustes["fondo"], ajustes["color"])
        if self._colores[0] != clave:
            self._colores = (clave, color_hex(clave[0], credenciales.FONDO), color_hex(clave[1], credenciales.COLOR))
        return self._colores[1], self._colores[2]

    def nivel_bateria(self, ahora):
        """Nivel 0-4 con batería, None con USB. Se lee cada 30 s: el I2C no hace falta en cada cuadro."""
        if time.ticks_diff(ahora, self._bateria[0]) >= BATERIA_MS:
            try:
                mv, usb, valida = self.placa.energia()
                nivel = None if usb or not valida else max(0, min(4, (mv - 3300) * 4 // 900))
            except OSError:
                nivel = None
            self._bateria = (ahora, nivel)
        return self._bateria[1]

    # ── Qué se ve ────────────────────────────────────────────────────────────────────
    def vista(self, ahora):
        if estado.actualizando:
            return ("actualizando", int(estado.progreso * 20))
        if estado.codigo:
            return ("codigo", estado.codigo)
        if self.aviso:
            if time.ticks_diff(self.aviso[1], ahora) > 0:
                return ("aviso", self.aviso[0])
            self.aviso = None
        arrancando = estado.puente == "Iniciando" and time.ticks_diff(ahora, self.inicio) < SIN_WIFI_MS
        if not self.sta.isconnected():
            return ("iniciando",) if arrancando else ("sin_wifi",)
        if estado.puente == "Sin servidor" or estado.puente.startswith("Rechazado"):
            return ("sin_conexion",)
        if estado.puente in ("Iniciando", "Sin vincular"):
            return ("iniciando",)
        return ("cara",)

    def cara_en_reposo(self, ahora):
        """(estado, mirada, dx, dy) de la carita según el gesto o el sueño."""
        if self.dormido:
            return "dormido", 0, 0, 0
        if self.gesto:
            nombre = self.gesto[0]
            if nombre == "mirar_izq":
                return "reposo", -1, 0, 0
            if nombre == "mirar_der":
                return "reposo", 1, 0, 0
            if nombre == "baile":
                dx, dy = BAILE[(ahora // (CUADRO_MS * 2)) % len(BAILE)]
                return "feliz", 0, dx, dy
            return {"sonrisa": "feliz"}.get(nombre, nombre), 0, 0, 0  # bostezo, sorpresa, feliz, triste
        return "reposo", 0, 0, 0

    def dibujar(self, ahora):
        vista = self.vista(ahora)
        fondo, tinta = self.colores()
        cuadro = ahora // CUADRO_MS
        if vista[0] == "cara":
            estado_cara, mirada, dx, dy = self.cara_en_reposo(ahora)
            reloj = hora_local() if credenciales.ajustes["hora"] and not self.dormido else None
            # Dormido se anima despacio (una «z» cada ~0.7 s): gasta menos pantalla y batería
            fase = cuadro // (8 if estado_cara == "dormido" else 3) if estado_cara in ANIMADOS else 0
            clave = (vista, credenciales.ajustes["carita"], fondo, tinta, estado_cara, mirada, dx, dy,
                     self.parpadeando, reloj, self.nivel_bateria(ahora), fase)
        else:
            clave = (vista, fondo, tinta, cuadro // 4 if vista[0] in ("iniciando", "sin_wifi", "sin_conexion") else 0)
        if clave == self.clave:
            return  # nada cambió: no se manda la pantalla (unos 13 ms de SPI menos por vuelta)
        self.clave = clave
        p = self.pantalla
        if vista[0] == "cara":
            caritas.dibujar(p.fb, credenciales.ajustes["carita"], estado_cara, fase, 0, self.parpadeando,
                            fondo, tinta, mirada, dx, dy)
            if reloj:
                p.texto(ANCHO_RELOJ, 4, reloj, GRIS)
            self._dibujar_bateria(clave[10])
        elif vista[0] == "codigo":
            p.limpiar(fondo)
            p.centrado(8, "Vincular", tinta, 2)
            p.centrado(44, vista[1], tinta, 4)
            p.centrado(104, "Agente > Dispositivos", GRIS, 1)
        elif vista[0] == "actualizando":
            p.limpiar(fondo)
            p.centrado(40, "Actualizando", tinta, 2)
            p.fb.rect(40, 80, 160, 12, GRIS)
            p.fb.fill_rect(42, 82, 156 * vista[1] // 20, 8, VERDE)
        elif vista[0] == "aviso":
            p.limpiar(fondo)
            p.centrado(52, vista[1], AMBAR, 2)
        else:
            p.limpiar(fondo)
            puntos = "." * (1 + (cuadro // 4) % 3)
            if vista[0] == "iniciando":
                p.centrado(46, "Iniciando", tinta, 3)
                p.centrado(92, puntos, tinta, 3)
            elif vista[0] == "sin_wifi":
                p.centrado(30, "Sin Wi-Fi", AMBAR, 3)
                p.centrado(78, "Conectalo a tu laptop", tinta, 1)
                p.centrado(98, "Buscando" + puntos, GRIS, 1)
            else:
                p.centrado(36, "Sin conexion", AMBAR, 2)
                p.centrado(80, "Reintentando" + puntos, GRIS, 1)
        p.mostrar()

    def _dibujar_bateria(self, nivel):
        if nivel is None:  # con USB no hace falta
            return
        p = self.pantalla
        p.fb.rect(212, 124, 20, 9, GRIS)
        p.fb.fill_rect(232, 126, 2, 5, GRIS)
        p.fb.fill_rect(214, 126, 4 * nivel, 5, VERDE if nivel > 1 else ROJO)

    def cara(self, estado_cara, boca=0):
        """Dibujo directo durante la conversación (escuchando, pensando, hablando)."""
        fondo, tinta = self.colores()
        caritas.dibujar(self.pantalla.fb, credenciales.ajustes["carita"], estado_cara,
                        time.ticks_ms() // CUADRO_MS, boca, False, fondo, tinta)
        self.pantalla.mostrar()
        self.clave = None  # al volver al reposo se redibuja

    # ── Animación en reposo ──────────────────────────────────────────────────────────
    def reaccionar(self, nombre, duracion_ms):
        self.gesto = (nombre, time.ticks_add(time.ticks_ms(), duracion_ms))

    def despertar(self):
        self.actividad = time.ticks_ms()
        if self.dormido:
            self.dormido = False
            self.reaccionar("feliz", 900)
        self.pantalla.brillo(BRILLO_ACTIVO)

    def animar(self, ahora):
        animado = credenciales.ajustes["animaciones"]
        if estado.actividad != self.actividad_puente:  # el puente tuvo actividad (ajustes nuevos, etc.)
            self.actividad_puente = estado.actividad
            self.despertar()
            if estado.reaccion:
                self.reaccionar(estado.reaccion, 1400)
                estado.reaccion = None
        if self.gesto and time.ticks_diff(ahora, self.gesto[1]) >= 0:
            self.gesto = None
            self.proximo_gesto = time.ticks_add(ahora, _azar(*ENTRE_GESTOS_MS))
        quieto = time.ticks_diff(ahora, self.actividad)
        if not animado:
            self.parpadeando = self.dormido = False
            return
        if not self.dormido and quieto > DORMIR_MS:
            self.dormido, self.gesto = True, None
            self.pantalla.brillo(BRILLO_BAJO)
        if self.dormido:
            return
        if self.gesto is None and time.ticks_diff(ahora, self.proximo_gesto) >= 0:
            opciones = [g for g in GESTOS if g[0] != "bostezo" or quieto > 60000]
            nombre, duracion = opciones[_azar(0, len(opciones))]
            self.reaccionar(nombre, duracion)
        self.parpadear(ahora)

    def parpadear(self, ahora):
        if self.parpadeando:
            if time.ticks_diff(ahora, self.proximo_parpadeo) >= PARPADEO_MS:
                self.parpadeando = False
                self.proximo_parpadeo = time.ticks_add(ahora, _azar(*ENTRE_PARPADEOS_MS))
        elif time.ticks_diff(ahora, self.proximo_parpadeo) >= 0:
            self.parpadeando = True
            self.proximo_parpadeo = ahora

    # ── Botones ──────────────────────────────────────────────────────────────────────
    def botones(self):
        """Botón A: pulsación corta, pitido y sorpresa; mantenido, voz. Botón B: mantenido, nueva conversación;
        pulsación corta, sorpresa (o despierta)."""
        a, b = self.placa.boton_a.value(), self.placa.boton_b.value()
        previo_a, previo_b = self.anterior
        self.anterior = (a, b)
        if previo_a == 1 and a == 0:
            self.pulsado_desde = time.ticks_ms()
        elif a == 0 and self.pulsado_desde is not None:
            if time.ticks_diff(time.ticks_ms(), self.pulsado_desde) >= UMBRAL_VOZ_MS:
                self.pulsado_desde = None
                self.despertar()
                self.conversar()
                self.anterior = (self.placa.boton_a.value(), self.placa.boton_b.value())
        elif previo_a == 0 and a == 1 and self.pulsado_desde is not None:
            self.pulsado_desde = None
            dormido = self.dormido
            self.despertar()
            if not dormido:
                self.reaccionar("sorpresa", 700)
                self.placa.tono(porcentaje=credenciales.ajustes["volumen"])
        if previo_b == 1 and b == 0:
            self.b_pulsado_desde = time.ticks_ms()
        elif b == 0 and self.b_pulsado_desde is not None:
            if time.ticks_diff(time.ticks_ms(), self.b_pulsado_desde) >= UMBRAL_NUEVA_MS:
                self.b_pulsado_desde = None
                self.nueva_conversacion()
                self.anterior = (self.placa.boton_a.value(), self.placa.boton_b.value())
        elif previo_b == 0 and b == 1 and self.b_pulsado_desde is not None:
            self.b_pulsado_desde = None
            dormido = self.dormido
            self.despertar()
            if not dormido:
                self.reaccionar("sorpresa", 700)

    # ── Voz ──────────────────────────────────────────────────────────────────────────
    def nueva_conversacion(self):
        """Botón B mantenido: pide una conversación nueva; la anterior queda en el historial."""
        self.despertar()
        self.parpadeando, self.gesto = False, None
        volumen = credenciales.ajustes["volumen"]
        if voz.nueva_conversacion():
            self.aviso = ("Nueva conversacion", time.ticks_add(time.ticks_ms(), 2200))
            self.placa.tono(1200, 120, porcentaje=volumen)
        else:
            self.aviso = ("Sin conexion", time.ticks_add(time.ticks_ms(), 2200))
            self.placa.tono(330, 160, porcentaje=volumen)

    def conversar(self):
        placa = self.placa
        volumen = credenciales.ajustes["volumen"]
        self.parpadeando, self.gesto, self.aviso = False, None, None
        if estado.codigo:
            return  # sin vincular no hay a quién preguntarle: la pantalla ya muestra el código
        gc.collect()  # la grabación pide un búfer grande: mejor con la memoria del audio anterior liberada
        # Avisa al servidor en otro hilo para que el globo «Escuchando…» aparezca sin retrasar la grabación
        voz.avisar_escuchando(True)
        # La carita de «escuchando» se dibuja una vez: redibujar mientras graba podría perder audio
        self.cara("escuchando")
        audio = placa.grabar(MAX_VOZ_MS, lambda: placa.boton_a.value() == 0,
                             al_listo=lambda: placa.tono(1200, 90, porcentaje=volumen))
        placa.tono(700, 90, porcentaje=volumen)
        if len(audio) < MIN_AUDIO_BYTES:  # muy corto: hay que mantener el botón mientras se habla
            voz.avisar_escuchando(False)
            self.reaccionar("triste", 1200)
            return
        self.cara("pensando")
        voz.esperando = lambda: self.cara("pensando")
        try:
            resultado = voz.enviar(audio)
        finally:
            voz.esperando = None
        del audio
        codigo = resultado.get("codigo")
        if codigo == "sin_conexion":
            self.aviso = ("Sin conexion", time.ticks_add(time.ticks_ms(), 2500))
        if codigo in SIN_HABLA or not resultado.get("respuesta"):
            self.reaccionar("triste", 1500)
            placa.tono(330, 160, porcentaje=volumen)
            return
        hablo = self.decir(resultado["respuesta"])
        self.actividad = time.ticks_ms()
        self.reaccionar("feliz" if hablo is not None else "triste", 1500)

    def decir(self, texto):
        """Lee la respuesta en voz alta con la boca de la carita al ritmo del audio. Cualquier botón la interrumpe.
        Regresa True si terminó, False si se interrumpió y None si la voz no llegó del servidor."""
        return self._sonar(lambda escribir, seguir: voz.hablar(texto, escribir, seguir))

    def saludar(self):
        """Saludo de encendido guardado en la flash, según la hora del día (o el general si aún no hay hora). Suena más
        bajo y con rampa: es lo primero que pide corriente al arrancar, cuando el Wi-Fi también está conectando."""
        self.saludado = True
        archivo = saludo.ruta(saludo.franja(hora_del_dia()))
        if archivo is None:
            return  # Stick recién instalado: el puente lo descarga en segundo plano y sonará en el próximo encendido
        volumen = min(credenciales.ajustes["volumen"], VOLUMEN_SALUDO)
        try:
            bateria, usb, bateria_valida = self.placa.energia()
        except OSError:
            bateria, usb, bateria_valida = None, None, False
        registro.anotar("saludo_inicio", archivo=archivo, volumen=volumen, bateria=bateria,
                        bateria_valida=bateria_valida, usb=usb, libre=gc.mem_free())
        self.despertar()
        hablo = None
        try:
            hablo = self._sonar(lambda escribir, seguir: saludo.reproducir(archivo, escribir, seguir),
                                volumen=volumen, rampa=True)
        except Exception as error:
            registro.error("saludo", error)
            raise
        finally:
            try:
                bateria, usb, bateria_valida = self.placa.energia()
            except OSError:
                pass
            registro.anotar("saludo_fin", hablo=hablo, bateria=bateria, bateria_valida=bateria_valida, usb=usb,
                            libre=gc.mem_free())
        if hablo:
            self.reaccionar("feliz", 1500)
        self.actividad = time.ticks_ms()

    def _sonar(self, alimentar, volumen=None, rampa=False):
        """Reproduce lo que entrega `alimentar(escribir, seguir)` con la boca al ritmo del audio y el volumen de los
        ajustes (o el que se indique). Con `rampa`, empieza bajo y sube en los primeros bloques para no pedir el pico
        de corriente de golpe. True si terminó, False si se interrumpió con un botón y None si no sonó nada."""
        placa = self.placa
        estereo = bytearray(BLOQUE_HABLA * 2)
        vista_estereo = memoryview(estereo)
        nivel = escala(credenciales.ajustes["volumen"] if volumen is None else volumen)
        nivel_actual = [max(1, nivel // 4) if rampa and nivel else nivel]
        bocas = [0] * (RETRASO_BOCA + 1)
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
                del bocas[0]  # bocas[0] es lo que está sonando ahora
                a_estereo(parte, estereo, muestras, nivel_actual[0])
                if rampa and nivel_actual[0] < nivel:
                    nivel_actual[0] = min(nivel, nivel_actual[0] + max(1, nivel // RAMPA_SALUDO_BLOQUES))
                salida.write(vista_estereo[:muestras * 4])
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
        estado.hablando = True  # el puente no descarga firmware ni saludo mientras la bocina suena
        try:
            terminado = alimentar(escribir, seguir)
        finally:
            estado.hablando = False
            placa.cerrar_bocina(salida)
            estereo = vista_estereo = None
            self.pantalla.brillo(BRILLO_ACTIVO)
        if terminado:
            return True
        return False if interrumpido[0] or cuadro[0] else None

    # ── Ciclo ────────────────────────────────────────────────────────────────────────
    def ciclo(self, archivo_intentos):
        while True:
            try:
                self.botones()
                ahora = time.ticks_ms()
                espera = time.ticks_diff(ahora, self.inicio)
                if self.permitir_saludo and not self.saludado \
                        and (estado.con_hora or espera > ESPERA_HORA_SALUDO_MS) \
                        and (self._wifi_lista() or espera > ESPERA_WIFI_SALUDO_MS) \
                        and not estado.codigo and not estado.actualizando:
                    self.saludar()
                    ahora = time.ticks_ms()
                self.animar(ahora)
                if archivo_intentos and time.ticks_diff(ahora, self.inicio) > ESTABLE_MS:
                    os.remove(archivo_intentos)  # arrancó bien: se reinicia la cuenta de intentos
                    archivo_intentos = None
                if not self.dormido and time.ticks_diff(ahora, self.actividad) > ATENUAR_MS:
                    self.pantalla.brillo(BRILLO_BAJO)
                self.dibujar(ahora)
            except Exception as error:  # la interfaz nunca debe tumbar al puente
                print("Interfaz:", type(error).__name__, error)
                time.sleep_ms(1000)
            time.sleep_ms(PAUSA_MS)


ANCHO_RELOJ = 240 - 5 * 8 - 6  # «HH:MM» arriba a la derecha


def _hilo(archivo_intentos, saludar=True):
    try:
        Interfaz(saludar).ciclo(archivo_intentos)
    except Exception as error:
        registro.error("interfaz_detenida", error)
        print("Interfaz detenida:", type(error).__name__, error)


def iniciar(archivo_intentos=None, saludar=True):
    _thread.stack_size(PILA_HILO)
    _thread.start_new_thread(_hilo, (archivo_intentos, saludar))
