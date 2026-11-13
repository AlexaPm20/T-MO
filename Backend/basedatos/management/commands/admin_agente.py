"""Da o quita el acceso a la consola del agente (/consola): manage.py admin_agente <correo> [--quitar]."""
from django.core.management.base import BaseCommand, CommandError

from usuarios.models import Usuario


class Command(BaseCommand):
    help = 'Da (o quita con --quitar) el acceso a la consola de Tmo-T AI a un usuario por su correo.'

    def add_arguments(self, parser):
        parser.add_argument('correo')
        parser.add_argument('--quitar', action='store_true', help='Quita el acceso en lugar de darlo.')

    def handle(self, correo, quitar, **_):
        usuario = Usuario.objects.filter(correo__iexact=correo.strip()).first()
        if not usuario:
            raise CommandError(f'No hay un usuario con el correo {correo}.')
        usuario.admin_agente = not quitar
        usuario.save(update_fields=['admin_agente'])
        self.stdout.write(f'{usuario.nombre_completo}: {"sin" if quitar else "con"} acceso a la consola del agente.')
