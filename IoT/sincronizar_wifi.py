#!/usr/bin/env python3
"""Deja en el ESP32 puente la red Wi-Fi a la que está conectada esta laptop.

Revisa cada pocos segundos si el ESP está conectado por USB. Solo escribe y reinicia el ESP cuando la red cambió desde
la última vez, para no interrumpir el puente sin necesidad. La contraseña sale de NetworkManager y nunca se imprime.

Uso:  python sincronizar_wifi.py            (se queda vigilando)
      python sincronizar_wifi.py --una-vez  (sincroniza y termina)
      python sincronizar_wifi.py --forzar   (escribe aunque la red no haya cambiado)

TMO_STICK_SERIE limita la sincronización al ESP cuyo número de serie USB contenga ese texto.
"""
import glob
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ESTADO = Path.home() / '.local/state/tmo-stick/wifi.sha256'
MPREMOTE = str(Path(sys.executable).parent / 'mpremote')
INTERVALO = 5
ESPERA_TRAS_FALLO = 30
SEGURIDAD_CON_CLAVE = {'wpa-psk', 'sae'}


def nmcli(*argumentos):
    r = subprocess.run(['nmcli', '-e', 'no', *argumentos], capture_output=True, text=True, timeout=15)
    return r.stdout.strip() if r.returncode == 0 else ''


def red_actual():
    """(ssid, clave) de la red activa, o None si no hay Wi-Fi o no se puede leer su contraseña."""
    for linea in nmcli('-t', '-f', 'DEVICE,TYPE,STATE', 'device').splitlines():
        dispositivo, tipo, estado = linea.split(':')[:3]
        if tipo != 'wifi' or estado != 'connected':
            continue
        conexion = nmcli('-g', 'GENERAL.CONNECTION', 'device', 'show', dispositivo)
        ssid = nmcli('-g', '802-11-wireless.ssid', 'connection', 'show', conexion)
        seguridad = nmcli('-g', '802-11-wireless-security.key-mgmt', 'connection', 'show', conexion)
        if not seguridad:
            return ssid, ''
        if seguridad not in SEGURIDAD_CON_CLAVE:
            return None
        clave = nmcli('-s', '-g', '802-11-wireless-security.psk', 'connection', 'show', conexion)
        return (ssid, clave) if clave else None
    return None


def puerto_del_esp():
    serie = os.environ.get('TMO_STICK_SERIE', '').lower()
    return next((p for p in sorted(glob.glob('/dev/serial/by-id/*Espressif*')) if serie in p.lower()), None)


def mpremote(puerto, *comando):
    subprocess.run([MPREMOTE, 'connect', os.path.realpath(puerto), *comando], check=True, capture_output=True, timeout=60)


def sincronizar(forzar=False):
    """Regresa True si escribió la red en el ESP."""
    puerto, red = puerto_del_esp(), red_actual()
    if not puerto or not red:
        return False
    huella = hashlib.sha256(json.dumps([os.path.basename(puerto), *red]).encode()).hexdigest()
    if not forzar and ESTADO.exists() and ESTADO.read_text() == huella:
        return False
    with tempfile.NamedTemporaryFile('w', suffix='.json') as archivo:  # se crea legible solo para esta cuenta
        json.dump({'ssid': red[0], 'clave': red[1]}, archivo)
        archivo.flush()
        mpremote(puerto, 'fs', 'cp', archivo.name, ':/wifi_usb.json')
    mpremote(puerto, 'reset')
    ESTADO.parent.mkdir(parents=True, exist_ok=True)
    ESTADO.write_text(huella)
    ESTADO.chmod(0o600)
    print(f'Wi-Fi del ESP actualizado: {red[0]}', flush=True)
    return True


def main():
    forzar = '--forzar' in sys.argv
    if forzar or '--una-vez' in sys.argv:
        sincronizar(forzar)
        return
    while True:
        try:
            sincronizar()
            time.sleep(INTERVALO)
        except (OSError, subprocess.SubprocessError) as error:
            print(f'No se pudo sincronizar: {type(error).__name__}', flush=True)
            time.sleep(ESPERA_TRAS_FALLO)


if __name__ == '__main__':
    main()
