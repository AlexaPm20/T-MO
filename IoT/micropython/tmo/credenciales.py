"""Identidad del Stick, su clave y los ajustes que llegan desde la web, guardados en la flash.

La clave se obtiene al vincular el Stick desde la web (ver puente.Puente.vincular) y vive en /dispositivo.json. Si no
existe, se usa la de secrets.py (Sticks configurados antes por terminal). Los ajustes (volumen y carita) viven en
/ajustes.json para conservarlos entre arranques.
"""
import binascii
import json

import machine

import secrets

ARCHIVO = "/dispositivo.json"
ARCHIVO_AJUSTES = "/ajustes.json"
CARITAS = ("clasica", "robot", "gatito", "minimal")
AJUSTES_INICIALES = {"volumen": 70, "carita": "clasica"}  # los mismos que da el servidor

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


def aplicar_ajustes(nuevos, guardar=True):
    """Toma volumen (0-100) y carita de la respuesta del servidor. Lo que falte o no sea válido se deja como está.
    Regresa True si algo cambió."""
    if not isinstance(nuevos, dict):
        return False
    cambio = False
    volumen = nuevos.get("volumen")
    if isinstance(volumen, (int, float)) and not isinstance(volumen, bool):
        volumen = max(0, min(100, int(volumen)))
        if volumen != ajustes["volumen"]:
            ajustes["volumen"], cambio = volumen, True
    carita = nuevos.get("carita")
    if carita in CARITAS and carita != ajustes["carita"]:
        ajustes["carita"], cambio = carita, True
    if cambio and guardar:
        try:
            with open(ARCHIVO_AJUSTES, "w") as f:
                json.dump(ajustes, f)
        except OSError:
            pass
    return cambio


_cargar_ajustes()
