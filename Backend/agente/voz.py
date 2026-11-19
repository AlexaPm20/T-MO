"""Voz del Stick: recibe el audio, lo transcribe en un proceso aparte y lo atiende como un mensaje del chat. Después,
otro proceso convierte la respuesta en voz y la envía al Stick mientras la genera.

Los modelos solo se cargan mientras trabajan y se atiende una tarea de voz a la vez, así nunca coinciden en memoria. La
voz se pausa durante los despliegues y, con VOZ_VIGILAR_OLLAMA, también cuando el vigilante del host detiene Ollama.
"""
import fcntl
import json
import os
import re
import socket
import subprocess
import tempfile
from pathlib import Path

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone
from django.http import StreamingHttpResponse
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle

from comun.api import proyectos_visibles

from . import conversaciones, puente, vocabulario
from .interprete import proyectos_abiertos
from .models import ConversacionAgente
from .views import DispositivoView

MESES = ('ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic')


def conversacion_del_dia(agente):
    """Lo hablado con un Stick se agrupa en una conversación por día, con la fecha en el título."""
    hoy = timezone.localdate()
    titulo = f'Stick · {hoy.day} {MESES[hoy.month - 1]} {hoy.year}'
    try:
        with transaction.atomic():
            conversacion, _ = ConversacionAgente.objects.get_or_create(
                dispositivo=agente.identificador_dispositivo, dia=hoy,
                defaults={'usuario': agente.usuario, 'titulo': titulo})
    except IntegrityError:  # otra petición del mismo Stick la creó al mismo tiempo
        conversacion = ConversacionAgente.objects.get(dispositivo=agente.identificador_dispositivo, dia=hoy)
    return conversacion


def proyecto_de_voz(usuario, conversacion):
    """Proyecto que se da por hecho en la voz: el único proyecto abierto de la cuenta o, si tiene varios, el último del
    que se habló en la conversación del día (si sigue siendo visible). Sin uno claro, ninguno."""
    abiertos = list(proyectos_abiertos(usuario).values_list('pk', flat=True)[:2])
    if len(abiertos) == 1:
        return abiertos[0]
    ultimo = conversacion.turnos.order_by('-id').first()
    actual = ((ultimo.resultado or {}).get('contexto') or {}).get('proyecto_actual') if ultimo else None
    if isinstance(actual, int) and proyectos_visibles(usuario).filter(pk=actual).exists():
        return actual
    return None


TIPO_AUDIO = 'application/octet-stream'
BYTES_POR_SEGUNDO = 32000
MIN_BYTES = BYTES_POR_SEGUNDO // 4
MAX_BYTES = BYTES_POR_SEGUNDO * 8
ESPERA_SEGUNDOS = 60
ESPERA_VIGILANCIA = 0.5
TRANSCRIPTOR = Path(__file__).with_name('transcriptor.py')
LOCUTOR = Path(__file__).with_name('locutor.py')
MAX_HABLA = 2000
TURNOS_VOZ = 2  # turnos previos que van como historial a la IA: en voz basta lo inmediato y responde más rápido
BLOQUE_AUDIO = 4096
CANDADO = Path(tempfile.gettempdir()) / 'tmo-voz.lock'
SIN_VOZ = 'No te escuché bien. Mantén presionado el botón y vuelve a intentarlo.'


class VozNoDisponible(Exception):
    def __init__(self, codigo, mensaje):
        super().__init__(mensaje)
        self.codigo = codigo
        self.mensaje = mensaje


def _python_voz():
    return Path(os.getenv('VOZ_PYTHON') or settings.BASE_DIR / '.venv-voz/bin/python')


def en_pausa():
    if puente.pausada():
        return True
    vigilado = os.getenv('VOZ_VIGILAR_OLLAMA', '').strip()
    if not vigilado:
        return False
    host, _, puerto = vigilado.rpartition(':')
    try:
        socket.create_connection((host, int(puerto)), ESPERA_VIGILANCIA).close()
        return False
    except (OSError, ValueError):
        return True


def _instalada():
    python = _python_voz()
    if not python.exists():
        raise VozNoDisponible('voz_no_instalada', 'La voz todavía no está instalada en el servidor.')
    return python


def _apartar():
    """Toma el turno de voz o avisa que está ocupada. Se libera al cerrar el archivo que regresa."""
    candado = open(CANDADO, 'w')
    try:
        fcntl.flock(candado, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError as error:
        candado.close()
        raise VozNoDisponible('voz_ocupada', 'Estoy atendiendo otro audio. Intenta en unos segundos.') from error
    return candado


def para_hablar(texto):
    """Quita las marcas de la pantalla que no se deben leer en voz alta."""
    texto = re.sub(r'https?://\S+', '', texto).replace('**', '').replace('«', '').replace('»', '')
    texto = re.sub(r'^\s*[-•]\s*', '', texto, flags=re.M)
    return re.sub(r'\s+', ' ', texto).strip()[:MAX_HABLA]


def transcribir(audio):
    python = _instalada()
    with _apartar():
        try:
            proceso = subprocess.run([str(python), str(TRANSCRIPTOR)], input=bytes(audio), capture_output=True,
                                     timeout=ESPERA_SEGUNDOS, check=True)
            return json.loads(proceso.stdout.splitlines()[-1])['texto'].strip()[:500]
        except (subprocess.SubprocessError, OSError, ValueError, KeyError, IndexError) as error:
            raise VozNoDisponible('voz_error', 'No pude procesar el audio. Intenta de nuevo.') from error


def hablar(texto):
    """Genera la voz por oraciones y la entrega conforme sale. Si el Stick corta la conexión, el proceso termina."""
    python = _instalada()
    candado = _apartar()
    try:
        proceso = subprocess.Popen([str(python), str(LOCUTOR)], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                   stderr=subprocess.DEVNULL)
        proceso.stdin.write(texto.encode())
        proceso.stdin.close()
    except OSError as error:
        candado.close()
        raise VozNoDisponible('voz_error', 'No pude generar la voz.') from error

    def flujo():
        try:
            while trozo := proceso.stdout.read(BLOQUE_AUDIO):
                yield trozo
        finally:
            proceso.kill()
            proceso.wait()
            candado.close()

    return flujo()


class VozThrottle(UserRateThrottle):
    scope = 'agente_voz'
    rate = '12/min'


class HablarThrottle(UserRateThrottle):
    scope = 'agente_habla'
    rate = '20/min'


class DispositivoHablarView(DispositivoView):
    """Lee en voz alta un texto para la bocina del Stick: PCM de 16 bits, mono y 22050 Hz, enviado mientras se genera."""
    throttle_classes = [HablarThrottle]

    @extend_schema(tags=['dispositivo'], request=inline_serializer('TextoHablar', {'texto': serializers.CharField()}),
                   responses={(200, TIPO_AUDIO): {'type': 'string', 'format': 'binary'}})
    def post(self, request):
        texto = para_hablar(str(request.data.get('texto') or ''))
        if not texto:
            return DispositivoVozView._error('voz_vacia', 'No hay texto para leer.', 400)
        if en_pausa():
            return DispositivoVozView._error('voz_en_pausa', 'La voz está en pausa por mantenimiento.', 503)
        try:
            audio = hablar(texto)
        except VozNoDisponible as error:
            return DispositivoVozView._error(error.codigo, error.mensaje, 503)
        return StreamingHttpResponse(audio, content_type=TIPO_AUDIO)


class DispositivoVozView(DispositivoView):
    """Audio dictado en el Stick: PCM de 16 bits, mono y 16 kHz. Regresa lo entendido y la respuesta del agente."""
    throttle_classes = [VozThrottle]

    @extend_schema(tags=['dispositivo'], request={TIPO_AUDIO: {'type': 'string', 'format': 'binary'}},
                   responses=inline_serializer('RespuestaVoz', {
                       'texto': serializers.CharField(), 'respuesta': serializers.CharField(),
                       'conversacion': serializers.UUIDField(allow_null=True),
                       'confirmar': serializers.BooleanField(), 'codigo': serializers.CharField(allow_null=True),
                   }))
    def post(self, request):
        if request.content_type != TIPO_AUDIO:
            return self._error('voz_formato', 'Envía el audio como PCM de 16 bits.', 415)
        largo = int(request.META.get('CONTENT_LENGTH') or 0)
        if not MIN_BYTES <= largo <= MAX_BYTES or largo % 2:
            return self._error('voz_duracion', 'Habla entre medio segundo y ocho segundos.', 400)
        if en_pausa():
            return self._error('voz_en_pausa', 'La voz está en pausa por mantenimiento. Intenta más tarde.', 503)
        try:
            texto = transcribir(request.body)
        except VozNoDisponible as error:
            return self._error(error.codigo, error.mensaje, 503)
        if not texto:
            return Response({'texto': '', 'respuesta': SIN_VOZ, 'conversacion': None, 'confirmar': False,
                             'codigo': 'sin_voz'})
        # Lo transcrito se corrige con los nombres y palabras de la cuenta; el Stick muestra el texto corregido
        texto = vocabulario.corregir(texto, request.user)
        conversacion = conversacion_del_dia(request.auth)
        resultado = conversaciones.responder(request.user, conversacion.pk, texto, None,
                                             proyecto_activo=proyecto_de_voz(request.user, conversacion),
                                             turnos=TURNOS_VOZ)
        return Response({'texto': texto, 'respuesta': resultado['respuesta'],
                         'conversacion': (resultado.get('conversacion') or {}).get('id'),
                         'confirmar': bool(resultado.get('accion')), 'codigo': resultado.get('codigo')})

    @staticmethod
    def _error(codigo, mensaje, estado):
        return Response({'texto': '', 'respuesta': mensaje, 'conversacion': None, 'confirmar': False, 'codigo': codigo},
                        status=estado)
