"""Dictado desde el navegador: recibe la grabación del chat, la transcribe en un proceso aparte y regresa solo el texto,
que la persona revisa antes de enviarlo. No responde ni guarda nada en la conversación.

Comparte con la voz del Stick la instalación de .venv-voz, el modelo y el candado: se atiende un audio a la vez, venga de
donde venga, y la voz se pausa para los dos durante los despliegues.
"""
import json
import subprocess
from pathlib import Path

from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from . import vocabulario
from .voz import ESPERA_SEGUNDOS, VozNoDisponible, _apartar, _instalada, en_pausa

TRANSCRIPTOR = Path(__file__).with_name('transcriptor_navegador.py')
FORMATOS = {'audio/webm', 'audio/ogg', 'audio/mp4'}
MAX_BYTES = 2 * 1024 * 1024
MIN_BYTES = 1024
ERRORES = {
    'duracion': 'Dicta una petición de menos de 25 segundos.',
    'formato': 'No se pudo leer la grabación. Intenta grabar de nuevo.',
}


def transcribir(archivo):
    """Regresa el texto o lanza VozNoDisponible. Los errores de la grabación se regresan como ValueError."""
    python = _instalada()
    with _apartar():
        try:
            proceso = subprocess.run([str(python), str(TRANSCRIPTOR)], input=archivo.read(), capture_output=True,  # noqa: S603 (programa y script fijos)
                                     timeout=ESPERA_SEGUNDOS, check=True)
            resultado = json.loads(proceso.stdout.splitlines()[-1])
        except (subprocess.SubprocessError, OSError, ValueError, IndexError) as error:
            raise VozNoDisponible('voz_error', 'No se pudo transcribir el audio. Intenta de nuevo.') from error
    if resultado.get('error') in ERRORES:
        raise ValueError(ERRORES[resultado['error']])
    return str(resultado.get('texto') or '').strip()[:500]


class DictadoThrottle(UserRateThrottle):
    scope = 'agente_dictado'
    rate = '12/min'


class TranscribirView(APIView):
    """Audio dictado en el chat del agente (multipart, campo «audio»). Regresa {texto}; vacío si no se escuchó voz."""
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser]
    throttle_classes = [DictadoThrottle]

    @extend_schema(tags=['agente'],
                   request={'multipart/form-data': inline_serializer('AudioDictado', {'audio': serializers.FileField()})},
                   responses=inline_serializer('TextoDictado', {'texto': serializers.CharField()}))
    def post(self, request):
        audio = request.FILES.get('audio')
        if not audio:
            return self._error('voz_sin_audio', 'No llegó ninguna grabación.', 400)
        if audio.content_type.split(';')[0] not in FORMATOS:
            return self._error('voz_formato', 'Formato de audio no compatible.', 415)
        if not MIN_BYTES <= audio.size <= MAX_BYTES:
            return self._error('voz_duracion', 'La grabación es demasiado corta o demasiado larga.', 400)
        if en_pausa():
            return self._error('voz_en_pausa', 'La voz está en pausa por mantenimiento. Intenta más tarde.', 503)
        try:
            texto = transcribir(audio)
        except VozNoDisponible as error:
            return self._error(error.codigo, error.mensaje, 503)
        except ValueError as error:
            return self._error('voz_grabacion', str(error), 400)
        if texto:
            texto = vocabulario.corregir(texto, request.user)
        return Response({'texto': texto})

    @staticmethod
    def _error(codigo, mensaje, estado):
        return Response({'detail': mensaje, 'codigo': codigo}, status=estado)
