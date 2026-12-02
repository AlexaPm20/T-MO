"""Flujo OAuth de una sola vez con la cuenta de Google del calendario (tmo.avisos@gmail.com).

Abre el navegador para consentir, recibe la autorización en un servidor local
(http://localhost:8765/) y guarda el refresh token en Backend/.env como
GOOGLE_REFRESH_TOKEN. Requiere GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en el .env.
"""

import secrets
import time
import urllib.parse
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

BASE_DIR = Path(settings.BASE_DIR)
REDIRECCION = 'http://localhost:8765/'
ALCANCE = 'https://www.googleapis.com/auth/calendar.events'


class Command(BaseCommand):
    help = 'Autoriza la cuenta de Google del calendario de reuniones y guarda el refresh token en Backend/.env.'

    def handle(self, *args, **options):
        if not settings.GOOGLE_CLIENT_ID or not settings.GOOGLE_CLIENT_SECRET:
            raise CommandError('Falta GOOGLE_CLIENT_ID o GOOGLE_CLIENT_SECRET en Backend/.env.')

        estado, recibido = secrets.token_urlsafe(16), {}
        url = 'https://accounts.google.com/o/oauth2/v2/auth?' + urllib.parse.urlencode({
            'client_id': settings.GOOGLE_CLIENT_ID, 'redirect_uri': REDIRECCION, 'response_type': 'code',
            'scope': ALCANCE, 'access_type': 'offline', 'prompt': 'consent', 'state': estado})

        class Receptor(BaseHTTPRequestHandler):
            def do_GET(self):
                query = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                recibido.update(query)
                self.send_response(200)
                self.send_header('Content-Type', 'text/html; charset=utf-8')
                self.end_headers()
                self.wfile.write('<meta charset="utf-8"><p>✅ Autorizado. Puedes cerrar esta ventana y volver a la terminal.</p>'
                                 .encode())
                self.wfile.write(('<p style="color:tomato">Error: %s</p>' % query.get('error', [''])[0]).encode()
                                 if 'error' in query else b'')

            def log_message(self, *args):
                pass

        servidor = HTTPServer(('localhost', 8765), Receptor)
        servidor.timeout = 10
        self.stdout.write(self.style.MIGRATE_HEADING('Abriendo el navegador para autorizar…'))
        self.stdout.write(f'Si no se abre, entra a esta dirección manualmente:\n\n{url}\n')
        webbrowser.open(url)
        limite = time.time() + 300
        while not recibido and time.time() < limite:
            servidor.handle_request()
        servidor.server_close()

        if recibido.get('state', [''])[0] != estado:
            raise CommandError('La respuesta de Google no coincide con el estado enviado (state).')
        if 'error' in recibido:
            raise CommandError(f'Google devolvió un error: {recibido["error"][0]}')
        if 'code' not in recibido:
            raise CommandError('No llegó el código de autorización (¿pasaron los 5 minutos?).')

        cambio = urllib.request.Request('https://oauth2.googleapis.com/token', method='POST',
            data=urllib.parse.urlencode({'client_id': settings.GOOGLE_CLIENT_ID,
                'client_secret': settings.GOOGLE_CLIENT_SECRET, 'code': recibido['code'][0],
                'grant_type': 'authorization_code', 'redirect_uri': REDIRECCION}).encode(),
            headers={'Content-Type': 'application/x-www-form-urlencoded'})
        with urllib.request.urlopen(cambio, timeout=30) as respuesta:
            tokens = __import__('json').loads(respuesta.read())
        if 'refresh_token' not in tokens:
            raise CommandError('Google no devolvió refresh_token; corre de nuevo con prompt=consent.')

        self._guardar_env(tokens['refresh_token'])
        self.stdout.write(self.style.SUCCESS('✅ Refresh token guardado en Backend/.env (GOOGLE_REFRESH_TOKEN).'))
        self.stdout.write('Ya puedes agendar reuniones virtuales: se creará el evento en Google Calendar con Meet.')

    def _guardar_env(self, token):
        """Actualiza (o agrega) solo la línea GOOGLE_REFRESH_TOKEN del .env, sin tocar las demás."""
        archivo = BASE_DIR / '.env'
        lineas = archivo.read_text().splitlines() if archivo.exists() else []
        lineas = [linea for linea in lineas if not linea.startswith('GOOGLE_REFRESH_TOKEN=')]
        lineas.append(f'GOOGLE_REFRESH_TOKEN={token}')
        archivo.write_text('\n'.join(lineas) + '\n')
