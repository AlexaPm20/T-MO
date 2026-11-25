"""Registro persistente para diagnosticar reinicios del Stick sin tenerlo conectado a la computadora.

Guarda en /eventos.txt las últimas vueltas del arranque, la red y el saludo (con batería, USB y memoria libre) y en
/errores.txt las últimas excepciones con su traza. Todo va en try/except: si la flash falla, el Stick sigue igual.
"""
import gc
import io
import sys
import time

EVENTOS = "/eventos.txt"
ERRORES = "/errores.txt"
MAX_EVENTOS = 120
MAX_ERRORES = 20


def _leer(archivo):
    try:
        with open(archivo) as f:
            return f.read().splitlines()
    except OSError:
        return []


def _guardar(archivo, lineas, maximo):
    try:
        with open(archivo, "w") as f:
            f.write("\n".join(lineas[-maximo:]) + "\n")
    except OSError:
        pass


def anotar(evento, **datos):
    """Una línea con los ticks, el evento y sus datos. Los ticks se reinician en cada arranque: se comparan con la
    línea «arranque» de /eventos.txt."""
    partes = [str(time.ticks_ms()), str(evento)]
    for clave in sorted(datos):
        partes.append("%s=%s" % (clave, datos[clave]))
    _guardar(EVENTOS, _leer(EVENTOS) + [" ".join(partes)], MAX_EVENTOS)


def error(nombre, excepcion):
    """Guarda la traza completa de una excepción (las últimas MAX_ERRORES)."""
    try:
        bufer = io.StringIO()
        sys.print_exception(excepcion, bufer)
        traza = bufer.getvalue()
    except Exception:
        traza = repr(excepcion)
    bloque = "--- %s ticks=%s libre=%s\n%s" % (nombre, time.ticks_ms(), gc.mem_free(), traza)
    _guardar(ERRORES, _leer(ERRORES) + bloque.splitlines(), MAX_ERRORES * 12)


def leer(archivo=EVENTOS):
    """Devuelve el contenido guardado (para mostrarlo desde el REPL o la consola)."""
    return "\n".join(_leer(archivo))
