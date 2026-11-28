"""Pruebas de la escena compartida: cada persona publica y los integrantes leen."""
from datetime import timedelta

from django.utils import timezone

from comun.tests import ApiTestCase

from .models import EscenaProyecto

ELIAS, LUIS, ALEXA, MAURICIO = 1, 2, 3, 4


class OficinaEscena(ApiTestCase):
    def setUp(self):
        super().setUp()
        self.url = '/api/agente/oficina/1/escena/'
        self.entrar(MAURICIO)

    def test_publicar_y_leer_la_propia_posicion(self):
        r = self.client.post(self.url, {
            'x': 44.5, 'y': 61.2, 'pose': 'camina', 'estado': 'Caminando', 'modo': 'automatico',
            'globo': 'Voy al café', 'mira': 1.2, 'dormido': False,
        }, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual((r.json()['x'], r.json()['y']), (44.5, 61.2))

        lectura = self.client.get(self.url)
        self.assertEqual(lectura.status_code, 200)
        fila = next(a for a in lectura.json()['actores'] if a['usuario'] == MAURICIO)
        self.assertEqual((fila['x'], fila['y'], fila['pose']), (44.5, 61.2, 'camina'))
        self.assertTrue(fila['actualizado'])

    def test_otro_integrante_ve_la_posicion_y_no_puede_pisar_al_dueño(self):
        self.client.post(self.url, {'x': 10, 'y': 20, 'pose': 'pie'}, format='json')
        self.entrar(ELIAS)
        lectura = self.client.get(self.url).json()
        fila = next(a for a in lectura['actores'] if a['usuario'] == MAURICIO)
        self.assertEqual((fila['x'], fila['y']), (10, 20))

        # El cuerpo no puede declarar el usuario: siempre se guarda el de la sesión.
        r = self.client.post(self.url, {'usuario': MAURICIO, 'x': 90, 'y': 90, 'pose': 'pie'}, format='json')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()['usuario'], ELIAS)
        lectura = self.client.get(self.url).json()
        mauricio = next(a for a in lectura['actores'] if a['usuario'] == MAURICIO)
        elias = next(a for a in lectura['actores'] if a['usuario'] == ELIAS)
        self.assertEqual((mauricio['x'], mauricio['y']), (10, 20))
        self.assertEqual((elias['x'], elias['y']), (90, 90))

    def test_posicion_invalida_y_proyecto_ajeno(self):
        r = self.client.post(self.url, {'x': -1, 'y': 20, 'pose': 'pie'}, format='json')
        self.assertEqual(r.status_code, 400)
        r = self.client.post(self.url, {'x': 20, 'y': 101, 'pose': 'pie'}, format='json')
        self.assertEqual(r.status_code, 400)

        # Mauricio no pertenece al proyecto 2.
        r = self.client.get('/api/agente/oficina/2/escena/')
        self.assertEqual(r.status_code, 403)
        r = self.client.post('/api/agente/oficina/2/escena/', {'x': 10, 'y': 10, 'pose': 'pie'}, format='json')
        self.assertEqual(r.status_code, 403)

    def test_requiere_sesion(self):
        from rest_framework.test import APIClient
        anonimo = APIClient()
        self.assertEqual(anonimo.get(self.url).status_code, 401)
        self.assertEqual(anonimo.post(self.url, {'x': 10, 'y': 10}, format='json').status_code, 401)


class EscenaCompartida(ApiTestCase):
    """El director publica una sola instantánea para todos; el préstamo vence si se desconecta."""

    def setUp(self):
        super().setUp()
        self.url = '/api/agente/oficina/1/escena/'
        self.director = f'{self.url}director/'
        self.posiciones = f'{self.url}director/posiciones/'
        self.entrar(MAURICIO)

    def test_solo_un_navegador_es_director_y_su_instantanea_la_ven_los_demas(self):
        r = self.client.post(self.director, {'sesion': 'm1'}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertTrue(r.json()['es_director'])
        self.assertEqual(r.json()['director'], MAURICIO)

        self.entrar(ELIAS)
        r = self.client.post(self.director, {'sesion': 'e1'}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertFalse(r.json()['es_director'])
        self.assertEqual(r.json()['director'], MAURICIO)

        self.entrar(MAURICIO)
        r = self.client.post(self.posiciones, {'sesion': 'm1', 'actores': [
            {'actor': 'persona-1', 'x': 31, 'y': 42, 'pose': 'camina', 'estado': 'Caminando'},
            {'actor': 'mascota-luna', 'x': 72.5, 'y': 18.5, 'pose': 'sentado', 'estado': 'Descansando'},
        ]}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()['actores'], 2)

        self.entrar(ELIAS)
        datos = self.client.get(self.url).json()
        self.assertEqual(datos['compartida']['director'], MAURICIO)
        escena = {a['actor']: a for a in datos['compartida']['actores']}
        self.assertEqual((escena['persona-1']['x'], escena['persona-1']['y']), (31, 42))
        self.assertEqual(escena['mascota-luna']['pose'], 'sentado')

    def test_un_director_vencido_pierde_el_turno_y_no_puede_publicar(self):
        self.client.post(self.director, {'sesion': 'm1'}, format='json')
        self.entrar(ELIAS)
        self.assertFalse(self.client.post(self.director, {'sesion': 'e1'}, format='json').json()['es_director'])

        fila = EscenaProyecto.objects.get(proyecto_id=1)
        fila.latido = timezone.now() - timedelta(seconds=30)
        fila.save(update_fields=['latido'])

        r = self.client.post(self.director, {'sesion': 'e1'}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertTrue(r.json()['es_director'])
        self.assertEqual(r.json()['director'], ELIAS)

        self.entrar(MAURICIO)
        r = self.client.post(self.posiciones, {'sesion': 'm1', 'actores': [
            {'actor': 'persona-4', 'x': 20, 'y': 20, 'pose': 'pie'},
        ]}, format='json')
        self.assertEqual(r.status_code, 409, r.content)

    def test_dos_dispositivos_de_la_misma_cuenta_no_dirigen_a_la_vez(self):
        r = self.client.post(self.director, {'sesion': 'telefono'}, format='json')
        self.assertTrue(r.json()['es_director'])
        r = self.client.post(self.director, {'sesion': 'laptop'}, format='json')
        self.assertFalse(r.json()['es_director'])
        r = self.client.post(self.posiciones, {'sesion': 'laptop', 'actores': [
            {'actor': 'persona-4', 'x': 10, 'y': 10, 'pose': 'pie'},
        ]}, format='json')
        self.assertEqual(r.status_code, 409, r.content)
        r = self.client.post(self.posiciones, {'sesion': 'telefono', 'actores': [
            {'actor': 'persona-4', 'x': 10, 'y': 10, 'pose': 'pie'},
        ]}, format='json')
        self.assertEqual(r.status_code, 200, r.content)

    def test_la_instantanea_descarta_posiciones_invalidas(self):
        self.client.post(self.director, {'sesion': 'm1'}, format='json')
        r = self.client.post(self.posiciones, {'sesion': 'm1', 'actores': [
            {'actor': 'persona-4', 'x': 80, 'y': 90, 'estado': 'x' * 200},
            {'actor': '', 'x': 10, 'y': 10},
            {'actor': 'persona-3', 'x': 'no-es-numero', 'y': 20},
        ]}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()['actores'], 1)
        fila = EscenaProyecto.objects.get(proyecto_id=1)
        actor = fila.snapshot['actores'][0]
        self.assertEqual(actor['estado'][:80], 'x' * 80)
        self.assertEqual((actor['x'], actor['y']), (80, 90))
