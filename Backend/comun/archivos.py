import hashlib
import io
import urllib.request
import uuid
import zipfile
from pathlib import Path
from urllib.parse import urlparse

from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.http import HttpResponse
from drf_spectacular.utils import extend_schema, inline_serializer
from PIL import Image, ImageOps
import pypdfium2 as pdfium
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import AllowAny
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
    # Fuera de media/ solo se leen archivos de Cloudinary por https (nunca file:// ni otros servidores)
    destino = urlparse(url)
    if destino.scheme != 'https' or destino.hostname != 'res.cloudinary.com':
        raise ValueError('URL de archivo no permitida.')
    with urllib.request.urlopen(url, timeout=20) as respuesta:  # noqa: S310 (https de Cloudinary, revisado arriba)
        return respuesta.read()


def subir(archivo, carpeta):
    if settings.CLOUDINARY_URL:
        import cloudinary.uploader
        resultado = cloudinary.uploader.upload(archivo, folder=f'gestion-equipos/{carpeta}', resource_type='auto')
        return resultado['secure_url']
    nombre = f'{carpeta}/{uuid.uuid4().hex}{Path(archivo.name).suffix.lower()}'
    guardado = FileSystemStorage().save(nombre, archivo)
    return settings.BACKEND_URL + settings.MEDIA_URL + guardado


class MiniaturaArchivoView(APIView):
    """Miniatura de una imagen o de la primera página de un PDF público de media/ o Cloudinary.

    Se genera una sola vez, se guarda en media/miniaturas y se reutiliza. No acepta URLs arbitrarias.
    """
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        url = (request.query_params.get('url') or '').strip()
        if not url:
            raise ValidationError({'url': 'Indica la URL del archivo.'})
        try:
            datos = self._leer_bytes(url)
            if len(datos) > TAMANO_MAXIMO:
                raise ValueError('Archivo demasiado grande.')
            es_pdf = urlparse(url).path.lower().endswith('.pdf')
            if es_pdf:
                # Solo la primera página: el PDF completo se abre al pulsar Ver.
                pdf = pdfium.PdfDocument(io.BytesIO(datos))
                pagina = pdf[0]
                ancho, alto = pagina.get_size()
                escala = min(2.0, 720 / max(ancho, alto))
                miniatura = pagina.render(scale=escala).to_pil()
            else:
                miniatura = Image.open(io.BytesIO(datos))
                miniatura = ImageOps.exif_transpose(miniatura)
            miniatura.thumbnail((640, 900), Image.Resampling.LANCZOS)
            if miniatura.mode not in ('RGB', 'RGBA'):
                miniatura = miniatura.convert('RGB')
            carpeta = Path(settings.MEDIA_ROOT) / 'miniaturas'
            carpeta.mkdir(parents=True, exist_ok=True)
            salida = carpeta / f'{hashlib.sha256(url.encode()).hexdigest()[:24]}.webp'
            if not salida.exists():
                miniatura.save(salida, 'WEBP', quality=82, method=4)
            respuesta = HttpResponse(salida.read_bytes(), content_type='image/webp')
            respuesta['Cache-Control'] = 'public, max-age=31536000, immutable'
            return respuesta
        except Exception:
            raise ValidationError({'url': 'El archivo no se pudo preparar.'})

    @staticmethod
    def _leer_bytes(url):
        parsed = urlparse(url)
        backend = urlparse(settings.BACKEND_URL)
        if parsed.netloc in ('', backend.netloc) and parsed.path.startswith(settings.MEDIA_URL):
            carpeta = Path(settings.MEDIA_ROOT).resolve()
            ruta = (carpeta / parsed.path.removeprefix(settings.MEDIA_URL)).resolve()
            if not ruta.is_relative_to(carpeta) or not ruta.is_file():
                raise FileNotFoundError(url)
            return ruta.read_bytes()
        if parsed.scheme == 'https' and parsed.hostname == 'res.cloudinary.com':
            with urllib.request.urlopen(url, timeout=20) as respuesta:  # noqa: S310 (https de Cloudinary)
                return respuesta.read()
        raise ValueError('URL de archivo no permitida.')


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
