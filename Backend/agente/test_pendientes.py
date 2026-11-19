"""Preguntas pendientes que se quedan sin responder y coincidencia aproximada con lo aprendido."""
from datetime import timedelta
from unittest import mock

from django.utils import timezone

from .models import AprendizajeAgente, TurnoAgente
from .tests import ELIAS, ToolsTestCase


class PreguntasPendientes(ToolsTestCase):
    def chat(self, mensaje, conversacion=None):
        r = self.client.post('/api/agente/chat/', {'mensaje': mensaje, 'conversacion': conversacion}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        return r.json()

    def preguntar_presupuesto(self):
        primera = self.chat('¿Cuál es el presupuesto?')
        self.assertEqual(primera['contexto']['pendiente']['falta'], 'proyecto', primera)
        return primera['conversacion']['id']

    def test_una_peticion_nueva_gana_a_la_pregunta_pendiente(self):
        self.entrar(ELIAS)
        with mock.patch('agente.chat.ollama') as ia:
            conversacion = self.preguntar_presupuesto()
            r = self.chat('¿Qué rollo?', conversacion)
        ia.assert_not_called()
        self.assertEqual(r['tool'], 'resumen_inicio')
        self.assertNotIn('pendiente', r['contexto'])

    def test_el_proyecto_dentro_de_una_frase_larga_responde_la_pregunta(self):
        self.entrar(ELIAS)
        with mock.patch('agente.chat.ollama') as ia:
            conversacion = self.preguntar_presupuesto()
            r = self.chat('también presupuesto App de inventario', conversacion)
        ia.assert_not_called()
        self.assertEqual(r['tool'], 'consultar_presupuesto')
        self.assertIn('App de inventario', r['respuesta'])

    def test_la_pregunta_pendiente_vence_a_los_cinco_minutos(self):
        self.entrar(ELIAS)
        with mock.patch('agente.chat.ollama'):
            conversacion = self.preguntar_presupuesto()
        TurnoAgente.objects.filter(conversacion_id=conversacion).update(fecha=timezone.now() - timedelta(minutes=6))
        with mock.patch('agente.chat.ollama') as ia, mock.patch('agente.chat.palabras_clave.interpretar', return_value=None):
            r = self.chat('Tengo pendientes', conversacion)
        ia.assert_not_called()
        self.assertEqual(r['tool'], 'consultar_actividades')

    def test_una_pregunta_de_texto_libre_no_se_descarta(self):
        from agente import chat

        pendiente = {'tool': 'preparar_asignar_actividad', 'falta': 'titulo', 'argumentos': {}}
        self.entrar(ELIAS)
        from usuarios.models import Usuario
        usuario = Usuario.objects.get(correo__startswith='elias')
        self.assertFalse(chat._es_peticion_nueva(usuario, 'Tengo pendientes', 'tengo pendientes', pendiente))


class LoAprendidoAproximado(ToolsTestCase):
    def test_lo_ensenado_con_error_coincide_aproximado(self):
        from agente import aprendizaje

        AprendizajeAgente.objects.create(frase='cuantar la lana nos queda', frase_normal='cuantar la lana nos queda',
                                         tool='consultar_presupuesto', argumentos={}, tipo='consulta', origen='consola',
                                         activa=True)
        self.assertEqual(aprendizaje.buscar('¿Cuánta la lana nos queda?').tool, 'consultar_presupuesto')
        self.assertIsNone(aprendizaje.buscar('¿Cuántas minutas hay?'))
        self.assertIsNone(aprendizaje.buscar('hola'))
