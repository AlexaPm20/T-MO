"""Voz del Stick: recibe el audio, lo transcribe en un proceso aparte y lo atiende como un mensaje del chat. Después,
otro proceso convierte la respuesta en voz y la envía al Stick mientras la genera.

Los modelos solo se cargan mientras trabajan y se atiende una tarea de voz a la vez, así nunca coinciden en memoria. La
voz se pausa durante los despliegues y, con VOZ_VIGILAR_OLLAMA, también cuando el vigilante del host detiene Ollama.
"""
import fcntl
import json
import logging
import os
import re
import socket
import subprocess
import tempfile
import time
import uuid
import wave
from datetime import timedelta
from pathlib import Path

from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.utils import timezone
from django.http import StreamingHttpResponse
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle

from comun.api import proyectos_visibles

from . import conversaciones, eventos_oficina, puente, vocabulario
from .interprete import proyectos_abiertos
from .models import ConversacionAgente, PreguntaAgente
from .views import DispositivoView

MESES = ('ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic')
MESES_LARGOS = ('enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre',
                'noviembre', 'diciembre')
VENCE_MEDICION = timedelta(minutes=5)  # la voz de un turno se pide enseguida; después ya no es de esa pregunta

registro = logging.getLogger(__name__)


def conversacion_del_dia(agente):
    """Lo hablado con un Stick se agrupa por día; si hay varias sesiones, continúa la última."""
    hoy = timezone.localdate()
    existente = (ConversacionAgente.objects.filter(dispositivo=agente.identificador_dispositivo, dia=hoy)
                 .order_by('-sesion', '-id').first())
    if existente:
        return existente
    titulo = f'Stick · {hoy.day} {MESES[hoy.month - 1]} {hoy.year}'
    try:
        with transaction.atomic():
            return ConversacionAgente.objects.create(
                usuario=agente.usuario, dispositivo=agente.identificador_dispositivo, dia=hoy, sesion=1, titulo=titulo)
    except IntegrityError:  # otra petición del mismo Stick la creó al mismo tiempo
        return ConversacionAgente.objects.filter(dispositivo=agente.identificador_dispositivo, dia=hoy).order_by('-sesion').first()


def nueva_conversacion(agente):
    """Crea una sesión nueva del día para el botón B; la anterior queda en el historial."""
    hoy = timezone.localdate()
    with transaction.atomic():
        ultima = (ConversacionAgente.objects.select_for_update()
                  .filter(dispositivo=agente.identificador_dispositivo, dia=hoy).order_by('-sesion').first())
        sesion = (ultima.sesion if ultima else 0) + 1
        titulo = f'Stick · {hoy.day} {MESES[hoy.month - 1]} {hoy.year}' + (f' · {sesion}' if sesion > 1 else '')
        return ConversacionAgente.objects.create(
            usuario=agente.usuario, dispositivo=agente.identificador_dispositivo, dia=hoy, sesion=sesion, titulo=titulo)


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
MAX_BYTES = BYTES_POR_SEGUNDO * 15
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


def guardar_muestra(request, audio, texto, original, ms_transcripcion):
    """Guarda una muestra de audio y su transcripción para calibrar el M5. Solo si VOZ_GUARDAR_MUESTRAS está activo."""
    if not getattr(settings, 'VOZ_GUARDAR_MUESTRAS', False) or not audio:
        return
    try:
        carpeta = Path(settings.VOZ_MUESTRAS_DIR)
        carpeta.mkdir(parents=True, exist_ok=True)
        nombre = f'{timezone.now():%Y%m%d-%H%M%S}-{request.user.pk}-{uuid.uuid4().hex[:6]}'
        with wave.open(str(carpeta / f'{nombre}.wav'), 'wb') as salida:
            salida.setnchannels(1)
            salida.setsampwidth(2)
            salida.setframerate(16000)
            salida.writeframes(audio)
        datos = {'archivo': nombre, 'texto': texto, 'original': original, 'usuario': request.user.pk,
                 'usuario_nombre': request.user.nombre_completo, 'fecha': timezone.now().isoformat(),
                 'ms_transcripcion': ms_transcripcion,
                 'dispositivo': getattr(request.auth, 'identificador_dispositivo', None)}
        (carpeta / f'{nombre}.json').write_text(json.dumps(datos, ensure_ascii=False), encoding='utf-8')
    except Exception:  # una muestra no debe tumbar la voz
        registro.exception('No se pudo guardar la muestra de voz')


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


def _fecha_larga(m):
    anio = int(m[3]) if m[3] else None
    texto = f'{int(m[1])} de {MESES_LARGOS[int(m[2]) - 1]}'
    if anio and anio != timezone.localdate().year:
        texto += f' de {anio}'
    return texto


def _fecha_iso(m):
    try:
        return _fecha_larga((m[0], m[3], m[2], m[1]))
    except (IndexError, ValueError):
        return m[0]


def _hora_larga(m):
    horas, minutos = int(m[1]), int(m[2])
    if horas == 12:
        parte = 'del mediodía'
    elif horas == 0:
        horas, parte = 12, 'de la medianoche'
    elif horas < 6:
        parte = 'de la madrugada'
    elif horas < 12:
        parte = 'de la mañana'
    elif horas < 20:
        horas -= 12
        parte = 'de la tarde'
    else:
        parte = 'de la noche'
        horas -= 12
    if minutos == 0:
        return f'{horas} {parte}'
    if minutos == 15:
        return f'{horas} y cuarto {parte}'
    if minutos == 30:
        return f'{horas} y media {parte}'
    return f'{horas}:{minutos:02d} {parte}'


def para_hablar(texto):
    """Quita las marcas de la pantalla y dice fechas y horas como se hablan («25 de noviembre», «4 de la tarde»)."""
    texto = re.sub(r'https?://\S+', '', texto).replace('**', '').replace('«', '').replace('»', '')
    texto = re.sub(r'^\s*[-•]\s*', '', texto, flags=re.M)
    texto = re.sub(r'\b(\d{4})-(\d{2})-(\d{2})\b', _fecha_iso, texto)
    texto = re.sub(r'\b(\d{1,2}) (ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)\b',
                   lambda m: f'{int(m[1])} de {MESES_LARGOS[MESES.index(m[2])]}', texto, flags=re.I)
    texto = re.sub(r'\b(\d{1,2}):(\d{2})\b', _hora_larga, texto)
    return re.sub(r'\s+', ' ', texto).strip()[:MAX_HABLA]


def transcribir(audio):
    python = _instalada()
    with _apartar():
        try:
            proceso = subprocess.run([str(python), str(TRANSCRIPTOR)], input=bytes(audio), capture_output=True,  # noqa: S603 (programa y script fijos)
                                     timeout=ESPERA_SEGUNDOS, check=True)
            return json.loads(proceso.stdout.splitlines()[-1])['texto'].strip()[:500]
        except (subprocess.SubprocessError, OSError, ValueError, KeyError, IndexError) as error:
            raise VozNoDisponible('voz_error', 'No pude procesar el audio. Intenta de nuevo.') from error


def hablar(texto):
    """Genera la voz por oraciones y la entrega conforme sale. Si el Stick corta la conexión, el proceso termina."""
    python = _instalada()
    candado = _apartar()
    try:
        proceso = subprocess.Popen([str(python), str(LOCUTOR)], stdin=subprocess.PIPE, stdout=subprocess.PIPE,  # noqa: S603 (programa y script fijos)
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


def _anotar_transcripcion(pregunta, milisegundos):
    """Guarda en la pregunta del turno cuánto tardó el audio en volverse texto. Medir nunca corta la respuesta."""
    if not pregunta:
        return
    try:
        PreguntaAgente.objects.filter(pk=pregunta).update(ms_transcripcion=milisegundos)
    except Exception:
        registro.exception('No se pudo medir la transcripción de la voz')


def _anotar_habla(request, primero, bytes_audio, total):
    """Guarda los tiempos de la voz generada en la última pregunta de voz del dueño del Stick: quién la pidió y que
    todavía no tenga voz la identifican (la voz se atiende de a una, así que es la del turno que acaba de responder)."""
    if not bytes_audio:
        return
    try:
        pregunta = (PreguntaAgente.objects
                    .filter(usuario=request.user, canal=PreguntaAgente.Canal.VOZ, ms_habla__isnull=True,
                            fecha_registro__gte=timezone.now() - VENCE_MEDICION)
                    .order_by('-id').first())
        if pregunta:
            PreguntaAgente.objects.filter(pk=pregunta.pk).update(
                ms_habla=primero, ms_habla_total=total, bytes_habla=bytes_audio)
    except Exception:
        registro.exception('No se pudo medir la voz generada')


def audio_medido(request, audio):
    """Entrega el audio conforme sale y, al terminar (o si el Stick corta la conexión), deja los tiempos en la pregunta
    del turno: cuánto tardó el primer trozo (lo que espera la persona) y cuánto el total."""
    inicio = time.monotonic()
    primero, bytes_audio = None, 0
    try:
        for trozo in audio:
            if primero is None:
                primero = int((time.monotonic() - inicio) * 1000)
            bytes_audio += len(trozo)
            yield trozo
    finally:
        _anotar_habla(request, primero or 0, bytes_audio, int((time.monotonic() - inicio) * 1000))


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
        return StreamingHttpResponse(audio_medido(request, audio), content_type=TIPO_AUDIO)


class DispositivoEscuchandoView(DispositivoView):
    """Aviso ligero del Stick al empezar a grabar; no espera respuesta para no retrasar el audio."""

    @extend_schema(tags=['dispositivo'], request=inline_serializer('EscuchandoDispositivo', {
        'activo': serializers.BooleanField()}), responses={204: None})
    def post(self, request):
        activo = bool(request.data.get('activo', True))
        eventos_oficina.emitir(request.user, 'escuchando' if activo else 'listo', origen='stick')
        return Response(status=204)


class DispositivoNuevaConversacionView(DispositivoView):
    """Crea una conversación nueva para el Stick (botón B mantenido). La anterior queda en el historial."""

    @extend_schema(tags=['dispositivo'], request=None,
                   responses=inline_serializer('NuevaConversacion', {'conversacion': serializers.UUIDField()}))
    def post(self, request):
        conversacion = nueva_conversacion(request.auth)
        eventos_oficina.emitir(request.user, 'listo', origen='stick', texto='Nueva conversación')
        return Response({'conversacion': str(conversacion.pk)})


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
            return self._error('voz_duracion', 'Habla entre medio segundo y quince segundos.', 400)
        if en_pausa():
            return self._error('voz_en_pausa', 'La voz está en pausa por mantenimiento. Intenta más tarde.', 503)
        inicio = time.monotonic()
        try:
            texto = transcribir(request.body)
            original = texto
        except VozNoDisponible as error:
            eventos_oficina.emitir(request.user, 'error', resumen=error.mensaje, origen='stick')
            return self._error(error.codigo, error.mensaje, 503)
        # Incluye la espera si otro audio se estaba transcribiendo: es lo que de verdad espera el Stick
        ms_transcripcion = int((time.monotonic() - inicio) * 1000)
        # Lo transcrito se corrige con las correcciones de voz y el vocabulario de la cuenta.
        texto = vocabulario.corregir(texto, request.user)
        # También se guarda cuando la transcripción quedó vacía: es la muestra que permite ver si el audio llegó
        # silencioso o si el modelo no entendió.
        guardar_muestra(request, request.body, texto, original, ms_transcripcion)
        if not texto:
            eventos_oficina.emitir(request.user, 'listo', origen='stick')
            return Response({'texto': '', 'respuesta': SIN_VOZ, 'conversacion': None, 'confirmar': False,
                             'codigo': 'sin_voz'})
        conversacion = None
        if id_conv := request.query_params.get('conversacion'):
            try:
                conversacion = ConversacionAgente.objects.filter(pk=id_conv, usuario=request.user).first()
            except (TypeError, ValueError, DjangoValidationError):
                conversacion = None
        conversacion = conversacion or conversacion_del_dia(request.auth)
        resultado = conversaciones.responder(request.user, conversacion.pk, texto, None,
                                             proyecto_activo=proyecto_de_voz(request.user, conversacion),
                                             turnos=TURNOS_VOZ, canal=PreguntaAgente.Canal.VOZ)
        _anotar_transcripcion(resultado.get('pregunta'), ms_transcripcion)
        return Response({'texto': texto, 'respuesta': resultado['respuesta'],
                         'conversacion': (resultado.get('conversacion') or {}).get('id'),
                         'confirmar': bool(resultado.get('accion')), 'codigo': resultado.get('codigo')})

    @staticmethod
    def _error(codigo, mensaje, estado):
        return Response({'texto': '', 'respuesta': mensaje, 'conversacion': None, 'confirmar': False, 'codigo': codigo},
                        status=estado)
