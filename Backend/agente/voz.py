import os
import logging
from functools import lru_cache
from importlib.util import find_spec
from threading import Lock

import httpx
from rest_framework import serializers
from rest_framework.exceptions import APIException
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from .puente import IANoDisponible

FORMATOS = {'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'mp4',
            'audio/wav': 'wav', 'audio/mpeg': 'mp3'}
MUESTRAS_POR_SEGUNDO = 16000
MAX_MUESTRAS = 25 * MUESTRAS_POR_SEGUNDO
turno = Lock()
registro = logging.getLogger(__name__)


def configurada():
    return find_spec('faster_whisper') is not None


@lru_cache(maxsize=1)
def modelo_local():
    from faster_whisper import WhisperModel

    return WhisperModel(
        os.getenv('WHISPER_MODELO', 'base'), device='cpu', compute_type='int8',
        cpu_threads=int(os.getenv('WHISPER_HILOS', '2')), num_workers=1,
        local_files_only=os.getenv('WHISPER_LOCAL_FILES_ONLY') == '1',
    )


def _decodificar(archivo):
    import av
    import numpy as np

    muestras = []
    total = 0
    conversor = av.AudioResampler(format='s16', layout='mono', rate=MUESTRAS_POR_SEGUNDO)

    def agregar(tramas):
        nonlocal total
        for trama in tramas:
            total += trama.samples
            if total > MAX_MUESTRAS:
                raise serializers.ValidationError({'audio': 'Graba una pregunta de menos de 25 segundos.'})
            muestras.append(trama.to_ndarray().ravel())

    try:
        with av.open(archivo, mode='r') as entrada:
            if not entrada.streams.audio:
                raise serializers.ValidationError({'audio': 'El archivo no contiene una pista de audio.'})
            for trama in entrada.decode(audio=0):
                trama.pts = None
                agregar(conversor.resample(trama))
            agregar(conversor.resample(None))
    except (av.FFmpegError, ValueError) as error:
        raise serializers.ValidationError({'audio': 'No se pudo leer la grabación. Intenta grabar de nuevo.'}) from error
    if not muestras:
        raise serializers.ValidationError({'audio': 'La grabación está vacía.'})
    return np.concatenate(muestras).astype(np.float32) / 32768.0


def transcribir_local(archivo):
    if not turno.acquire(blocking=False):
        raise VozNoDisponible('El transcriptor está ocupado. Espera unos segundos y vuelve a intentar.')
    try:
        audio = _decodificar(archivo)
        segmentos, _ = modelo_local().transcribe(
            audio, language='es', beam_size=1, vad_filter=True, condition_on_previous_text=False,
        )
        return ' '.join(segmento.text.strip() for segmento in segmentos).strip()
    finally:
        turno.release()


def pedir_openai(ruta, **datos):
    respuesta = httpx.post(
        'https://api.openai.com/v1/' + ruta,
        headers={'Authorization': 'Bearer ' + os.environ['OPENAI_API_KEY'].strip()},
        timeout=httpx.Timeout(25, connect=5),
        **datos,
    )
    respuesta.raise_for_status()
    return respuesta.json()


def interpretar(mensajes, herramientas):
    cuerpo = {'model': os.getenv('OPENAI_AGENTE_MODELO', 'gpt-5.4'),
              'messages': mensajes, 'max_completion_tokens': 1200}
    if herramientas:
        cuerpo['tools'] = herramientas
    try:
        r = pedir_openai('chat/completions', json=cuerpo)
        uso = r.get('usage') or {}
        return r['choices'][0]['message'], uso.get('prompt_tokens', 0), uso.get('completion_tokens', 0)
    except (httpx.HTTPError, ValueError, KeyError, IndexError) as error:
        raise IANoDisponible('OpenAI no pudo interpretar la solicitud.') from error


class AudioSerializer(serializers.Serializer):
    audio = serializers.FileField()

    def validate_audio(self, audio):
        if audio.content_type not in FORMATOS:
            raise serializers.ValidationError('Formato de audio no compatible.')
        if audio.size > 5 * 1024 * 1024:
            raise serializers.ValidationError('El audio supera el límite de 5 MB.')
        return audio


class VozNoDisponible(APIException):
    status_code = 503
    default_detail = 'No se pudo transcribir el audio. Intenta de nuevo o escribe tu petición.'


class VozThrottle(UserRateThrottle):
    scope = 'agente_voz'
    rate = '12/min'


class TranscribirView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser]
    throttle_classes = [VozThrottle]

    def post(self, request):
        return Response({'texto': transcribir_peticion(request.data)})


def transcribir_peticion(entrada):
    if not configurada():
        raise VozNoDisponible('El transcriptor local aún no está instalado.')
    datos = AudioSerializer(data=entrada)
    datos.is_valid(raise_exception=True)
    audio = datos.validated_data['audio']
    try:
        texto = transcribir_local(audio.file)
    except APIException:
        raise
    except Exception as error:
        registro.warning('Falló el transcriptor local: %s', type(error).__name__)
        raise VozNoDisponible('El transcriptor local no pudo iniciar o procesar el audio. '
                              'Intenta nuevamente o usa el dictado del navegador.') from error
    if not texto:
        raise serializers.ValidationError({'audio': 'No se detectó voz. Intenta grabar de nuevo.'})
    return texto[:500]
