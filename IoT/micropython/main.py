import os
import sys
import time

import machine

from tmo.puente import ejecutar

INTENTOS_INTERFAZ = "/interfaz_intentos"
MAX_INTENTOS_INTERFAZ = 3


def iniciar_interfaz():
    """Si la interfaz reinicia el Stick varias veces seguidas, arranca sin ella para que el puente siga atendiendo.
    Solo cuentan los reinicios por fallas: encender, desconectar o reiniciar a propósito vuelve a empezar la cuenta."""
    try:
        with open(INTENTOS_INTERFAZ) as f:
            intentos = int(f.read())
    except (OSError, ValueError):
        intentos = 0
    if machine.reset_cause() not in (machine.HARD_RESET, machine.WDT_RESET):
        intentos = 0
    if intentos >= MAX_INTENTOS_INTERFAZ:
        print("Interfaz desactivada tras", intentos, "reinicios")
        return
    with open(INTENTOS_INTERFAZ, "w") as f:
        f.write(str(intentos + 1))
    from tmo import interfaz
    interfaz.iniciar(INTENTOS_INTERFAZ)


try:
    iniciar_interfaz()
except Exception as error:  # sin pantalla ni red propia, el puente sigue funcionando
    sys.print_exception(error)

try:
    ejecutar()
except KeyboardInterrupt:
    raise
except Exception as error:
    sys.print_exception(error)
    time.sleep(10)
    machine.reset()
