"""Google Calendar: crea y mueve los eventos de las reuniones virtuales de T-MO con Meet.

Autorizado con la cuenta tmo.avisos@gmail.com (OAuth de una sola vez, ver
`manage.py autorizar_google`): el backend guarda solo un refresh token en el .env
(GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REFRESH_TOKEN) y con él pide
tokens de acceso cortos.

Preferencia automática con fallback manual: si no hay credenciales o la API falla,
las funciones regresan None y la reunión se guarda sin enlace (el link se puede pegar
a mano en la web). Nunca bloquea el agendado de la reunión.
"""

import json
import logging
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from django.conf import settings
from django.utils import timezone

log = logging.getLogger(__name__)

API = 'https://www.googleapis.com/calendar/v3'
DURACION = timedelta(hours=1)  # duración por defecto del bloque en el calendario de Google

_token = None  # (valor, expiración) del token de acceso; se refresca solo


def configurado():
    """¿Hay credenciales de Google en el .env?"""
    return bool(settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET and settings.GOOGLE_REFRESH_TOKEN)


def inicio(reunion):
    """Fecha y hora de la reunión como datetime consciente de su zona (America/Tijuana)."""
    return timezone.make_aware(datetime.combine(reunion.fecha, reunion.hora), ZoneInfo(settings.TIME_ZONE))


def _cuerpo(reunion, crear):
    """Cuerpo JSON del evento. Con `crear` pide un link de Meet nuevo (conferenceData)."""
    empieza, termina = inicio(reunion), inicio(reunion) + DURACION
    evento = {
        'summary': reunion.titulo,
        'start': {'dateTime': empieza.isoformat(), 'timeZone': settings.TIME_ZONE},
        'end': {'dateTime': termina.isoformat(), 'timeZone': settings.TIME_ZONE},
        'reminders': {'useDefault': True},
    }
    if reunion.notas:
        evento['description'] = reunion.notas
    if crear:
        evento['conferenceData'] = {'createRequest': {
            'requestId': f'tmo-reunion-{reunion.id}', 'conferenceSolutionKey': {'type': 'hangoutsMeet'}}}
    return evento


def _llamar(metodo, ruta, cuerpo=None, consulta=None):
    """Petición autenticada a la API. Regresa el JSON de la respuesta ({} si 204/404) o None si falló."""
    global _token
    if not _token or time.time() > _token[1]:
        if not configurado():
            return None
        peticion = urllib.request.Request('https://oauth2.googleapis.com/token', method='POST', data=urllib.parse.urlencode({
            'client_id': settings.GOOGLE_CLIENT_ID, 'client_secret': settings.GOOGLE_CLIENT_SECRET,
            'refresh_token': settings.GOOGLE_REFRESH_TOKEN, 'grant_type': 'refresh_token'}).encode(),
            headers={'Content-Type': 'application/x-www-form-urlencoded'})
        try:
            with urllib.request.urlopen(peticion, timeout=15) as respuesta:
                t = json.loads(respuesta.read())
        except Exception:
            log.exception('No se pudo refrescar el token de Google')
            return None
        if 'access_token' not in t:
            log.error('Google no devolvió access_token: %s', t.get('error_description') or t)
            return None
        _token = (t['access_token'], time.time() + t.get('expires_in', 3600) - 60)
    if consulta:
        ruta = f'{ruta}?{urllib.parse.urlencode(consulta)}'
    peticion = urllib.request.Request(f'{API}{ruta}', method=metodo,
        data=json.dumps(cuerpo).encode() if cuerpo is not None else None,
        headers={'Authorization': f'Bearer {_token[0]}', 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(peticion, timeout=20) as respuesta:
            texto = respuesta.read()
            return json.loads(texto) if texto else {}
    except urllib.error.HTTPError as e:
        log.error('Google Calendar respondió %s en %s %s: %s', e.code, metodo, ruta, e.read()[:300])
        return None
    except Exception:
        log.exception('Fallo de red con Google Calendar (%s %s)', metodo, ruta)
        return None


def crear_evento(reunion):
    """Crea el evento en el calendario con un link de Meet. Devuelve (enlace, evento_id) o (None, None)."""
    evento = _llamar('POST', f'/calendars/{settings.GOOGLE_CALENDAR_ID}/events',
                     _cuerpo(reunion, crear=True), consulta={'conferenceDataVersion': 1})
    if not evento or 'id' not in evento:
        return None, None
    enlace = evento.get('hangoutLink') or next(
        (p['url'] for d in [evento.get('conferenceData')] for p in (d or {}).get('entryPoints', [])
         if p.get('entryPointType') == 'video'), None)
    return enlace, evento.get('id')


def mover_evento(reunion):
    """Actualiza la fecha y hora del evento (el link de Meet no cambia)."""
    if not reunion.evento_google_id:
        return False
    evento = _llamar('PATCH', f'/calendars/{settings.GOOGLE_CALENDAR_ID}/events/{reunion.evento_google_id}',
                     _cuerpo(reunion, crear=False))
    return bool(evento and evento.get('id'))


def borrar_evento(reunion):
    """Borra el evento del calendario; si ya no existe o falla, no importa."""
    if reunion.evento_google_id:
        _llamar('DELETE', f'/calendars/{settings.GOOGLE_CALENDAR_ID}/events/{reunion.evento_google_id}')

