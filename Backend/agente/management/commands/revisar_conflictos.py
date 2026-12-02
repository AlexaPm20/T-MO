"""Lista las frases activas que chocan con una capa del sistema. No cambia nada."""
import json

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError

from agente import conflictos


class Command(BaseCommand):
    help = ('Lista las frases aprendidas y respuestas del banco que el sistema ya cubre. Solo lectura: '
            'para apagarlas usa desactivar_conflictos.')

    def add_arguments(self, parser):
        parser.add_argument('--json', action='store_true', help='Imprime el resultado como JSON.')
        parser.add_argument('--todos', action='store_true', help='Incluye también las frases redundantes (misma función).')

    def handle(self, *args, **opciones):
        usuario = get_user_model().objects.filter(admin_agente=True).order_by('pk').first()
        if usuario is None:
            raise CommandError('No hay una cuenta con admin_agente para clasificar las frases.')
        filas = conflictos.revisar(usuario, incluir_redundantes=opciones['todos'])
        if opciones['json']:
            self.stdout.write(json.dumps(filas, ensure_ascii=False, indent=2))
            return
        if not filas:
            self.stdout.write(self.style.SUCCESS('No hay conflictos activos.'))
            return
        for fila in filas:
            self.stdout.write(f'[{fila["tipo"]} #{fila["id"]}] «{fila["frase"]}» → {fila["tool"] or "—"}')
            self.stdout.write(f'  {fila["estado"]}: {fila["motivo"]}')
        self.stdout.write(self.style.WARNING(f'{len(filas)} conflicto(s). Nada se cambió.'))
