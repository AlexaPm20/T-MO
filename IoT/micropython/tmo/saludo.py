"""Saludo de encendido: la frase de Tmo-T AI con el nombre del dueño, guardada en la flash para decirla al encender
aunque el servidor o la voz tarden. Los audios (PCM de 16 bits, mono, 22050 Hz) viven en /saludo/<franja>.pcm y su
versión en /saludo/version.txt; el puente los descarga solo cuando la señal trae otra «saludo_version».

Franjas: mañana de 5:00 a 11:59, tarde de 12:00 a 18:59, noche de 19:00 a 4:59 y «general» si aún no hay hora.
"""
import os

CARPETA = "/saludo"
VERSION = CARPETA + "/version.txt"
FRANJAS = ("manana", "tarde", "noche", "general")
TROZO = 2048  # bytes que se leen de la flash por vuelta: poca memoria y la bocina nunca se queda sin datos


def version_guardada():
    try:
        with open(VERSION) as f:
            return f.read().strip() or None
    except OSError:
        return None


def franja(hora):
    """Franja para una hora local (0–23), o «general» si todavía no hay hora."""
    if hora is None:
        return "general"
    if 5 <= hora < 12:
        return "manana"
    if 12 <= hora < 19:
        return "tarde"
    return "noche"


def ruta(nombre):
    """Archivo del audio de una franja si está guardado; si falta, el general; None si no hay ninguno."""
    for candidata in (nombre, "general"):
        archivo = "%s/%s.pcm" % (CARPETA, candidata)
        try:
            if os.stat(archivo)[6] > 0:
                return archivo
        except OSError:
            pass
    return None


def reproducir(archivo, escribir, seguir):
    """Lee el audio por trozos y se lo pasa a `escribir` (la misma función que usa la voz). True si terminó."""
    bufer = bytearray(TROZO)
    vista = memoryview(bufer)
    with open(archivo, "rb") as f:
        while True:
            if not seguir():
                return False
            leido = f.readinto(bufer)
            if not leido:
                return True
            escribir(vista[:leido - (leido % 2)])  # muestras completas de 16 bits


def preparar_carpeta():
    try:
        os.mkdir(CARPETA)
    except OSError:
        pass


def instalar(nombres, version):
    """Pone encima los audios descargados (<franja>.pcm.nuevo) y guarda la versión. Solo se llama si todo llegó bien."""
    for nombre in nombres:
        final = "%s/%s.pcm" % (CARPETA, nombre)
        try:
            os.rename(final + ".nuevo", final)
        except OSError:  # algunos sistemas de archivos no reemplazan al renombrar
            borrar(final)
            os.rename(final + ".nuevo", final)
    with open(VERSION, "w") as f:
        f.write(version)


def borrar(archivo):
    try:
        os.remove(archivo)
    except OSError:
        pass


def olvidar():
    """El Stick se desvinculó: el saludo era de su dueño anterior, así que se borra."""
    for nombre in FRANJAS:
        borrar("%s/%s.pcm" % (CARPETA, nombre))
    borrar(VERSION)
