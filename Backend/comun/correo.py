import logging
from urllib.parse import urlencode

from django.conf import settings
from django.core import signing
from django.core.mail import send_mail

DIAS_VERIFICACION = 3
DIAS_INVITACION = 14


log = logging.getLogger(__name__)


def correo_configurado():
    """Si hay un servidor SMTP real; con el backend de consola los correos solo se imprimen en el log."""
    return settings.EMAIL_BACKEND.endswith('smtp.EmailBackend') and bool(settings.EMAIL_HOST)


def enviar(destinatario, asunto, texto):
    """Envía el correo. Regresa False si no hay SMTP configurado o si el envío falló (queda en el log)."""
    try:
        send_mail(f'{asunto} · Gestión de equipos', texto, None, [destinatario])
    except Exception:
        log.exception('No se pudo enviar el correo «%s»', asunto)
        return False
    return correo_configurado()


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
