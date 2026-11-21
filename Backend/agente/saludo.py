"""Saludo de encendido del StickS3: una frase corta de Tmo-T AI con el nombre de pila del dueño, según la hora del día.

El Stick guarda los cuatro audios en su flash para decirlos al encender aunque el servidor o la voz tarden. Aquí se
generan con Piper (agente/locutor.py, el mismo proceso aparte y el mismo candado que la voz del Stick), se guardan en
caché en disco por versión y se entregan por trozos verificables:

- GET /api/dispositivo/saludo/                → {version, saludos: [{franja, texto, tamano, sha256}]}
- GET /api/dispositivo/saludo/audio/?franja=  → PCM de 16 bits, mono y 22050 Hz (el formato de la bocina)

La versión es una huella de la voz y de los textos (que llevan el nombre): cambia sola si cambia el nombre de la
persona, si el Stick se vincula a otra cuenta o si se editan las frases. La señal del Stick la recibe en
«saludo_version» para que solo descargue cuando cambia.
"""
import hashlib
import os
import shutil
import tempfile
from pathlib import Path

from django.conf import settings
from django.http import HttpResponse
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle

from . import voz
from .views import DispositivoView

# Las frases, en un solo lugar. {nombre} es el nombre de pila del dueño del Stick.
# Franjas: mañana de 5:00 a 11:59, tarde de 12:00 a 18:59, noche de 19:00 a 4:59; «general» cuando el Stick aún no
# tiene la hora de internet al encender.
FRASES = {
    'manana': '¡Buenos días, {nombre}! Tmo-T AI listo para ayudarte.',
    'tarde': '¡Buenas tardes, {nombre}! Aquí Tmo-T AI.',
    'noche': '¡Buenas noches, {nombre}! Tmo-T AI a tu servicio.',
    'general': '¡Hola, {nombre}! Soy Tmo-T AI.',
}
FRANJAS = tuple(FRASES)
CACHE = Path(settings.BASE_DIR) / 'voces' / 'saludos'


def textos(agente):
    """[(franja, texto)] con el nombre de pila del dueño del Stick."""
    nombre = (agente.usuario.nombre_pila or '').strip() or 'equipo'
    return [(franja, FRASES[franja].format(nombre=nombre)) for franja in FRANJAS]


def version(agente):
    """Huella de la voz y los textos: cambia con el nombre, con la cuenta vinculada o al editar las frases."""
    datos = os.getenv('VOZ_HABLA_MODELO', 'es_MX-claude-high') + '\n' + '\n'.join(t for _, t in textos(agente))
    return hashlib.sha256(datos.encode()).hexdigest()[:12]


def _carpeta(agente):
    return CACHE / version(agente)


def generar(agente):
    """Carpeta con los cuatro audios de este saludo; los genera con Piper si aún no están en caché.
    Lanza voz.VozNoDisponible si la voz no está instalada, está en pausa (despliegue) u ocupada."""
    carpeta = _carpeta(agente)
    if all((carpeta / f'{franja}.pcm').is_file() for franja in FRANJAS):
        return carpeta
    if voz.en_pausa():
        raise voz.VozNoDisponible('voz_en_pausa', 'La voz está en pausa por mantenimiento.')
    CACHE.mkdir(parents=True, exist_ok=True)
    temporal = Path(tempfile.mkdtemp(prefix='.parcial-', dir=CACHE))
    try:
        for franja, texto in textos(agente):
            audio = b''.join(voz.hablar(voz.para_hablar(texto)))
            if not audio:
                raise voz.VozNoDisponible('voz_error', 'No se generó el saludo.')
            (temporal / f'{franja}.pcm').write_bytes(audio)
        try:
            temporal.rename(carpeta)  # aparece completa o no aparece
        except OSError:  # otra petición la generó al mismo tiempo
            pass
    finally:
        shutil.rmtree(temporal, ignore_errors=True)
    return carpeta


def descripcion(agente, carpeta):
    lista = []
    for franja, texto in textos(agente):
        datos = (carpeta / f'{franja}.pcm').read_bytes()
        lista.append({'franja': franja, 'texto': texto, 'tamano': len(datos), 'sha256': hashlib.sha256(datos).hexdigest()})
    return {'version': version(agente), 'saludos': lista}


class SaludoThrottle(UserRateThrottle):
    scope = 'agente_saludo'
    rate = '20/min'


def _no_disponible(error):
    return Response({'detail': error.mensaje, 'codigo': error.codigo}, status=503)


class SaludoDispositivoView(DispositivoView):
    """Lista del saludo de encendido del Stick (genera los audios la primera vez). 503 si la voz no está disponible:
    el Stick vuelve a intentar más tarde y mientras tanto usa el saludo que ya tenía guardado."""
    throttle_classes = [SaludoThrottle]

    @extend_schema(tags=['dispositivo'], responses=inline_serializer('SaludoDispositivo', {
        'version': serializers.CharField(), 'saludos': serializers.ListField(child=serializers.DictField())}))
    def get(self, request):
        try:
            carpeta = generar(request.auth)
        except voz.VozNoDisponible as error:
            return _no_disponible(error)
        return Response(descripcion(request.auth, carpeta))


class SaludoAudioView(DispositivoView):
    """Audio de una franja del saludo: PCM de 16 bits, mono y 22050 Hz, con Content-Length."""
    throttle_classes = [SaludoThrottle]

    @extend_schema(tags=['dispositivo'], parameters=[OpenApiParameter('franja', str, enum=list(FRANJAS))],
                   responses={(200, 'application/octet-stream'): {'type': 'string', 'format': 'binary'}})
    def get(self, request):
        franja = request.query_params.get('franja', '')
        if franja not in FRANJAS:
            return Response({'detail': 'Franja inválida.', 'codigo': 'saludo_franja'}, status=400)
        try:
            carpeta = generar(request.auth)
        except voz.VozNoDisponible as error:
            return _no_disponible(error)
        datos = (carpeta / f'{franja}.pcm').read_bytes()
        respuesta = HttpResponse(datos, content_type='application/octet-stream')
        respuesta['Content-Length'] = str(len(datos))
        return respuesta
