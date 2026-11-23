"""Puente de Tmo-T AI: el ESP32 lleva las peticiones del agente a la IA local del servidor (Ollama).

Sin un ESP puente vivo, el agente no funciona. El chat deja una petición en la cola (tabla PUENTE_TRABAJO) y espera.
El ESP pregunta si hay trabajo (`GET /api/dispositivo/puente/tomar/`, espera larga de hasta ESPERA_TOMAR s) y lo
envía tal cual a Ollama por `/puente-ia/api/chat` del mismo servidor, con la cabecera `X-Puente-Clave`. Después
devuelve el mensaje completo de Ollama, incluidas las tool_calls, con `POST /api/dispositivo/puente/entregar/`.
Cada consulta marca al ESP como vivo; si deja de consultar ACTIVO_SEGUNDOS, el agente queda inactivo en la web.
"""
import re
import time
from contextvars import ContextVar
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from .models import Agente, TrabajoPuente

ACTIVO_SEGUNDOS = 30  # sin consultas en este tiempo, el puente está caído
ESPERA_TOMAR = 15  # espera larga del ESP (el hilo de gunicorn queda ocupado mientras tanto)
INTERVALO = 0.3  # cada cuánto se revisa la cola o la respuesta
MAX_EN_COLA = 4  # con más peticiones esperando, el agente responde que está ocupado
ARCHIVO_PAUSA = '.ia_pausada'  # la crea deploy/instalar.sh mientras dura el despliegue
PAUSA_MAXIMA = 1800
# Prioridad en la cola: el chat va antes que las variantes de aprendizaje (menor número, antes)
PRIORIDAD_CHAT = 0
PRIORIDAD_FONDO = 1
# Milisegundos que esperó en la cola la última petición de este contexto hasta que un ESP la tomó (consola)
espera_cola = ContextVar('puente_espera_cola', default=None)


class AgenteInactivo(Exception):
    """No hay un ESP puente consultando: el agente no puede atender."""


class IANoDisponible(Exception):
    """La IA no respondió a tiempo, la cola está llena o el ESP reportó un error."""


def _puentes():
    qs = Agente.objects.all()
    if settings.IA_PUENTE_DISPOSITIVOS:
        qs = qs.filter(identificador_dispositivo__in=settings.IA_PUENTE_DISPOSITIVOS)
    return qs


def activo():
    """Hay al menos un ESP puente que consultó hace menos de ACTIVO_SEGUNDOS."""
    limite = timezone.now() - timedelta(seconds=ACTIVO_SEGUNDOS)
    return _puentes().filter(ultima_consulta_puente__gte=limite).exists()


def puede_ser_puente(agente):
    return not settings.IA_PUENTE_DISPOSITIVOS or agente.identificador_dispositivo in settings.IA_PUENTE_DISPOSITIVOS


def razona(modelo):
    """Modelos que «piensan» antes de responder si no se les pide lo contrario (qwen3 híbrido, deepseek-r1).
    Las variantes instruct de qwen3 ya responden directo."""
    modelo = (modelo or '').lower()
    return (modelo.startswith('qwen3') and 'instruct' not in modelo) or modelo.startswith('deepseek-r1')


def sin_razonamiento(datos):
    """Apaga el razonamiento del modelo: gasta tokens de num_predict y tiempo sin cambiar la tool elegida."""
    if razona(datos.get('model')):
        datos['think'] = False
    else:
        datos.pop('think', None)
    return datos


PENSAMIENTO = re.compile(r'<think>.*?(?:</think>|$)\s*', re.S)


def limpiar(mensaje):
    """Quita el bloque <think>…</think> que algunos modelos dejan en el contenido aunque se pida no razonar."""
    if isinstance(mensaje, dict) and isinstance(mensaje.get('content'), str) and '<think>' in mensaje['content']:
        mensaje = {**mensaje, 'content': PENSAMIENTO.sub('', mensaje['content']).strip()}
    if isinstance(mensaje, dict):
        mensaje.pop('thinking', None)
    return mensaje


def cuerpo(mensajes, herramientas=None, formato=None, num_predict=200):
    """Cuerpo para /api/chat de Ollama, con el mismo modelo y contexto que ya tiene cargado el servidor."""
    datos = {'model': settings.IA_MODELO, 'stream': False, 'keep_alive': '10m', 'messages': mensajes,
             'options': {'temperature': 0, 'num_ctx': settings.IA_CONTEXTO, 'num_predict': num_predict,
                         'num_thread': settings.IA_HILOS}}
    if herramientas:
        datos['tools'] = herramientas
    if formato:
        datos['format'] = formato  # salida estructurada: Ollama solo puede devolver ese JSON
    return sin_razonamiento(datos)


def pausada():
    """Un despliegue en curso dejó la marca de pausa. Si quedó olvidada, deja de contar tras PAUSA_MAXIMA segundos."""
    try:
        return time.time() - (settings.BASE_DIR / ARCHIVO_PAUSA).stat().st_mtime < PAUSA_MAXIMA
    except OSError:
        return False


def pedir(cuerpo_ollama, espera=None, prioridad=PRIORIDAD_CHAT):
    """Pone la petición en la cola y espera la respuesta del ESP. Regresa (mensaje, tokens_entrada, tokens_salida).
    Deja en espera_cola cuánto tardó el ESP en tomarla, para separar la espera de la inferencia."""
    if pausada():
        raise IANoDisponible('IA en pausa por despliegue')
    if not activo():
        raise AgenteInactivo()
    ahora = timezone.now()
    TrabajoPuente.objects.filter(vence__lt=ahora - timedelta(minutes=5)).delete()
    if TrabajoPuente.objects.filter(respuesta__isnull=True, error__isnull=True, vence__gte=ahora).count() >= MAX_EN_COLA:
        raise IANoDisponible('cola llena')
    espera = espera or settings.IA_ESPERA_SEGUNDOS
    trabajo = TrabajoPuente.objects.create(cuerpo=cuerpo_ollama, vence=ahora + timedelta(seconds=espera),
                                           prioridad=prioridad)
    fin = time.monotonic() + espera
    try:
        while time.monotonic() < fin:
            listo = (TrabajoPuente.objects.filter(pk=trabajo.pk)
                     .exclude(respuesta__isnull=True, error__isnull=True).first())
            if listo:
                if listo.tomado:
                    espera_cola.set(max(int((listo.tomado - listo.fecha_registro).total_seconds() * 1000), 0))
                if listo.error or not isinstance(listo.respuesta, dict):
                    raise IANoDisponible(listo.error or 'respuesta vacía')
                return limpiar(listo.respuesta), listo.tokens_entrada or 0, listo.tokens_salida or 0
            time.sleep(INTERVALO)
        raise IANoDisponible('sin respuesta a tiempo')
    finally:
        TrabajoPuente.objects.filter(pk=trabajo.pk).delete()


def marcar_vivo(agente):
    Agente.objects.filter(pk=agente.pk).update(ultima_consulta_puente=timezone.now())


AJUSTES = 'ajustes'  # tomar() lo regresa cuando el dispositivo tiene ajustes por recoger


def _ajustes_pendientes(agente):
    return Agente.objects.filter(pk=agente.pk, ajustes_pendientes=True).exists()


def esperar_ajustes(agente, espera=None):
    """Dispositivo que no es puente: espera hasta `espera` s por si cambian sus ajustes. True si hay cambios."""
    fin = time.monotonic() + (ESPERA_TOMAR if espera is None else espera)
    while not _ajustes_pendientes(agente):
        if time.monotonic() >= fin:
            return False
        time.sleep(1)
    return True


def tomar(agente, espera=None):
    """Lo llama el ESP: queda como puente vivo y recibe la petición sin tomar de mayor prioridad (el chat antes que las
    variantes de aprendizaje) y, entre ellas, la más antigua; AJUSTES si tiene ajustes por recoger, o None."""
    fin = time.monotonic() + (ESPERA_TOMAR if espera is None else espera)
    while True:
        marcar_vivo(agente)
        if _ajustes_pendientes(agente):
            return AJUSTES
        with transaction.atomic():
            trabajo = (TrabajoPuente.objects.select_for_update(skip_locked=True)
                       .filter(tomado__isnull=True, vence__gt=timezone.now()).order_by('prioridad', 'fecha_registro')
                       .first())
            if trabajo:
                trabajo.tomado, trabajo.agente = timezone.now(), agente
                trabajo.save(update_fields=['tomado', 'agente'])
                return {'id': str(trabajo.pk), 'ruta': '/api/chat', 'cuerpo': trabajo.cuerpo}
        if time.monotonic() >= fin:
            return None
        time.sleep(INTERVALO)


def entregar(agente, id_, mensaje=None, error=None, tokens_entrada=0, tokens_salida=0):
    """Respuesta del ESP: el mensaje de Ollama (con tool_calls) o el error que tuvo al llamarlo."""
    marcar_vivo(agente)
    return TrabajoPuente.objects.filter(pk=id_, agente=agente, respuesta__isnull=True, error__isnull=True).update(
        respuesta=mensaje if isinstance(mensaje, dict) else None,
        error=None if isinstance(mensaje, dict) else (error or 'sin mensaje'),
        tokens_entrada=int(tokens_entrada or 0), tokens_salida=int(tokens_salida or 0))
