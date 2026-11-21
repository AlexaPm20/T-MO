"""Pantalla ST7789 de 240x135 del M5StickS3, en horizontal."""
import framebuf
import time

from machine import PWM, SPI, Pin

ANCHO, ALTO = 240, 135
DESPLAZA_X, DESPLAZA_Y = 40, 53
ACENTOS = {"á": "a", "é": "e", "í": "i", "ó": "o", "ú": "u", "ü": "u", "ñ": "n", "Á": "A", "É": "E", "Í": "I",
           "Ó": "O", "Ú": "U", "Ñ": "N", "¿": "", "¡": "", "«": '"', "»": '"', "…": "..."}


def color(r, g, b):
    valor = (r & 0xF8) << 8 | (g & 0xFC) << 3 | b >> 3
    return (valor & 0xFF) << 8 | valor >> 8  # la pantalla recibe primero el byte alto


def color_hex(texto, defecto):
    """«#RRGGBB» de la web a RGB565 para la pantalla. Si no es válido, usa `defecto` (también «#RRGGBB»)."""
    for valor in (texto, defecto):
        if isinstance(valor, str) and len(valor) == 7 and valor[0] == "#":
            try:
                n = int(valor[1:], 16)
            except ValueError:
                continue
            return color(n >> 16 & 255, n >> 8 & 255, n & 255)
    return 0


NEGRO, BLANCO = color(0, 0, 0), color(255, 255, 255)
AZUL, GRIS = color(36, 76, 165), color(170, 176, 190)
VERDE, ROJO, AMBAR = color(60, 200, 110), color(235, 80, 80), color(245, 180, 60)


def _ascii(texto):
    return "".join(ACENTOS.get(c, c if " " <= c <= "~" else "?") for c in str(texto))


class Pantalla:
    def __init__(self):
        self.cs, self.dc, self.rst = Pin(41, Pin.OUT, value=1), Pin(45, Pin.OUT, value=0), Pin(21, Pin.OUT, value=1)
        # Sin miso: el pin que MicroPython usa por defecto (G37) pertenece a la PSRAM y reinicia el chip
        self.spi = SPI(2, baudrate=40000000, polarity=0, phase=0, sck=Pin(40), mosi=Pin(39), miso=None)
        self.luz = PWM(Pin(38), freq=1000, duty_u16=0)
        self.bufer = bytearray(ANCHO * ALTO * 2)
        self.fb = framebuf.FrameBuffer(self.bufer, ANCHO, ALTO, framebuf.RGB565)
        self._letra = bytearray(8)
        self._molde = framebuf.FrameBuffer(self._letra, 8, 8, framebuf.MONO_HLSB)
        self.rst(0)
        time.sleep_ms(20)
        self.rst(1)
        time.sleep_ms(120)
        for comando, datos in ((0x01, b""), (0x11, b""), (0x3A, b"\x55"), (0x36, b"\x60"), (0x21, b""), (0x13, b""),
                               (0x29, b"")):
            self._enviar(comando, datos)
            time.sleep_ms(130 if comando in (0x01, 0x11) else 10)
        self.brillo(70)

    def _enviar(self, comando, datos=b""):
        self.cs(0)
        self.dc(0)
        self.spi.write(bytes([comando]))
        if datos:
            self.dc(1)
            self.spi.write(datos)
        self.cs(1)

    def brillo(self, porcentaje):
        self.luz.duty_u16(65535 * porcentaje // 100)

    def limpiar(self, fondo=NEGRO):
        self.fb.fill(fondo)

    def texto(self, x, y, contenido, tinta=BLANCO, escala=1):
        if escala == 1:  # la letra nativa del framebuffer: mucho más rápida que pintar punto por punto
            self.fb.text(_ascii(contenido), x, y, tinta)
            return
        for caracter in _ascii(contenido):
            if x + 8 * escala > ANCHO:
                break
            self._molde.fill(0)
            self._molde.text(caracter, 0, 0, 1)
            for fila in range(8):
                bits = self._letra[fila]
                for columna in range(8):
                    if bits & (0x80 >> columna):
                        self.fb.fill_rect(x + columna * escala, y + fila * escala, escala, escala, tinta)
            x += 8 * escala

    def centrado(self, y, contenido, tinta=BLANCO, escala=2):
        """Texto centrado a lo ancho; si no cabe a esta escala, baja una."""
        contenido = _ascii(contenido)
        while escala > 1 and len(contenido) * 8 * escala > ANCHO:
            escala -= 1
        self.texto(max(0, (ANCHO - len(contenido) * 8 * escala) // 2), y, contenido, tinta, escala)

    def mostrar(self):
        x, y = DESPLAZA_X, DESPLAZA_Y
        fin_x, fin_y = x + ANCHO - 1, y + ALTO - 1
        self._enviar(0x2A, bytes([x >> 8, x & 255, fin_x >> 8, fin_x & 255]))
        self._enviar(0x2B, bytes([y >> 8, y & 255, fin_y >> 8, fin_y & 255]))
        self.cs(0)
        self.dc(0)
        self.spi.write(b"\x2C")
        self.dc(1)
        self.spi.write(self.bufer)
        self.cs(1)
