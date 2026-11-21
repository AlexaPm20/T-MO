"""Firmware de T-MO para el StickS3: los archivos de IoT/micropython que se copian al Stick, su versión (huella) y la
actualización por Wi-Fi (OTA) que se pide desde la web.

La versión es la huella sha256 (12 hex) de las rutas y contenidos: cambia con cualquier cambio del firmware. El Stick
la reporta en su señal; si la web pidió actualizarlo, la señal le responde «actualizar» y el Stick descarga cada
archivo de GET /api/dispositivo/firmware/archivo/?ruta=..., lo comprueba con su sha256 y se reinicia.
"""
import hashlib

from django.conf import settings
from django.http import HttpResponse
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.exceptions import NotFound
from rest_framework.response import Response

from .views import DispositivoView

CARPETA = settings.BASE_DIR.parent / 'IoT' / 'micropython'


def archivos():
    """[(ruta, bytes)] de boot.py, main.py y tmo/ (.py y .pem). Nunca secrets.py."""
    rutas = [CARPETA / 'boot.py', CARPETA / 'main.py',
             *sorted(r for r in (CARPETA / 'tmo').iterdir() if r.suffix in ('.py', '.pem'))]
    return [(str(r.relative_to(CARPETA)), r.read_bytes()) for r in rutas]


def version(lista=None):
    lista = archivos() if lista is None else lista
    return hashlib.sha256(b''.join(r.encode() + c for r, c in lista)).hexdigest()[:12]


class FirmwareDispositivoView(DispositivoView):
    """El Stick pide la lista de archivos del firmware vigente antes de actualizarse."""

    @extend_schema(tags=['dispositivo'], responses=inline_serializer('FirmwareDispositivo', {
        'version': serializers.CharField(), 'archivos': serializers.ListField(child=serializers.DictField())}))
    def get(self, request):
        lista = archivos()
        return Response({'version': version(lista), 'archivos': [
            {'ruta': ruta, 'tamano': len(contenido), 'sha256': hashlib.sha256(contenido).hexdigest()}
            for ruta, contenido in lista]})


class ArchivoFirmwareView(DispositivoView):
    """Un archivo del firmware, en bytes crudos. Solo las rutas de la lista (no se arma ninguna ruta con lo que llega)."""

    @extend_schema(tags=['dispositivo'], parameters=[OpenApiParameter('ruta', str, required=True)],
                   responses={(200, 'application/octet-stream'): {'type': 'string', 'format': 'binary'}})
    def get(self, request):
        pedida = request.query_params.get('ruta', '')
        contenido = dict(archivos()).get(pedida)
        if contenido is None:
            raise NotFound('Ese archivo no es parte del firmware.')
        respuesta = HttpResponse(contenido, content_type='application/octet-stream')
        respuesta['Content-Length'] = str(len(contenido))
        return respuesta
