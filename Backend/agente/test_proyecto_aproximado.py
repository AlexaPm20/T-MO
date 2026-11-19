"""Resolución aproximada de proyectos por nombre: respuestas dictadas por voz como «de inventario» o mal
transcritas como «app alimentario» o «App Dimentario» para «App de inventario».

Datos de prueba: 1 App de inventario (todos), 2 Sitio web del cliente (solo Elías), 3 Manual de usuario (Elías, Luis, Alexa).
"""
from unittest import mock

from proyectos.models import Proyecto
from usuarios.models import Usuario

from .interprete import elegir_proyecto, proyectos_abiertos, proyectos_aproximados
from .tests import ALEXA, ELIAS, MAURICIO, ToolsTestCase, llamada


class ResolucionAproximada(ToolsTestCase):
    def presupuesto(self, proyecto):
        return self.tool('consultar_presupuesto', proyecto=proyecto)

    def test_relleno_palabras_y_transcripciones_resuelven_app_de_inventario(self):
        self.entrar(ELIAS)
        for texto in ['inventario', 'de inventario', 'el proyecto inventario', 'del proyecto de inventario',
                      'para inventario', 'app alimentario', 'App Dimentario', 'Inventarios']:
            with self.subTest(texto=texto):
                estado, cuerpo = self.presupuesto(texto)
                self.assertEqual(estado, 200, cuerpo)
                self.assertTrue(cuerpo['ok'], cuerpo)
                self.assertIn('App de inventario', cuerpo['mensaje'])

    def test_coincidencia_exacta_no_cambia(self):
        self.entrar(ELIAS)
        for texto, nombre in [('App de inventario', 'App de inventario'), ('Sitio web del cliente', 'Sitio web del cliente'),
                              ('Manual de usuario', 'Manual de usuario'), ('sitio web', 'Sitio web del cliente'),
                              (1, 'App de inventario')]:
            with self.subTest(texto=texto):
                estado, cuerpo = self.presupuesto(texto)
                self.assertEqual(estado, 200, cuerpo)
                self.assertIn(nombre, cuerpo['mensaje'])

    def test_texto_sin_parecido_sigue_sin_encontrarse(self):
        self.entrar(ELIAS)
        for texto in ['recursos humanos', 'app de ventas', 'presupuesto', 'de la']:
            with self.subTest(texto=texto):
                estado, cuerpo = self.presupuesto(texto)
                self.assertEqual(cuerpo['codigo'], 'no_encontrado', cuerpo)
                self.assertNotEqual(estado, 200)

    def test_dos_proyectos_parecidos_pregunta_cual(self):
        Proyecto.objects.filter(pk=2).update(nombre='App de inventarios')
        self.entrar(ELIAS)
        for texto in ['app alimentario', 'inventario', 'de inventario']:
            with self.subTest(texto=texto):
                estado, cuerpo = self.presupuesto(texto)
                self.assertEqual(cuerpo['codigo'], 'ambiguo', cuerpo)
                self.assertEqual({o['id'] for o in cuerpo['opciones']}, {1, 2})
        # El nombre exacto sigue resolviendo sin preguntar
        self.assertIn('App de inventarios', self.presupuesto('App de inventarios')[1]['mensaje'])

    def test_proyecto_no_visible_nunca_se_resuelve(self):
        # Mauricio no participa en «Sitio web del cliente» (2) ni en «Manual de usuario» (3); Elías sí
        textos = ['de sitio', 'el proyecto sitio del cliente', 'sitio web del clientes', 'citio web del cliente']
        elias = Usuario.objects.get(pk=ELIAS)
        for texto in textos:
            self.assertEqual([p.pk for p in proyectos_aproximados(texto, proyectos_abiertos(elias))], [2], texto)
        self.entrar(MAURICIO)
        for texto in textos:
            with self.subTest(texto=texto):
                estado, cuerpo = self.tool('listar_integrantes', proyecto=texto)
                self.assertEqual(cuerpo['codigo'], 'no_encontrado', cuerpo)
                self.assertNotIn('Sitio web', cuerpo['mensaje'])
        mauricio = Usuario.objects.get(pk=MAURICIO)
        self.assertEqual(proyectos_aproximados('sitio web del clientes', proyectos_abiertos(mauricio)), [])
        self.assertEqual(proyectos_aproximados('manual usuarios', proyectos_abiertos(mauricio)), [])
        alexa = Usuario.objects.get(pk=ALEXA)
        self.assertEqual([p.pk for p in proyectos_aproximados('manual usuarios', proyectos_abiertos(alexa))], [3])

    def test_elegir_proyecto_acepta_nombre_aproximado(self):
        elias = Usuario.objects.get(pk=ELIAS)
        proyecto, error = elegir_proyecto('agenda reunión en el proyecto app alimentario', elias)
        self.assertEqual((proyecto.pk if proyecto else None, error), (1, ''))
        proyecto, error = elegir_proyecto('agenda reunión en el proyecto recursos humanos', elias)
        self.assertIsNone(proyecto)
        self.assertIn('¿De qué proyecto?', error)


class FlujoChatPresupuesto(ToolsTestCase):
    def chat(self, mensaje, contexto=None):
        r = self.client.post('/api/agente/chat/', {'mensaje': mensaje, 'contexto': contexto or {}}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        return r.json()

    def test_pregunta_el_proyecto_y_acepta_de_inventario(self):
        self.entrar(ELIAS)
        with mock.patch('agente.chat.ollama') as ia:
            pregunta = self.chat('¿Cuál es el presupuesto?')
        ia.assert_not_called()
        self.assertEqual(pregunta['contexto']['pendiente']['tool'], 'consultar_presupuesto', pregunta)
        self.assertEqual(pregunta['contexto']['pendiente']['falta'], 'proyecto')
        self.assertIn('¿De cuál proyecto?', pregunta['respuesta'])
        # La respuesta aproximada se resuelve sin la IA, contra las opciones que se ofrecieron
        for dicho in ['de inventario', 'app alimentario', 'App Dimentario', 'el proyecto inventario']:
            with self.subTest(dicho=dicho), mock.patch('agente.chat.ollama') as ia:
                respuesta = self.chat(dicho, pregunta['contexto'])
                ia.assert_not_called()
                self.assertEqual(respuesta.get('tool'), 'consultar_presupuesto', respuesta)
                self.assertIn('App de inventario', respuesta['respuesta'])
                self.assertIn('presupuesto', respuesta['respuesta'])
                self.assertNotIn('pendiente', respuesta['contexto'])

    def test_respuesta_igual_a_la_opcion_no_usa_ia(self):
        self.entrar(ELIAS)
        with mock.patch('agente.chat.ollama') as ia:
            pregunta = self.chat('¿Cuál es el presupuesto?')
            respuesta = self.chat('App de inventario', pregunta['contexto'])
        ia.assert_not_called()
        self.assertEqual(respuesta.get('tool'), 'consultar_presupuesto', respuesta)
        self.assertIn('App de inventario', respuesta['respuesta'])


class RespuestaDeProyectoSinIA(ToolsTestCase):
    """Cuando el agente pregunta de qué proyecto, una respuesta aproximada se resuelve sin la IA."""

    def test_de_inventario_responde_el_presupuesto_sin_ia(self):
        self.entrar(ELIAS)
        with mock.patch('agente.chat.ollama') as ia:
            primera = self.client.post('/api/agente/chat/', {'mensaje': '¿Cuál es el presupuesto?', 'conversacion': None},
                                       format='json').json()
            if primera.get('tool') == 'consultar_presupuesto' and primera.get('codigo') is None:
                self.skipTest('El usuario de prueba tiene un solo proyecto y no se pregunta cuál.')
            segunda = self.client.post('/api/agente/chat/', {'mensaje': 'de inventario',
                                                             'conversacion': primera['conversacion']['id']},
                                       format='json').json()
        ia.assert_not_called()
        self.assertEqual(segunda['tool'], 'consultar_presupuesto')
        self.assertIsNone(segunda.get('codigo'))
        self.assertIn('inventario', segunda['respuesta'].lower())
