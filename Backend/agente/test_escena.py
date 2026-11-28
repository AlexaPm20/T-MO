"""Pruebas de la escena compartida: cada persona publica y los integrantes leen."""
from comun.tests import ApiTestCase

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
