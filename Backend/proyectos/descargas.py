"""Descarga de archivos del proyecto desde el almacenamiento local o Cloudinary."""
import io

from django.http import FileResponse
from rest_framework.exceptions import ValidationError

from comun.almacenamiento import leer_archivo


def descargar_archivo(archivo):
    """Devuelve el archivo como descarga; los enlaces externos no se descargan."""
    if archivo.tipo != 'archivo':
        raise ValidationError('Este adjunto es un enlace externo. Usa Abrir enlace.')
    nombre = archivo.nombre.replace('\\', '/').split('/')[-1].replace('\r', '').replace('\n', '') or 'archivo'
    contenido = io.BytesIO(leer_archivo(archivo.url, carpetas=('proyectos',)))
    respuesta = FileResponse(contenido, as_attachment=True, filename=nombre, content_type='application/octet-stream')
    respuesta['X-Content-Type-Options'] = 'nosniff'
    respuesta['Cache-Control'] = 'private, no-store'
    return respuesta
