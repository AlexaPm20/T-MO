"""Genera a mano las variantes pendientes de las frases aprendidas por Tmo-T AI (usa la IA por el ESP puente)."""
from django.core.management.base import BaseCommand

from agente import aprendizaje


class Command(BaseCommand):
    help = 'Pide a la IA otras formas de decir las frases aprendidas que aún no tienen variantes.'

    def add_arguments(self, parser):
        parser.add_argument('--limite', type=int, default=aprendizaje.PENDIENTES_POR_VEZ,
                            help='Máximo de frases a procesar (por defecto %(default)s).')

    def handle(self, *args, limite, **opciones):
        if not aprendizaje.pendientes(1):
            self.stdout.write('No hay frases pendientes de variantes.')
            return
        if not aprendizaje.puente_libre():
            self.stdout.write(self.style.WARNING('El puente de la IA no está libre (inactivo, en pausa u ocupado). '
                                                 'Inténtalo más tarde.'))
            return
        for aprendida, guardadas in aprendizaje.procesar_pendientes(max(limite, 1)):
            if guardadas is None:
                self.stdout.write(self.style.WARNING(f'«{aprendida.frase}»: la IA no respondió; queda pendiente.'))
            else:
                self.stdout.write(self.style.SUCCESS(f'«{aprendida.frase}»: {guardadas} variantes nuevas.'))
