"""Recordatorios de reuniones: 1 día antes, 1 hora antes y 15 minutos antes.

Para cada reunión aprobada que aún no empiece, en cada punto se envía una notificación in-app con enlace a
la reunión; a los 15 minutos además sale un correo a cada participante con los datos (y el link de Meet si
es virtual). Cada punto se envía una sola vez: RECORDATORIO_REUNION guarda la marca; al editar la reunión
sus marcas se borran y los avisos salen de nuevo con la nueva fecha.

Lo usa el vigilante `manage.py enviar_recordatorios`, que calcula con `proximo_vencimiento` cuándo toca el
siguiente aviso, duerme hasta entonces (o hasta que un trigger avise por NOTIFY que algo cambió) y llama a
`enviar_vencidos`, que vuelve a validar cada aviso contra el estado actual antes de mandarlo.
"""

import logging
from dataclasses import dataclass
from datetime import datetime, timedelta

from django.db import transaction
from django.utils import timezone

from comun import correo
from notificaciones.models import Notificacion

from .google import inicio
from .models import PuntoRecordatorio, RecordatorioReunion, Reunion, UsuarioReunion
from usuarios.models import Usuario

log = logging.getLogger(__name__)

CANAL = 'tmo_recordatorios'  # canal de LISTEN/NOTIFY (basedatos/sql/0016_recordatorios_notify.sql)
PUNTOS = [  # (tipo, cuánto antes)
    (PuntoRecordatorio.DIA, timedelta(days=1)),
    (PuntoRecordatorio.HORA, timedelta(hours=1)),
    (PuntoRecordatorio.MINUTOS, timedelta(minutes=15)),
]
ANTES = dict(PUNTOS)
CUANDO = {PuntoRecordatorio.DIA: 'mañana', PuntoRecordatorio.HORA: 'en 1 hora',
          PuntoRecordatorio.MINUTOS: 'en 15 minutos'}


@dataclass(frozen=True)
class Aviso:
    """Un recordatorio pendiente: qué reunión, qué punto y a qué hora toca."""
    reunion_id: int
    tipo: str
    toca: datetime


def _candidatas(ahora):
    """Reuniones aprobadas que pueden tener avisos pendientes (las de ayer en adelante, por la zona horaria)."""
    desde = timezone.localdate(ahora) - timedelta(days=1)
    return (Reunion.objects.filter(estado=Reunion.Estado.APROBADA, fecha__gte=desde)
            .only('id', 'fecha', 'hora').prefetch_related('recordatorios'))


def pendientes(ahora=None):
    """Avisos aún no enviados de reuniones que no han empezado, ordenados por la hora en que tocan.

    Un punto cuya hora ya pasó (p. ej. la reunión se agendó para dentro de 10 minutos) toca de inmediato,
    igual que antes: se envían todos los que falten mientras la reunión no empiece.
    """
    ahora = ahora or timezone.now()
    avisos = []
    for reunion in _candidatas(ahora):
        empieza = inicio(reunion)
        if ahora >= empieza:
            continue
        enviados = {r.tipo for r in reunion.recordatorios.all()}
        avisos += [Aviso(reunion.id, tipo, empieza - antes) for tipo, antes in PUNTOS if tipo not in enviados]
    return sorted(avisos, key=lambda a: a.toca)


def proximo_vencimiento(ahora=None):
    """El aviso pendiente más cercano, o None si no hay ninguno."""
    avisos = pendientes(ahora)
    return avisos[0] if avisos else None


def enviar_vencidos(ahora=None):
    """Envía los avisos cuya hora ya llegó. Regresa la lista de avisos enviados."""
    ahora = ahora or timezone.now()
    enviados = []
    for aviso in pendientes(ahora):
        if aviso.toca > ahora:
            break
        if enviar(aviso, ahora):
            enviados.append(aviso)
    return enviados


def enviar(aviso, ahora=None):
    """Valida el aviso contra el estado actual y, si sigue vigente, lo envía una sola vez.

    Bloquea la fila de la reunión mientras revisa y guarda la marca, así que dos procesos a la vez no
    duplican nada. Descarta el aviso si la reunión ya no existe, no está aprobada, cambió de hora de modo
    que aún no toca, ya empezó o la marca ya existe. Solo avisa a participantes activos. El correo sale
    después de confirmar la marca: si el SMTP falla queda en el log y no se reintenta (igual que antes).
    Regresa True si lo envió.
    """
    ahora = ahora or timezone.now()
    with transaction.atomic():
        reunion = Reunion.objects.select_for_update().filter(id=aviso.reunion_id).first()
        if reunion is None or reunion.estado != Reunion.Estado.APROBADA:
            return False
        empieza = inicio(reunion)
        if ahora >= empieza or ahora < empieza - ANTES[aviso.tipo]:
            return False
        _, nueva = RecordatorioReunion.objects.get_or_create(reunion=reunion, tipo=aviso.tipo)
        if not nueva:
            return False
        participantes = [p.usuario for p in UsuarioReunion.objects.filter(
            reunion=reunion, usuario__estado=Usuario.Estado.ACTIVO).select_related('usuario').order_by('usuario_id')]
        mensaje = f'«{reunion.titulo}» es {CUANDO[aviso.tipo]} ({reunion.fecha:%d/%m/%Y} a las {reunion.hora:%H:%M}).'
        if reunion.modalidad == Reunion.Modalidad.VIRTUAL and reunion.enlace:
            mensaje += f' Link de la videollamada: {reunion.enlace}'
        Notificacion.objects.bulk_create([
            Notificacion(usuario=u, tipo='reunion', mensaje=mensaje, canal='app',
                         enlace=f'/calendario?reunion={reunion.id}', proyecto_id=reunion.proyecto_id)
            for u in participantes])
    if aviso.tipo == PuntoRecordatorio.MINUTOS:  # el correo solo sale a los 15 minutos
        _correos(reunion, participantes)
    log.info('Recordatorio %s de la reunión %s enviado a %s persona(s)', aviso.tipo, reunion.id, len(participantes))
    return True


def _correos(reunion, participantes):
    virtual = reunion.modalidad == Reunion.Modalidad.VIRTUAL
    datos = [('Reunión', reunion.titulo),
             ('Cuándo', f'{reunion.fecha:%d/%m/%Y} a las {reunion.hora:%H:%M} (hora local)'),
             ('Modalidad', 'Virtual' if virtual else 'Presencial')]
    if virtual and reunion.enlace:
        datos.append(('Videollamada', reunion.enlace))
    if reunion.notas:
        datos.append(('Notas', reunion.notas))
    agenda = correo.enlace('/calendario', reunion=reunion.id)
    for usuario in participantes:
        if not usuario.recibir_correos:
            continue
        correo.enviar(usuario.correo, f'Recordatorio: {reunion.titulo}', ['Te recuerdo tu reunión.'],
                      nombre=usuario.nombre_pila, datos=datos, boton=('Ver en el calendario', agenda),
                      motivo='Recibes este correo porque participas en esta reunión.')
