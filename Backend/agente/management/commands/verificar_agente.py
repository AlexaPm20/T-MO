import os

from django.core.management.base import BaseCommand, CommandError

from agente import chat
from agente.puente import IANoDisponible


class Command(BaseCommand):
    help = 'Comprueba la conexión directa con Ollama cuando IA_OLLAMA_URL está configurada.'

    def handle(self, *args, **options):
        if not os.getenv('IA_OLLAMA_URL', '').strip():
            self.stdout.write('Ollama directo sin configurar. El chat web usa el puente ESP32.')
            return
        self.verificar_ollama()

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
