"""Consola: marcar preguntas como no entendidas sin borrarlas ni convertirlas en guías."""
from usuarios.models import Usuario

from .models import PreguntaAgente
from .tests import ELIAS, ToolsTestCase


class PreguntasNoEntendidas(ToolsTestCase):
    def setUp(self):
        super().setUp()
        Usuario.objects.filter(pk=ELIAS).update(admin_agente=True)
        self.entrar(ELIAS)
        PreguntaAgente.objects.all().delete()
        self.pregunta = PreguntaAgente.objects.create(
            usuario_id=ELIAS, mensaje='que a ti les tengo penido.', respuesta='No entendí.', via=PreguntaAgente.Via.FUERA)
        self.otra = PreguntaAgente.objects.create(
            usuario_id=ELIAS, mensaje='¿Cómo creo una actividad?', respuesta='Abre Actividades.', via=PreguntaAgente.Via.ATAJO)

    def marcar(self, pregunta, valor):
        return self.client.patch(f'/api/agente/consola/registro/{pregunta.pk}/no_entendida/',
                                 {'no_entendida': valor}, format='json')

    def test_marca_y_desmarca_sin_borrar(self):
        r = self.marcar(self.otra, True)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertTrue(r.json()['no_entendida'])
        self.otra.refresh_from_db()
        self.assertTrue(self.otra.no_entendida)
        self.assertTrue(PreguntaAgente.objects.filter(pk=self.otra.pk).exists())

        r = self.marcar(self.otra, False)
        self.assertEqual(r.status_code, 200, r.content)
        self.otra.refresh_from_db()
        self.assertFalse(self.otra.no_entendida)

    def test_filtro_solo_no_entendidas(self):
        self.marcar(self.otra, True)
        r = self.client.get('/api/agente/consola/registro/?no_entendida=1')
        self.assertEqual(r.status_code, 200, r.content)
        ids = {p['id'] for p in r.json()['preguntas']}
        self.assertEqual(ids, {self.pregunta.pk, self.otra.pk})

    def test_el_resumen_las_cuenta_como_no_entendidas(self):
        self.marcar(self.otra, True)
        r = self.client.get('/api/agente/consola/resumen/')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()['no_entendidas'], 2)

    def test_solo_acepta_booleano(self):
        r = self.marcar(self.otra, 'sí')
        self.assertEqual(r.status_code, 400, r.content)

    def test_guia_posible_solo_para_peticiones_de_pasos(self):
        r = self.client.get('/api/agente/consola/registro/')
        self.assertEqual(r.status_code, 200, r.content)
        filas = {p['id']: p for p in r.json()['preguntas']}
        self.assertFalse(filas[self.pregunta.pk]['guia_posible'])
        self.assertTrue(filas[self.otra.pk]['guia_posible'])

    def test_guias_incluidas_traen_comando(self):
        r = self.client.get('/api/agente/consola/guias/incluidas/')
        self.assertEqual(r.status_code, 200, r.content)
        guias = {g['id']: g for g in r.json()}
        self.assertIn('actividad', guias)
        self.assertEqual(guias['actividad']['comando'], 'Guía: Crear, asignar o editar una actividad')
        self.assertIn('Cómo creo una actividad', guias['actividad']['ejemplo'])

    def test_las_respuestas_incluidas_no_se_borran_y_las_personalizadas_si(self):
        incluidas = self.client.get('/api/agente/consola/banco/incluidas/').json()
        self.assertTrue(incluidas)
        self.assertTrue(all('id' not in fila for fila in incluidas))
        self.assertEqual(self.client.delete('/api/agente/consola/banco/incluidas/').status_code, 405)

        creada = self.client.post('/api/agente/consola/banco/',
                                  {'pregunta': 'pregunta temporal de prueba', 'respuesta': 'respuesta temporal'},
                                  format='json')
        self.assertEqual(creada.status_code, 201, creada.content)
        self.assertEqual(self.client.delete(f'/api/agente/consola/banco/{creada.json()["id"]}/').status_code, 204)
