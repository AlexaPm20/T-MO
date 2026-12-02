"""Hardware del M5StickS3: energía (M5PM1), botones, bocina y micrófono (ES8311)."""
import math
import struct
import time

import micropython
from machine import I2C, I2S, Pin

PM1 = 0x6E
ES8311 = 0x18
GPIO_MODO, GPIO_SALIDA, GPIO_DRIVER, GPIO_FUNCION = 0x10, 0x11, 0x13, 0x16
PANTALLA, AMPLIFICADOR = 0x04, 0x08  # GPIO2 y GPIO3 del M5PM1
TASA_BOCINA, TASA_MIC = 22050, 16000
BCLK, LRCK, SALIDA, ENTRADA = 17, 15, 14, 16

REPRODUCIR = ((0x00, 0x80), (0x01, 0xB5), (0x02, 0x18), (0x0D, 0x01), (0x12, 0x00), (0x13, 0x10), (0x32, 0xBF),
              (0x37, 0x08))
ESCUCHAR = ((0x00, 0x80), (0x01, 0xBA), (0x02, 0x18), (0x0D, 0x01), (0x0E, 0x02), (0x14, 0x10), (0x17, 0xFF),
            (0x1C, 0x6A))
DESCARTE_MIC_MS = 350  # el códec tarda en estabilizarse al encender; no cortar la primera sílaba
DESCARTE_TRAS_AVISO_MS = 60  # tras el pitido de «listo» hay que devolver el códec a micrófono
MAX_TONOS = 6  # pitidos guardados (los 4 que se usan suman unos 40 KB de la PSRAM)


@micropython.viper
def _canal_izquierdo(origen, destino, pares: int):
    """Deja en `destino` solo las muestras izquierdas de un PCM estéreo de 16 bits."""
    entrada = ptr8(origen)
    salida = ptr8(destino)
    i = 0
    while i < pares:
        salida[i * 2] = entrada[i * 4]
        salida[i * 2 + 1] = entrada[i * 4 + 1]
        i += 1


@micropython.viper
def amplitud(origen, muestras: int) -> int:
    """Pico aproximado (0-32767) de un PCM mono de 16 bits, mirando una de cada 8 muestras. Mueve la boca de la
    carita al ritmo de la voz sin frenar la reproducción."""
    entrada = ptr16(origen)
    pico = 0
    i = 0
    while i < muestras:
        valor = int(entrada[i])
        if valor > 32767:
            valor = 65536 - valor
        if valor > pico:
            pico = valor
        i += 8
    return pico


ESCALA_MAXIMA = 96  # de 256: el 37.5 % del volumen; a más, la bocina pide más corriente de la que llega por USB


def escala(volumen):
    """Volumen de la web (0-100) a la escala de a_estereo, con tope en ESCALA_MAXIMA."""
    return ESCALA_MAXIMA * max(0, min(100, int(volumen))) // 100


@micropython.viper
def a_estereo(origen, destino, muestras: int, escala: int):
    """Copia PCM mono de 16 bits a los dos canales de `destino`, multiplicado por escala/256. El máximo es
    ESCALA_MAXIMA (37.5 %): a más volumen la bocina pide más corriente de la que llega por USB y el Stick se
    reiniciaba por caída de voltaje."""
    entrada = ptr16(origen)
    salida = ptr16(destino)
    i = 0
    while i < muestras:
        valor = int(entrada[i])
        if valor > 32767:
            valor -= 65536
        valor = (valor * escala) >> 8
        salida[i * 2] = valor & 0xFFFF
        salida[i * 2 + 1] = valor & 0xFFFF
        i += 1


class Placa:
    def __init__(self):
        self.i2c = I2C(1, scl=Pin(48), sda=Pin(47), freq=100000)
        self._escribir(PM1, 0x09, 0x00)  # sin suspensión del M5PM1 por inactividad
        self._salida(PANTALLA)
        self._poner(GPIO_SALIDA, PANTALLA, True)
        self._salida(AMPLIFICADOR)
        self._poner(GPIO_SALIDA, AMPLIFICADOR, False)
        self.boton_a = Pin(11, Pin.IN, Pin.PULL_UP)
        self.boton_b = Pin(12, Pin.IN, Pin.PULL_UP)
        self._tonos = {}

    def _escribir(self, equipo, registro, valor):
        self.i2c.writeto_mem(equipo, registro, bytes([valor]))

    def _poner(self, registro, mascara, activo):
        actual = self.i2c.readfrom_mem(PM1, registro, 1)[0]
        self._escribir(PM1, registro, actual | mascara if activo else actual & ~mascara)

    def _salida(self, mascara):
        self._poner(GPIO_FUNCION, mascara, False)
        self._poner(GPIO_MODO, mascara, True)
        self._poner(GPIO_DRIVER, mascara, False)

    def _codec(self, registros):
        for registro, valor in registros:
            self._escribir(ES8311, registro, valor)

    def bateria_mv(self):
        return struct.unpack("<H", self.i2c.readfrom_mem(PM1, 0x22, 2))[0] & 0x0FFF

    def energia(self):
        """(mV, usb, valida) con tres lecturas y mediana. Una lectura suelta del PM1 a veces da 4 u 8 mV."""
        try:
            usb = self.con_usb()
        except OSError:
            usb = None
        lecturas = []
        for intento in range(3):
            try:
                mv = self.bateria_mv()
            except OSError:
                mv = None
            if mv is not None and 3000 <= mv <= 4500:
                lecturas.append(mv)
            if intento < 2:
                time.sleep_ms(20)
        if lecturas:
            lecturas.sort()
            return lecturas[len(lecturas) // 2], usb, True
        return None, usb, False

    def con_usb(self):
        return self.i2c.readfrom_mem(PM1, 0x04, 1)[0] & 0x07 != 2

    def abrir_bocina(self):
        """Prepara la bocina para recibir PCM de 16 bits estéreo a TASA_BOCINA. Se cierra con cerrar_bocina."""
        self._codec(REPRODUCIR)
        salida = I2S(0, sck=Pin(BCLK), ws=Pin(LRCK), sd=Pin(SALIDA), mode=I2S.TX, bits=16, format=I2S.STEREO,
                     rate=TASA_BOCINA, ibuf=16384)
        self._poner(GPIO_SALIDA, AMPLIFICADOR, True)
        return salida

    def cerrar_bocina(self, salida):
        try:
            salida.write(bytes(4096))  # silencio para vaciar el búfer antes de apagar el amplificador
        finally:
            self._poner(GPIO_SALIDA, AMPLIFICADOR, False)
            salida.deinit()

    def reproducir(self, muestras):
        """Reproduce PCM de 16 bits estéreo a TASA_BOCINA."""
        salida = self.abrir_bocina()
        try:
            salida.write(muestras)
        finally:
            self.cerrar_bocina(salida)

    def tono(self, frecuencia=880, duracion_ms=120, volumen=6000, porcentaje=100):
        """Pitido; `porcentaje` es el volumen de la web (0-100). En 0 no suena. Los pitidos se calculan una vez y se
        guardan: calcular el seno muestra por muestra retrasaba el inicio de la grabación."""
        volumen = volumen * max(0, min(100, porcentaje)) // 100
        if not volumen:
            return
        clave = (frecuencia, duracion_ms, volumen)
        muestras = self._tonos.get(clave)
        if muestras is None:
            total = TASA_BOCINA * duracion_ms // 1000
            muestras = bytearray(total * 4)
            paso = 2 * math.pi * frecuencia / TASA_BOCINA
            for i in range(total):
                valor = int(volumen * math.sin(paso * i))
                struct.pack_into("<hh", muestras, i * 4, valor, valor)
            if len(self._tonos) >= MAX_TONOS:
                self._tonos.clear()
            self._tonos[clave] = muestras
        self.reproducir(muestras)

    def grabar(self, duracion_ms, seguir=None, al_listo=None):
        """Graba PCM de 16 bits mono a TASA_MIC. `seguir()` puede cortar la grabación antes de tiempo;
        `al_listo()` avisa cuando el códec ya se estabilizó y se puede hablar."""
        self._codec(ESCUCHAR)
        entrada = I2S(1, sck=Pin(BCLK), ws=Pin(LRCK), sd=Pin(ENTRADA), mode=I2S.RX, bits=16, format=I2S.STEREO,
                      rate=TASA_MIC, ibuf=16384)
        bloque = bytearray(1024)
        try:
            fin = time.ticks_add(time.ticks_ms(), DESCARTE_MIC_MS)
            while time.ticks_diff(fin, time.ticks_ms()) > 0:
                entrada.readinto(bloque)
            if al_listo is not None:
                # El pitido cambia el códec a bocina. Hay que cerrar la entrada, sonar y volver a abrirla; si se
                # reproduce con la entrada activa, el micrófono entrega silencio y el servidor no entiende nada.
                entrada.deinit()
                al_listo()
                self._codec(ESCUCHAR)
                entrada = I2S(1, sck=Pin(BCLK), ws=Pin(LRCK), sd=Pin(ENTRADA), mode=I2S.RX, bits=16,
                              format=I2S.STEREO, rate=TASA_MIC, ibuf=16384)
                fin = time.ticks_add(time.ticks_ms(), DESCARTE_TRAS_AVISO_MS)
                while time.ticks_diff(fin, time.ticks_ms()) > 0:
                    entrada.readinto(bloque)
            # Se guarda crudo y se separa el canal al terminar: copiar muestra por muestra aquí perdería audio
            crudo = bytearray(TASA_MIC * duracion_ms // 1000 * 4)
            vista = memoryview(crudo)
            leido = 0
            while leido < len(crudo) and (seguir is None or seguir()):
                leido += entrada.readinto(vista[leido:leido + len(bloque)])
            pares = leido // 4
            _canal_izquierdo(crudo, crudo, pares)
            return vista[:pares * 2]
        finally:
            entrada.deinit()
            self._codec(((0x0D, 0xFC), (0x0E, 0x6A), (0x00, 0x00)))
