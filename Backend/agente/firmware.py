from io import BytesIO
from zipfile import ZIP_DEFLATED, ZipFile

from django.conf import settings
from django.http import FileResponse
from rest_framework.exceptions import NotFound
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView


class DescargarFirmware(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        raiz = settings.BASE_DIR.parent / 'IoT'
        archivos = {
            'TmoStickS3/TmoStickS3.ino': raiz / 'arduino/TmoStickS3/TmoStickS3.ino',
            'TmoStickS3/Certificado.h': raiz / 'arduino/TmoStickS3/Certificado.h',
            'LEEME.md': raiz / 'M5StickS3.md',
        }
        if not all(p.is_file() for p in archivos.values()):
            raise NotFound('El firmware todavía no está disponible. Contacta al administrador de T-MO.')
        contenido = BytesIO()
        with ZipFile(contenido, 'w', ZIP_DEFLATED) as paquete:
            for nombre, archivo in archivos.items():
                paquete.write(archivo, nombre)
        contenido.seek(0)
        return FileResponse(contenido, as_attachment=True, filename='TmoStickS3-Arduino.zip',
                            content_type='application/zip')
