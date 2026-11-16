import os

from django.core.management.base import BaseCommand, CommandError

from agente import chat, voz
from agente.puente import IANoDisponible


class Command(BaseCommand):
    help = 'Comprueba Ollama y, de forma opcional, descarga y carga el modelo de voz.'

    def add_arguments(self, parser):
        parser.add_argument('--preparar-voz', action='store_true', help='Precarga el modelo configurado de Whisper.')

    def handle(self, *args, **options):
        if not os.getenv('IA_OLLAMA_URL', '').strip():
            self.stdout.write('Ollama directo sin configurar. Se omite la prueba de conexión.')
        else:
            self.verificar_ollama()

        if options['preparar_voz']:
            try:
                voz.modelo_local()
            except Exception as error:
                raise CommandError(f'No se pudo cargar Whisper: {error}') from error
            self.stdout.write(self.style.SUCCESS('Whisper: modelo de voz cargado.'))

    def verificar_ollama(self):
        mensajes = [{'role': 'user', 'content': 'Llama a verificar_tmo para comprobar la integración.'}]
        herramientas = [{'type': 'function', 'function': {
            'name': 'verificar_tmo',
            'description': 'Comprueba la integración con T-MO.',
            'parameters': {'type': 'object', 'properties': {}},
        }}]
        try:
            respuesta, _, _ = chat.ollama_directo(mensajes, herramientas, espera=180)
        except (IANoDisponible, ValueError) as error:
            raise CommandError(
                'No se pudo consultar Ollama. Revisa IA_OLLAMA_URL, IA_MODELO_WEB y el servicio.'
            ) from error
        if not any(llamada.get('function', {}).get('name') == 'verificar_tmo'
                   for llamada in respuesta.get('tool_calls') or []):
            raise CommandError('El modelo de Ollama respondió sin llamar a la herramienta de prueba.')
        self.stdout.write(self.style.SUCCESS('Ollama: conexión y llamadas a herramientas verificadas.'))
