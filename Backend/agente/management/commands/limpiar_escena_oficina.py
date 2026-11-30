"""Limpia la escena compartida de la oficina después de un despliegue de layout.

Es idempotente: borra posiciones de personas que ya salieron del proyecto y las del layout viejo (0..100), y
descarta directores/instantáneas que no corresponden a la versión actual. No toca miembros, slots, roles ni
ningún dato de negocio. `deploy/instalar.sh` lo ejecuta después de migrar.
"""
from django.core.management.base import BaseCommand

from agente.models import EscenaAgente, EscenaProyecto, VERSION_LAYOUT
from proyectos.models import Proyecto, ProyectoMiembro


class Command(BaseCommand):
    help = 'Borra posiciones de exmiembros y escenas viejas de la oficina; conserva la escena del layout actual.'

    def add_arguments(self, parser):
        parser.add_argument('--reset', action='store_true',
                            help='Reinicia todas las escenas y órdenes (migración a oficinas por proyecto).')

    def handle(self, *args, **options):
        if options.get('reset'):
            EscenaAgente.objects.all().delete()
            EscenaProyecto.objects.all().update(
                director=None, director_sesion='', latido=None, snapshot=None, ordenes=[], version_layout=VERSION_LAYOUT,
            )
            self.stdout.write(self.style.SUCCESS('Escena de oficina reiniciada para todos los proyectos.'))
            return
        posiciones_borradas = 0
        escenas_limpiadas = 0
        for proyecto_id in Proyecto.objects.values_list('id', flat=True).iterator():
            miembros = ProyectoMiembro.objects.filter(proyecto_id=proyecto_id).values_list('usuario_id', flat=True)
            borradas, _ = (EscenaAgente.objects.filter(proyecto_id=proyecto_id)
                           .exclude(usuario_id__in=miembros).delete())
            posiciones_borradas += borradas
            borradas, _ = (EscenaAgente.objects.filter(proyecto_id=proyecto_id)
                           .exclude(version_layout=VERSION_LAYOUT).delete())
            posiciones_borradas += borradas

            fila = EscenaProyecto.objects.filter(proyecto_id=proyecto_id).first()
            if not fila:
                continue
            snapshot_vieja = fila.snapshot is not None and not (
                isinstance(fila.snapshot, dict)
                and fila.snapshot.get('version_layout') == VERSION_LAYOUT
                and isinstance(fila.snapshot.get('actores'), list))
            director_ajeno = bool(fila.director_id and not ProyectoMiembro.objects.filter(
                proyecto_id=proyecto_id, usuario_id=fila.director_id).exists())
            if fila.version_layout == VERSION_LAYOUT and not snapshot_vieja and not director_ajeno:
                continue
            fila.version_layout = VERSION_LAYOUT
            fila.director = None
            fila.director_sesion = ''
            fila.latido = None
            fila.snapshot = None
            fila.save(update_fields=['version_layout', 'director', 'director_sesion', 'latido', 'snapshot',
                                     'actualizado'])
            escenas_limpiadas += 1

        self.stdout.write(self.style.SUCCESS(
            f'Escena de oficina: {posiciones_borradas} posiciones viejas o de exmiembros borradas, '
            f'{escenas_limpiadas} escenas/directores viejos descartados.'))
