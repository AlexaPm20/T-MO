"""Exporta a JSON el inventario completo del agente (tools, atajos, dinámicas, guías y aprendizajes)."""
import json
from pathlib import Path

from django.core.management.base import BaseCommand

from agente import catalogo


class Command(BaseCommand):
    help = ('Exporta a JSON todo lo que sabe Tmo-T AI: tools, atajos, dinámicas, guías de instrucciones, frases '
            'aprendidas y límites. Sin --json imprime el resultado en la salida estándar.')

    def add_arguments(self, parser):
        parser.add_argument(
            '--json', dest='ruta', metavar='RUTA',
            help='Archivo donde escribir el JSON en UTF-8. Si se omite, se imprime en la salida estándar.')

    def handle(self, *args, ruta=None, **opciones):
        texto = json.dumps(catalogo.datos(), ensure_ascii=False, indent=2)
        if not ruta:
            self.stdout.write(texto)
            return
        destino = Path(ruta)
        destino.write_text(texto + '\n', encoding='utf-8')
        self.stdout.write(self.style.SUCCESS(f'Catálogo del agente escrito en {destino} (UTF-8, JSON).'))
