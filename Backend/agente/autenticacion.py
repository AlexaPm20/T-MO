from drf_spectacular.extensions import OpenApiAuthenticationExtension
from rest_framework.authentication import BaseAuthentication, get_authorization_header
from rest_framework.exceptions import AuthenticationFailed

from .models import Agente


class AutenticacionDispositivo(BaseAuthentication):
    """El dispositivo se identifica con «Authorization: Dispositivo <identificador>:<clave>» y actúa como su dueño."""
    palabra = 'Dispositivo'

    def authenticate(self, request):
        partes = get_authorization_header(request).split()
        if not partes or partes[0].decode(errors='ignore').lower() != self.palabra.lower():
            return None
        try:
            identificador, clave = partes[1].decode().split(':', 1) if len(partes) == 2 else ('', '')
        except (UnicodeDecodeError, ValueError):
            identificador = clave = ''
        if not identificador or not clave:
            raise AuthenticationFailed('Usa «Authorization: Dispositivo <identificador>:<clave>».')
        agente = (Agente.objects.select_related('usuario')
                  .filter(identificador_dispositivo=identificador.strip().upper()).first())
        if not agente or not agente.verificar_clave(clave):
            raise AuthenticationFailed('Dispositivo o clave incorrectos.')
        if not agente.usuario.is_active:
            raise AuthenticationFailed('El usuario del dispositivo está inactivo.')
        return agente.usuario, agente

    def authenticate_header(self, request):
        return self.palabra


class EsquemaDispositivo(OpenApiAuthenticationExtension):
    """Documenta en Swagger cómo se autentica el dispositivo."""
    target_class = 'agente.autenticacion.AutenticacionDispositivo'
    name = 'Dispositivo'

    def get_security_definition(self, auto_schema):
        return {'type': 'apiKey', 'in': 'header', 'name': 'Authorization',
                'description': 'Dispositivo <identificador>:<clave> (la clave se genera al vincular el dispositivo).'}
