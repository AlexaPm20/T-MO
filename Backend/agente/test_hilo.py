"""El hilo de la conversación: una pregunta pendiente («¿De cuál proyecto?») sobrevive a una consulta intermedia
(«¿cuáles proyectos tengo?») y se completa con la siguiente respuesta. También el saludo con el nombre de la persona.

Datos de prueba: Elías ve 1 App de inventario, 2 Sitio web del cliente y 3 Manual de usuario.
"""
from unittest import mock

from usuarios.models import Usuario

from proyectos.models import Proyecto

from . import conversaciones
from .models import PreguntaAgente
from .tests import ALEXA, ELIAS, ToolsTestCase


class HiloConConsultaIntermedia(ToolsTestCase):
    def chat(self, mensaje, contexto=None):
        r = self.client.post('/api/agente/chat/', {'mensaje': mensaje, 'contexto': contexto or {}}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        return r.json()

    def preguntar_presupuesto(self):
        self.entrar(ELIAS)
        pregunta = self.chat('¿Cuál es el presupuesto?')
        self.assertEqual(pregunta['contexto']['pendiente']['falta'], 'proyecto', pregunta)
        return pregunta

    def test_retoma_la_pregunta_despues_de_listar_los_proyectos(self):
        with mock.patch('agente.chat.ollama') as ia:
            pregunta = self.preguntar_presupuesto()
            lista = self.chat('¿Cuáles proyectos tengo?', pregunta['contexto'])
            self.assertEqual(lista.get('tool'), 'listar_mis_proyectos', lista)
            # La lista termina retomando la pregunta pendiente
            self.assertIn('¿De cuál proyecto?', lista['respuesta'])
            self.assertIn('pendiente_previo', lista['contexto'])
            respuesta = self.chat('de inventario', lista['contexto'])
        ia.assert_not_called()
        self.assertEqual(respuesta.get('tool'), 'consultar_presupuesto', respuesta)
        self.assertIn('App de inventario', respuesta['respuesta'])
        self.assertNotIn('pendiente', respuesta['contexto'])
        self.assertNotIn('pendiente_previo', respuesta['contexto'])

    def test_el_nombre_exacto_tambien_completa(self):
        with mock.patch('agente.chat.ollama'):
            pregunta = self.preguntar_presupuesto()
            lista = self.chat('¿Cuáles proyectos tengo?', pregunta['contexto'])
            respuesta = self.chat('Manual de usuario', lista['contexto'])
        self.assertEqual(respuesta.get('tool'), 'consultar_presupuesto', respuesta)
        self.assertIn('Manual de usuario', respuesta['respuesta'])

    def test_otra_consulta_cualquiera_no_borra_el_pendiente_de_inmediato(self):
        with mock.patch('agente.chat.ollama'):
            pregunta = self.preguntar_presupuesto()
            avisos = self.chat('¿Tengo avisos?', pregunta['contexto'])
            self.assertNotEqual(avisos.get('tool'), 'consultar_presupuesto', avisos)
            respuesta = self.chat('de inventario', avisos['contexto'])
        self.assertEqual(respuesta.get('tool'), 'consultar_presupuesto', respuesta)

    def test_el_pendiente_vence_tras_varios_turnos_sin_relacion(self):
        with mock.patch('agente.chat.ollama'):
            contexto = self.preguntar_presupuesto()['contexto']
            for mensaje in ('¿Tengo avisos?', '¿Cuáles proyectos tengo?', '¿Tengo avisos?'):
                contexto = self.chat(mensaje, contexto)['contexto']
        self.assertNotIn('pendiente_previo', contexto)

    def test_cancelar_descarta_el_pendiente_guardado(self):
        with mock.patch('agente.chat.ollama'):
            pregunta = self.preguntar_presupuesto()
            lista = self.chat('¿Cuáles proyectos tengo?', pregunta['contexto'])
            cancelado = self.chat('cancela', lista['contexto'])
        self.assertNotIn('pendiente_previo', cancelado['contexto'])
        self.assertNotIn('pendiente', cancelado['contexto'])

    def test_en_una_conversacion_guardada_como_la_voz(self):
        """El Stick usa conversaciones.responder con pocos turnos y el contexto del turno anterior."""
        usuario = Usuario.objects.get(pk=ELIAS)
        with mock.patch('agente.chat.ollama') as ia:
            primero = conversaciones.responder(usuario, None, '¿Cuál es el presupuesto?', None, turnos=2)
            conversacion = primero['conversacion']['id']
            lista = conversaciones.responder(usuario, conversacion, '¿Cuáles proyectos tengo?', None, turnos=2)
            final = conversaciones.responder(usuario, conversacion, 'de inventario', None, turnos=2)
        ia.assert_not_called()
        self.assertEqual(lista.get('tool'), 'listar_mis_proyectos', lista)
        self.assertEqual(final.get('tool'), 'consultar_presupuesto', final)
        self.assertIn('App de inventario', final['respuesta'])

    def test_en_voz_retoma_la_pregunta_tras_la_lista(self):
        """En voz la falta se llama «mencionar_proyectos»; también debe sobrevivir a la lista y completarse."""
        usuario = Usuario.objects.get(pk=ELIAS)
        with mock.patch('agente.chat.ollama') as ia:
            primero = conversaciones.responder(usuario, None, '¿Cuál es el presupuesto?', None, turnos=2,
                                               canal=PreguntaAgente.Canal.VOZ)
            self.assertEqual(primero['contexto']['pendiente']['falta'], 'mencionar_proyectos', primero)
            conversacion = primero['conversacion']['id']
            lista = conversaciones.responder(usuario, conversacion, '¿Cuáles proyectos tengo?', None, turnos=2,
                                             canal=PreguntaAgente.Canal.VOZ)
            self.assertEqual(lista.get('tool'), 'listar_mis_proyectos', lista)
            self.assertIn('¿En qué proyecto quieres hacerlo?', lista['respuesta'])
            final = conversaciones.responder(usuario, conversacion, 'de inventario', None, turnos=2,
                                             canal=PreguntaAgente.Canal.VOZ)
        ia.assert_not_called()
        self.assertEqual(final.get('tool'), 'consultar_presupuesto', final)
        self.assertIn('App de inventario', final['respuesta'])
        self.assertNotIn('no lo puedo hacer', final['respuesta'].lower())
        self.assertNotIn('pendiente', final['contexto'])
        self.assertNotIn('pendiente_previo', final['contexto'])

    def test_en_voz_el_nombre_repetido_completa_el_presupuesto(self):
        """La transcripción puede repetir el nombre («gestión Gestión de expedientes»); debe completar la pregunta."""
        Proyecto.objects.filter(pk=1).update(nombre='Gestión de expedientes')
        usuario = Usuario.objects.get(pk=ELIAS)
        with mock.patch('agente.chat.ollama') as ia:
            primero = conversaciones.responder(usuario, None, '¿Cuál es el presupuesto?', None, turnos=2,
                                               canal=PreguntaAgente.Canal.VOZ)
            conversacion = primero['conversacion']['id']
            lista = conversaciones.responder(usuario, conversacion, '¿Cuáles proyectos tengo?', None, turnos=2,
                                             canal=PreguntaAgente.Canal.VOZ)
            self.assertEqual(lista.get('tool'), 'listar_mis_proyectos', lista)
            final = conversaciones.responder(usuario, conversacion, 'gestión Gestión de expedientes.', None,
                                             turnos=2, canal=PreguntaAgente.Canal.VOZ)
        ia.assert_not_called()
        self.assertEqual(final.get('tool'), 'consultar_presupuesto', final)
        self.assertIn('Gestión de expedientes', final['respuesta'])
        self.assertNotIn('no lo puedo hacer', final['respuesta'].lower())


class SaludoConNombre(ToolsTestCase):
    def chat(self, mensaje, contexto=None):
        r = self.client.post('/api/agente/chat/', {'mensaje': mensaje, 'contexto': contexto or {}}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        return r.json()

    def test_saluda_por_su_nombre_de_pila(self):
        self.entrar(ALEXA)
        nombre = Usuario.objects.get(pk=ALEXA).nombre_pila
        for saludo in ('hola', 'Hola!', 'buenos días', 'buenas tardes', 'qué onda', 'hola tmo', 'buenas'):
            with self.subTest(saludo=saludo), mock.patch('agente.chat.ollama') as ia:
                r = self.chat(saludo)
                ia.assert_not_called()
                self.assertIn(nombre, r['respuesta'])
                self.assertIn('¿en qué puedo ayudarte?', r['respuesta'].lower())

    def test_el_saludo_conserva_la_pregunta_pendiente(self):
        self.entrar(ELIAS)
        with mock.patch('agente.chat.ollama'):
            pregunta = self.chat('¿Cuál es el presupuesto?')
            saludo = self.chat('hola', pregunta['contexto'])
        self.assertIn('Elías', saludo['respuesta'])
        self.assertIn('¿De cuál proyecto?', saludo['respuesta'])
        self.assertEqual(saludo['contexto']['pendiente']['falta'], 'proyecto')

    def test_saludo_por_voz_con_nombre(self):
        usuario = Usuario.objects.get(pk=ALEXA)
        with mock.patch('agente.chat.ollama') as ia:
            r = conversaciones.responder(usuario, None, 'Hola', None, turnos=2)
        ia.assert_not_called()
        self.assertIn(usuario.nombre_pila, r['respuesta'])
