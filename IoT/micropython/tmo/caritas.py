"""Caritas del Stick dibujadas con figuras simples del framebuffer (sin imágenes, para no gastar memoria).

dibujar(fb, carita, estado, fase, boca, parpadeo, fondo, tinta, mirada, dx, dy) pinta la cara completa en el búfer;
la pantalla se encarga de mandarlo.
- estado: "reposo", "escuchando", "pensando", "hablando", "feliz", "sorpresa", "triste", "bostezo" o "dormido".
- fase: contador que avanza en cada cuadro (puntos de «pensando», «z» de dormido).
- boca: apertura de 0 (cerrada) a 4 (muy abierta) mientras habla, según la amplitud del audio.
- parpadeo: ojos cerrados en este cuadro.
- fondo y tinta: colores de la web (RGB565 ya listo para la pantalla). Cada carita agrega sus propios acentos.
- mirada: -1 izquierda, 0 al frente, 1 derecha. dx, dy: desplazamiento de toda la cara (baile).
"""
from array import array

from .pantalla import AMBAR, AZUL, GRIS, ROJO, VERDE, color

ANCHO, ALTO = 240, 135
CX0 = ANCHO // 2
OJO_Y0, BOCA_Y0 = 56, 100
CIAN = color(70, 210, 230)
ROSA = color(245, 150, 180)
NARANJA = color(250, 160, 70)
LILA = color(170, 140, 245)

ESTADOS = ("reposo", "escuchando", "pensando", "hablando", "feliz", "sorpresa", "triste", "bostezo", "dormido")
CERRADOS = ("dormido",)  # ojos cerrados en estos estados


class _Cara:
    """Posición de la cara en este cuadro (con el desplazamiento del baile)."""
    cx, ojo, boca = CX0, OJO_Y0, BOCA_Y0


def _puntos(fb, fase, tinta):
    """Tres puntos que se encienden por turnos (pensando)."""
    for i in range(3):
        fb.ellipse(196 + i * 12, 22, 3, 3, tinta if (fase // 2) % 3 == i else GRIS, True)


def _zetas(fb, fase, tinta):
    """«z» que suben mientras duerme."""
    for i in range(3):
        paso = (fase + i * 4) % 12
        x, y, t = 182 + i * 14 + paso, 40 - paso * 2 - i * 6, 4 + i * 2
        if y < 2:
            continue
        fb.hline(x, y, t, tinta)
        fb.line(x + t - 1, y, x, y + t, tinta)
        fb.hline(x, y + t, t, tinta)


def _sonrisa(fb, x, y, ancho, alto, tinta, grosor=3):
    for g in range(grosor):
        fb.ellipse(x, y, ancho - g, alto - g, tinta, False, 0b1100)  # mitad inferior


def _triste(fb, x, y, ancho, alto, tinta, grosor=3):
    for g in range(grosor):
        fb.ellipse(x, y + alto, ancho - g, alto - g, tinta, False, 0b0011)  # mitad superior


def _ojo_cerrado(fb, x, y, ancho, tinta, contento=False):
    if contento:
        _triste(fb, x, y - 6, ancho, 6, tinta, 2)  # «^»: ojo cerrado contento
    else:
        _sonrisa(fb, x, y - 3, ancho, 5, tinta, 2)  # ojo dormido


def _boca_comun(fb, estado, boca, tinta, fondo, ancho=16):
    c = _Cara
    if estado == "hablando":
        fb.ellipse(c.cx, c.boca, ancho, 2 + boca * 4, tinta, True)
        fb.ellipse(c.cx, c.boca + 1, ancho - 4, max(1, boca * 3 - 1), ROSA, True)
    elif estado in ("sorpresa", "escuchando"):
        r = 8 if estado == "sorpresa" else 6
        fb.ellipse(c.cx, c.boca, r, r + 2, tinta, True)
        fb.ellipse(c.cx, c.boca, r - 3, r - 1, fondo, True)
    elif estado == "bostezo":
        fb.ellipse(c.cx, c.boca, 12, 14, tinta, True)
        fb.ellipse(c.cx, c.boca + 2, 8, 10, ROSA, True)
    elif estado == "pensando":
        fb.fill_rect(c.cx - 12, c.boca, 24, 3, tinta)
    elif estado == "triste":
        _triste(fb, c.cx, c.boca - 6, 20, 9, tinta)
    elif estado == "dormido":
        fb.ellipse(c.cx, c.boca, 5, 3, tinta, False)
    elif estado == "feliz":
        fb.ellipse(c.cx, c.boca - 6, 24, 14, tinta, True, 0b1100)
        fb.ellipse(c.cx, c.boca - 6, 18, 9, ROSA, True, 0b1100)
    else:
        _sonrisa(fb, c.cx, c.boca - 10, 24, 13, tinta)


# ── Consola: la de por defecto. Ojos grandes redondeados con brillo, mejillas y boca expresiva ────────────────────
def _consola(fb, estado, fase, boca, parpadeo, fondo, tinta, mirada):
    c = _Cara
    ancho, alto = 30, (40 if estado in ("escuchando", "sorpresa") else 34)
    for lado in (-1, 1):
        ox = c.cx + lado * 44
        if parpadeo or estado in CERRADOS or estado == "feliz":
            _ojo_cerrado(fb, ox, c.ojo + 4, 15, tinta, contento=estado == "feliz")
            continue
        if estado == "triste":
            fb.fill_rect(ox - ancho // 2, c.ojo - 6, ancho, 20, tinta)
            fb.fill_rect(ox - ancho // 2, c.ojo - 10, ancho, 8, fondo)  # párpado caído
            continue
        if estado == "bostezo":
            fb.fill_rect(ox - ancho // 2, c.ojo - 2, ancho, 8, tinta)
            continue
        dy = -6 if estado == "pensando" else 0
        x0, y0 = ox - ancho // 2, c.ojo - alto // 2 + dy
        fb.fill_rect(x0 + 4, y0, ancho - 8, alto, tinta)  # rectángulo de esquinas redondas
        fb.fill_rect(x0, y0 + 4, ancho, alto - 8, tinta)
        for ex, ey in ((x0 + 4, y0 + 4), (x0 + ancho - 5, y0 + 4), (x0 + 4, y0 + alto - 5),
                       (x0 + ancho - 5, y0 + alto - 5)):
            fb.ellipse(ex, ey, 4, 4, tinta, True)
        bx = ox + mirada * 7 + (4 if estado == "pensando" else 0)
        fb.fill_rect(bx - 2, y0 + 6, 7, 7, fondo)  # brillo
        fb.fill_rect(bx + 6, y0 + 15, 3, 3, fondo)
    if estado not in ("triste", "dormido"):
        for lado in (-1, 1):
            fb.ellipse(c.cx + lado * 74, c.ojo + 26, 9, 5, ROSA, True)  # mejillas
    _boca_comun(fb, estado, boca, tinta, fondo, 18)


# ── Clásica: ojos redondos con pupila y sonrisa ─────────────────────────────────────
def _clasica(fb, estado, fase, boca, parpadeo, fondo, tinta, mirada):
    c = _Cara
    r = 21 if estado in ("escuchando", "sorpresa") else 18
    for ox in (c.cx - 46, c.cx + 46):
        if parpadeo or estado in CERRADOS or estado == "feliz":
            _ojo_cerrado(fb, ox, c.ojo, 14, tinta, contento=estado == "feliz")
        elif estado in ("triste", "bostezo"):
            fb.ellipse(ox, c.ojo + 4, r, 8, tinta, True, 0b1100)
        else:
            fb.ellipse(ox, c.ojo, r, r, tinta, True)
            dx, dy = (5, -6) if estado == "pensando" else (mirada * 7, 0)
            fb.ellipse(ox + dx, c.ojo + dy, 8, 8, fondo, True)
            fb.ellipse(ox + dx + 3, c.ojo + dy - 3, 3, 3, tinta, True)
    _boca_comun(fb, estado, boca, tinta, fondo)


# ── Robot: ojos cuadrados, antena y boca de barras ──────────────────────────────────
def _robot(fb, estado, fase, boca, parpadeo, fondo, tinta, mirada):
    c = _Cara
    fb.rect(c.cx - 78, c.ojo - 34, 156, 104, GRIS)  # cabeza
    fb.vline(c.cx, c.ojo - 48, 14, GRIS)
    luz = VERDE if estado == "escuchando" else (CIAN if estado == "triste" else AMBAR)
    fb.ellipse(c.cx, c.ojo - 49, 4, 4, luz, True)
    for ox in (c.cx - 36, c.cx + 36):
        if parpadeo or estado in CERRADOS or estado in ("feliz", "bostezo"):
            fb.fill_rect(ox - 14, c.ojo - 1, 28, 3, tinta)
        elif estado == "triste":
            fb.fill_rect(ox - 14, c.ojo, 28, 8, tinta)
        else:
            alto = 22 if estado in ("escuchando", "sorpresa") else 18
            x = ox - 14 + mirada * 4
            fb.fill_rect(x, c.ojo - alto // 2, 28, alto, tinta)
            if estado == "pensando":
                fb.fill_rect(x, c.ojo - alto // 2, 28, alto // 2, fondo)
    fb.rect(c.cx - 34, c.boca - 10, 68, 20, tinta)
    for i in range(6):
        x = c.cx - 30 + i * 11
        if estado == "hablando":
            alto = 2 + ((boca * 4 + (i * 5 + fase) % 7) * 16) // 23
            fb.fill_rect(x, c.boca - alto // 2, 8, max(2, min(16, alto)), tinta)
        elif estado == "feliz":
            fb.fill_rect(x, c.boca + 3 - (abs(i * 2 - 5) // 2) * 3, 8, 3, tinta)  # barras en sonrisa
        elif estado in ("sorpresa", "bostezo"):
            fb.fill_rect(x, c.boca - 6, 8, 12, tinta)
        else:
            fb.fill_rect(x, c.boca - 1, 8, 2, tinta)


# ── Gatito: orejas, ojos ovalados, nariz y bigotes ─────────────────────────────────
_OREJA = array("h", (0, 0, 14, -26, 28, 0))
_OREJA_DENTRO = array("h", (0, 0, 8, -15, 16, 0))
_NARIZ = array("h", (0, 0, 12, 0, 6, 7))


def _gatito(fb, estado, fase, boca, parpadeo, fondo, tinta, mirada):
    c = _Cara
    for ox in (c.cx - 62, c.cx + 34):
        fb.poly(ox, c.ojo - 22, _OREJA, NARANJA, True)
        fb.poly(ox + 6, c.ojo - 24, _OREJA_DENTRO, ROSA, True)
    for ox in (c.cx - 38, c.cx + 38):
        if parpadeo or estado in CERRADOS or estado in ("feliz", "pensando", "bostezo"):
            _ojo_cerrado(fb, ox, c.ojo, 11, tinta, contento=estado == "feliz")
        elif estado == "triste":
            fb.ellipse(ox, c.ojo + 4, 10, 6, VERDE, True, 0b1100)
        else:
            alto = 15 if estado in ("escuchando", "sorpresa") else 12
            fb.ellipse(ox, c.ojo, 10, alto, VERDE, True)
            fb.ellipse(ox + mirada * 4, c.ojo, 2, alto - 3, fondo, True)
    fb.poly(c.cx - 6, c.ojo + 20, _NARIZ, ROSA, True)
    for lado in (-1, 1):
        for dy in (-4, 3):
            fb.line(c.cx + lado * 24, c.ojo + 28 + dy, c.cx + lado * 70, c.ojo + 24 + dy * 2, GRIS)
    if estado in ("hablando", "sorpresa", "bostezo", "triste", "escuchando"):
        _boca_comun(fb, estado, boca, tinta, fondo, 9)
    else:
        _sonrisa(fb, c.cx - 7, c.ojo + 28, 7, 6, tinta, 2)  # boca en «w»
        _sonrisa(fb, c.cx + 7, c.ojo + 28, 7, 6, tinta, 2)


# ── Minimal: dos ojos de cápsula y una línea ───────────────────────────────────────
def _capsula(fb, x, y, ancho, alto, tinta):
    r = ancho // 2
    if alto <= ancho:
        fb.fill_rect(x - r, y - alto // 2, ancho, max(2, alto), tinta)
        return
    fb.fill_rect(x - r, y - alto // 2 + r, ancho, alto - 2 * r, tinta)
    fb.ellipse(x, y - alto // 2 + r, r, r, tinta, True)
    fb.ellipse(x, y + alto // 2 - r, r, r, tinta, True)


def _minimal(fb, estado, fase, boca, parpadeo, fondo, tinta, mirada):
    c = _Cara
    for ox in (c.cx - 30, c.cx + 30):
        if parpadeo or estado in CERRADOS or estado in ("feliz", "bostezo"):
            _capsula(fb, ox, c.ojo, 14, 3, tinta)
        elif estado == "triste":
            _capsula(fb, ox, c.ojo + 6, 14, 10, tinta)
        else:
            alto = 40 if estado in ("escuchando", "sorpresa") else 32
            dy = -6 if estado == "pensando" else 0
            _capsula(fb, ox + mirada * 5, c.ojo + dy, 14, alto, tinta)
    if estado == "hablando":
        _capsula(fb, c.cx, c.boca + 4, 30, 3 + boca * 4, tinta)
    elif estado in ("escuchando", "sorpresa", "bostezo"):
        fb.ellipse(c.cx, c.boca + 4, 5 if estado == "escuchando" else 8, 5 if estado == "escuchando" else 9, tinta,
                   True)
    elif estado == "feliz":
        _sonrisa(fb, c.cx, c.boca - 4, 16, 8, tinta)
    elif estado == "triste":
        _triste(fb, c.cx, c.boca, 14, 6, tinta)
    else:
        fb.fill_rect(c.cx - 15, c.boca + 3, 30, 3, tinta)


_DIBUJOS = {"consola": _consola, "clasica": _clasica, "robot": _robot, "gatito": _gatito, "minimal": _minimal}


def dibujar(fb, carita, estado, fase=0, boca=0, parpadeo=False, fondo=0, tinta=0xFFFF, mirada=0, dx=0, dy=0):
    fb.fill(fondo)
    _Cara.cx, _Cara.ojo, _Cara.boca = CX0 + dx, OJO_Y0 + dy, BOCA_Y0 + dy
    estado = estado if estado in ESTADOS else "reposo"
    _DIBUJOS.get(carita, _consola)(fb, estado, fase, max(0, min(4, boca)), parpadeo, fondo, tinta,
                                   max(-1, min(1, mirada)))
    if estado == "pensando":
        _puntos(fb, fase, AMBAR)
    elif estado == "escuchando":
        fb.ellipse(14, 14, 5, 5, VERDE if fase % 2 == 0 else AZUL, True)  # punto de «grabando»
    elif estado == "dormido":
        _zetas(fb, fase, LILA)
    elif estado == "triste":
        fb.ellipse(14, 14, 4, 4, ROJO, True)  # algo salió mal: un punto discreto, sin ojos en X
