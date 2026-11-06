from urllib.parse import urlencode

from django.conf import settings
from django.core import signing
from django.core.mail import send_mail

DIAS_VERIFICACION = 3
DIAS_INVITACION = 14


def enviar(destinatario, asunto, texto):
    send_mail(f'{asunto} · Gestión de equipos', texto, None, [destinatario])


def enlace(ruta, **parametros):
    return f'{settings.FRONTEND_URL}{ruta}' + (f'?{urlencode(parametros)}' if parametros else '')


def firmar(datos, sal):
    return signing.dumps(datos, salt=sal)


def leer_token(token, sal, dias):
    """Datos del token firmado, o None si no es válido o ya expiró."""
    try:
        return signing.loads(token or '', salt=sal, max_age=dias * 86400)
    except signing.BadSignature:
        return None
