import urllib.request
import uuid
import zipfile
from pathlib import Path

from django.conf import settings
from django.core.files.storage import FileSystemStorage
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

TAMANO_MAXIMO = 10 * 1024 * 1024
CARPETAS = ['evidencias', 'entregables', 'perfiles', 'proyectos', 'documentos']


def validar_docx(archivo):
    extension = Path(archivo.name or '').suffix.lower()
    if extension == '.pdf':
        raise ValidationError({'archivo': 'Los PDF no son documentos editables. Sube un archivo Word (.docx).'})
    if extension == '.doc':
        raise ValidationError({'archivo': 'Los .doc antiguos no se pueden editar: guárdalo como .docx desde Word.'})
    if extension != '.docx':
        raise ValidationError({'archivo': 'Solo se aceptan documentos Word (.docx).'})
    inicio = archivo.read(5)
    archivo.seek(0)
    if inicio == b'%PDF-':
        raise ValidationError({'archivo': 'El archivo es un PDF aunque tenga extensión .docx. Sube el documento Word.'})
    try:
        with zipfile.ZipFile(archivo) as z:
            if 'word/document.xml' not in z.namelist():
                raise zipfile.BadZipFile
    except zipfile.BadZipFile:
        raise ValidationError({'archivo': 'El archivo no es un documento Word (.docx) válido.'})
    finally:
        archivo.seek(0)


def leer(url):
    prefijo = settings.BACKEND_URL + settings.MEDIA_URL
    if url.startswith(prefijo):
        carpeta = Path(settings.MEDIA_ROOT).resolve()
        ruta = (carpeta / url.removeprefix(prefijo)).resolve()
        if not ruta.is_relative_to(carpeta) or not ruta.is_file():
            raise FileNotFoundError(url)
        return ruta.read_bytes()
    with urllib.request.urlopen(url, timeout=20) as respuesta:
        return respuesta.read()


def subir(archivo, carpeta):
    if settings.CLOUDINARY_URL:
        import cloudinary.uploader
        resultado = cloudinary.uploader.upload(archivo, folder=f'gestion-equipos/{carpeta}', resource_type='auto')
        return resultado['secure_url']
    nombre = f'{carpeta}/{uuid.uuid4().hex}{Path(archivo.name).suffix.lower()}'
    guardado = FileSystemStorage().save(nombre, archivo)
    return settings.BACKEND_URL + settings.MEDIA_URL + guardado


class SubirArchivoView(APIView):
    """Sube un archivo a Cloudinary o a media/ y devuelve su URL."""
    parser_classes = [MultiPartParser]

    @extend_schema(
        request={'multipart/form-data': inline_serializer('SubirArchivo', {
            'archivo': serializers.FileField(),
            'carpeta': serializers.ChoiceField(CARPETAS, required=False, help_text='documentos: solo .docx'),
        })},
        responses=inline_serializer('ArchivoSubido', {'url': serializers.URLField(), 'nombre': serializers.CharField()}),
    )
    def post(self, request):
        archivo = request.FILES.get('archivo')
        if not archivo:
            raise ValidationError({'archivo': 'Adjunta un archivo.'})
        if archivo.size > TAMANO_MAXIMO:
            raise ValidationError({'archivo': 'El archivo no puede pesar más de 10 MB.'})
        carpeta = request.data.get('carpeta') or 'evidencias'
        if carpeta not in CARPETAS:
            raise ValidationError({'carpeta': 'Carpeta no válida.'})
        if carpeta == 'documentos':
            validar_docx(archivo)
        return Response({'url': subir(archivo, carpeta), 'nombre': archivo.name}, status=201)
