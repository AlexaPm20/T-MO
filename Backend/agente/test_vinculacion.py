"""Vinculación del StickS3 con un código de 6 dígitos desde la web, y sus ajustes de volumen y carita."""
from datetime import timedelta

from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APIClient

from comun.tests import ApiTestCase

from .models import Agente, VinculacionDispositivo

AJUSTES_NUEVOS = {'volumen': 70, 'carita': 'consola', 'fondo': '#0B1220', 'color': '#FFFFFF', 'animaciones': True,
                  'hora': True, 'zona_minutos': None}

ID_NUEVO = 'm5s3-nuevo01'


class VinculacionStick(ApiTestCase):
    def setUp(self):
        cache.clear()
        self.stick = APIClient()

    def iniciar(self, identificador=ID_NUEVO):
        return self.stick.post('/api/dispositivo/vincular/iniciar/', {'identificador': identificador}, format='json')

    def estado(self, codigo, identificador=ID_NUEVO):
        return self.stick.post('/api/dispositivo/vincular/estado/', {'identificador': identificador, 'codigo': codigo},
                               format='json')

    def vincular(self, codigo, usuario=3):
        self.entrar(usuario)
        return self.client.post('/api/agente/vincular/', {'codigo': codigo}, format='json')

    def test_flujo_completo_entrega_la_clave_una_sola_vez(self):
        r = self.iniciar()
        self.assertEqual(r.status_code, 200)
        codigo = r.json()['codigo']
        self.assertRegex(codigo, r'^\d{6}$')
        self.assertEqual(r.json()['expira_en'], 600)
        self.assertEqual(self.estado(codigo).json(), {'estado': 'pendiente'})

        r = self.vincular(codigo)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()['identificador_dispositivo'], ID_NUEVO.upper())

        r = self.estado(codigo).json()
        self.assertEqual(r['estado'], 'vinculado')
        self.assertEqual(r['ajustes'], AJUSTES_NUEVOS)
        agente = Agente.objects.get(usuario_id=3)
        self.assertTrue(agente.verificar_clave(r['clave']))
        # La clave ya no se vuelve a entregar
        self.assertEqual(self.estado(codigo).json(), {'estado': 'expirado'})

        # Con esa clave el dispositivo ya se autentica y recibe sus ajustes
        self.stick.credentials(HTTP_AUTHORIZATION=f'Dispositivo {ID_NUEVO}:{r["clave"]}')
        conexion = self.stick.post('/api/dispositivo/conexion/')
        self.assertEqual(conexion.status_code, 200)
        self.assertEqual(conexion.json()['ajustes'], AJUSTES_NUEVOS)

    def test_pedir_otro_codigo_invalida_el_anterior(self):
        viejo = self.iniciar().json()['codigo']
        nuevo = self.iniciar().json()['codigo']
        self.assertEqual(VinculacionDispositivo.objects.filter(identificador=ID_NUEVO.upper()).count(), 1)
        if viejo != nuevo:
            self.assertEqual(self.vincular(viejo).status_code, 400)
        self.assertEqual(self.vincular(nuevo).status_code, 200)

    def test_codigo_invalido_o_vencido(self):
        r = self.vincular('000000')
        self.assertEqual(r.status_code, 400)
        self.assertIn('venció', r.json()['codigo'][0])
        self.assertEqual(self.vincular('12ab').status_code, 400)

        codigo = self.iniciar().json()['codigo']
        VinculacionDispositivo.objects.update(expira=timezone.now() - timedelta(seconds=1))
        self.assertEqual(self.vincular(codigo).status_code, 400)
        self.assertEqual(self.estado(codigo).json(), {'estado': 'expirado'})

    def test_codigo_ya_usado(self):
        codigo = self.iniciar().json()['codigo']
        self.assertEqual(self.vincular(codigo).status_code, 200)
        r = self.vincular(codigo, usuario=3)
        self.assertEqual(r.status_code, 400)
        self.assertIn('ya se usó', r.json()['codigo'][0])

    def test_un_dispositivo_por_cuenta(self):
        # Elías ya tiene su M5Stack: debe desvincularlo antes de vincular otro
        codigo = self.iniciar().json()['codigo']
        r = self.vincular(codigo, usuario=1)
        self.assertEqual(r.status_code, 400)
        self.assertIn('Desvincúlalo', r.json()['codigo'][0])

    def test_mismo_dispositivo_se_revincula_con_clave_nueva(self):
        agente = Agente.objects.get(usuario_id=1)
        clave_vieja = agente.generar_clave()
        agente.save(update_fields=['clave_hash'])
        codigo = self.iniciar(agente.identificador_dispositivo.lower()).json()['codigo']
        self.assertEqual(self.vincular(codigo, usuario=1).status_code, 200)
        r = self.estado(codigo, agente.identificador_dispositivo).json()
        self.assertEqual(r['estado'], 'vinculado')
        agente.refresh_from_db()
        self.assertTrue(agente.verificar_clave(r['clave']))
        self.assertFalse(agente.verificar_clave(clave_vieja))
        self.assertEqual(Agente.objects.filter(usuario_id=1).count(), 1)

    def test_dispositivo_de_otra_cuenta(self):
        elias = Agente.objects.get(usuario_id=1)
        codigo = self.iniciar(elias.identificador_dispositivo).json()['codigo']
        r = self.vincular(codigo, usuario=3)
        self.assertEqual(r.status_code, 400)
        self.assertIn('otra cuenta', r.json()['codigo'][0])

    def test_identificador_del_chip_sin_registro_y_encabezado_del_puente(self):
        """El Stick usa «M5S3-» + 8 hex del chip y llega sin Authorization, a veces con X-Puente-Clave."""
        identificador = 'M5S3-1A2B3C4D'
        self.assertFalse(Agente.objects.filter(identificador_dispositivo=identificador).exists())
        r = self.stick.post('/api/dispositivo/vincular/iniciar/', {'identificador': identificador}, format='json',
                            HTTP_X_PUENTE_CLAVE='cualquier-cosa')
        self.assertEqual(r.status_code, 200)
        codigo = r.json()['codigo']
        r = self.stick.post('/api/dispositivo/vincular/estado/', {'identificador': identificador, 'codigo': codigo},
                            format='json', HTTP_X_PUENTE_CLAVE='cualquier-cosa')
        self.assertEqual(r.json(), {'estado': 'pendiente'})
        self.assertEqual(self.vincular(codigo).status_code, 200)
        clave = self.estado(codigo, identificador).json()['clave']

        # Señal cada 60 s con cuerpo {}: responde con los ajustes
        self.stick.credentials(HTTP_AUTHORIZATION=f'Dispositivo {identificador}:{clave}')
        r = self.stick.post('/api/dispositivo/conexion/', {}, format='json')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()['ajustes'], AJUSTES_NUEVOS)

    def test_vincular_no_se_rompe_con_authorization_ajena(self):
        # Un Authorization de dispositivo viejo u olvidado no debe bloquear pedir un código nuevo
        self.stick.credentials(HTTP_AUTHORIZATION='Dispositivo M5S3-1A2B3C4D:clave-vieja')
        self.assertEqual(self.iniciar('M5S3-1A2B3C4D').status_code, 200)

    def test_estado_valida_datos(self):
        self.assertEqual(self.estado('12').status_code, 400)
        self.assertEqual(self.stick.post('/api/dispositivo/vincular/iniciar/', {}, format='json').status_code, 400)

    def test_vincular_exige_sesion(self):
        codigo = self.iniciar().json()['codigo']
        self.assertEqual(APIClient().post('/api/agente/vincular/', {'codigo': codigo}, format='json').status_code, 401)


class AjustesStick(ApiTestCase):
    def setUp(self):
        cache.clear()
        self.entrar(1)

    def test_leer_y_cambiar(self):
        self.assertEqual(self.client.get('/api/agente/ajustes/').json(), AJUSTES_NUEVOS)
        r = self.client.patch('/api/agente/ajustes/', {'volumen': 35, 'carita': 'robot'}, format='json')
        self.assertEqual((r.status_code, r.json()), (200, {**AJUSTES_NUEVOS, 'volumen': 35, 'carita': 'robot'}))
        self.assertEqual(self.client.get('/api/agente/').json()['carita'], 'robot')

        agente = Agente.objects.get(usuario_id=1)
        clave = agente.generar_clave()
        agente.save(update_fields=['clave_hash'])
        stick = APIClient()
        stick.credentials(HTTP_AUTHORIZATION=f'Dispositivo {agente.identificador_dispositivo}:{clave}')
        self.assertEqual(stick.post('/api/dispositivo/conexion/').json()['ajustes'],
                         {**AJUSTES_NUEVOS, 'volumen': 35, 'carita': 'robot'})

    def test_valida_valores(self):
        self.assertEqual(self.client.patch('/api/agente/ajustes/', {'volumen': 101}, format='json').status_code, 400)
        self.assertEqual(self.client.patch('/api/agente/ajustes/', {'volumen': -1}, format='json').status_code, 400)
        self.assertEqual(self.client.patch('/api/agente/ajustes/', {'carita': 'dragon'}, format='json').status_code, 400)

    def test_sin_dispositivo(self):
        self.entrar(3)
        self.assertEqual(self.client.get('/api/agente/ajustes/').status_code, 404)

    def test_la_base_valida_el_volumen(self):
        from django.db import IntegrityError, transaction

        with self.assertRaises(IntegrityError), transaction.atomic():
            Agente.objects.filter(usuario_id=1).update(volumen=150)


class RedesYAvisoRapido(ApiTestCase):
    """Red Wi-Fi del Stick vista y gestionada desde la web, y aviso inmediato de cambios por la espera larga."""
    def setUp(self):
        from unittest import mock

        cache.clear()
        self.entrar(1)
        agente = Agente.objects.get(usuario_id=1)
        clave = agente.generar_clave()
        agente.save(update_fields=['clave_hash'])
        self.stick = APIClient()
        self.stick.credentials(HTTP_AUTHORIZATION=f'Dispositivo {agente.identificador_dispositivo}:{clave}')
        # La espera larga no duerme en las pruebas
        self.enterContext(mock.patch('agente.puente.time.sleep'))
        self.enterContext(mock.patch('agente.puente.ESPERA_TOMAR', 0))

    def senal(self, cuerpo=None):
        return self.stick.post('/api/dispositivo/conexion/', cuerpo or {}, format='json')

    def redes(self):
        return self.client.get('/api/agente/redes/').json()

    def test_la_web_ve_la_red_que_reporta_el_stick_sin_ip(self):
        self.senal({'red': {'ssid': 'UTT-CUERVOS', 'senal': -61}, 'redes': ['UTT-CUERVOS', 'Casa']})
        r = self.redes()
        self.assertEqual((r['actual'], r['senal'], r['guardadas'], r['pendientes']),
                         ('UTT-CUERVOS', -61, ['UTT-CUERVOS', 'Casa'], []))
        self.assertNotIn('ip', r)
        self.assertTrue(r['en_linea'])
        Agente.objects.filter(usuario_id=1).update(ultima_conexion=timezone.now() - timedelta(minutes=5))
        self.assertFalse(self.redes()['en_linea'])

    def test_agregar_red_se_entrega_una_vez_y_borra_la_clave(self):
        self.senal({'redes': ['Casa']})
        r = self.client.post('/api/agente/redes/', {'accion': 'agregar', 'ssid': 'Oficina', 'clave': 'secreta123'},
                             format='json')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()['pendientes'], [{'accion': 'agregar', 'ssid': 'Oficina'}])
        self.assertNotIn('secreta123', r.content.decode())

        entregado = self.senal().json()['redes']
        self.assertEqual(entregado, [{'accion': 'agregar', 'ssid': 'Oficina', 'clave': 'secreta123'}])
        agente = Agente.objects.get(usuario_id=1)
        self.assertIsNone(agente.redes_pendientes)
        self.assertFalse(agente.ajustes_pendientes)
        self.assertEqual(self.senal().json()['redes'], [])

    def test_quitar_solo_redes_guardadas_y_valida_datos(self):
        self.senal({'redes': ['Casa']})
        quitar = self.client.post('/api/agente/redes/', {'accion': 'quitar', 'ssid': 'NoExiste'}, format='json')
        self.assertEqual(quitar.status_code, 400)
        r = self.client.post('/api/agente/redes/', {'accion': 'quitar', 'ssid': 'Casa'}, format='json')
        self.assertEqual(r.json()['pendientes'], [{'accion': 'quitar', 'ssid': 'Casa'}])
        corta = self.client.post('/api/agente/redes/', {'accion': 'agregar', 'ssid': 'X', 'clave': '123'}, format='json')
        self.assertEqual(corta.status_code, 400)
        vacia = self.client.post('/api/agente/redes/', {'accion': 'agregar', 'ssid': '  '}, format='json')
        self.assertEqual(vacia.status_code, 400)

    def test_limite_de_redes(self):
        self.senal({'redes': [f'red{i}' for i in range(10)]})
        r = self.client.post('/api/agente/redes/', {'accion': 'agregar', 'ssid': 'otra', 'clave': '12345678'},
                             format='json')
        self.assertEqual(r.status_code, 400)

    def test_cambiar_ajustes_corta_la_espera_larga(self):
        from unittest import mock

        self.enterContext(mock.patch('agente.puente.puede_ser_puente', return_value=False))
        # Sin cambios: el Stick que no es puente recibe 403 como antes
        self.assertEqual(self.stick.get('/api/dispositivo/puente/tomar/').status_code, 403)
        self.client.patch('/api/agente/ajustes/', {'carita': 'gatito'}, format='json')
        self.assertEqual(self.stick.get('/api/dispositivo/puente/tomar/').status_code, 205)
        self.assertEqual(self.senal().json()['ajustes']['carita'], 'gatito')
        self.assertEqual(self.stick.get('/api/dispositivo/puente/tomar/').status_code, 403)

    def test_el_puente_tambien_recibe_el_aviso(self):
        from unittest import mock

        with mock.patch('agente.puente.puede_ser_puente', return_value=True):
            self.assertEqual(self.stick.get('/api/dispositivo/puente/tomar/').status_code, 204)
            self.client.patch('/api/agente/ajustes/', {'volumen': 40}, format='json')
            self.assertEqual(self.stick.get('/api/dispositivo/puente/tomar/').status_code, 205)
            self.senal()
            self.assertEqual(self.stick.get('/api/dispositivo/puente/tomar/').status_code, 204)

    def test_elegir_red_preferida_y_volver_a_automatica(self):
        self.senal({'red': {'ssid': 'Casa', 'senal': -55}, 'redes': ['Casa', 'Oficina']})
        r = self.client.post('/api/agente/redes/', {'accion': 'conectar', 'ssid': 'Oficina'}, format='json')
        self.assertEqual((r.status_code, r.json()['preferida']), (200, 'Oficina'))
        self.assertTrue(Agente.objects.get(usuario_id=1).ajustes_pendientes)
        self.assertEqual(self.senal().json()['red_preferida'], 'Oficina')

        # El Stick reporta que no pudo conectarse: la web lo muestra; otra red que no es la preferida se ignora
        self.senal({'red': {'ssid': 'Casa', 'senal': -55}, 'red_error': 'Oficina'})
        self.assertEqual(self.redes()['error'], 'Oficina')
        self.senal({'red_error': 'Otra'})
        self.assertIsNone(self.redes()['error'])

        r = self.client.post('/api/agente/redes/', {'accion': 'automatica'}, format='json')
        self.assertEqual((r.json()['preferida'], r.json()['error']), (None, None))
        self.assertIsNone(self.senal().json()['red_preferida'])

    def test_preferida_debe_estar_guardada_y_se_olvida_al_quitarla(self):
        self.senal({'redes': ['Casa', 'Oficina']})
        r = self.client.post('/api/agente/redes/', {'accion': 'conectar', 'ssid': 'Desconocida'}, format='json')
        self.assertEqual(r.status_code, 400)
        self.client.post('/api/agente/redes/', {'accion': 'conectar', 'ssid': 'Oficina'}, format='json')
        r = self.client.post('/api/agente/redes/', {'accion': 'quitar', 'ssid': 'Oficina'}, format='json')
        self.assertIsNone(r.json()['preferida'])


class InstalarDesdeLaWeb(ApiTestCase):
    """Instalador de la web (Web Serial): entrega el firmware y liga el Stick directo a la cuenta, sin código."""
    def setUp(self):
        cache.clear()
        self.entrar(3)  # Alexa no tiene dispositivo en los datos de prueba

    def test_firmware_sin_secrets(self):
        import base64

        r = self.client.get('/api/agente/firmware/').json()
        rutas = {a['ruta'] for a in r['archivos']}
        self.assertTrue({'boot.py', 'main.py', 'tmo/puente.py', 'tmo/isrg_raiz.pem'} <= rutas)
        self.assertFalse(any('secrets' in ruta for ruta in rutas))
        self.assertIn(b'def ejecutar', base64.b64decode(next(a['contenido'] for a in r['archivos']
                                                             if a['ruta'] == 'tmo/puente.py')))
        self.assertRegex(r['version'], r'^[0-9a-f]{12}$')

    def test_instalar_liga_a_la_cuenta_y_entrega_la_clave(self):
        r = self.client.post('/api/agente/instalar/', {'identificador': 'm5s3-a1b2c3d4'}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()['identificador'], 'M5S3-A1B2C3D4')
        agente = Agente.objects.get(usuario_id=3)
        self.assertTrue(agente.verificar_clave(r.json()['clave']))
        stick = APIClient()
        stick.credentials(HTTP_AUTHORIZATION=f'Dispositivo M5S3-A1B2C3D4:{r.json()["clave"]}')
        self.assertEqual(stick.post('/api/dispositivo/conexion/', {}, format='json').status_code, 200)
        # Reinstalar el mismo Stick conserva el agente y da otra clave
        otra = self.client.post('/api/agente/instalar/', {'identificador': 'M5S3-A1B2C3D4'}, format='json').json()
        self.assertEqual(Agente.objects.get(usuario_id=3).pk, agente.pk)
        self.assertNotEqual(otra['clave'], r.json()['clave'])

    def test_reglas_de_un_dispositivo_por_cuenta(self):
        self.client.post('/api/agente/instalar/', {'identificador': 'M5S3-A1B2C3D4'}, format='json')
        otro = self.client.post('/api/agente/instalar/', {'identificador': 'M5S3-FFFFFFFF'}, format='json')
        self.assertEqual(otro.status_code, 400)
        ajeno = Agente.objects.get(usuario_id=1).identificador_dispositivo
        self.entrar(2)
        Agente.objects.filter(usuario_id=2).delete()
        r = self.client.post('/api/agente/instalar/', {'identificador': 'M5S3-A1B2C3D4'}, format='json')
        self.assertIn('otra cuenta', str(r.json()))
        self.assertTrue(ajeno)

    def test_valida_identificador_y_sesion(self):
        self.assertEqual(self.client.post('/api/agente/instalar/', {'identificador': 'M5ALEXIA'},
                                          format='json').status_code, 400)
        self.assertEqual(APIClient().get('/api/agente/firmware/').status_code, 401)
