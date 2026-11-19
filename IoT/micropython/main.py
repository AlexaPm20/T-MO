import os
import sys
import time

import machine

from tmo.puente import ejecutar

INTENTOS_INTERFAZ = "/interfaz_intentos"
MAX_INTENTOS_INTERFAZ = 3
ARRANQUES = "/arranques.txt"
MAX_ARRANQUES = 20
CAUSAS = {machine.PWRON_RESET: "encendido o caida de voltaje", machine.HARD_RESET: "falla grave",
          machine.WDT_RESET: "perro guardian", machine.SOFT_RESET: "reinicio por software",
          machine.DEEPSLEEP_RESET: "despertar"}


def anotar_arranque():
    """Guarda el motivo de cada arranque (los últimos MAX_ARRANQUES) para diagnosticar reinicios sin reproducirlos."""
    try:
        try:
            with open(ARRANQUES) as f:
                lineas = f.read().splitlines()
        except OSError:
            lineas = []
        causa = machine.reset_cause()
        lineas.append("%d %s" % (causa, CAUSAS.get(causa, "otra")))
        with open(ARRANQUES, "w") as f:
            f.write("\n".join(lineas[-MAX_ARRANQUES:]) + "\n")
    except OSError:
        pass


anotar_arranque()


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
