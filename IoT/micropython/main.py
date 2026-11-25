import gc
import os
import sys
import time

import machine

from tmo import registro
from tmo.puente import ejecutar

INTENTOS_INTERFAZ = "/interfaz_intentos"
MAX_INTENTOS_INTERFAZ = 3
ARRANQUES = "/arranques.txt"
MAX_ARRANQUES = 20
CAUSAS = {machine.PWRON_RESET: "encendido o caida de voltaje", machine.HARD_RESET: "falla grave",
          machine.WDT_RESET: "perro guardian", machine.SOFT_RESET: "reinicio por software",
          machine.DEEPSLEEP_RESET: "despertar"}


def _version():
    try:
        with open("/version.txt") as f:
            return f.read().strip()[:12]
    except OSError:
        return "?"


def anotar_arranque():
    """Guarda el motivo de cada arranque (los últimos MAX_ARRANQUES) para diagnosticar reinicios sin reproducirlos."""
    causa = machine.reset_cause()
    motivo = CAUSAS.get(causa, "otra")
    libre = gc.mem_free()
    try:
        try:
            with open(ARRANQUES) as f:
                lineas = f.read().splitlines()
        except OSError:
            lineas = []
        lineas.append("%d %s libre=%s" % (causa, motivo, libre))
        with open(ARRANQUES, "w") as f:
            f.write("\n".join(lineas[-MAX_ARRANQUES:]) + "\n")
    except OSError:
        pass
    registro.anotar("arranque", causa=motivo, causa_num=causa, version=_version(), libre=libre)


anotar_arranque()


def iniciar_interfaz():
    """Si la interfaz reinicia el Stick varias veces seguidas, arranca sin el saludo para que el puente siga atendiendo.
    También cuentan las caídas de voltaje (PWRON): un saludo que reinicia el Stick no puede repetirse en bucle. Un
    reinicio por software (actualización) o un despertar vuelven a empezar la cuenta."""
    try:
        with open(INTENTOS_INTERFAZ) as f:
            intentos = int(f.read())
    except (OSError, ValueError):
        intentos = 0
    causa = machine.reset_cause()
    if causa in (machine.SOFT_RESET, machine.DEEPSLEEP_RESET):
        intentos = 0
    from tmo import interfaz
    if intentos >= MAX_INTENTOS_INTERFAZ:
        print("Interfaz sin saludo tras", intentos, "reinicios")
        registro.anotar("interfaz_sin_saludo", intentos=intentos, causa=CAUSAS.get(causa, "otra"))
        interfaz.iniciar(INTENTOS_INTERFAZ, saludar=False)
        return
    try:
        with open(INTENTOS_INTERFAZ, "w") as f:
            f.write(str(intentos + 1))
    except OSError:
        pass
    interfaz.iniciar(INTENTOS_INTERFAZ)


try:
    iniciar_interfaz()
except Exception as error:  # sin pantalla, el puente sigue funcionando
    registro.error("interfaz_inicio", error)
    sys.print_exception(error)


FALLOS_PUENTE = 0
while True:
    inicio = time.ticks_ms()
    try:
        ejecutar()
    except KeyboardInterrupt:
        raise
    except Exception as error:
        registro.error("puente", error)
        registro.anotar("puente_error", tipo=type(error).__name__, libre=gc.mem_free())
        sys.print_exception(error)
        time.sleep(5)
        if time.ticks_diff(time.ticks_ms(), inicio) > 60000:
            FALLOS_PUENTE = 0
        FALLOS_PUENTE += 1
        if FALLOS_PUENTE >= 3:  # el puente no arranca: un reinicio limpio es la última salida
            registro.anotar("puente_reinicio", fallos=FALLOS_PUENTE)
            time.sleep(1)
            machine.reset()
    else:  # ejecutar() no debería regresar; si pasa, se reintenta sin reiniciar
        registro.anotar("puente_termino", libre=gc.mem_free())
        time.sleep(5)
