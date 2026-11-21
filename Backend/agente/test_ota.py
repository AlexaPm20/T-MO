"""Apariencia del Stick desde la web y actualización de firmware por Wi-Fi (OTA)."""
import hashlib
from datetime import timedelta
from unittest import mock

from django.core.cache import cache
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.test import APIClient

from comun.tests import ApiTestCase

from . import firmware
from .models import Agente


class StickConClave(ApiTestCase):
    def setUp(self):
        cache.clear()
        self.entrar(1)
        self.agente = Agente.objects.get(usuario_id=1)
        clave = self.agente.generar_clave()
        self.agente.save(update_fields=['clave_hash'])
        self.stick = APIClient()
        self.stick.credentials(HTTP_AUTHORIZATION=f'Dispositivo {self.agente.identificador_dispositivo}:{clave}')

    def senal(self, cuerpo=None):
        return self.stick.post('/api/dispositivo/conexion/', cuerpo or {}, format='json').json()


class Apariencia(StickConClave):
    def test_colores_animaciones_y_hora(self):
        r = self.client.patch('/api/agente/ajustes/', {'fondo': '#1d4ed8', 'color': '#fde68a', 'animaciones': False,
                                                       'hora': False, 'carita': 'consola'}, format='json')
        self.assertEqual(r.status_code, 200)
        ajustes = self.senal()['ajustes']
        self.assertEqual((ajustes['fondo'], ajustes['color'], ajustes['animaciones'], ajustes['hora'], ajustes['carita']),
                         ('#1D4ED8', '#FDE68A', False, False, 'consola'))

    def test_zona_horaria_opcional(self):
        self.assertIsNone(self.senal()['ajustes']['zona_minutos'])
        self.assertEqual(self.client.patch('/api/agente/ajustes/', {'zona_minutos': -360}, format='json').status_code, 200)
        self.assertEqual(self.senal()['ajustes']['zona_minutos'], -360)
        self.assertEqual(self.client.patch('/api/agente/ajustes/', {'zona_minutos': 900}, format='json').status_code, 400)
        self.client.patch('/api/agente/ajustes/', {'zona_minutos': None}, format='json')
        self.assertIsNone(self.senal()['ajustes']['zona_minutos'])

    def test_valida_colores_en_api_y_base(self):
        for malo in ('azul', '#12345', '#GGGGGG'):
            self.assertEqual(self.client.patch('/api/agente/ajustes/', {'fondo': malo}, format='json').status_code, 400)
        with self.assertRaises(IntegrityError), transaction.atomic():
            Agente.objects.filter(pk=self.agente.pk).update(color='#fff')


class ActualizacionPorWifi(StickConClave):
    def test_firmware_para_el_stick(self):
        r = self.stick.get('/api/dispositivo/firmware/').json()
        self.assertEqual(r['version'], firmware.version())
        puente = next(a for a in r['archivos'] if a['ruta'] == 'tmo/puente.py')
        archivo = self.stick.get('/api/dispositivo/firmware/archivo/', {'ruta': 'tmo/puente.py'})
        self.assertEqual(archivo['Content-Type'], 'application/octet-stream')
        self.assertEqual(int(archivo['Content-Length']), puente['tamano'])
        self.assertEqual(hashlib.sha256(archivo.content).hexdigest(), puente['sha256'])
        self.assertFalse(any('secrets' in a['ruta'] for a in r['archivos']))

    def test_no_entrega_rutas_fuera_de_la_lista(self):
        for ruta in ('secrets.py', '../manage.py', '/etc/passwd', 'tmo/../../Backend/.env', ''):
            self.assertEqual(self.stick.get('/api/dispositivo/firmware/archivo/', {'ruta': ruta}).status_code, 404)
        self.assertEqual(APIClient().get('/api/dispositivo/firmware/').status_code, 401)

    def test_flujo_de_actualizacion(self):
        actual = firmware.version()
        self.senal({'version': 'viejo0000000'})
        r = self.client.get('/api/agente/').json()
        self.assertEqual((r['version_firmware'], r['firmware_disponible']), ('viejo0000000', actual))

        with mock.patch('agente.puente.puede_ser_puente', return_value=False), \
                mock.patch('agente.puente.time.sleep'), mock.patch('agente.puente.ESPERA_TOMAR', 0):
            self.assertEqual(self.client.post('/api/agente/actualizar/').status_code, 200)
            self.assertEqual(self.stick.get('/api/dispositivo/puente/tomar/').status_code, 205)
        self.assertEqual(self.senal({'version': 'viejo0000000'})['actualizar'], {'version': actual})

        # Al reportar la versión vigente se limpia y ya no se pide
        self.assertIsNone(self.senal({'version': actual})['actualizar'])
        self.assertFalse(Agente.objects.get(pk=self.agente.pk).actualizar_pendiente)
        self.assertEqual(self.client.post('/api/agente/actualizar/').status_code, 400)  # ya está al día

    def test_error_de_actualizacion(self):
        self.senal({'version': 'viejo0000000'})
        self.client.post('/api/agente/actualizar/')
        self.senal({'version': 'viejo0000000', 'error_actualizacion': 'sha256 distinto en tmo/voz.py'})
        r = self.client.get('/api/agente/').json()
        self.assertEqual((r['actualizar_pendiente'], r['error_actualizacion']), (False, 'sha256 distinto en tmo/voz.py'))
        self.assertIsNone(self.senal({'version': 'viejo0000000'})['actualizar'])

    def test_solo_con_el_stick_en_linea(self):
        self.senal({'version': 'viejo0000000'})
        Agente.objects.filter(pk=self.agente.pk).update(ultima_conexion=timezone.now() - timedelta(minutes=5))
        self.assertEqual(self.client.post('/api/agente/actualizar/').status_code, 400)

