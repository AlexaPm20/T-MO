from getpass import getpass

from django.core.management.base import BaseCommand, CommandError

from usuarios.models import Usuario

CLAVE_DEMO = 'Demo1234'


class Command(BaseCommand):
    help = 'Cambia la contraseña de los usuarios que siguen con la contraseña de demostración (Demo1234).'

    def handle(self, *args, **opciones):
        nueva = getpass('Nueva contraseña para las cuentas demo: ')
        if len(nueva) < 8 or nueva == CLAVE_DEMO:
            raise CommandError('Usa al menos 8 caracteres y distinta de la demo.')
        if getpass('Repítela: ') != nueva:
            raise CommandError('Las contraseñas no coinciden.')

        cambiados = []
        for usuario in Usuario.objects.all():
            if usuario.check_password(CLAVE_DEMO):
                usuario.set_password(nueva)
                usuario.save(update_fields=['password'])
                cambiados.append(usuario.correo)

        for correo in cambiados:
            self.stdout.write(f'  {correo}')
        self.stdout.write(self.style.SUCCESS(f'Contraseñas cambiadas: {len(cambiados)}'))
