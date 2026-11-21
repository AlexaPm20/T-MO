"""Dictado desde el navegador: la grabación se transcribe aparte y solo regresa el texto."""
import fcntl
import json
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile

from comun.tests import ApiTestCase

from . import voz, voz_navegador

RUTA = '/api/agente/voz/transcribir/'


class DictadoNavegador(ApiTestCase):
    def setUp(self):
        cache.clear()
        self.entrar(1)

    def enviar(self, contenido=bytes(4096), tipo='audio/webm'):
        audio = SimpleUploadedFile('peticion.webm', contenido, content_type=tipo)
        return self.client.post(RUTA, {'audio': audio}, format='multipart')

    def con_salida(self, salida):
        """Simula al transcriptor respondiendo con el JSON indicado y regresa el simulacro de subprocess.run."""
        self.enterContext(mock.patch('agente.voz_navegador._instalada', return_value=Path(sys.executable)))
        run = self.enterContext(mock.patch('agente.voz_navegador.subprocess.run'))
        run.return_value = SimpleNamespace(stdout=json.dumps(salida).encode())
        return run

    def test_exige_sesion(self):
        from rest_framework.test import APIClient

        audio = SimpleUploadedFile('peticion.webm', bytes(4096), content_type='audio/webm')
        self.assertEqual(APIClient().post(RUTA, {'audio': audio}, format='multipart').status_code, 401)

    def test_valida_formato_y_tamano(self):
        with mock.patch('agente.voz_navegador.transcribir') as transcribir:
            self.assertEqual(self.client.post(RUTA, {}, format='multipart').status_code, 400)
            self.assertEqual(self.enviar(tipo='audio/wav').status_code, 415)
            self.assertEqual(self.enviar(bytes(100)).status_code, 400)
            self.assertEqual(self.enviar(bytes(voz_navegador.MAX_BYTES + 1)).status_code, 400)
        transcribir.assert_not_called()

    def test_acepta_tipo_con_codec(self):
        run = self.con_salida({'texto': 'hola'})
        r = self.enviar(tipo='audio/ogg;codecs=opus')
        self.assertEqual((r.status_code, r.json()), (200, {'texto': 'hola'}))
        run.assert_called_once()

    def test_regresa_el_texto_corregido_con_el_vocabulario(self):
        self.con_salida({'texto': '¿Cuáles son mis proyectos?', 'memoria_mb': 300})
        with mock.patch('agente.voz_navegador.vocabulario.corregir', return_value='corregido') as corregir:
            r = self.enviar()
        self.assertEqual((r.status_code, r.json()), (200, {'texto': 'corregido'}))
        corregir.assert_called_once()

    def test_sin_voz_regresa_texto_vacio(self):
        self.con_salida({'texto': ''})
        self.assertEqual(self.enviar().json(), {'texto': ''})

    def test_grabacion_danada_o_larga(self):
        run = self.con_salida({'error': 'formato'})
        r = self.enviar()
        self.assertEqual((r.status_code, r.json()['codigo']), (400, 'voz_grabacion'))
        run.return_value = SimpleNamespace(stdout=b'{"error": "duracion"}')
        self.assertIn('25 segundos', self.enviar().json()['detail'])

    def test_se_pausa_en_despliegues(self):
        with mock.patch('agente.voz_navegador.transcribir') as transcribir, \
                mock.patch('agente.puente.pausada', return_value=True):
            r = self.enviar()
        self.assertEqual((r.status_code, r.json()['codigo']), (503, 'voz_en_pausa'))
        transcribir.assert_not_called()

    def test_avisa_si_la_voz_no_esta_instalada(self):
        with mock.patch.dict('os.environ', {'VOZ_PYTHON': '/no/existe/python'}):
            r = self.enviar()
        self.assertEqual((r.status_code, r.json()['codigo']), (503, 'voz_no_instalada'))

    def test_comparte_el_turno_con_la_voz_del_stick(self):
        run = self.con_salida({'texto': 'hola'})
        with open(voz.CANDADO, 'w') as candado:
            fcntl.flock(candado, fcntl.LOCK_EX)
            r = self.enviar()
        self.assertEqual((r.status_code, r.json()['codigo']), (503, 'voz_ocupada'))
        run.assert_not_called()

    def test_falla_del_proceso(self):
        run = self.con_salida({})
        run.side_effect = OSError
        r = self.enviar()
        self.assertEqual((r.status_code, r.json()['codigo']), (503, 'voz_error'))
