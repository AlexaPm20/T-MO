from datetime import date
from unittest.mock import patch
from types import SimpleNamespace
from pathlib import Path
from tempfile import TemporaryDirectory

from django.test import SimpleTestCase, override_settings
from rest_framework.exceptions import NotFound, ValidationError
from .descargas import descargar_archivo

from .models import Proyecto
from .serializers import ColaboradorSerializer, ProyectoSerializer


class ValidacionProyectoTests(SimpleTestCase):
    def test_limites_presupuesto_y_alertas(self):
        for datos in ({'presupuesto': '-0.01'}, {'dias_alerta': 0}, {'dias_alerta': 366}):
            with self.subTest(datos=datos):
                serializer = ProyectoSerializer(data=datos, partial=True)
                self.assertFalse(serializer.is_valid())

    def test_patch_valida_fecha_contra_fecha_existente(self):
        proyecto = Proyecto(fecha_inicio=date(2026, 10, 31), fecha_fin=date(2026, 11, 10))
        serializer = ProyectoSerializer(proyecto, data={'fecha_fin': '2026-10-30'}, partial=True)
        self.assertFalse(serializer.is_valid())
        self.assertIn('fecha_fin', serializer.errors)

    @patch('proyectos.serializers.timezone.localdate', return_value=date(2026, 10, 31))
    def test_fechas_y_limites_validos(self, fecha_actual):
        serializer = ProyectoSerializer(data={'fecha_inicio': '2026-10-31', 'fecha_fin': '2026-10-31',
                                             'presupuesto': '0.00', 'dias_alerta': 365}, partial=True)
        self.assertTrue(serializer.is_valid(), serializer.errors)

    @patch('proyectos.serializers.timezone.localdate', return_value=date(2026, 10, 31))
    def test_creacion_asigna_fecha_y_estado_en_servidor(self, fecha_actual):
        serializer = ProyectoSerializer(data={'nombre': 'Proyecto nuevo', 'objetivos': 'Organizar el equipo',
                                             'fecha_inicio': '2000-01-01', 'estado': 'completado'})
        self.assertTrue(serializer.is_valid(), serializer.errors)
        self.assertEqual(serializer.validated_data['fecha_inicio'], date(2026, 10, 31))
        self.assertEqual(serializer.validated_data['estado'], 'pendiente')

    @patch('proyectos.serializers.timezone.localdate', return_value=date(2026, 10, 31))
    def test_fin_no_puede_preceder_a_la_creacion(self, fecha_actual):
        serializer = ProyectoSerializer(data={'nombre': 'Proyecto nuevo', 'objetivos': 'Organizar el equipo',
                                             'fecha_fin': '2026-10-30'})
        self.assertFalse(serializer.is_valid())
        self.assertIn('fecha_fin', serializer.errors)

    def test_edicion_permite_estado_y_conserva_fecha_de_creacion(self):
        proyecto = Proyecto(fecha_inicio=date(2026, 10, 31))
        serializer = ProyectoSerializer(proyecto, data={'estado': 'en_proceso', 'fecha_inicio': '2000-01-01'}, partial=True)
        self.assertTrue(serializer.is_valid(), serializer.errors)
        self.assertEqual(serializer.validated_data['estado'], 'en_proceso')
        self.assertNotIn('fecha_inicio', serializer.validated_data)

    def test_texto_con_formato_se_conserva_sin_codigo_ejecutable(self):
        serializer = ProyectoSerializer(data={'objetivos': '<p><strong>Entregar</strong></p><script>alert(1)</script>',
                                             'descripcion': '<p onclick="alert(1)">Descripción <em>del equipo</em></p>'}, partial=True)
        self.assertTrue(serializer.is_valid(), serializer.errors)
        self.assertEqual(serializer.validated_data['objetivos'], '<p><strong>Entregar</strong></p>')
        self.assertEqual(serializer.validated_data['descripcion'], '<p>Descripción <em>del equipo</em></p>')

    def test_objetivos_visualmente_vacios_no_son_validos(self):
        for contenido in ('<p><br></p>', '<p>&nbsp;</p>', '<script>alert(1)</script>'):
            serializer = ProyectoSerializer(data={'objetivos': contenido}, partial=True)
            self.assertFalse(serializer.is_valid())
            self.assertIn('objetivos', serializer.errors)

    def test_preserva_titulos_tablas_estilos_y_enlaces(self):
        html = '<h2 style="text-align: center;">Título</h2><p style="margin-left: 40px;"><span style="background-color: #ffff00;">Texto</span></p><table style="width: 100%; border-collapse: collapse;"><tbody><tr><td colspan="2" style="text-align: right; border: 1px solid #000000;">Celda</td></tr></tbody></table><a href="https://example.org" target="_blank">Referencia</a>'
        serializer = ProyectoSerializer(data={'objetivos': html}, partial=True)
        self.assertTrue(serializer.is_valid(), serializer.errors)
        limpio = serializer.validated_data['objetivos']
        for fragmento in ('<h2', 'text-align: center', 'margin-left: 40px', 'background-color: #ffff00', '<table', 'colspan="2"', 'text-align: right', 'href="https://example.org"'):
            self.assertIn(fragmento, limpio)
        segunda = ProyectoSerializer(data={'objetivos': limpio}, partial=True)
        self.assertTrue(segunda.is_valid(), segunda.errors)
        self.assertEqual(segunda.validated_data['objetivos'], limpio)

    def test_elimina_eventos_y_css_activo(self):
        serializer = ProyectoSerializer(data={'objetivos': '<p style="text-align: center; position: fixed; background-color: url(https://example.org/x);" onclick="alert(1)">Texto</p><img src="javascript:alert(1)" onerror="alert(1)"><a href="javascript:alert(1)">Enlace</a>'}, partial=True)
        self.assertTrue(serializer.is_valid(), serializer.errors)
        limpio = serializer.validated_data['objetivos']
        for prohibido in ('onclick', 'onerror', 'javascript:', 'position:', 'url('):
            self.assertNotIn(prohibido, limpio)
        self.assertIn('text-align: center', limpio)

    def test_imagen_y_video_permitidos(self):
        serializer = ProyectoSerializer(data={'descripcion': '<img src="https://example.org/imagen.png" alt="Equipo" width="300"><iframe src="https://www.youtube.com/embed/demo" width="560" height="315" allowfullscreen></iframe>'}, partial=True)
        self.assertTrue(serializer.is_valid(), serializer.errors)
        self.assertIn('src="https://example.org/imagen.png"', serializer.validated_data['descripcion'])
        self.assertIn('src="https://www.youtube.com/embed/demo"', serializer.validated_data['descripcion'])

    def test_video_de_dominio_desconocido_da_error_explicito(self):
        serializer = ProyectoSerializer(data={'descripcion': '<iframe src="https://example.org/embed/video"></iframe>'}, partial=True)
        self.assertFalse(serializer.is_valid())
        self.assertIn('YouTube o Vimeo', str(serializer.errors['descripcion']))


@override_settings(BACKEND_URL='http://testserver', MEDIA_URL='/media/', CLOUDINARY_URL='')
class DescargasProyectoTests(SimpleTestCase):
    def test_descarga_archivo_local_con_nombre_original(self):
        with TemporaryDirectory() as carpeta, override_settings(MEDIA_ROOT=carpeta):
            (Path(carpeta) / 'proyectos').mkdir()
            (Path(carpeta) / 'proyectos/documento.pdf').write_bytes(b'%PDF-prueba')
            archivo = SimpleNamespace(tipo='archivo', nombre='Propuesta del equipo.pdf', url='http://testserver/media/proyectos/documento.pdf')
            respuesta = descargar_archivo(archivo)
            try:
                self.assertIn('attachment;', respuesta['Content-Disposition'])
                self.assertIn('Propuesta del equipo.pdf', respuesta['Content-Disposition'])
                self.assertEqual(b''.join(respuesta.streaming_content), b'%PDF-prueba')
            finally:
                respuesta.close()

    def test_enlace_no_se_descarga_como_archivo(self):
        with self.assertRaises(ValidationError):
            descargar_archivo(SimpleNamespace(tipo='enlace', nombre='Referencia', url='https://example.org'))

    def test_archivo_ausente_da_404(self):
        with TemporaryDirectory() as carpeta, override_settings(MEDIA_ROOT=carpeta):
            with self.assertRaises(NotFound):
                descargar_archivo(SimpleNamespace(tipo='archivo', nombre='Ausente.pdf', url='http://testserver/media/proyectos/ausente.pdf'))

    def test_no_permite_salir_de_media(self):
        with TemporaryDirectory() as carpeta, override_settings(MEDIA_ROOT=carpeta):
            with self.assertRaises(NotFound):
                descargar_archivo(SimpleNamespace(tipo='archivo', nombre='Archivo.pdf', url='http://testserver/media/%2e%2e/privado.pdf'))

    @patch('comun.almacenamiento.build_opener')
    def test_no_consulta_urls_ajenas_al_almacenamiento(self, abrir):
        with self.assertRaises(ValidationError):
            descargar_archivo(SimpleNamespace(tipo='archivo', nombre='Archivo.pdf', url='http://127.0.0.1/admin'))
        abrir.assert_not_called()

    @override_settings(CLOUDINARY_URL='cloudinary://clave:secreto@nube')
    @patch('comun.almacenamiento.build_opener')
    def test_nube_ajena_o_fetch_no_se_descargan(self, abrir):
        for url in ('https://res.cloudinary.com/otra/raw/upload/v1/gestion-equipos/proyectos/a.pdf',
                    'https://res.cloudinary.com/nube/image/fetch/https://example.org/gestion-equipos/proyectos/a.pdf'):
            with self.subTest(url=url), self.assertRaises(ValidationError):
                descargar_archivo(SimpleNamespace(tipo='archivo', nombre='Archivo.pdf', url=url))
        abrir.assert_not_called()


class ProyectoSerializerTests(SimpleTestCase):
    def test_lideres_incluye_solo_lideres_activos(self):
        activo = SimpleNamespace(nombre_completo='Ana Líder', estado='activo')
        inactivo = SimpleNamespace(nombre_completo='Beto Líder', estado='inactivo')
        miembro = SimpleNamespace(nombre_completo='Ceci Miembro', estado='activo')
        proyecto = SimpleNamespace(miembros=SimpleNamespace(all=lambda: [
            SimpleNamespace(rol='lider', usuario=activo),
            SimpleNamespace(rol='lider', usuario=inactivo),
            SimpleNamespace(rol='miembro', usuario=miembro),
        ]))

        self.assertEqual(ProyectoSerializer().get_lideres(proyecto), ['Ana Líder'])


class ColaboradorSerializerTests(SimpleTestCase):
    def test_ignora_membresias_sin_equipo_y_de_otros_proyectos(self):
        equipo = SimpleNamespace(nombre='Backend', proyecto_id=1)
        huerfana = SimpleNamespace(equipo_id=2)
        otro_proyecto = SimpleNamespace(nombre='Legal', proyecto_id=2)
        miembro = SimpleNamespace(
            proyecto_id=1,
            usuario=SimpleNamespace(membresias=SimpleNamespace(all=lambda: [
                SimpleNamespace(equipo=equipo),
                huerfana,
                SimpleNamespace(equipo=otro_proyecto),
            ])),
        )

        self.assertEqual(ColaboradorSerializer().get_equipos(miembro), ['Backend'])
