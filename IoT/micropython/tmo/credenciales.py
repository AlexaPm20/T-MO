"""Identidad del Stick, su clave y los ajustes que llegan desde la web, guardados en la flash.

La clave se obtiene al vincular el Stick desde la web (ver puente.Puente.vincular) y vive en /dispositivo.json. Si no
existe, se usa la de secrets.py (Sticks configurados antes por terminal). Los ajustes de la web (volumen, carita,
colores de fondo y de cara, animaciones y hora) viven en /ajustes.json para conservarlos entre arranques.
"""
import binascii
import json

import machine

import secrets

ARCHIVO = "/dispositivo.json"
ARCHIVO_AJUSTES = "/ajustes.json"
CARITAS = ("consola", "clasica", "robot", "gatito", "minimal")
FONDO, COLOR = "#101828", "#FFFFFF"
# Los mismos que da el servidor
AJUSTES_INICIALES = {"volumen": 70, "carita": "consola", "fondo": FONDO, "color": COLOR, "animaciones": True,
                     "hora": True}

_guardado = None
ajustes = dict(AJUSTES_INICIALES)


def _leer():
    global _guardado
    if _guardado is None:
        try:
            with open(ARCHIVO) as f:
                _guardado = json.load(f)
        except (OSError, ValueError):
            _guardado = {}
    return _guardado


def identificador():
    """El de secrets.py si existe; si no, uno fijo derivado del chip («M5S3-» + 8 hexadecimales)."""
    propio = getattr(secrets, "DISPOSITIVO", "") or ""
    if propio and "XXXX" not in propio:
        return propio
    return "M5S3-" + binascii.hexlify(machine.unique_id()).decode().upper()[-8:]


def clave():
    """Clave vigente o None si el Stick aún no está vinculado."""
    guardada = _leer().get("clave")
    if guardada:
        return guardada
    if _leer().get("borrada"):  # la desvincularon: la de secrets.py tampoco sirve
        return None
    propia = getattr(secrets, "CLAVE_DISPOSITIVO", "") or ""
    return propia if propia and propia != "clave-del-dispositivo" else None


def autorizacion():
    return "Dispositivo %s:%s" % (identificador(), clave() or "")


def guardar_clave(nueva):
    global _guardado
    _guardado = {"identificador": identificador(), "clave": nueva}
    with open(ARCHIVO, "w") as f:
        json.dump(_guardado, f)


def borrar_clave():
    """El servidor ya no reconoce la clave: se olvida y el Stick vuelve a pedir un código de vinculación."""
    global _guardado
    _guardado = {"borrada": True}
    with open(ARCHIVO, "w") as f:
        json.dump(_guardado, f)


def _cargar_ajustes():
    try:
        with open(ARCHIVO_AJUSTES) as f:
            aplicar_ajustes(json.load(f), guardar=False)
    except (OSError, ValueError, TypeError):
        pass


def _es_color(valor):
    if not (isinstance(valor, str) and len(valor) == 7 and valor[0] == "#"):
        return False
    try:
        int(valor[1:], 16)
        return True
    except ValueError:
        return False


def aplicar_ajustes(nuevos, guardar=True):
    """Toma volumen (0-100), carita, fondo y color («#RRGGBB»), animaciones y hora (bool) de la respuesta del
    servidor. Lo que falte o no sea válido se deja como está. Regresa True si algo cambió."""
    if not isinstance(nuevos, dict):
        return False
    previo = dict(ajustes)
    volumen = nuevos.get("volumen")
    if isinstance(volumen, (int, float)) and not isinstance(volumen, bool):
        ajustes["volumen"] = max(0, min(100, int(volumen)))
    if nuevos.get("carita") in CARITAS:
        ajustes["carita"] = nuevos["carita"]
    for clave in ("fondo", "color"):
        if _es_color(nuevos.get(clave)):
            ajustes[clave] = nuevos[clave].upper()
    for clave in ("animaciones", "hora"):
        if isinstance(nuevos.get(clave), bool):
            ajustes[clave] = nuevos[clave]
    if isinstance(nuevos.get("zona_minutos"), int) and -720 <= nuevos["zona_minutos"] <= 840:
        ajustes["zona_minutos"] = nuevos["zona_minutos"]  # opcional: zona fija; sin ella, hora del Pacífico
    cambio = ajustes != previo
    if cambio and guardar:
        try:
            with open(ARCHIVO_AJUSTES, "w") as f:
                json.dump(ajustes, f)
        except OSError:
            pass
    return cambio


_cargar_ajustes()
