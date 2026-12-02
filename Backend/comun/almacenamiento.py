"""Lectura segura de archivos del almacenamiento local o de Cloudinary."""
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import unquote, urlsplit
from urllib.request import HTTPRedirectHandler, build_opener

from django.conf import settings
from rest_framework.exceptions import APIException, NotFound, ValidationError

from comun.archivos import TAMANO_MAXIMO

MENSAJE_AUSENTE = 'El archivo ya no está disponible en el almacenamiento.'
MENSAJE_AJENO = 'La descarga solo está disponible para archivos subidos al almacenamiento del sistema.'


class AlmacenamientoNoDisponible(APIException):
    status_code = 503
    default_detail = 'No fue posible descargar el archivo. Inténtalo de nuevo.'


class SinRedirecciones(HTTPRedirectHandler):
    """No sigue redirecciones al descargar de Cloudinary."""
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def leer_archivo(url, carpetas):
    """Devuelve los bytes de un archivo de media/ o de Cloudinary.

    Solo se leen las carpetas indicadas (por ejemplo, ('documentos',)): una URL de otro sitio,
    un archivo que salió de su carpeta o uno de más de 10 MB se rechazan. Si el archivo ya no
    existe responde 404 y si el almacenamiento no responde, 503.
    """
    prefijo = settings.BACKEND_URL.rstrip('/') + settings.MEDIA_URL
    if url.startswith(prefijo):
        raiz = Path(settings.MEDIA_ROOT).resolve()
        ruta = (raiz / unquote(urlsplit(url[len(prefijo):]).path).lstrip('/')).resolve()
        try:
            if not ruta.is_file() or ruta.relative_to(raiz).parts[0] not in carpetas:
                raise NotFound(MENSAJE_AUSENTE)
        except ValueError:
            raise NotFound(MENSAJE_AUSENTE)
        if ruta.stat().st_size > TAMANO_MAXIMO:
            raise ValidationError('El archivo supera el tamaño máximo de descarga.')
        try:
            return ruta.read_bytes()
        except OSError:
            raise AlmacenamientoNoDisponible()

    direccion = urlsplit(url)
    nube = urlsplit(settings.CLOUDINARY_URL).hostname if settings.CLOUDINARY_URL else None
    partes = direccion.path.strip('/').split('/')
    permitido = (nube and direccion.scheme == 'https' and direccion.hostname == 'res.cloudinary.com'
                 and not direccion.username and direccion.port in (None, 443) and len(partes) > 4
                 and partes[0] == nube and partes[1] in ('image', 'raw', 'video') and partes[2] == 'upload'
                 and any(f'/gestion-equipos/{carpeta}/' in direccion.path for carpeta in carpetas))
    if not permitido:
        raise ValidationError(MENSAJE_AJENO)
    try:
        with build_opener(SinRedirecciones()).open(url, timeout=15) as respuesta:
            datos = respuesta.read(TAMANO_MAXIMO + 1)
        if len(datos) > TAMANO_MAXIMO:
            raise ValidationError('El archivo supera el tamaño máximo de descarga.')
        return datos
    except HTTPError as error:
        if error.code == 404:
            raise NotFound(MENSAJE_AUSENTE)
        raise AlmacenamientoNoDisponible()
    except (URLError, TimeoutError, OSError):
        raise AlmacenamientoNoDisponible()
