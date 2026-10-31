from django.core.management.base import BaseCommand, CommandError

from basedatos import datos_prueba
from usuarios.models import Usuario


class Command(BaseCommand):
    """Comando que carga los datos de prueba."""
    help = 'Carga los datos de prueba del prototipo (usuarios con contraseña Demo1234).'

    def add_arguments(self, parser):
        parser.add_argument('--limpiar', action='store_true',
                            help='Vacía antes todas las tablas del MR (borra TODOS los datos).')

    def handle(self, *args, limpiar=False, **options):
        if limpiar:
            datos_prueba.limpiar()
        elif Usuario.objects.exists():
            raise CommandError('La BD ya tiene datos. Usa --limpiar para vaciarla y volver a cargar.')
        datos_prueba.cargar()
        self.stdout.write(self.style.SUCCESS(
            f'Datos de prueba cargados. Inicia sesión con elias@ut-tijuana.edu.mx / {datos_prueba.PASSWORD_DEMO}'))
