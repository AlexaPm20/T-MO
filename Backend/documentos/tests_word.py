import io
import shutil
import tempfile
from pathlib import Path
from unittest.mock import MagicMock, patch
from urllib.error import HTTPError, URLError
from urllib.parse import quote

from django.test import SimpleTestCase, override_settings
from docx import Document
from rest_framework.exceptions import NotFound, ValidationError

from comun.almacenamiento import AlmacenamientoNoDisponible, leer_archivo
from comun.tests import ApiTestCase
from documentos.models import PlantillaDocumento, Reporte


class LecturaSeguraTests(SimpleTestCase):
    """Lectura de media/ y Cloudinary limitada a las carpetas que pide cada descarga."""

    @override_settings(BACKEND_URL='http://testserver', MEDIA_URL='/media/', CLOUDINARY_URL='')
    def test_lee_solo_las_carpetas_permitidas(self):
        with tempfile.TemporaryDirectory() as carpeta, override_settings(MEDIA_ROOT=carpeta):
            for nombre in ('documentos', 'proyectos'):
                (Path(carpeta) / nombre).mkdir()
                (Path(carpeta) / nombre / 'hoja.docx').write_bytes(b'PK-prueba')
            url = 'http://testserver/media/documentos/hoja.docx'
            self.assertEqual(leer_archivo(url, ('documentos',)), b'PK-prueba')
            with self.assertRaises(NotFound):
                leer_archivo(url, ('proyectos',))
            with self.assertRaises(NotFound):
                leer_archivo('http://testserver/media/proyectos/../documentos/hoja.docx', ('proyectos',))

    @override_settings(BACKEND_URL='http://testserver', MEDIA_URL='/media/', CLOUDINARY_URL='')
    def test_no_sale_de_media_ni_lee_archivos_ausentes(self):
        with tempfile.TemporaryDirectory() as carpeta, override_settings(MEDIA_ROOT=carpeta):
            with self.assertRaises(NotFound):
                leer_archivo('http://testserver/media/documentos/%2e%2e/privado.docx', ('documentos',))
            with self.assertRaises(NotFound):
                leer_archivo('http://testserver/media/documentos/ausente.docx', ('documentos',))
        with self.assertRaises(ValidationError):
            leer_archivo('http://127.0.0.1/admin', ('documentos',))

    @override_settings(BACKEND_URL='http://testserver', MEDIA_URL='/media/', CLOUDINARY_URL='')
    @patch('comun.almacenamiento.TAMANO_MAXIMO', 4)
    def test_rechaza_archivos_demasiado_grandes(self):
        with tempfile.TemporaryDirectory() as carpeta, override_settings(MEDIA_ROOT=carpeta):
            (Path(carpeta) / 'documentos').mkdir()
            (Path(carpeta) / 'documentos/hoja.docx').write_bytes(b'PK-grande')
            with self.assertRaises(ValidationError):
                leer_archivo('http://testserver/media/documentos/hoja.docx', ('documentos',))

    @override_settings(CLOUDINARY_URL='cloudinary://clave:secreto@nube')
    @patch('comun.almacenamiento.build_opener')
    def test_nube_solo_de_las_carpetas_permitidas(self, abrir):
        respuesta = MagicMock()
        respuesta.read.return_value = b'PK-nube'
        abrir.return_value.open.return_value.__enter__.return_value = respuesta
        url = 'https://res.cloudinary.com/nube/raw/upload/v1/gestion-equipos/documentos/hoja.docx'
        self.assertEqual(leer_archivo(url, ('documentos',)), b'PK-nube')
        with self.assertRaises(ValidationError):
            leer_archivo(url, ('proyectos',))
        for ajena in ('https://res.cloudinary.com/otra/raw/upload/v1/gestion-equipos/documentos/hoja.docx',
                      'https://res.cloudinary.com/nube/image/fetch/https://example.org/documentos/hoja.docx'):
            with self.subTest(url=ajena), self.assertRaises(ValidationError):
                leer_archivo(ajena, ('documentos',))

    @override_settings(CLOUDINARY_URL='cloudinary://clave:secreto@nube')
    @patch('comun.almacenamiento.build_opener')
    def test_nube_traduce_los_errores(self, abrir):
        url = 'https://res.cloudinary.com/nube/raw/upload/v1/gestion-equipos/documentos/hoja.docx'
        abrir.return_value.open.side_effect = HTTPError(url, 404, 'sin archivo', {}, None)
        with self.assertRaises(NotFound):
            leer_archivo(url, ('documentos',))
        abrir.return_value.open.side_effect = URLError('sin red')
        with self.assertRaises(AlmacenamientoNoDisponible):
            leer_archivo(url, ('documentos',))


@override_settings(BACKEND_URL='http://testserver', MEDIA_URL='/media/', CLOUDINARY_URL='')
class WordDocumentosTests(ApiTestCase):
    """Descarga del Word de reportes y minutas (guardado o generado con sus campos)."""

    TIPO = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

    def setUp(self):
        self.carpeta = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.carpeta)
        ajustes = override_settings(MEDIA_ROOT=self.carpeta)
        ajustes.enable()
        self.addCleanup(ajustes.disable)

    def word(self, respuesta):
        self.assertEqual(respuesta.status_code, 200, respuesta.content)
        self.assertEqual(respuesta['Content-Type'], self.TIPO)
        return Document(io.BytesIO(respuesta.content))

    def guardar_word(self, nombre='guardado.docx'):
        origen = Document()
        origen.add_paragraph('Documento Word guardado')
        salida = io.BytesIO()
        origen.save(salida)
        (Path(self.carpeta) / 'documentos').mkdir(exist_ok=True)
        (Path(self.carpeta) / 'documentos' / nombre).write_bytes(salida.getvalue())
        return salida.getvalue()

    def reporte_word(self, archivo):
        plantilla = PlantillaDocumento.objects.create(nombre='Formato Word', tipo='reporte', campos=[],
                                                      archivo='https://x.test/formato.docx', creado_por_id=1)
        return Reporte.objects.create(nombre='Reporte Word', equipo_id=1, plantilla_documento=plantilla,
                                      creado_por_id=1, contenido={}, archivo=archivo)

    def test_reporte_generado_con_titulo_meta_campos_y_formato(self):
        self.entrar(2)
        documento = self.word(self.client.get('/api/reportes/1/docx/'))
        textos = [p.text for p in documento.paragraphs]
        self.assertIn('Avance semanal · semana 6', textos)
        self.assertIn('App de inventario, Equipo de desarrollo, 16 de octubre de 2026, Mauricio Romero', textos)
        for etiqueta in ('Resumen', 'Logros', 'Pendientes'):
            self.assertIn(etiqueta, textos)
        self.assertIn('Avance general del 62%.', textos)
        parrafo = next(p for p in documento.paragraphs if p.text == 'Avance general del 62%.')
        self.assertTrue(next(run for run in parrafo.runs if run.text == '62%').bold)

    def test_minuta_generada_con_reunion_y_listas(self):
        self.entrar(1)
        documento = self.word(self.client.get('/api/minutas/1/docx/'))
        textos = [p.text for p in documento.paragraphs]
        self.assertIn('App de inventario, Equipo de desarrollo, 12 de octubre de 2026, Elías Gómez, '
                      'Reunión: 12-oct, 10:00 a.m.', textos)
        self.assertIn('• Cada responsable entrega su diseño el 20 de octubre.', textos)
        self.assertIn('• Luis registra el presupuesto inicial.', textos)
        encabezado = documento.sections[0].header
        self.assertIn('T-MO · Minuta', encabezado.tables[0].cell(0, 0).text)
        self.assertIn('Reunión de arranque', encabezado.tables[0].cell(0, 1).text)
        pie = documento.sections[0].footer._element.xml
        self.assertIn('PAGE', pie)
        self.assertIn('NUMPAGES', pie)

    def test_campos_vacios_y_html_peligroso(self):
        reporte = Reporte.objects.create(
            nombre='Prueba de contenido', equipo_id=1, plantilla_documento_id=3, creado_por_id=1,
            contenido={'res': '<p onclick="alert(1)" style="color:red">Hola <script>alert(2)</script><b>mundo</b></p>',
                       'log': '<img src=x onerror="alert(3)"><em>Todo bien</em>', 'pend': '   '})
        self.entrar(1)
        documento = self.word(self.client.get(f'/api/reportes/{reporte.pk}/docx/'))
        textos = [p.text for p in documento.paragraphs]
        self.assertIn('Hola mundo', textos)
        self.assertIn('Todo bien', textos)
        self.assertEqual(textos.count('—'), 1)
        xml = documento.element.xml
        for prohibido in ('onclick', 'onerror', 'style=', 'script', 'alert'):
            self.assertNotIn(prohibido, xml)

    def test_word_guardado_se_entrega_tal_cual(self):
        esperado = self.guardar_word()
        reporte = self.reporte_word('http://testserver/media/documentos/guardado.docx')
        self.entrar(1)
        respuesta = self.client.get(f'/api/reportes/{reporte.pk}/docx/')
        self.assertEqual(respuesta.status_code, 200)
        self.assertEqual(respuesta.content, esperado)

    def test_word_ausente_da_404_con_el_mensaje_de_archivos(self):
        reporte = self.reporte_word('http://testserver/media/documentos/ausente.docx')
        self.entrar(1)
        respuesta = self.client.get(f'/api/reportes/{reporte.pk}/docx/')
        self.assertEqual(respuesta.status_code, 404)
        self.assertIn('ya no está disponible', respuesta.json()['detail'])

    def test_nombre_con_acentos_va_en_utf8(self):
        reporte = Reporte.objects.get(pk=1)
        reporte.nombre = 'Revisión de año · ñandú'
        reporte.save(update_fields=['nombre'])
        self.entrar(1)
        cabecera = self.client.get('/api/reportes/1/docx/')['Content-Disposition']
        self.assertIn("filename*=utf-8''", cabecera)
        self.assertIn(quote('Revisión de año · ñandú.docx'), cabecera)

    def test_visibilidad_de_lider_miembro_y_ajeno(self):
        for usuario in (1, 2):
            self.entrar(usuario)
            self.assertEqual(self.client.get('/api/reportes/1/docx/').status_code, 200)
        ajeno = Reporte.objects.create(nombre='Manual', equipo_id=2, plantilla_documento_id=3, creado_por_id=2,
                                       contenido={})
        self.entrar(2)  # miembro del proyecto 3
        self.assertEqual(self.client.get(f'/api/reportes/{ajeno.pk}/docx/').status_code, 200)
        self.entrar(4)  # no participa en el proyecto 3
        self.assertEqual(self.client.get(f'/api/reportes/{ajeno.pk}/docx/').status_code, 404)

    def test_contenido_largo_no_pierde_paragraphs(self):
        contenido = {'res': ''.join(f'<p>Párrafo {i} con acentos: ñ á é.</p>' for i in range(120))}
        reporte = Reporte.objects.create(nombre='Largo', equipo_id=1, plantilla_documento_id=3, creado_por_id=1,
                                         contenido=contenido)
        self.entrar(1)
        documento = self.word(self.client.get(f'/api/reportes/{reporte.pk}/docx/'))
        self.assertIn('Párrafo 119 con acentos: ñ á é.', [p.text for p in documento.paragraphs])
