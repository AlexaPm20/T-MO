"""Pruebas del PDF de documentos Word y del borrador Word del editor."""
import io
import os
import shutil
import tempfile
import zipfile
from unittest import mock
from urllib.parse import unquote

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from rest_framework.exceptions import NotFound

from comun.archivos import TAMANO_MAXIMO
from comun.tests import ApiTestCase, docx
from documentos import conversion
from documentos.models import Minuta, PlantillaDocumento, Reporte, Vista
from usuarios.models import Usuario

PDF_FALSO = b'%PDF-1.7\n% prueba\n'


class PdfDocumentos(ApiTestCase):
    """Pruebas de GET reportes|minutas/<id>/pdf/ y POST documentos/pdf/."""

    def setUp(self):
        self.carpeta = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.carpeta)
        ajustes = override_settings(PDF_ROOT=self.carpeta)
        ajustes.enable()
        self.addCleanup(ajustes.disable)
        self.plantilla_reporte = PlantillaDocumento.objects.create(
            nombre='Word de reporte', tipo='reporte', campos=[],
            archivo='https://almacenamiento.test/plantilla-reporte.docx')
        self.plantilla_minuta = PlantillaDocumento.objects.create(
            nombre='Word de minuta', tipo='minuta', campos=[],
            archivo='https://almacenamiento.test/plantilla-minuta.docx')
        self.reporte = Reporte.objects.create(
            nombre='Informe de café · ñandú', contenido={}, archivo='https://almacenamiento.test/informe.docx',
            creado_por_id=4, equipo_id=1, plantilla_documento=self.plantilla_reporte)
        self.minuta = Minuta.objects.create(
            nombre='Minuta de la reunión', contenido={}, archivo='https://almacenamiento.test/minuta.docx',
            creado_por_id=1, equipo_id=1, plantilla_documento=self.plantilla_minuta)

    def pedir_pdf(self, documento):
        tipo = documento._meta.model_name
        with mock.patch('documentos.conversion.leer_archivo', return_value=docx()) as leer, \
                mock.patch('documentos.conversion.docx_a_pdf', return_value=PDF_FALSO) as convertir:
            respuesta = self.client.get(f'/api/{tipo}s/{documento.pk}/pdf/')
        return respuesta, leer, convertir

    def borrador(self, **datos):
        datos.setdefault('archivo', SimpleUploadedFile('borrador.docx', docx()))
        datos.setdefault('nombre', 'Borrador del editor')
        datos.setdefault('equipo', 1)
        return self.client.post('/api/documentos/pdf/', datos, format='multipart')

    def ajeno(self):
        return Usuario.objects.create_user('ajeno.pdf@prueba.local', 'Clave1234', nombre_pila='Fuera',
                                           pri_ape='Proyecto')

    def test_pdf_con_word_descarga_con_el_nombre_del_documento(self):
        self.entrar(2)
        respuesta, _, convertir = self.pedir_pdf(self.reporte)
        self.assertEqual(respuesta.status_code, 200)
        self.assertEqual(respuesta['Content-Type'], 'application/pdf')
        self.assertEqual(b''.join(respuesta.streaming_content), PDF_FALSO)
        cabecera = unquote(respuesta['Content-Disposition'])
        self.assertIn("filename*=utf-8''", respuesta['Content-Disposition'])
        self.assertIn('Informe de café · ñandú.pdf', cabecera)
        self.assertEqual(convertir.call_count, 1)

    def test_pdf_de_una_minuta_tambien(self):
        self.entrar(1)
        respuesta, _, _ = self.pedir_pdf(self.minuta)
        self.assertEqual(respuesta.status_code, 200)
        self.assertIn('Minuta de la reunión.pdf', unquote(respuesta['Content-Disposition']))

    def test_pdf_no_registra_vista(self):
        self.entrar(3)
        vistas = Vista.objects.count()
        self.assertEqual(self.pedir_pdf(self.reporte)[0].status_code, 200)
        self.assertEqual(Vista.objects.count(), vistas)

    def test_visibilidad_lider_miembro_y_ajeno(self):
        self.entrar(1)
        self.assertEqual(self.pedir_pdf(self.reporte)[0].status_code, 200)
        self.entrar(2)
        self.assertEqual(self.pedir_pdf(self.reporte)[0].status_code, 200)
        self.client.force_authenticate(self.ajeno())
        self.assertEqual(self.pedir_pdf(self.reporte)[0].status_code, 404)
        self.assertEqual(self.pedir_pdf(self.minuta)[0].status_code, 404)

    def test_sin_word_responde_400(self):
        sin_word = Reporte.objects.create(nombre='Sin Word', contenido={}, creado_por_id=1, equipo_id=1,
                                          plantilla_documento_id=3)
        sin_word_minuta = Minuta.objects.create(nombre='Sin Word', contenido={}, creado_por_id=1, equipo_id=1,
                                                plantilla_documento_id=1)
        self.entrar(1)
        for documento in (sin_word, sin_word_minuta):
            tipo = documento._meta.model_name
            respuesta = self.client.get(f'/api/{tipo}s/{documento.pk}/pdf/')
            self.assertEqual(respuesta.status_code, 400)
            self.assertEqual(respuesta.json()['detail'],
                             'Este documento no tiene Word: su PDF se genera en el navegador.')

    def test_word_que_ya_no_esta_en_el_almacenamiento_responde_404(self):
        self.entrar(1)
        with mock.patch('documentos.conversion.leer_archivo',
                        side_effect=NotFound('El archivo ya no está disponible en el almacenamiento.')):
            respuesta = self.client.get(f'/api/reportes/{self.reporte.pk}/pdf/')
        self.assertEqual(respuesta.status_code, 404)
        self.assertEqual(respuesta.json()['detail'], 'El archivo ya no está disponible en el almacenamiento.')

    def test_la_cache_evita_convertir_dos_veces(self):
        self.entrar(1)
        self.assertEqual(self.pedir_pdf(self.reporte)[0].status_code, 200)
        respuesta, _, convertir = self.pedir_pdf(self.reporte)
        self.assertEqual(respuesta.status_code, 200)
        self.assertEqual(convertir.call_count, 0)
        self.assertEqual(len(os.listdir(self.carpeta)), 1)
        self.assertTrue(os.listdir(self.carpeta)[0].startswith(f'reporte-{self.reporte.pk}-'))

    def test_otro_word_regenera_y_borra_el_pdf_viejo(self):
        self.entrar(1)
        self.pedir_pdf(self.reporte)
        self.reporte.archivo = 'https://almacenamiento.test/informe-v2.docx'
        self.reporte.save(update_fields=['archivo'])
        respuesta, _, convertir = self.pedir_pdf(self.reporte)
        self.assertEqual(respuesta.status_code, 200)
        self.assertEqual(convertir.call_count, 1)
        archivos = os.listdir(self.carpeta)
        self.assertEqual(len(archivos), 1)
        self.assertTrue(archivos[0].startswith(f'reporte-{self.reporte.pk}-'))

    def test_al_borrar_el_documento_se_borra_su_pdf(self):
        self.entrar(1)
        self.pedir_pdf(self.reporte)
        self.assertEqual(len(os.listdir(self.carpeta)), 1)
        self.assertEqual(self.client.delete(f'/api/reportes/{self.reporte.pk}/').status_code, 204)
        self.assertEqual(os.listdir(self.carpeta), [])

    def test_convertidor_caido_responde_503(self):
        self.entrar(1)
        with mock.patch('documentos.conversion.leer_archivo', return_value=docx()), \
                mock.patch('documentos.conversion.docx_a_pdf', side_effect=conversion.ConversionNoDisponible):
            respuesta = self.client.get(f'/api/reportes/{self.reporte.pk}/pdf/')
        self.assertEqual(respuesta.status_code, 503)
        self.assertEqual(respuesta.json()['detail'], 'No se pudo generar el PDF. Inténtalo de nuevo.')
        self.assertEqual(os.listdir(self.carpeta), [])

    def test_word_danado_responde_400(self):
        self.entrar(1)
        with mock.patch('documentos.conversion.leer_archivo', return_value=b'esto no es un docx'):
            respuesta = self.client.get(f'/api/reportes/{self.reporte.pk}/pdf/')
        self.assertEqual(respuesta.status_code, 400)
        self.assertEqual(respuesta.json()['detail'], 'El documento está dañado o no es un Word válido.')
        self.assertEqual(os.listdir(self.carpeta), [])

    def test_el_convertidor_rechaza_un_word_danado(self):
        with self.assertRaises(conversion.WordDanado):
            conversion.docx_a_pdf(b'esto no es un docx')

    def test_el_convertidor_rechaza_un_zip_que_no_es_word(self):
        salida = io.BytesIO()
        with zipfile.ZipFile(salida, 'w') as z:
            z.writestr('word/document.xml', '')
        with self.assertRaises(conversion.WordDanado):
            conversion.docx_a_pdf(salida.getvalue())

    def test_el_convertidor_manda_un_word_valido(self):
        respuesta = mock.Mock(status_code=200, content=PDF_FALSO)
        with mock.patch('documentos.conversion.httpx.Client') as cliente:
            cliente.return_value.__enter__.return_value.post.return_value = respuesta
            self.assertEqual(conversion.docx_a_pdf(docx()), PDF_FALSO)
        self.assertEqual(cliente.return_value.__enter__.return_value.post.call_count, 1)

    def test_borrador_descarga_el_pdf_sin_guardarlo(self):
        self.entrar(2)
        with mock.patch('documentos.conversion.docx_a_pdf', return_value=PDF_FALSO) as convertir:
            respuesta = self.borrador(nombre='Borrador ñandú')
        self.assertEqual(respuesta.status_code, 200)
        self.assertEqual(respuesta['Content-Type'], 'application/pdf')
        self.assertEqual(b''.join(respuesta.streaming_content), PDF_FALSO)
        self.assertIn('Borrador ñandú.pdf', unquote(respuesta['Content-Disposition']))
        self.assertEqual(convertir.call_count, 1)
        self.assertEqual(os.listdir(self.carpeta), [])

    def test_borrador_lo_puede_pedir_el_lider(self):
        self.entrar(1)
        with mock.patch('documentos.conversion.docx_a_pdf', return_value=PDF_FALSO):
            respuesta = self.borrador()
        self.assertEqual(respuesta.status_code, 200)
        self.assertEqual(b''.join(respuesta.streaming_content), PDF_FALSO)

    def test_borrador_de_un_equipo_ajeno_responde_404(self):
        self.client.force_authenticate(self.ajeno())
        respuesta = self.borrador(equipo=1)
        self.assertEqual(respuesta.status_code, 404)

    def test_borrador_sin_equipo_o_nombre(self):
        self.entrar(1)
        self.assertEqual(self.borrador(equipo=99999).status_code, 404)
        self.assertEqual(self.borrador(equipo='no-es-id').status_code, 404)
        self.assertIn('nombre', self.borrador(nombre='  ').json())

    def test_borrador_de_mas_de_10_mb(self):
        self.entrar(1)
        grande = SimpleUploadedFile('grande.docx', b'x' * (TAMANO_MAXIMO + 1))
        respuesta = self.borrador(archivo=grande)
        self.assertEqual(respuesta.status_code, 400)
        self.assertIn('10 MB', respuesta.json()['archivo'])

    def test_borrador_word_danado_responde_400(self):
        self.entrar(1)
        respuesta = self.borrador(archivo=SimpleUploadedFile('roto.docx', b'no es un zip'))
        self.assertEqual(respuesta.status_code, 400)
        self.assertEqual(respuesta.json()['detail'], 'El documento está dañado o no es un Word válido.')

    def test_borrador_sin_sesion(self):
        self.client = self.client_class()
        self.assertEqual(self.borrador().status_code, 401)
