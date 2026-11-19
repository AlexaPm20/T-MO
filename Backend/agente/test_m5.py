from unittest.mock import patch

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

from .models import AccionAgente, Agente, ConversacionAgente, PreguntaAgente
from .tests import LUIS, MAURICIO, ToolsTestCase

RAIZ = '/api/dispositivo/m5/'
VINCULAR = '/api/agente/m5/vincular/'
PROYECTO = '/api/agente/m5/proyecto/'
IDENTIFICADOR = 'M5S3-000000000ABC'


class M5Portatil(ToolsTestCase):
    def setUp(self):
        super().setUp()
        cache.clear()
        self.anonimo = APIClient()
        self.entrar(MAURICIO)
        Agente.objects.filter(usuario_id__in=[MAURICIO, LUIS]).delete()

    def test_http_solo_en_red_privada_habilitada(self):
        datos = {'identificador': IDENTIFICADOR}
        with patch.dict('os.environ', {'M5_PERMITIR_HTTP_LOCAL': '0'}):
            self.assertEqual(self.anonimo.post(RAIZ + 'iniciar/', datos, format='json',
                                              HTTP_HOST='127.0.0.1').status_code, 403)
        with patch.dict('os.environ', {'M5_PERMITIR_HTTP_LOCAL': '1'}):
            self.assertEqual(self.anonimo.post(RAIZ + 'iniciar/', datos, format='json',
                                              HTTP_HOST='127.0.0.1').status_code, 201)
            self.assertEqual(self.anonimo.post(RAIZ + 'iniciar/', datos, format='json',
                                              REMOTE_ADDR='8.8.8.8', HTTP_HOST='127.0.0.1').status_code, 403)

    def test_vincula_consulta_por_voz_y_revoca(self):
        inicio = self.anonimo.post(RAIZ + 'iniciar/', {'identificador': IDENTIFICADOR}, secure=True, format='json')
        self.assertEqual(inicio.status_code, 201)
        pairing = inicio.json()
        token = {'token': pairing['token']}
        self.assertEqual(self.anonimo.post(RAIZ + 'estado/', token, secure=True, format='json').status_code, 204)
        datos = {'codigo': pairing['codigo'], 'nombre': 'Mi Stick'}
        self.assertEqual(self.anonimo.post(VINCULAR, datos, secure=True, format='json').status_code, 401)
        reclamo = self.client.post(VINCULAR, datos, secure=True, format='json')
        self.assertEqual(reclamo.status_code, 201, reclamo.json())
        entrega = self.anonimo.post(RAIZ + 'estado/', token, secure=True, format='json')
        self.assertEqual(entrega.status_code, 200)
        clave = entrega.json()['clave']
        self.assertTrue(Agente.objects.get(usuario_id=MAURICIO).verificar_clave(clave))
        auth = {'HTTP_AUTHORIZATION': f'Dispositivo {IDENTIFICADOR}:{clave}'}
        self.assertEqual(self.anonimo.post(RAIZ + 'conexion/', secure=True, **auth).status_code, 204)
        self.assertEqual(self.anonimo.post('/api/dispositivo/entrada/', {'texto': 'asigna una actividad'},
                                           secure=True, **auth).status_code, 403)
        self.assertEqual(self.anonimo.get('/api/dispositivo/puente/tomar/', secure=True, **auth).status_code, 403)
        self.assertEqual(self.anonimo.post(RAIZ + 'estado/', token, secure=True, format='json').status_code, 404)
        self.assertEqual(self.client.put(PROYECTO, {'proyecto': 2}, secure=True, format='json').status_code, 404)
        self.assertEqual(self.client.put(PROYECTO, {'proyecto': 1}, secure=True, format='json').status_code, 204)

        def enviar():
            return self.anonimo.post(RAIZ + 'voz/', {'audio': SimpleUploadedFile('voz.wav', b'audio', 'audio/wav')},
                                     secure=True, HTTP_AUTHORIZATION=f'Dispositivo {IDENTIFICADOR}:{clave}')

        with patch('agente.voz.transcribir_local', return_value='Que vence esta semana'):
            respuesta = enviar()
        self.assertEqual(respuesta.status_code, 200)
        self.assertIn('respuesta', respuesta.json())
        audio = RAIZ + f"audio/{respuesta.json()['turno_id']}/"
        ajeno = ConversacionAgente.objects.create(usuario_id=MAURICIO, titulo='Otro chat').turnos.create(
            mensaje='Privado', resultado={'respuesta': 'Otra respuesta'},
        )
        self.assertEqual(self.anonimo.get(RAIZ + f'audio/{ajeno.pk}/', secure=True, **auth).status_code, 404)
        with patch('agente.sintesis.sintetizar', return_value=b'wav'):
            wav = self.anonimo.get(audio, secure=True, **auth)
            self.assertEqual((wav.status_code, wav['Content-Type'], wav.content), (200, 'audio/wav', b'wav'))
        with patch('agente.sintesis.sintetizar', return_value=None):
            self.assertEqual(self.anonimo.get(audio, secure=True, **auth).status_code, 204)
        agente = Agente.objects.get(usuario_id=MAURICIO)
        self.assertIsNotNone(agente.conversacion_m5)
        self.assertTrue(PreguntaAgente.objects.filter(usuario_id=MAURICIO, canal='m5').exists())
        acciones = AccionAgente.objects.count()
        with patch('agente.voz.transcribir_local', return_value='Crea una actividad llamada Prueba en el proyecto activo'):
            self.assertEqual(enviar().status_code, 200)
        self.assertEqual(AccionAgente.objects.count(), acciones)

        self.assertEqual(self.client.delete('/api/agente/', secure=True).status_code, 204)
        self.assertEqual(self.anonimo.get(audio, secure=True, **auth).status_code, 401)
        self.assertEqual(enviar().status_code, 401)
        self.entrar(LUIS)
        nuevo = self.anonimo.post(RAIZ + 'iniciar/', {'identificador': IDENTIFICADOR}, secure=True, format='json')
        self.assertEqual(nuevo.status_code, 201)
        self.assertEqual(self.client.post(VINCULAR, {'codigo': nuevo.json()['codigo'], 'nombre': 'Stick de Luis'},
                                          secure=True, format='json').status_code, 201)
        self.assertEqual(enviar().status_code, 401)
        nueva_clave = self.anonimo.post(RAIZ + 'estado/', {'token': nuevo.json()['token']},
                                        secure=True, format='json').json()['clave']
        self.assertNotEqual(clave, nueva_clave)
        self.assertTrue(Agente.objects.get(usuario_id=LUIS).verificar_clave(nueva_clave))
