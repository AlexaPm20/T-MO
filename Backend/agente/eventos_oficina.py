"""Eventos en vivo de la oficina virtual.

Cada acción del agente (escuchar, pensar, preparar, ejecutar, cancelar o fallar) se publica por PostgreSQL con
`pg_notify` en el canal `tmo_oficina`. El servicio `tmo-eventos` los entrega por SSE a las oficinas abiertas; Django
también tiene una vista de respaldo para el servidor de desarrollo.

El evento no lleva el texto de la pregunta: solo el estado, el tipo de acción y, si aplica, el nombre del objeto.
"""
import json
import logging

from django.core import signing
from django.db import connection, transaction
from django.utils import timezone

from actividades.models import Actividad
from comun.api import proyectos_visibles
from incidentes.models import Incidente
from reuniones.models import Reunion

CANAL = 'tmo_oficina'
SAL_TOKEN = 'tmo-oficina-eventos'  # noqa: S105 (sal pública de la firma, no una contraseña)
VIGENCIA_TOKEN = 60  # segundos

registro = logging.getLogger(__name__)


def proyecto_de_contexto(contexto):
    """Proyecto que el chat ya tenía seleccionado, si lo hay."""
    for clave in ('proyecto_sidebar', 'proyecto_actual'):
        valor = (contexto or {}).get(clave)
        try:
            return int(valor)
        except (TypeError, ValueError):
            continue
    return None


def proyecto_de_parametros(usuario, parametros):
    """Proyecto de una acción a partir de sus parámetros validados."""
    parametros = parametros or {}
    for clave in ('proyecto', 'proyecto_id'):
        try:
            proyecto = int(parametros[clave])
        except (KeyError, TypeError, ValueError):
            continue
        if proyectos_visibles(usuario).filter(pk=proyecto).exists():
            return proyecto
    for clave, Modelo in (('actividad', Actividad), ('reunion', Reunion), ('incidente', Incidente)):
        try:
            objeto_id = int(parametros[clave])
        except (KeyError, TypeError, ValueError):
            continue
        objeto = Modelo.objects.filter(pk=objeto_id).first()
        if objeto is None:
            continue
        proyecto = getattr(objeto, 'proyecto', None)
        proyecto_id = getattr(proyecto, 'pk', None) or getattr(objeto, 'proyecto_id', None)
        if not proyecto_id:
            equipo = getattr(objeto, 'equipo', None)
            actividad = getattr(objeto, 'actividad', None)
            proyecto_id = (getattr(equipo, 'proyecto_id', None) or getattr(actividad, 'proyecto_id', None))
        if proyecto_id and proyectos_visibles(usuario).filter(pk=proyecto_id).exists():
            return proyecto_id
    return None


def _proyectos(usuario, proyecto=None):
    if proyecto:
        return list(proyectos_visibles(usuario).filter(pk=proyecto).values_list('pk', flat=True))
    return list(proyectos_visibles(usuario).values_list('pk', flat=True))


def _texto(estado, tipo, objeto, resumen):
    if estado == 'escuchando':
        return 'Escuchando…'
    if estado == 'pensando':
        return 'Pensando…'
    if estado == 'preparando':
        detalle = (resumen or objeto or tipo or 'una acción').strip().replace('\n', ' ')
        return f'Preparando: {detalle[:90]}{"…" if len(detalle) > 90 else ""}'
    if estado == 'ejecutado':
        return (resumen or 'Acción completada').strip()[:90]
    if estado == 'cancelado':
        return 'Acción cancelada'
    if estado == 'error':
        return (resumen or 'No se pudo completar la acción').strip()[:90]
    return ''


def emitir(usuario, estado, *, tipo=None, objeto=None, resumen=None, proyecto=None, origen='web', texto=None):
    """Publica un evento para las oficinas de los proyectos del usuario, después del commit si hay transacción."""
    usuario_id = getattr(usuario, 'pk', usuario)
    proyectos = _proyectos(usuario, proyecto)
    if not usuario_id or not proyectos:
        return
    base = {
        'usuario': usuario_id,
        'estado': estado,
        'tipo': tipo or '',
        'objeto': (objeto or '')[:80],
        'origen': origen,
        'momento': timezone.now().isoformat(),
        'texto': texto if texto is not None else _texto(estado, tipo, objeto, resumen),
    }
    for proyecto_id in proyectos:
        payload = {**base, 'proyecto': proyecto_id}
        transaction.on_commit(lambda payload=payload: _notificar(payload))


def _notificar(payload):
    try:
        with connection.cursor() as cursor:
            cursor.execute('SELECT pg_notify(%s, %s)', [CANAL, json.dumps(payload, ensure_ascii=False)])
    except Exception:  # un evento no puede tumbar la acción que lo originó
        registro.exception('No se pudo publicar el evento de la oficina')


def token(usuario, proyecto):
    """Token corto para EventSource, que no puede mandar el header Authorization."""
    return signing.dumps({'p': proyecto.pk, 'u': usuario.pk}, salt=SAL_TOKEN)
