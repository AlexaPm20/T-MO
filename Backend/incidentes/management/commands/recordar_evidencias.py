"""Recordatorio diario de evidencias faltantes en incidentes.

Lo corre `deploy/tmo-evidencias.timer` una vez al día. Avisa a quien reportó el incidente y a los líderes
del proyecto; no repite el mismo día porque actualiza `Incidente.ultimo_recordatorio`.
"""
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.db.models import Q
from django.utils import timezone

from incidentes.models import Incidente
from notificaciones.models import Notificacion
from usuarios.models import Usuario


class Command(BaseCommand):
    help = 'Notifica los incidentes sin evidencia (una pasada).'

    def handle(self, *args, **options):
        limite = timezone.now() - timedelta(hours=24)
        pendientes = (Incidente.objects
                      .filter(Q(evidencia__isnull=True) | Q(evidencia=''), archivado=False)
                      .filter(Q(ultimo_recordatorio__isnull=True) | Q(ultimo_recordatorio__lte=limite))
                      .select_related('equipo__proyecto', 'reportado_por'))
        enviados = 0
        for incidente in pendientes:
            destinatarios = {incidente.reportado_por_id: incidente.reportado_por}
            for lider in Usuario.objects.filter(participaciones__proyecto=incidente.equipo.proyecto,
                                                participaciones__rol='lider'):
                destinatarios.setdefault(lider.pk, lider)
            mensaje = f'Falta subir la evidencia del incidente «{incidente.nombre}».'
            Notificacion.objects.bulk_create([
                Notificacion(usuario=persona, tipo=Notificacion.Tipo.INCIDENTE, mensaje=mensaje,
                             enlace=f'/incidentes?incidente={incidente.pk}',
                             proyecto_id=incidente.equipo.proyecto_id)
                for persona in destinatarios.values()
            ])
            Incidente.objects.filter(pk=incidente.pk).update(ultimo_recordatorio=timezone.now())
            enviados += 1
        self.stdout.write(f'Incidentes sin evidencia recordados: {enviados}.')
