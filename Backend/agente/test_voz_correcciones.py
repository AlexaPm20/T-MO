"""Correcciones de voz, prueba de frases y muestras de calibración."""
import tempfile
from pathlib import Path
from types import SimpleNamespace

from django.test import override_settings

from . import vocabulario
from .models import CorreccionVoz
from .test_flujos import Flujos
from .tests import ELIAS, MAURICIO
from .voz import guardar_muestra


class CorreccionesVozAPI(Flujos):
    def setUp(self):
        super().setUp()
        from usuarios.models import Usuario
        Usuario.objects.filter(pk=ELIAS).update(admin_agente=True)
        self.entrar(ELIAS)

    def test_crear_editar_y_borrar(self):
        r = self.client.post('/api/agente/consola/correcciones/',
                             {'dice': 'dice malo', 'debe_decir': 'dice bueno'}, format='json')
        self.assertEqual(r.status_code, 201, r.content)
        c = CorreccionVoz.objects.get(dice_normal='dice malo')
        self.assertEqual((c.dice_normal, c.debe_decir, c.activa), ('dice malo', 'dice bueno', True))
        r = self.client.patch(f'/api/agente/consola/correcciones/{c.pk}/', {'activa': False}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertFalse(CorreccionVoz.objects.get(dice_normal='dice malo').activa)
        self.assertEqual(self.client.delete(f'/api/agente/consola/correcciones/{c.pk}/').status_code, 204)

    def test_no_permite_iguales_ni_vacias(self):
        self.assertEqual(self.client.post('/api/agente/consola/correcciones/',
                                          {'dice': 'texto igual', 'debe_decir': 'texto igual'}, format='json').status_code, 400)
        self.assertEqual(self.client.post('/api/agente/consola/correcciones/',
                                          {'dice': 'texto igual', 'debe_decir': ''}, format='json').status_code, 400)

    def test_solo_admin(self):
        self.entrar(MAURICIO)
        self.assertEqual(self.client.get('/api/agente/consola/correcciones/').status_code, 403)

    def test_probar_frase(self):
        CorreccionVoz.objects.create(dice='frase rara', dice_normal='frase rara', debe_decir='frase buena', activa=True)
        r = self.client.post('/api/agente/consola/voz/probar/', {'texto': 'frase rara un aviso'}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()['corregido'], 'frase buena un aviso')


class CorreccionesVozTexto(Flujos):
    def test_aplica_la_correccion_y_cuenta_el_uso(self):
        c = CorreccionVoz.objects.create(dice='frase rara', dice_normal='frase rara', debe_decir='frase buena', activa=True)
        texto = vocabulario.corregir('frase rara un aviso', self.usuario())
        self.assertEqual(texto, 'frase buena un aviso')
        self.assertEqual(CorreccionVoz.objects.get(pk=c.pk).usos, 1)
        c.activa = False
        c.save(update_fields=['activa'])
        self.assertEqual(vocabulario.corregir('frase rara un aviso', self.usuario()), 'frase rara un aviso')

    def usuario(self):
        from usuarios.models import Usuario
        return Usuario.objects.get(pk=ELIAS)


class MuestrasVoz(Flujos):
    def setUp(self):
        super().setUp()
        from usuarios.models import Usuario
        Usuario.objects.filter(pk=ELIAS).update(admin_agente=True)
        self.entrar(ELIAS)

    def test_guardar_muestra_y_listarla(self):
        with tempfile.TemporaryDirectory() as carpeta, override_settings(VOZ_GUARDAR_MUESTRAS=True, VOZ_MUESTRAS_DIR=carpeta):
            request = SimpleNamespace(user=self.usuario(), auth=SimpleNamespace(identificador_dispositivo='stick-1'))
            guardar_muestra(request, b'\x00\x00' * 800, 'hola', 'ola', 123)
            archivos = list(Path(carpeta).glob('*'))
            self.assertEqual(len(archivos), 2)
            datos = self.client.get('/api/agente/consola/voz/muestras/').json()
            self.assertEqual(len(datos), 1)
            self.assertEqual(datos[0]['texto'], 'hola')
            self.assertTrue(datos[0]['audio_b64'])

    def test_sin_bandera_no_guarda(self):
        with tempfile.TemporaryDirectory() as carpeta, override_settings(VOZ_GUARDAR_MUESTRAS=False, VOZ_MUESTRAS_DIR=carpeta):
            request = SimpleNamespace(user=self.usuario(), auth=None)
            guardar_muestra(request, b'\x00\x00' * 10, 'hola', 'ola', 10)
            self.assertFalse(list(Path(carpeta).glob('*')))

    def test_borra_una_muestra_con_su_audio(self):
        with tempfile.TemporaryDirectory() as carpeta, override_settings(VOZ_GUARDAR_MUESTRAS=True, VOZ_MUESTRAS_DIR=carpeta):
            request = SimpleNamespace(user=self.usuario(), auth=None)
            guardar_muestra(request, b'\x00\x00' * 800, 'hola', 'ola', 123)
            nombre = next(Path(carpeta).glob('*.json')).stem
            r = self.client.delete(f'/api/agente/consola/voz/muestras/{nombre}/audio/')
            self.assertEqual(r.status_code, 204, r.content)
            self.assertFalse(list(Path(carpeta).glob('*')))

    def test_borra_todas_las_muestras(self):
        with tempfile.TemporaryDirectory() as carpeta, override_settings(VOZ_GUARDAR_MUESTRAS=True, VOZ_MUESTRAS_DIR=carpeta):
            request = SimpleNamespace(user=self.usuario(), auth=None)
            guardar_muestra(request, b'\x00\x00' * 800, 'hola', 'ola', 123)
            guardar_muestra(request, b'\x00\x00' * 800, 'adiós', 'adios', 120)
            r = self.client.delete('/api/agente/consola/voz/muestras/')
            self.assertEqual(r.status_code, 200, r.content)
            self.assertEqual(r.json()['borradas'], 2)
            self.assertFalse(list(Path(carpeta).glob('*')))

    def usuario(self):
        from usuarios.models import Usuario
        return Usuario.objects.get(pk=ELIAS)
