"""Descarga de archivos del proyecto desde el almacenamiento local o Cloudinary."""
import io
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import unquote, urlsplit
from urllib.request import HTTPRedirectHandler, build_opener

from django.conf import settings
from django.http import FileResponse
from rest_framework.exceptions import APIException, NotFound, ValidationError

from comun.archivos import TAMANO_MAXIMO


class AlmacenamientoNoDisponible(APIException):
    status_code = 503
    default_detail = 'No fue posible descargar el archivo. Inténtalo de nuevo.'


class SinRedirecciones(HTTPRedirectHandler):
    """No sigue redirecciones al descargar de Cloudinary."""
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def descargar_archivo(archivo):
    """Devuelve el archivo como descarga; los enlaces externos no se descargan."""
    if archivo.tipo != 'archivo':
        raise ValidationError('Este adjunto es un enlace externo. Usa Abrir enlace.')
    nombre = archivo.nombre.replace('\\', '/').split('/')[-1].replace('\r', '').replace('\n', '') or 'archivo'
    prefijo = settings.BACKEND_URL.rstrip('/') + settings.MEDIA_URL
    if archivo.url.startswith(prefijo):
        raiz = Path(settings.MEDIA_ROOT).resolve()
        relativa = unquote(urlsplit(archivo.url[len(prefijo):]).path)
        ruta = (raiz / relativa).resolve()
        if not ruta.is_relative_to(raiz) or not ruta.is_file():
            raise NotFound('El archivo ya no está disponible en el almacenamiento.')
        contenido = ruta.open('rb')
    else:
        url = urlsplit(archivo.url)
        nube = urlsplit(settings.CLOUDINARY_URL).hostname if settings.CLOUDINARY_URL else None
        partes = url.path.strip('/').split('/')
        permitido = (nube and url.scheme == 'https' and url.hostname == 'res.cloudinary.com'
                     and not url.username and url.port in (None, 443) and len(partes) > 4
                     and partes[0] == nube and partes[1] in ('image', 'raw', 'video') and partes[2] == 'upload'
                     and '/gestion-equipos/proyectos/' in url.path)
        if not permitido:
            raise ValidationError('La descarga solo está disponible para archivos subidos al almacenamiento del sistema.')
        try:
            with build_opener(SinRedirecciones()).open(archivo.url, timeout=15) as respuesta:
                datos = respuesta.read(TAMANO_MAXIMO + 1)
            if len(datos) > TAMANO_MAXIMO:
                raise ValidationError('El archivo supera el tamaño máximo de descarga.')
            contenido = io.BytesIO(datos)
        except HTTPError as error:
            if error.code == 404:
                raise NotFound('El archivo ya no está disponible en el almacenamiento.')
            raise AlmacenamientoNoDisponible()
        except (URLError, TimeoutError, OSError):
            raise AlmacenamientoNoDisponible()
    respuesta = FileResponse(contenido, as_attachment=True, filename=nombre, content_type='application/octet-stream')
    respuesta['X-Content-Type-Options'] = 'nosniff'
    respuesta['Cache-Control'] = 'private, no-store'
    return respuesta
