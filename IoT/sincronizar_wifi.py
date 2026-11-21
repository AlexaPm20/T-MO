#!/usr/bin/env python3
"""Deja en el ESP32 puente las redes Wi-Fi guardadas en esta laptop (sin las de 5 GHz, que el ESP32-S3 no usa).

Revisa cada pocos segundos si el ESP está conectado por USB. Solo escribe y reinicia el ESP cuando la red cambió desde
la última vez, para no interrumpir el puente sin necesidad. La contraseña sale de NetworkManager y nunca se imprime.

Uso:  python sincronizar_wifi.py            (se queda vigilando)
      python sincronizar_wifi.py --una-vez  (sincroniza y termina)
      python sincronizar_wifi.py --forzar   (escribe aunque la red no haya cambiado)

TMO_STICK_SERIE limita la sincronización al ESP cuyo número de serie USB contenga ese texto.

Obsoleto: lo reemplaza laptop/tmo_laptop.py (servicio tmo-laptop), que fusiona las redes sin borrar las del Stick y
solo escribe a Stick con firmware T-MO. Se conserva por compatibilidad mientras se migra (ver IoT/README.md).
"""
import glob
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ESTADO = Path.home() / '.local/state/tmo-stick/wifi.sha256'
BANDAS = ESTADO.with_name('bandas.json')
MPREMOTE = str(Path(sys.executable).parent / 'mpremote')
INTERVALO = 5
ESPERA_TRAS_FALLO = 30
SEGURIDAD_CON_CLAVE = {'wpa-psk', 'sae'}
MHZ_5GHZ = 4900
MAX_REDES = 10
NOMBRE_5GHZ = re.compile(r'(?i)5\s*g(hz)?\b|5g|[_-]5$')


def nmcli(*argumentos):
    r = subprocess.run(['nmcli', '-e', 'no', *argumentos], capture_output=True, text=True, timeout=15)
    return r.stdout.strip() if r.returncode == 0 else ''


def _datos_de(conexion):
    """(ssid, clave) de un perfil Wi-Fi guardado, o None si no se puede usar (por ejemplo, red empresarial)."""
    ssid = nmcli('-g', '802-11-wireless.ssid', 'connection', 'show', conexion)
    if not ssid:
        return None
    seguridad = nmcli('-g', '802-11-wireless-security.key-mgmt', 'connection', 'show', conexion)
    if not seguridad:
        return ssid, ''
    if seguridad not in SEGURIDAD_CON_CLAVE:
        return None
    clave = nmcli('-s', '-g', '802-11-wireless-security.psk', 'connection', 'show', conexion)
    return (ssid, clave) if clave else None


def bandas_vistas():
    """{ssid: {'24': visto en 2.4 GHz, '5': visto en 5 GHz}} acumulado: lo que la laptop ve ahora más lo que ya había
    visto. Así una red que parpadea en el escaneo no entra y sale de la lista ni reinicia el Stick cada vez."""
    try:
        bandas = json.loads(BANDAS.read_text())
    except (OSError, ValueError):
        bandas = {}
    for linea in nmcli('-t', '-f', 'FREQ,SSID', 'device', 'wifi', 'list').splitlines():
        frecuencia, _, ssid = linea.partition(':')
        try:
            mhz = int(frecuencia.split()[0])
        except (ValueError, IndexError):
            continue
        if ssid:
            bandas.setdefault(ssid, {'24': False, '5': False})['5' if mhz >= MHZ_5GHZ else '24'] = True
    try:
        BANDAS.parent.mkdir(parents=True, exist_ok=True)
        BANDAS.write_text(json.dumps(bandas))
    except OSError:
        pass
    return bandas


def es_5ghz(ssid, bandas):
    """El Stick (ESP32-S3) solo usa 2.4 GHz: se descarta la red que nunca se ha visto en 2.4 GHz pero sí en 5, o la
    que nunca se ha visto y su nombre indica 5 GHz («Mega_5G», «IZZI-5G», «…_5»)."""
    vistas = bandas.get(ssid)
    if vistas and vistas.get('24'):
        return False
    if vistas and vistas.get('5'):
        return True
    return bool(NOMBRE_5GHZ.search(ssid))


def redes_guardadas():
    """Redes Wi-Fi guardadas en la laptop que el Stick puede usar: primero la activa y sin las de 5 GHz. El Stick se
    conecta a la de mejor señal entre las que vea."""
    activas = {linea.split(':')[0] for linea in nmcli('-t', '-f', 'NAME,TYPE', 'connection', 'show', '--active')
               .splitlines() if linea.endswith(':802-11-wireless')}
    perfiles = [linea.rsplit(':', 1)[0] for linea in nmcli('-t', '-f', 'NAME,TYPE', 'connection', 'show').splitlines()
                if linea.endswith(':802-11-wireless')]
    bandas, redes, vistas = bandas_vistas(), [], set()
    for conexion in sorted(perfiles, key=lambda n: n not in activas):
        datos = _datos_de(conexion)
        if datos and not es_5ghz(datos[0], bandas) and datos[0] not in vistas:
            vistas.add(datos[0])
            redes.append(datos)
    return redes[:MAX_REDES]


def puerto_del_esp():
    serie = os.environ.get('TMO_STICK_SERIE', '').lower()
    return next((p for p in sorted(glob.glob('/dev/serial/by-id/*Espressif*')) if serie in p.lower()), None)


def mpremote(puerto, *comando):
    subprocess.run([MPREMOTE, 'connect', os.path.realpath(puerto), *comando], check=True, capture_output=True, timeout=60)


def sincronizar(forzar=False):
    """Regresa True si escribió las redes en el ESP. Solo lo reinicia si la lista de redes cambió."""
    puerto, redes = puerto_del_esp(), redes_guardadas()
    if not puerto or not redes:
        return False
    huella = hashlib.sha256(json.dumps([os.path.basename(puerto), sorted(redes)]).encode()).hexdigest()
    if not forzar and ESTADO.exists() and ESTADO.read_text() == huella:
        return False
    with tempfile.NamedTemporaryFile('w', suffix='.json') as archivo:  # se crea legible solo para esta cuenta
        json.dump({'redes': [{'ssid': s, 'clave': c} for s, c in redes]}, archivo)
        archivo.flush()
        mpremote(puerto, 'fs', 'cp', archivo.name, ':/wifi_usb.json')
    mpremote(puerto, 'reset')
    ESTADO.parent.mkdir(parents=True, exist_ok=True)
    ESTADO.write_text(huella)
    ESTADO.chmod(0o600)
    print(f'Redes del ESP actualizadas: {len(redes)}', flush=True)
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
