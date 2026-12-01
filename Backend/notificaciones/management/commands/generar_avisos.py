"""Genera los avisos de actividades por vencer y de proyectos que llegan a su fin estimado.

Lo corre `deploy/tmo-avisos.timer` una vez al día. Los avisos se crean en la app; el vigilante de correo
los manda después. No repite el mismo hito: la primera alerta, la del día límite y la de vencida son
avisos distintos.
"""
from django.core.management.base import BaseCommand
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from basedatos.models import VistaActividadPorVencer
from notificaciones.models import Notificacion
from proyectos.models import Proyecto, ProyectoMiembro
from usuarios.models import Usuario


def aviso_actividad(actividad):
    """(prefijo, mensaje) del hito que corresponde a una actividad de la vista de por vencer."""
    fecha = actividad.fecha_limite.strftime('%d/%m/%Y')
    if actividad.vencida:
        return f'«{actividad.titulo}» venció', f'«{actividad.titulo}» venció el {fecha}.'
    if actividad.dias_restantes == 0:
        return f'«{actividad.titulo}» vence hoy', f'«{actividad.titulo}» vence hoy.'
    return (f'«{actividad.titulo}» vence en',
            f'«{actividad.titulo}» vence en {actividad.dias_restantes} día(s) ({fecha}).')


def aviso_proyecto(proyecto, dias):
    """(prefijo, mensaje) del hito que corresponde al proyecto según los días que faltan."""
    fecha = proyecto.fecha_fin.strftime('%d/%m/%Y')
    if dias < 0:
        return (f'El proyecto «{proyecto.nombre}» terminó',
                f'El proyecto «{proyecto.nombre}» terminó el {fecha}.')
    if dias == 0:
        return (f'El proyecto «{proyecto.nombre}» termina hoy',
                f'El proyecto «{proyecto.nombre}» termina hoy ({fecha}).')
    return (f'El proyecto «{proyecto.nombre}» está por terminar',
            f'El proyecto «{proyecto.nombre}» termina en {dias} día(s) ({fecha}).')


class Command(BaseCommand):
    help = 'Genera los avisos de vencimiento de actividades y de fin de proyecto (una pasada).'

    def add_arguments(self, parser):
        parser.add_argument('--dry-run', action='store_true', help='Muestra los avisos sin guardarlos.')

    @transaction.atomic
    def handle(self, *args, **options):
        self.dry_run = options['dry_run']
        self.creados = 0
        self._actividades()
        self._proyectos()
        if self.dry_run:
            self.stdout.write(f'Avisos que se crearían: {self.creados}.')
        else:
            self.stdout.write(f'Avisos creados: {self.creados}.')

    def _crear(self, usuario_id, tipo, prefijo, mensaje, enlace, proyecto_id):
        existe = Notificacion.objects.filter(usuario_id=usuario_id, tipo=tipo, enlace=enlace,
                                             mensaje__startswith=prefijo).exists()
        if existe:
            return
        self.creados += 1
        if self.dry_run:
            self.stdout.write(f'  {usuario_id}: {mensaje}')
            return
        Notificacion.objects.create(usuario_id=usuario_id, tipo=tipo, mensaje=mensaje,
                                    canal=Notificacion.Canal.APP, enlace=enlace, proyecto_id=proyecto_id)

    def _actividades(self):
        activos = set(Usuario.objects.filter(estado=Usuario.Estado.ACTIVO).values_list('id', flat=True))
        cerrados = set(Proyecto.objects.filter(
            Q(archivado=True) | Q(estado__in=[Proyecto.Estado.COMPLETADO, Proyecto.Estado.CANCELADO])
        ).values_list('id', flat=True))
        lideres = {}
        for proyecto_id, usuario_id in (ProyectoMiembro.objects
                                        .filter(rol=ProyectoMiembro.Rol.LIDER, usuario__estado=Usuario.Estado.ACTIVO)
                                        .values_list('proyecto_id', 'usuario_id')):
            lideres.setdefault(proyecto_id, set()).add(usuario_id)

        for actividad in VistaActividadPorVencer.objects.all().iterator():
            if actividad.proyecto_id in cerrados:
                continue
            prefijo, mensaje = aviso_actividad(actividad)
            enlace = f'/actividades?actividad={actividad.id}'
            destinatarios = ({actividad.responsable_id} | lideres.get(actividad.proyecto_id, set())) & activos
            for usuario_id in destinatarios:
                self._crear(usuario_id, Notificacion.Tipo.VENCIMIENTO, prefijo, mensaje, enlace, actividad.proyecto_id)

    def _proyectos(self):
        hoy = timezone.localdate()
        proyectos = (Proyecto.objects.filter(fecha_fin__isnull=False, archivado=False)
                     .exclude(estado__in=[Proyecto.Estado.COMPLETADO, Proyecto.Estado.CANCELADO])
                     .prefetch_related('miembros__usuario'))
        for proyecto in proyectos:
            dias = (proyecto.fecha_fin - hoy).days
            if dias > proyecto.dias_alerta:
                continue
            prefijo, mensaje = aviso_proyecto(proyecto, dias)
            for miembro in proyecto.miembros.all():
                if miembro.usuario.estado == Usuario.Estado.ACTIVO:
                    self._crear(miembro.usuario_id, Notificacion.Tipo.PROYECTO, prefijo, mensaje,
                                '/proyectos', proyecto.pk)
