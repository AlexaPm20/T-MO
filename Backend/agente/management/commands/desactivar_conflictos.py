"""Apaga (no borra) las frases aprendidas y respuestas del banco que el sistema ya cubre."""
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError

from agente import conflictos


class Command(BaseCommand):
    help = ('Apaga las frases que chocan con el sistema. Sin --aplicar solo muestra lo que haría. '
            'Las frases quedan inactivas, no se borran.')

    def add_arguments(self, parser):
        parser.add_argument('--aplicar', action='store_true', help='Apaga las frases conflictivas.')
        parser.add_argument('--todos', action='store_true', help='Incluye también las redundantes (misma función).')
        parser.add_argument('--banco', action='store_true', help='Apaga también las respuestas del banco en conflicto.')

    def handle(self, *args, **opciones):
        usuario = get_user_model().objects.filter(admin_agente=True).order_by('pk').first()
        if usuario is None:
            raise CommandError('No hay una cuenta con admin_agente para clasificar las frases.')
        filas = conflictos.revisar(usuario, incluir_redundantes=opciones['todos'])
        aprendidas = [f['id'] for f in filas if f['tipo'] == 'aprendida']
        banco = [f['id'] for f in filas if f['tipo'] == 'banco'] if opciones['banco'] else []
        for fila in filas:
            self.stdout.write(f'[{fila["tipo"]} #{fila["id"]}] «{fila["frase"]}»: {fila["motivo"]}')
        if not filas:
            self.stdout.write(self.style.SUCCESS('No hay conflictos activos.'))
            return
        if not opciones['aplicar']:
            self.stdout.write(self.style.WARNING(
                f'{len(aprendidas)} aprendida(s) y {len(banco)} del banco se apagarían. Nada se cambió; usa --aplicar.'))
            return
        resultado = conflictos.desactivar(ids_aprendidas=aprendidas, ids_banco=banco)
        self.stdout.write(self.style.SUCCESS(
            f'Apagadas: {resultado["aprendidas"]} aprendida(s) y {resultado["banco"]} del banco. No se borró nada.'))
