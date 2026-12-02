"""Proyecto activo: el menú manda para consultas nuevas y una acción pendiente conserva su proyecto."""
from unittest import mock

from proyectos.models import ProyectoMiembro
from reuniones.models import Reunion
from usuarios.models import Usuario

from . import conversaciones
from .test_flujos import Flujos
from .tests import ELIAS, LUIS


class ProyectoActivo(Flujos):
    def test_el_proyecto_del_menu_manda_en_una_consulta_nueva(self):
        usuario = Usuario.objects.get(pk=ELIAS)
        with mock.patch('agente.chat.ollama') as ia:
            primero = conversaciones.responder(usuario, None, '¿Quiénes están en el proyecto?', None, proyecto_activo=1)
            segundo = conversaciones.responder(usuario, primero['conversacion']['id'], '¿Quiénes están en el proyecto?',
                                               None, proyecto_activo=3)
        ia.assert_not_called()
        self.assertIn('App de inventario', primero['respuesta'])
        self.assertIn('Manual de usuario', segundo['respuesta'])
        self.assertEqual(segundo['contexto']['proyecto_actual'], 3)

    def test_una_accion_pendiente_conserva_su_proyecto(self):
        self.entrar(ELIAS)
        preparada = self.guardada('Agenda una reunión de planeación el jueves a las 4 virtual con todo el equipo', activo=1)
        pk = preparada['conversacion']['id']
        with mock.patch('agente.chat.ollama') as ia:
            confirmada = self.guardada('sí', pk, activo=3)
        ia.assert_not_called()
        self.assertEqual(confirmada['respuesta'], 'Reunión agendada y participantes notificados.')
        self.assertEqual(Reunion.objects.get(titulo='Reunión de planeación').proyecto_id, 1)

    def test_cambia_al_proyecto_por_nombre(self):
        self.entrar(ELIAS)
        c = self.chat('cambia al proyecto Manual de usuario')
        self.assertIn('Manual de usuario', c['respuesta'])
        self.assertEqual(c['contexto']['proyecto_actual'], 3)
        c = self.chat('¿Quiénes están en el proyecto?', c['contexto'])
        self.assertIn('Manual de usuario', c['respuesta'])
        self.assertNotIn('App de inventario', c['respuesta'])
        self.sin_ia()

    def test_cual_es_el_proyecto_activo(self):
        self.entrar(ELIAS)
        c = self.chat('¿Cuál es el proyecto activo?', {'proyecto_sidebar': 1})
        self.assertIn('App de inventario', c['respuesta'])
        self.sin_ia()

    def test_el_proyecto_activo_menciona_la_accion_pendiente_de_otro_proyecto(self):
        preparada = self.reunion_preparada()
        c = self.chat('¿Cuál es el proyecto activo?', {**preparada['contexto'], 'proyecto_sidebar': 3})
        self.assertIn('Manual de usuario', c['respuesta'])
        self.assertIn('App de inventario', c['respuesta'])
        self.assertIn('acción pendiente', c['respuesta'])
        self.sin_ia()

    def test_las_sugerencias_usan_el_rol_del_proyecto(self):
        ProyectoMiembro.objects.filter(proyecto_id=3, usuario_id=LUIS).update(rol='lider')
        self.entrar(LUIS)
        en_miembro = self.client.get('/api/agente/sugerencias/?proyecto=1').json()['sugerencias']
        en_lider = self.client.get('/api/agente/sugerencias/?proyecto=3').json()['sugerencias']
        self.assertNotIn('presupuesto', [s['id'] for s in en_miembro])
        self.assertIn('presupuesto', [s['id'] for s in en_lider])
