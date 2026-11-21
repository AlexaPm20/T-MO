#!/usr/bin/env python3
"""Programa de la laptop de T-MO: le pasa por USB a un Stick las redes Wi-Fi guardadas en esta computadora.

Corre en segundo plano (servicio de usuario tmo-laptop.service). Cuando se conecta por USB un Stick con el firmware de
T-MO, fusiona en su /wifi_usb.json las redes de 2.4 GHz de esta computadora (la actual primero, máximo 10, sin borrar
las que el Stick ya tenía) y lo reinicia, solo si cambió algo. No usa internet ni manda nada al servidor.

Ojo: se escribe a cualquier Stick T-MO que conecten a esta computadora, así que conectar un Stick ajeno le pasa tus
redes guardadas. Las contraseñas nunca se imprimen.

Uso:  tmo_laptop.py            (se queda vigilando el USB)
      tmo_laptop.py --una-vez  (sincroniza el Stick conectado y termina)
"""
import glob
import hashlib
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ESTADO = Path.home() / '.local' / 'state' / 'tmo-laptop' / 'estado.json'
BANDAS = ESTADO.with_name('bandas.json')

INTERVALO = 5  # cada cuánto se mira si hay un Stick conectado (barato: solo revisa /dev/serial/by-id)
ESPERA_TRAS_FALLO = 30
RELEER_REDES = 60  # con un Stick conectado, las redes de la computadora se vuelven a leer cada minuto
MAX_REDES = 10
MHZ_5GHZ = 4900
SEGURIDAD_CON_CLAVE = {'wpa-psk', 'sae'}  # WPA/WPA2/WPA3 personal; 802.1X (empresarial) no lo soporta el ESP
NOMBRE_5GHZ = re.compile(r'(?i)5\s*g(hz)?\b|5g|[_-]5$')


def registrar(mensaje):
    """Una línea en el journal (stdout del servicio). Nunca recibe contraseñas."""
    print(mensaje, flush=True)


# ── Archivos privados ─────────────────────────────────────────────────────────────────────────────────────────────
def _leer_json(ruta, defecto):
    try:
        return json.loads(Path(ruta).read_text())
    except (OSError, ValueError):
        return defecto


def _guardar_privado(ruta, datos):
    """Escribe JSON legible solo para esta cuenta (600), sin que exista un instante con otros permisos."""
    ruta = Path(ruta)
    ruta.parent.mkdir(parents=True, exist_ok=True)
    os.chmod(ruta.parent, 0o700)
    temporal = ruta.with_suffix('.tmp')
    descriptor = os.open(temporal, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(descriptor, 'w') as archivo:
        json.dump(datos, archivo)
    os.chmod(temporal, 0o600)
    os.replace(temporal, ruta)


def leer_estado():
    estado = _leer_json(ESTADO, {})
    return estado if isinstance(estado, dict) else {}


def guardar_estado(estado):
    _guardar_privado(ESTADO, estado)


def huella(redes):
    """Cambia si cambia la lista, su orden (la red actual va primero) o alguna contraseña."""
    return hashlib.sha256(json.dumps([list(r) for r in redes]).encode()).hexdigest()


# ── Redes de la laptop: Linux (NetworkManager) ────────────────────────────────────────────────────────────────────
def nmcli(*argumentos):
    try:
        r = subprocess.run(['nmcli', '-e', 'no', *argumentos], capture_output=True, text=True, timeout=15)
    except (OSError, subprocess.SubprocessError):
        return ''
    return r.stdout.strip() if r.returncode == 0 else ''


def _datos_nm(conexion):
    """(ssid, clave) de un perfil Wi-Fi guardado, o None si el Stick no puede usarlo (por ejemplo, red empresarial)."""
    ssid = nmcli('-g', '802-11-wireless.ssid', 'connection', 'show', conexion)
    if not ssid:
        return None
    seguridad = nmcli('-g', '802-11-wireless-security.key-mgmt', 'connection', 'show', conexion)
    if not seguridad:
        return ssid, ''  # red abierta
    if seguridad not in SEGURIDAD_CON_CLAVE:
        return None
    clave = nmcli('-s', '-g', '802-11-wireless-security.psk', 'connection', 'show', conexion)
    return (ssid, clave) if clave else None


def bandas_vistas():
    """{ssid: {'24': visto en 2.4 GHz, '5': visto en 5 GHz}}, acumulado entre revisiones para que una red que
    parpadea en el escaneo no entre y salga de la lista."""
    bandas = _leer_json(BANDAS, {})
    if not isinstance(bandas, dict):
        bandas = {}
    for linea in nmcli('-t', '-f', 'FREQ,SSID', 'device', 'wifi', 'list', '--rescan', 'no').splitlines():
        frecuencia, _, ssid = linea.partition(':')
        try:
            mhz = int(frecuencia.split()[0])
        except (ValueError, IndexError):
            continue
        if ssid:
            bandas.setdefault(ssid, {'24': False, '5': False})['5' if mhz >= MHZ_5GHZ else '24'] = True
    try:
        _guardar_privado(BANDAS, bandas)
    except OSError:
        pass
    return bandas


def es_5ghz(ssid, bandas):
    """El ESP32-S3 solo usa 2.4 GHz: se descarta la red vista solo en 5 GHz, o la nunca vista cuyo nombre lo indica."""
    vistas = bandas.get(ssid)
    if vistas and vistas.get('24'):
        return False
    if vistas and vistas.get('5'):
        return True
    return bool(NOMBRE_5GHZ.search(ssid))


def redes_linux():
    activas = {linea.rsplit(':', 1)[0] for linea in
               nmcli('-t', '-f', 'NAME,TYPE', 'connection', 'show', '--active').splitlines()
               if linea.endswith(':802-11-wireless')}
    perfiles = [linea.rsplit(':', 1)[0] for linea in nmcli('-t', '-f', 'NAME,TYPE', 'connection', 'show').splitlines()
                if linea.endswith(':802-11-wireless')]
    bandas = bandas_vistas()
    candidatas = [(n, _datos_nm(n)) for n in sorted(perfiles, key=lambda n: n not in activas)]
    return filtrar([d for _, d in candidatas if d], bandas)


# ── Redes de la laptop: Windows (netsh, soporte básico) ───────────────────────────────────────────────────────────
def netsh(*argumentos):
    try:
        r = subprocess.run(['netsh', 'wlan', *argumentos], capture_output=True, text=True, timeout=15,
                           encoding='utf-8', errors='replace')
    except (OSError, subprocess.SubprocessError):
        return ''
    return r.stdout if r.returncode == 0 else ''


def _valor(texto, *etiquetas):
    """Valor de la primera línea «Etiqueta : valor» (netsh traduce las etiquetas según el idioma de Windows)."""
    for linea in texto.splitlines():
        clave, separador, valor = linea.partition(':')
        if separador and any(e.lower() in clave.strip().lower() for e in etiquetas):
            return valor.strip()
    return ''


def redes_windows():
    perfiles = [l.partition(':')[2].strip() for l in netsh('show', 'profiles').splitlines()
                if ':' in l and ('perfil' in l.lower() or 'profile' in l.lower()) and l.partition(':')[2].strip()]
    actual = _valor(netsh('show', 'interfaces'), 'SSID')
    datos = []
    for perfil in sorted(perfiles, key=lambda p: p != actual):
        texto = netsh('show', 'profile', f'name={perfil}', 'key=clear')
        autenticacion = _valor(texto, 'Autenticación', 'Authentication').lower()
        if 'enterprise' in autenticacion or 'empresa' in autenticacion or '802.1x' in autenticacion:
            continue
        ssid = (_valor(texto, 'Nombre de SSID', 'SSID name').strip('"“”') or perfil)
        clave = _valor(texto, 'Contenido de la clave', 'Key Content')
        if 'abierta' in autenticacion or 'open' in autenticacion:
            clave = ''
        elif not clave:
            continue
        datos.append((ssid, clave))
    return filtrar(datos, {})


def filtrar(datos, bandas):
    """Sin repetidas, sin 5 GHz, máximo MAX_REDES, en el orden recibido (la red actual primero)."""
    redes, vistas = [], set()
    for ssid, clave in datos:
        if ssid in vistas or es_5ghz(ssid, bandas):
            continue
        vistas.add(ssid)
        redes.append((ssid, clave))
    return redes[:MAX_REDES]


# Redes que nunca se copian al Stick: la red propia que tenían los Stick con firmware anterior (la laptop la guarda
# si alguien se conectó a ella) y que el Stick ya no usa.
NUNCA_COPIAR = ('TMO-StickS3',)


def redes_laptop():
    sistema = platform.system()
    redes = redes_linux() if sistema == 'Linux' else redes_windows() if sistema == 'Windows' else []
    return [(ssid, clave) for ssid, clave in redes if not ssid.startswith(NUNCA_COPIAR)]


# ── Stick por USB ─────────────────────────────────────────────────────────────────────────────────────────────────
def _mpremote():
    junto = Path(sys.executable).parent / ('mpremote.exe' if os.name == 'nt' else 'mpremote')
    return str(junto) if junto.exists() else shutil.which('mpremote')


def puerto_stick():
    return next(iter(sorted(glob.glob('/dev/serial/by-id/*Espressif*'))), None)


def mpremote(puerto, *comando):
    programa = _mpremote()
    if not programa:
        raise OSError('mpremote no está instalado')
    r = subprocess.run([programa, 'connect', os.path.realpath(puerto), *comando], capture_output=True, text=True,
                       timeout=60)
    if r.returncode != 0:
        raise subprocess.SubprocessError('mpremote falló')
    return r.stdout


def _leer_del_stick(puerto, ruta):
    """Contenido JSON de un archivo del Stick, o None si no existe o no es JSON."""
    try:
        texto = mpremote(puerto, 'fs', 'cat', ':' + ruta)
    except subprocess.SubprocessError:
        return None
    inicio = texto.find('{')
    try:
        return json.loads(texto[inicio:]) if inicio >= 0 else None
    except ValueError:
        return None


def fusionar(existentes, redes):
    """Lista nueva para /wifi_usb.json: las redes de la laptop primero (la actual al inicio, con su contraseña al día)
    y después las que el Stick ya tenía, sin repetir y con máximo MAX_REDES."""
    fusion, vistas = [], set()
    for ssid, clave in list(redes) + [(r.get('ssid'), r.get('clave') or '') for r in existentes]:
        if ssid and ssid not in vistas:
            vistas.add(ssid)
            fusion.append({'ssid': ssid, 'clave': clave})
    return fusion[:MAX_REDES]


def _redes_del_archivo(datos):
    if not isinstance(datos, dict):
        return []
    redes = datos.get('redes') if 'redes' in datos else [datos]
    return [r for r in redes if isinstance(r, dict) and r.get('ssid')] if isinstance(redes, list) else []


def es_stick_tmo(puerto):
    """True si el dispositivo tiene el firmware de T-MO (MicroPython con /tmo/puente.py). Así no se toca cualquier
    otra placa de Espressif que se conecte."""
    try:
        listado = mpremote(puerto, 'fs', 'ls', ':/tmo')
    except subprocess.SubprocessError:
        return False
    return 'puente.py' in listado


def sincronizar_usb(estado, redes):
    """Escribe las redes en el Stick T-MO conectado por USB. Regresa True si lo actualizó y reinició."""
    puerto = puerto_stick()
    if not puerto:
        if estado.pop('usb', None):  # al volver a conectar un Stick se revisa otra vez
            guardar_estado(estado)
        return False
    if not redes:
        return False
    marca = huella(redes)
    if estado.get('usb', {}).get(puerto) == marca:
        return False  # mismo Stick, sigue conectado y con la misma lista: no se vuelve a tocar
    if not es_stick_tmo(puerto):
        if estado.get('ajeno_avisado') != puerto:
            registrar('El dispositivo conectado por USB no tiene el firmware de T-MO: no se toca.')
            estado['ajeno_avisado'] = puerto
        return False
    existentes = _redes_del_archivo(_leer_del_stick(puerto, '/wifi_usb.json'))
    nuevas = fusionar(existentes, redes)
    if nuevas != existentes:
        descriptor, temporal = tempfile.mkstemp(suffix='.json')  # legible solo para esta cuenta
        try:
            with os.fdopen(descriptor, 'w') as archivo:
                json.dump({'redes': nuevas}, archivo)
            mpremote(puerto, 'fs', 'cp', temporal, ':/wifi_usb.json')
        finally:
            os.unlink(temporal)
        mpremote(puerto, 'reset')
        registrar(f'Redes escritas en el Stick por USB: {len(nuevas)}. Se reinició.')
    estado['usb'] = {puerto: marca}
    estado.pop('ajeno_avisado', None)
    guardar_estado(estado)
    return nuevas != existentes


# ── Ciclo ─────────────────────────────────────────────────────────────────────────────────────────────────────────
def ejecutar(una_vez=False):
    estado = leer_estado()
    redes, leidas_en, puerto_anterior = [], 0, None
    while True:
        try:
            puerto = puerto_stick()
            if puerto:  # sin Stick conectado no se lee nada de NetworkManager
                ahora = time.monotonic()
                if puerto != puerto_anterior or ahora - leidas_en >= RELEER_REDES:
                    redes, leidas_en = redes_laptop(), ahora
                sincronizar_usb(estado, redes)
            else:
                sincronizar_usb(estado, [])
            puerto_anterior = puerto
            if una_vez:
                return 0
            time.sleep(INTERVALO)
        except (OSError, subprocess.SubprocessError, ValueError) as error:
            registrar(f'No se pudo sincronizar: {type(error).__name__}')
            if una_vez:
                return 1
            time.sleep(ESPERA_TRAS_FALLO)


def main(argumentos=None):
    argumentos = sys.argv[1:] if argumentos is None else argumentos
    return ejecutar(una_vez='--una-vez' in argumentos)


if __name__ == '__main__':
    sys.exit(main())
