"""Recordatorios de reuniones: 1 día antes, 1 hora antes y 15 minutos antes.

Para cada reunión aprobada (presencial o virtual) que aún no empiece, en cada punto envía una
notificación in-app con enlace a la reunión; a los 15 minutos además manda un correo a cada
participante con los datos (y el link de Meet si es virtual). Cada punto solo se envía una vez
(RECORDATORIO_REUNION guarda la marca); al editar la reunión sus marcas se borran y se re-envían.

Corre cada minuto con el timer de systemd (deploy/tmo-recordatorios.timer); en desarrollo:
`python manage.py enviar_recordatorios`.
"""

import logging
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from comun import correo
from notificaciones.models import Notificacion

from ...google import inicio
from ...models import PuntoRecordatorio, Reunion, RecordatorioReunion

PUNTOS = [  # (tipo, cuánto antes)
    (PuntoRecordatorio.DIA, timedelta(days=1)),
    (PuntoRecordatorio.HORA, timedelta(hours=1)),
    (PuntoRecordatorio.MINUTOS, timedelta(minutes=15)),
]
CUANDO = {PuntoRecordatorio.DIA: 'mañana', PuntoRecordatorio.HORA: 'en 1 hora',
          PuntoRecordatorio.MINUTOS: 'en 15 minutos'}


class Command(BaseCommand):
    help = 'Envía los recordatorios de reuniones que toquen (1 día, 1 hora y 15 minutos antes).'

    def handle(self, *args, **options):
        ahora = timezone.now()
        # solo reuniones aprobadas futuras o del último día (las vencidas ya no avisan)
        for reunion in (Reunion.objects.filter(estado=Reunion.Estado.APROBADA, fecha__gte=ahora.date() - timedelta(days=1))
                        .prefetch_related('participantes')):
            empieza = inicio(reunion)
            if ahora >= empieza:
                continue
            for tipo, cuanto_antes in PUNTOS:
                if ahora < empieza - cuanto_antes \
                        or RecordatorioReunion.objects.filter(reunion=reunion, tipo=tipo).exists():
                    continue
                self._avisar(reunion, tipo, cuanto_antes)
                RecordatorioReunion.objects.create(reunion=reunion, tipo=tipo)

    def _avisar(self, reunion, tipo, cuanto_antes):
        participantes = list(reunion.participantes.select_related('usuario'))
        enlace = f'/calendario?reunion={reunion.id}'
        mensaje = (f'«{reunion.titulo}» es {CUANDO[tipo]} ({reunion.fecha:%d/%m/%Y} a las {reunion.hora:%H:%M}).')
        if reunion.modalidad == Reunion.Modalidad.VIRTUAL and reunion.enlace:
            mensaje += f' Link de la videollamada: {reunion.enlace}'
        for participante in participantes:
            Notificacion.objects.create(usuario=participante.usuario, tipo='reunion', mensaje=mensaje,
                                        canal='app', enlace=enlace)
        if tipo == PuntoRecordatorio.MINUTOS:  # el correo solo sale a los 15 minutos
            self._correos(reunion, participantes)

    def _correos(self, reunion, participantes):
        virtual = reunion.modalidad == Reunion.Modalidad.VIRTUAL
        lineas = [f'Reunión: {reunion.titulo}',
                  f'Cuando: {reunion.fecha:%d/%m/%Y} a las {reunion.hora:%H:%M} (hora local)',
                  f'Modalidad: {"Virtual" if virtual else "Presencial"}']
        if virtual and reunion.enlace:
            lineas += ['', 'Link de la videollamada:', reunion.enlace]
        if reunion.notas:
            lineas += ['', f'Notas: {reunion.notas}']
        lineas += ['', f'Ve la agenda en: {correo.enlace("/calendario", reunion=reunion.id)}']
        for participante in participantes:
            correo.enviar(participante.usuario.correo, f'Recordatorio: {reunion.titulo}', '\n'.join(lineas))
