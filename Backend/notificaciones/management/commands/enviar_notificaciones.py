"""Envía por correo las notificaciones nuevas, una sola vez.

Lo corre `deploy/tmo-notificaciones.timer` cada minuto. Las notificaciones anteriores a la activación
del correo quedan marcadas como enviadas por la migración, así que no se manda el historial completo.
"""
from django.core.management.base import BaseCommand
from django.db import transaction

from comun import correo
from notificaciones.models import Notificacion

# Avisos que salen por correo. Los recordatorios de reunión y los de evidencia siguen su propio camino.
TIPOS = {
    Notificacion.Tipo.ASIGNACION,
    Notificacion.Tipo.VENCIMIENTO,
    Notificacion.Tipo.REUNION,
    Notificacion.Tipo.COMENTARIO,
    Notificacion.Tipo.INCIDENTE,
    Notificacion.Tipo.PROYECTO,
    Notificacion.Tipo.GASTO,
}

ASUNTOS = {
    Notificacion.Tipo.ASIGNACION: 'Nueva actividad asignada',
    Notificacion.Tipo.VENCIMIENTO: 'Actividad por vencer',
    Notificacion.Tipo.REUNION: 'Nueva reunión o cambio de reunión',
    Notificacion.Tipo.COMENTARIO: 'Nuevo comentario',
    Notificacion.Tipo.INCIDENTE: 'Incidente',
    Notificacion.Tipo.PROYECTO: 'Proyecto por terminar',
    Notificacion.Tipo.GASTO: 'Gasto del proyecto',
}


class Command(BaseCommand):
    help = 'Envía por correo las notificaciones pendientes (una pasada).'

    def add_arguments(self, parser):
        parser.add_argument('--limite', type=int, default=100,
                            help='Máximo de notificaciones a procesar en esta pasada (100 por defecto).')

    def handle(self, *args, **options):
        if not correo.correo_configurado():
            self.stdout.write('SMTP no configurado; no se envían correos.')
            return

        limite = max(1, options['limite'])
        enviados = 0
        omitidos = 0
        with transaction.atomic():
            pendientes = list(
                Notificacion.objects.select_for_update(skip_locked=True, of=('self',))
                .select_related('usuario', 'proyecto')
                .filter(correo_enviado=False, canal=Notificacion.Canal.APP, tipo__in=TIPOS)
                # Los recordatorios ya no se mandan por este camino: tienen su correo a los 15 minutos.
                .exclude(tipo=Notificacion.Tipo.REUNION, mensaje__startswith='«')
                # El recordatorio diario de evidencia se queda como aviso dentro de la app.
                .exclude(tipo=Notificacion.Tipo.INCIDENTE, mensaje__startswith='Falta subir la evidencia')
                .order_by('fecha_registro', 'id')[:limite]
            )
            for aviso in pendientes:
                if not aviso.usuario.recibir_correos or aviso.usuario.estado != aviso.usuario.Estado.ACTIVO:
                    # Si desactivó el correo, no se acumula historial para cuando lo vuelva a activar.
                    aviso.correo_enviado = True
                    aviso.save(update_fields=['correo_enviado'])
                    omitidos += 1
                    continue
                if self._enviar(aviso):
                    aviso.correo_enviado = True
                    aviso.save(update_fields=['correo_enviado'])
                    enviados += 1

        self.stdout.write(f'Correos enviados: {enviados}; omitidos por preferencia: {omitidos}.')

    def _enviar(self, aviso):
        destino = correo.enlace(aviso.enlace or '/notificaciones')
        datos = [('Proyecto', aviso.proyecto.nombre)] if aviso.proyecto_id else []
        return correo.enviar(
            aviso.usuario.correo,
            ASUNTOS.get(aviso.tipo, 'Aviso de T\'MO'),
            [aviso.mensaje],
            nombre=aviso.usuario.nombre_pila,
            datos=datos or None,
            boton=('Abrir en T\'MO', destino),
            nota='Puedes desactivar los avisos por correo desde Mi perfil; los avisos dentro de la app siguen activos.',
            motivo='Recibes este correo porque tienes activados los avisos por correo en T\'MO.',
            urgente=aviso.tipo in (Notificacion.Tipo.VENCIMIENTO, Notificacion.Tipo.INCIDENTE),
        )
