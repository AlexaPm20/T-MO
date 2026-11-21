"""Caritas del Stick dibujadas con figuras simples del framebuffer (sin imágenes, para no gastar memoria).

dibujar(fb, carita, estado, fase, boca, parpadeo, color_error) pinta la cara completa en el búfer; la pantalla se
encarga de mandarlo. Estados: "reposo", "escuchando", "pensando", "hablando" y "error".
- fase: contador que avanza en cada cuadro (puntos de «pensando»).
- boca: apertura de 0 (cerrada) a 4 (muy abierta) mientras habla, según la amplitud del audio.
- parpadeo: ojos cerrados en este cuadro.
"""
from array import array

from .pantalla import AMBAR, AZUL, BLANCO, GRIS, NEGRO, ROJO, VERDE, color

ANCHO, ALTO = 240, 135
CX = ANCHO // 2
OJO_Y, BOCA_Y = 56, 100
CIAN = color(70, 210, 230)
ROSA = color(245, 150, 180)
NARANJA = color(250, 160, 70)

ESTADOS = ("reposo", "escuchando", "pensando", "hablando", "error")


def _puntos(fb, fase, tinta):
    """Tres puntos que se encienden por turnos (pensando)."""
    for i in range(3):
        fb.ellipse(196 + i * 12, 22, 3, 3, tinta if (fase // 2) % 3 == i else GRIS, True)


def _x(fb, x, y, r, tinta):
    for d in (-1, 0, 1):
        fb.line(x - r, y - r + d, x + r, y + r + d, tinta)
        fb.line(x - r, y + r + d, x + r, y - r + d, tinta)


def _sonrisa(fb, x, y, ancho, alto, tinta, grosor=3):
    for g in range(grosor):
        fb.ellipse(x, y, ancho - g, alto - g, tinta, False, 0b1100)  # mitad inferior


def _triste(fb, x, y, ancho, alto, tinta, grosor=3):
    for g in range(grosor):
        fb.ellipse(x, y + alto, ancho - g, alto - g, tinta, False, 0b0011)  # mitad superior


# ── Clásica: ojos redondos con pupila y sonrisa ─────────────────────────────────────
def _clasica(fb, estado, fase, boca, parpadeo, error):
    r = 21 if estado == "escuchando" else 18
    for ox in (CX - 46, CX + 46):
        if estado == "error":
            _x(fb, ox, OJO_Y, 10, error)
        elif parpadeo:
            fb.fill_rect(ox - r, OJO_Y - 2, 2 * r, 4, BLANCO)
        else:
            fb.ellipse(ox, OJO_Y, r, r, BLANCO, True)
            dx, dy = (5, -6) if estado == "pensando" else (0, 0)
            fb.ellipse(ox + dx, OJO_Y + dy, 8, 8, NEGRO, True)
            fb.ellipse(ox + dx + 3, OJO_Y + dy - 3, 3, 3, BLANCO, True)
    if estado == "hablando":
        fb.ellipse(CX, BOCA_Y, 16, 2 + boca * 4, ROSA, True)
        fb.ellipse(CX, BOCA_Y, 16, 2 + boca * 4, BLANCO, False)
    elif estado == "escuchando":
        fb.ellipse(CX, BOCA_Y, 7, 7, BLANCO, False)
        fb.ellipse(CX, BOCA_Y, 6, 6, BLANCO, False)
    elif estado == "pensando":
        fb.fill_rect(CX - 12, BOCA_Y, 24, 3, BLANCO)
    elif estado == "error":
        _triste(fb, CX, BOCA_Y - 6, 22, 10, error)
    else:
        _sonrisa(fb, CX, BOCA_Y - 10, 26, 14, BLANCO)


# ── Robot: ojos cuadrados, antena y boca de barras ──────────────────────────────────
def _robot(fb, estado, fase, boca, parpadeo, error):
    tinta = error if estado == "error" else CIAN
    fb.rect(CX - 78, 22, 156, 104, GRIS)  # cabeza
    fb.vline(CX, 8, 14, GRIS)
    fb.ellipse(CX, 7, 4, 4, ROJO if estado == "error" else (VERDE if estado == "escuchando" else AMBAR), True)
    for ox in (CX - 36, CX + 36):
        if estado == "error":
            fb.fill_rect(ox - 14, OJO_Y - 3, 28, 6, tinta)
        elif parpadeo:
            fb.fill_rect(ox - 14, OJO_Y - 1, 28, 3, tinta)
        else:
            alto = 22 if estado == "escuchando" else 18
            fb.fill_rect(ox - 14, OJO_Y - alto // 2, 28, alto, tinta)
            if estado == "pensando":
                fb.fill_rect(ox - 14, OJO_Y - alto // 2, 28, alto // 2, NEGRO)
    fb.rect(CX - 34, BOCA_Y - 10, 68, 20, tinta)
    for i in range(6):
        x = CX - 30 + i * 11
        if estado == "hablando":
            alto = 2 + ((boca * 4 + (i * 5 + fase) % 7) * 16) // 23
            fb.fill_rect(x, BOCA_Y - alto // 2, 8, max(2, min(16, alto)), tinta)
        else:
            fb.fill_rect(x, BOCA_Y - 1, 8, 2, tinta)


# ── Gatito: orejas, ojos ovalados, nariz y bigotes ─────────────────────────────────
_OREJA = array("h", (0, 0, 14, -26, 28, 0))
_OREJA_DENTRO = array("h", (0, 0, 8, -15, 16, 0))
_NARIZ = array("h", (0, 0, 12, 0, 6, 7))


def _gatito(fb, estado, fase, boca, parpadeo, error):
    for ox in (CX - 62, CX + 34):
        fb.poly(ox, 34, _OREJA, NARANJA, True)
        fb.poly(ox + 6, 32, _OREJA_DENTRO, ROSA, True)
    for ox in (CX - 38, CX + 38):
        if estado == "error":
            _x(fb, ox, OJO_Y, 9, error)
        elif parpadeo or estado == "pensando":
            _sonrisa(fb, ox, OJO_Y - 4, 11, 6, BLANCO, 2)  # ojos cerrados contentos
        else:
            alto = 15 if estado == "escuchando" else 12
            fb.ellipse(ox, OJO_Y, 10, alto, VERDE, True)
            fb.ellipse(ox, OJO_Y, 2, alto - 3, NEGRO, True)
    fb.poly(CX - 6, 76, _NARIZ, ROSA, True)  # nariz
    for lado in (-1, 1):
        for dy in (-4, 3):
            fb.line(CX + lado * 24, 84 + dy, CX + lado * 70, 80 + dy * 2, GRIS)
    if estado == "hablando":
        fb.ellipse(CX, 94, 9, 2 + boca * 3, ROSA, True)
    elif estado == "error":
        _triste(fb, CX, 88, 12, 6, error, 2)
    else:
        _sonrisa(fb, CX - 7, 84, 7, 6, BLANCO, 2)  # boca en «w»
        _sonrisa(fb, CX + 7, 84, 7, 6, BLANCO, 2)


# ── Minimal: dos ojos de cápsula y una línea ───────────────────────────────────────
def _capsula(fb, x, y, ancho, alto, tinta):
    r = ancho // 2
    if alto <= ancho:
        fb.fill_rect(x - r, y - alto // 2, ancho, max(2, alto), tinta)
        return
    fb.fill_rect(x - r, y - alto // 2 + r, ancho, alto - 2 * r, tinta)
    fb.ellipse(x, y - alto // 2 + r, r, r, tinta, True)
    fb.ellipse(x, y + alto // 2 - r, r, r, tinta, True)


def _minimal(fb, estado, fase, boca, parpadeo, error):
    tinta = error if estado == "error" else BLANCO
    for ox in (CX - 30, CX + 30):
        if estado == "error":
            _capsula(fb, ox, OJO_Y, 14, 4, tinta)
        elif parpadeo:
            _capsula(fb, ox, OJO_Y, 14, 3, tinta)
        else:
            alto = 40 if estado == "escuchando" else 32
            dy = -6 if estado == "pensando" else 0
            _capsula(fb, ox, OJO_Y + dy, 14, alto, tinta)
    if estado == "hablando":
        _capsula(fb, CX, BOCA_Y + 4, 30, 3 + boca * 4, tinta)
    elif estado == "escuchando":
        fb.ellipse(CX, BOCA_Y + 4, 5, 5, tinta, True)
    else:
        fb.fill_rect(CX - 15, BOCA_Y + 3, 30, 3, tinta)


_DIBUJOS = {"clasica": _clasica, "robot": _robot, "gatito": _gatito, "minimal": _minimal}


def dibujar(fb, carita, estado, fase=0, boca=0, parpadeo=False, color_error=ROJO):
    fb.fill(NEGRO)
    _DIBUJOS.get(carita, _clasica)(fb, estado if estado in ESTADOS else "reposo", fase, max(0, min(4, boca)),
                                   parpadeo, color_error)
    if estado == "pensando":
        _puntos(fb, fase, AMBAR)
    elif estado == "escuchando":
        fb.ellipse(14, 14, 5, 5, VERDE if fase % 2 == 0 else AZUL, True)  # punto de «grabando»
