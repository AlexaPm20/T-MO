"""Envío de correos de T'MO: todos salen con el diseño de la web, firmados por Tmo-T AI, en HTML y en texto."""
import logging
from email.utils import formataddr, parseaddr
from html import escape
from urllib.parse import urlencode

from django.conf import settings
from django.core import signing
from django.core.mail import EmailMultiAlternatives

DIAS_VERIFICACION = 3
DIAS_INVITACION = 14
NOMBRE_REMITENTE = "Tmo-T AI de T'MO"
FUENTE = "'Plus Jakarta Sans','Segoe UI',Roboto,Helvetica,Arial,sans-serif"

log = logging.getLogger(__name__)


def correo_configurado():
    """Si hay un servidor SMTP real; con el backend de consola los correos solo se imprimen en el log."""
    return settings.EMAIL_BACKEND.endswith('smtp.EmailBackend') and bool(settings.EMAIL_HOST)


def remitente():
    """«Tmo-T AI de T'MO» con la misma dirección de DEFAULT_FROM_EMAIL (la que acepta el SMTP)."""
    return formataddr((NOMBRE_REMITENTE, parseaddr(settings.DEFAULT_FROM_EMAIL)[1]))


def _texto_html(texto):
    """Escapa lo que escribió el usuario y respeta sus saltos de línea."""
    return escape(str(texto)).replace('\n', '<br>')


def armar_html(asunto, parrafos, nombre=None, datos=None, boton=None, nota=None, motivo='', urgente=False):
    saludo = f'Hola, {escape(nombre)}:' if nombre else 'Hola:'
    cuerpo = ''.join(
        f'<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#2E2A4A">{_texto_html(p)}</p>' for p in parrafos)
    etiqueta_urgente = (
        '<p style="margin:0 0 14px"><span style="display:inline-block;background:#B3362B;color:#FFFFFF;font-size:12px;'
        'font-weight:700;padding:3px 10px;border-radius:99px">Urgente</span></p>') if urgente else ''
    bloque_datos = ''
    if datos:
        filas = ''.join(
            f'<tr><td style="padding:6px 0;font-size:13px;font-weight:600;color:#5F5B78;vertical-align:top;width:34%">'
            f'{escape(etiqueta)}</td><td style="padding:6px 0;font-size:14px;color:#191338">{_texto_html(valor)}</td></tr>'
            for etiqueta, valor in datos)
        bloque_datos = (
            '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
            'style="background:#E4E9F6;border-radius:12px;margin:4px 0 18px">'
            f'<tr><td style="padding:16px 20px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">'
            f'{filas}</table></td></tr></table>')
    bloque_boton = ''
    if boton:
        texto, url = boton
        bloque_boton = (
            '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 12px"><tr>'
            f'<td style="background:#244CA5;border-radius:99px"><a href="{escape(url)}" '
            f'style="display:inline-block;padding:13px 28px;font-family:{FUENTE};font-size:15px;font-weight:700;'
            f'color:#FFFFFF;text-decoration:none">{escape(texto)}</a></td></tr></table>'
            '<p style="margin:0 0 4px;font-size:12px;color:#5F5B78">Si el botón no funciona, copia este enlace:</p>'
            f'<p style="margin:0 0 14px;font-size:12px;word-break:break-all"><a href="{escape(url)}" '
            f'style="color:#244CA5">{escape(url)}</a></p>')
    bloque_nota = f'<p style="margin:0 0 6px;font-size:13px;color:#5F5B78">{_texto_html(nota)}</p>' if nota else ''
    return f'''<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>{escape(asunto)}</title></head>
<body style="margin:0;padding:0;background:#F0F1F7">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F0F1F7;font-family:{FUENTE}">
<tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
<tr><td style="background:#244CA5;border-radius:16px 16px 0 0;padding:24px 32px">
<div style="font-size:26px;font-weight:800;letter-spacing:4px;color:#FFFFFF">T'MO</div>
<div style="font-size:12px;color:#C9D3F2;margin-top:2px">Teammates Multi Organizational</div>
</td></tr>
<tr><td style="background:#FFFFFF;border-radius:0 0 16px 16px;padding:32px;border-bottom:1px solid #D9DBE8">
<p style="margin:0 0 16px;font-size:18px;font-weight:700;color:#191338">{saludo}</p>
{etiqueta_urgente}{cuerpo}{bloque_datos}{bloque_boton}{bloque_nota}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:24px;border-top:1px solid #D9DBE8">
<tr><td style="padding-top:18px;width:52px;vertical-align:middle">
<div style="width:40px;height:40px;border-radius:50%;background:#5A2D7C;color:#FFFFFF;font-size:16px;line-height:40px;text-align:center">&bull;&#8255;&bull;</div>
</td><td style="padding-top:18px;vertical-align:middle">
<div style="font-size:14px;font-weight:700;color:#191338">Tmo-T AI</div>
<div style="font-size:12px;color:#5F5B78">Tu asistente de T'MO</div>
</td></tr></table>
</td></tr>
<tr><td align="center" style="padding:16px;font-size:12px;line-height:1.5;color:#5F5B78">
{escape(motivo)}<br>T'MO · Gestión de equipos para proyectos
</td></tr>
</table></td></tr></table></body></html>'''


def armar_texto(parrafos, nombre=None, datos=None, boton=None, nota=None, motivo='', urgente=False):
    lineas = [f'Hola, {nombre}:' if nombre else 'Hola:', '']
    if urgente:
        lineas += ['[URGENTE]', '']
    for p in parrafos:
        lineas += [str(p), '']
    if datos:
        lineas += [f'{etiqueta}: {valor}' for etiqueta, valor in datos] + ['']
    if boton:
        lineas += [f'{boton[0]}: {boton[1]}', '']
    if nota:
        lineas += [str(nota), '']
    lineas += ["— Tmo-T AI, tu asistente de T'MO", '', motivo]
    return '\n'.join(lineas).strip() + '\n'


def enviar(destinatario, asunto, parrafos, *, nombre=None, datos=None, boton=None, nota=None, motivo='', urgente=False):
    """Envía el correo con el diseño de T'MO. «parrafos» es un texto o una lista de textos; «datos», pares
    (etiqueta, valor); «boton», (texto, url). Regresa False si no hay SMTP configurado o si el envío falló."""
    if isinstance(parrafos, str):
        parrafos = [parrafos]
    extra = dict(nombre=nombre, datos=datos, boton=boton, nota=nota, motivo=motivo, urgente=urgente)
    try:
        mensaje = EmailMultiAlternatives(f"{asunto} · T'MO", armar_texto(parrafos, **extra), remitente(), [destinatario])
        mensaje.attach_alternative(armar_html(asunto, parrafos, **extra), 'text/html')
        mensaje.send()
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
