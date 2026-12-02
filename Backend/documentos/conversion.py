"""Conversión de documentos Word a PDF con Gotenberg y caché en disco."""
import hashlib
import io
import os
import tempfile
import zipfile
from pathlib import Path

import httpx
from django.conf import settings
from rest_framework.exceptions import APIException

from comun.almacenamiento import leer_archivo

TIPO_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
TIEMPO_MAXIMO = 30


class ConversionNoDisponible(APIException):
    status_code = 503
    default_detail = 'No se pudo generar el PDF. Inténtalo de nuevo.'


class WordDanado(APIException):
    status_code = 400
    default_detail = 'El documento está dañado o no es un Word válido.'


class SinWord(APIException):
    status_code = 400
    default_detail = 'Este documento no tiene Word: su PDF se genera en el navegador.'


def _es_docx(datos):
    """Comprueba que sea un .docx de verdad antes de mandarlo al convertidor.

    Revisa el manifiesto, el tipo de contenido y la cabecera del cuerpo; un zip con partes falsas
    hace que LibreOffice responda 500 y no es un Word dañado que deba reintentarse. No se parsea el
    XML del usuario: se leen solo los primeros 4 KB, así un documento grande legítimo no se rechaza
    y no se descomprime el archivo completo.
    """
    try:
        with zipfile.ZipFile(io.BytesIO(datos)) as z:
            nombres = set(z.namelist())
            if 'word/document.xml' not in nombres or '[Content_Types].xml' not in nombres:
                return False
            with z.open('[Content_Types].xml') as manifiesto:
                tipos = manifiesto.read(1024 * 1024 + 1)
            with z.open('word/document.xml') as cuerpo:
                inicio = cuerpo.read(4096)
    except (zipfile.BadZipFile, KeyError, OSError):
        return False
    if len(tipos) > 1024 * 1024:
        return False
    if b'wordprocessingml.document.main+xml' not in tipos:
        return False
    return b'wordprocessingml/2006/main' in inicio and (b'<w:document' in inicio or b'<document' in inicio)


def docx_a_pdf(datos):
    """Convierte el contenido de un .docx a PDF con el LibreOffice de Gotenberg."""
    if not _es_docx(datos):
        raise WordDanado()
    url = settings.CONVERTIDOR_URL.rstrip('/') + '/forms/libreoffice/convert'
    try:
        with httpx.Client(timeout=TIEMPO_MAXIMO) as cliente:
            respuesta = cliente.post(url, files={'files': ('documento.docx', datos, TIPO_DOCX)})
    except httpx.HTTPError:
        raise ConversionNoDisponible()
    if respuesta.status_code in (400, 415, 422):
        raise WordDanado()
    if respuesta.status_code != 200 or not respuesta.content.startswith(b'%PDF-'):
        raise ConversionNoDisponible()
    return respuesta.content


def _prefijo(documento):
    return f'{documento._meta.model_name}-{documento.pk}-'


def pdf_de(documento):
    """PDF del Word del documento: sale de la caché si el Word no cambió."""
    if not documento.archivo:
        raise SinWord()
    huella = hashlib.sha256(documento.archivo.encode()).hexdigest()[:16]
    carpeta = Path(settings.PDF_ROOT)
    destino = carpeta / f'{_prefijo(documento)}{huella}.pdf'
    if destino.is_file():
        return destino.read_bytes()

    pdf = docx_a_pdf(leer_archivo(documento.archivo, ('documentos',)))
    carpeta.mkdir(parents=True, exist_ok=True)
    temporal = None
    try:
        with tempfile.NamedTemporaryFile(dir=carpeta, prefix='.tmo-', suffix='.pdf', delete=False) as archivo:
            temporal = archivo.name
            archivo.write(pdf)
        os.replace(temporal, destino)
        temporal = None
    finally:
        if temporal:
            Path(temporal).unlink(missing_ok=True)
    # El Word cambió: el PDF viejo de este documento ya no sirve.
    for viejo in carpeta.glob(f'{_prefijo(documento)}*.pdf'):
        if viejo != destino:
            viejo.unlink(missing_ok=True)
    return pdf


def borrar_pdf(documento):
    """Borra el PDF en caché de un documento que se elimina."""
    carpeta = Path(settings.PDF_ROOT)
    if carpeta.is_dir():
        for ruta in carpeta.glob(f'{_prefijo(documento)}*.pdf'):
            ruta.unlink(missing_ok=True)
