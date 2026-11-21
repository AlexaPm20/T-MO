"""Saludo de encendido del StickS3: frases con el nombre del dueño, audios en caché y versión en la señal."""
import hashlib
import tempfile
from pathlib import Path
from unittest import mock

from django.core.cache import cache
from rest_framework.test import APIClient

from comun.tests import ApiTestCase
from usuarios.models import Usuario

from . import saludo, voz
from .models import Agente


class SaludoStick(ApiTestCase):
    def setUp(self):
        cache.clear()
        self.carpeta = Path(tempfile.mkdtemp())
        self.enterContext(mock.patch.object(saludo, 'CACHE', self.carpeta))
        self.enterContext(mock.patch.object(voz, 'en_pausa', return_value=False))
        self.hablar = self.enterContext(mock.patch.object(voz, 'hablar', side_effect=lambda texto: iter([texto.encode(), b'\x00\x01'])))
        self.agente = Agente.objects.select_related('usuario').get(pk=1)
        clave = self.agente.generar_clave()
        self.agente.save(update_fields=['clave_hash'])
        self.stick = APIClient()
        self.stick.credentials(HTTP_AUTHORIZATION=f'Dispositivo {self.agente.identificador_dispositivo}:{clave}')

    def test_frases_con_el_nombre_y_cuatro_franjas(self):
        textos = dict(saludo.textos(self.agente))
        nombre = self.agente.usuario.nombre_pila
        self.assertEqual(set(textos), {'manana', 'tarde', 'noche', 'general'})
        self.assertEqual(textos['manana'], f'¡Buenos días, {nombre}! Tmo-T AI listo para ayudarte.')
        self.assertTrue(all(nombre in t and 'Tmo-T AI' in t for t in textos.values()))

    def test_lista_y_audios_verificables_y_en_cache(self):
        r = self.stick.get('/api/dispositivo/saludo/')
        self.assertEqual(r.status_code, 200)
        datos = r.json()
        self.assertEqual(datos['version'], saludo.version(self.agente))
        self.assertEqual([s['franja'] for s in datos['saludos']], ['manana', 'tarde', 'noche', 'general'])
        self.assertEqual(self.hablar.call_count, 4)
        for s in datos['saludos']:
            audio = self.stick.get(f'/api/dispositivo/saludo/audio/?franja={s["franja"]}')
            self.assertEqual(audio.status_code, 200)
            self.assertEqual(audio['Content-Type'], 'application/octet-stream')
            self.assertEqual(int(audio['Content-Length']), s['tamano'])
            self.assertEqual(hashlib.sha256(audio.content).hexdigest(), s['sha256'])
        # Ya en caché: no se vuelve a generar
        self.assertEqual(self.hablar.call_count, 4)

    def test_la_version_cambia_con_el_nombre(self):
        antes = saludo.version(self.agente)
        Usuario.objects.filter(pk=self.agente.usuario_id).update(nombre_pila='Otro')
        self.agente.refresh_from_db()
        self.agente.usuario.refresh_from_db()
        self.assertNotEqual(saludo.version(self.agente), antes)

    def test_la_senal_entrega_la_version(self):
        r = self.stick.post('/api/dispositivo/conexion/', {}, format='json')
        self.assertEqual(r.json()['saludo_version'], saludo.version(self.agente))
        self.hablar.assert_not_called()  # la señal no genera audio

    def test_voz_no_disponible_responde_503(self):
        with mock.patch.object(voz, 'en_pausa', return_value=True):
            r = self.stick.get('/api/dispositivo/saludo/')
        self.assertEqual((r.status_code, r.json()['codigo']), (503, 'voz_en_pausa'))
        self.hablar.side_effect = voz.VozNoDisponible('voz_ocupada', 'Ocupada')
        r = self.stick.get('/api/dispositivo/saludo/audio/?franja=tarde')
        self.assertEqual((r.status_code, r.json()['codigo']), (503, 'voz_ocupada'))
        self.assertFalse(any(self.carpeta.iterdir()))  # nada a medias en la caché

    def test_franja_invalida_y_sin_autenticacion(self):
        self.assertEqual(self.stick.get('/api/dispositivo/saludo/audio/?franja=madrugada').status_code, 400)
        self.assertEqual(APIClient().get('/api/dispositivo/saludo/').status_code, 401)
