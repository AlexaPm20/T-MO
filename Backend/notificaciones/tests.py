from datetime import date
from types import SimpleNamespace
from unittest import mock

from django.core.management import call_command
from django.test import SimpleTestCase, TestCase

from basedatos import datos_prueba
from .management.commands.generar_avisos import aviso_actividad, aviso_proyecto
from .models import Notificacion
from usuarios.models import Usuario


class TextoAvisosTests(SimpleTestCase):
    def test_aviso_de_actividad_en_ventana_y_vencida(self):
        en_ventana = SimpleNamespace(titulo='Entrega', fecha_limite=date(2026, 12, 3), vencida=False, dias_restantes=3)
        self.assertEqual(aviso_actividad(en_ventana),
                         ('«Entrega» vence en', '«Entrega» vence en 3 día(s) (03/12/2026).'))
        vencida = SimpleNamespace(titulo='Entrega', fecha_limite=date(2026, 12, 1), vencida=True, dias_restantes=-1)
        self.assertEqual(aviso_actividad(vencida), ('«Entrega» venció', '«Entrega» venció el 01/12/2026.'))

    def test_aviso_de_proyecto_en_ventana_y_terminado(self):
        proyecto = SimpleNamespace(nombre='LexFlow', fecha_fin=date(2026, 12, 5))
        self.assertEqual(aviso_proyecto(proyecto, 2),
                         ('El proyecto «LexFlow» está por terminar', 'El proyecto «LexFlow» termina en 2 día(s) (05/12/2026).'))
        self.assertEqual(aviso_proyecto(proyecto, 0),
                         ('El proyecto «LexFlow» termina hoy', 'El proyecto «LexFlow» termina hoy (05/12/2026).'))


class EnviarNotificacionesTests(TestCase):
    def setUp(self):
        self.usuario = Usuario.objects.create_user('avisos@ut.mx', 'x', nombre_pila='Ana', pri_ape='Prueba')
        self.aviso = Notificacion.objects.create(
            usuario=self.usuario, tipo=Notificacion.Tipo.ASIGNACION,
            mensaje='Te asignaron una actividad.', enlace='/actividades?actividad=1')

    @mock.patch('notificaciones.management.commands.enviar_notificaciones.correo.correo_configurado',
                return_value=True)
    @mock.patch('notificaciones.management.commands.enviar_notificaciones.correo.enviar',
                return_value=True)
    def test_envia_y_marca_la_notificacion(self, enviar, configurado):
        call_command('enviar_notificaciones')
        self.aviso.refresh_from_db()
        self.assertTrue(self.aviso.correo_enviado)
        enviar.assert_called_once()

    @mock.patch('notificaciones.management.commands.enviar_notificaciones.correo.correo_configurado',
                return_value=True)
    @mock.patch('notificaciones.management.commands.enviar_notificaciones.correo.enviar',
                return_value=True)
    def test_preferencia_desactivada_se_omite(self, enviar, configurado):
        self.usuario.recibir_correos = False
        self.usuario.save(update_fields=['recibir_correos'])
        call_command('enviar_notificaciones')
        self.aviso.refresh_from_db()
        self.assertTrue(self.aviso.correo_enviado)
        enviar.assert_not_called()

    @mock.patch('notificaciones.management.commands.enviar_notificaciones.correo.correo_configurado',
                return_value=False)
    def test_sin_smtp_no_marca_ni_envia(self, configurado):
        call_command('enviar_notificaciones')
        self.aviso.refresh_from_db()
        self.assertFalse(self.aviso.correo_enviado)

    @mock.patch('notificaciones.management.commands.enviar_notificaciones.correo.correo_configurado',
                return_value=True)
    @mock.patch('notificaciones.management.commands.enviar_notificaciones.correo.enviar',
                return_value=True)
    def test_recordatorio_de_reunion_no_se_duplica(self, enviar, configurado):
        Notificacion.objects.create(usuario=self.usuario, tipo=Notificacion.Tipo.REUNION,
                                    mensaje='«Daily» es en una hora (01/12/2026 a las 09:00).')
        call_command('enviar_notificaciones')
        enviar.assert_called_once()  # solo la asignación; el recordatorio no entra


class GenerarAvisosTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        datos_prueba.cargar()

    def test_genera_avisos_y_no_los_duplica(self):
        call_command('generar_avisos', stdout=__import__('io').StringIO())
        primera = Notificacion.objects.filter(
            tipo__in=[Notificacion.Tipo.VENCIMIENTO, Notificacion.Tipo.PROYECTO]).count()
        self.assertGreater(primera, 0)
        call_command('generar_avisos', stdout=__import__('io').StringIO())
        segunda = Notificacion.objects.filter(
            tipo__in=[Notificacion.Tipo.VENCIMIENTO, Notificacion.Tipo.PROYECTO]).count()
        self.assertEqual(segunda, primera)
