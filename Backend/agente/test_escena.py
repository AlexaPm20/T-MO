"""Pruebas de la escena compartida: cada persona publica y los integrantes leen.

El layout actual es el 2 (oficina 120 x 120). Las escenas y filas del layout viejo (0..100) no se deben reutilizar:
por eso todos los POST llevan `version_layout` y el servidor descarta lo que no coincide.
"""
from datetime import timedelta
from io import StringIO

from django.core.management import call_command
from django.test import override_settings
from django.utils import timezone

from comun.tests import ApiTestCase
from usuarios.models import Usuario

from .models import EscenaAgente, EscenaProyecto, VERSION_LAYOUT

ELIAS, LUIS, ALEXA, MAURICIO = 1, 2, 3, 4


class OficinaEscena(ApiTestCase):
    def setUp(self):
        super().setUp()
        self.url = '/api/agente/oficina/1/escena/'
        self.entrar(MAURICIO)

    def test_publicar_y_leer_la_propia_posicion(self):
        r = self.client.post(self.url, {
            'version_layout': VERSION_LAYOUT,
            'x': 44.5, 'y': 61.2, 'pose': 'camina', 'estado': 'Caminando', 'modo': 'automatico',
            'globo': 'Voy al café', 'mira': 1.2, 'dormido': False,
        }, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual((r.json()['x'], r.json()['y']), (44.5, 61.2))
        self.assertEqual(r.json()['version_layout'], VERSION_LAYOUT)

        lectura = self.client.get(self.url)
        self.assertEqual(lectura.status_code, 200)
        self.assertEqual(lectura.json()['version_layout'], VERSION_LAYOUT)
        fila = next(a for a in lectura.json()['actores'] if a['usuario'] == MAURICIO)
        self.assertEqual((fila['x'], fila['y'], fila['pose']), (44.5, 61.2, 'camina'))
        self.assertEqual(fila['version_layout'], VERSION_LAYOUT)
        self.assertTrue(fila['actualizado'])

    def test_otro_integrante_ve_la_posicion_y_no_puede_pisar_al_dueño(self):
        self.client.post(self.url, {'version_layout': VERSION_LAYOUT, 'x': 10, 'y': 20, 'pose': 'pie'},
                         format='json')
        self.entrar(ELIAS)
        lectura = self.client.get(self.url).json()
        fila = next(a for a in lectura['actores'] if a['usuario'] == MAURICIO)
        self.assertEqual((fila['x'], fila['y']), (10, 20))

        # El cuerpo no puede declarar el usuario: siempre se guarda el de la sesión.
        r = self.client.post(self.url, {
            'version_layout': VERSION_LAYOUT, 'usuario': MAURICIO, 'x': 90, 'y': 90, 'pose': 'pie',
        }, format='json')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()['usuario'], ELIAS)
        lectura = self.client.get(self.url).json()
        mauricio = next(a for a in lectura['actores'] if a['usuario'] == MAURICIO)
        elias = next(a for a in lectura['actores'] if a['usuario'] == ELIAS)
        self.assertEqual((mauricio['x'], mauricio['y']), (10, 20))
        self.assertEqual((elias['x'], elias['y']), (90, 90))

    def test_limites_0_120_y_rechazo_de_121(self):
        for x, y in ((0, 0), (120, 120), (120, 0), (0, 120)):
            r = self.client.post(self.url, {'version_layout': VERSION_LAYOUT, 'x': x, 'y': y, 'pose': 'pie'},
                                 format='json')
            self.assertEqual(r.status_code, 200, (x, y, r.content))

        for x, y in ((121, 20), (20, 121), (-1, 20), (20, -1), (121, 121)):
            r = self.client.post(self.url, {'version_layout': VERSION_LAYOUT, 'x': x, 'y': y, 'pose': 'pie'},
                                 format='json')
            self.assertEqual(r.status_code, 400, (x, y, r.content))

    def test_version_de_layout_obligatoria_en_la_fila_propia(self):
        r = self.client.post(self.url, {'x': 10, 'y': 20, 'pose': 'pie'}, format='json')
        self.assertEqual(r.status_code, 400)
        self.assertIn('version_layout', r.json())
        r = self.client.post(self.url, {'version_layout': 1, 'x': 10, 'y': 20, 'pose': 'pie'}, format='json')
        self.assertEqual(r.status_code, 400)
        self.assertFalse(EscenaAgente.objects.filter(proyecto_id=1, usuario_id=MAURICIO).exists())

    def test_posicion_invalida_y_proyecto_ajeno(self):
        r = self.client.post(self.url, {'version_layout': VERSION_LAYOUT, 'x': -1, 'y': 20, 'pose': 'pie'},
                             format='json')
        self.assertEqual(r.status_code, 400)
        r = self.client.post(self.url, {'version_layout': VERSION_LAYOUT, 'x': 20, 'y': 121, 'pose': 'pie'},
                             format='json')
        self.assertEqual(r.status_code, 400)

        # Mauricio no pertenece al proyecto 2.
        r = self.client.get('/api/agente/oficina/2/escena/')
        self.assertEqual(r.status_code, 403)
        r = self.client.post('/api/agente/oficina/2/escena/',
                             {'version_layout': VERSION_LAYOUT, 'x': 10, 'y': 10, 'pose': 'pie'}, format='json')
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
        r = self.client.post(self.director, {'sesion': 'm1', 'version_layout': VERSION_LAYOUT}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertTrue(r.json()['es_director'])
        self.assertEqual(r.json()['director'], MAURICIO)
        self.assertEqual(r.json()['version_layout'], VERSION_LAYOUT)

        self.entrar(ELIAS)
        r = self.client.post(self.director, {'sesion': 'e1', 'version_layout': VERSION_LAYOUT}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertFalse(r.json()['es_director'])
        self.assertEqual(r.json()['director'], MAURICIO)

        self.entrar(MAURICIO)
        r = self.client.post(self.posiciones, {
            'sesion': 'm1', 'version_layout': VERSION_LAYOUT, 'actores': [
                {'actor': 'persona-1', 'x': 31, 'y': 42, 'pose': 'camina', 'estado': 'Caminando'},
                {'actor': 'luna', 'x': 72.5, 'y': 18.5, 'pose': 'sentado', 'estado': 'Descansando'},
            ]}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()['actores'], 2)
        self.assertEqual(r.json()['version_layout'], VERSION_LAYOUT)

        self.entrar(ELIAS)
        datos = self.client.get(self.url).json()
        self.assertEqual(datos['compartida']['director'], MAURICIO)
        self.assertEqual(datos['compartida']['version_layout'], VERSION_LAYOUT)
        escena = {a['actor']: a for a in datos['compartida']['actores']}
        self.assertEqual((escena['persona-1']['x'], escena['persona-1']['y']), (31, 42))
        self.assertEqual(escena['luna']['pose'], 'sentado')

    def test_version_de_layout_obligatoria_para_dirigir_y_publicar(self):
        r = self.client.post(self.director, {'sesion': 'm1'}, format='json')
        self.assertEqual(r.status_code, 400)
        self.assertIn('version_layout', r.json())
        r = self.client.post(self.director, {'sesion': 'm1', 'version_layout': 1}, format='json')
        self.assertEqual(r.status_code, 400)

        r = self.client.post(self.director, {'sesion': 'm1', 'version_layout': VERSION_LAYOUT}, format='json')
        self.assertTrue(r.json()['es_director'])
        r = self.client.post(self.posiciones, {'sesion': 'm1', 'actores': []}, format='json')
        self.assertEqual(r.status_code, 400)
        self.assertIn('version_layout', r.json())

    def test_un_director_vencido_pierde_el_turno_y_no_puede_publicar(self):
        self.client.post(self.director, {'sesion': 'm1', 'version_layout': VERSION_LAYOUT}, format='json')
        self.entrar(ELIAS)
        self.assertFalse(self.client.post(
            self.director, {'sesion': 'e1', 'version_layout': VERSION_LAYOUT}, format='json').json()['es_director'])

        fila = EscenaProyecto.objects.get(proyecto_id=1)
        fila.latido = timezone.now() - timedelta(seconds=30)
        fila.save(update_fields=['latido'])

        r = self.client.post(self.director, {'sesion': 'e1', 'version_layout': VERSION_LAYOUT}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertTrue(r.json()['es_director'])
        self.assertEqual(r.json()['director'], ELIAS)

        self.entrar(MAURICIO)
        r = self.client.post(self.posiciones, {
            'sesion': 'm1', 'version_layout': VERSION_LAYOUT, 'actores': [
                {'actor': 'persona-4', 'x': 20, 'y': 20, 'pose': 'pie'},
            ]}, format='json')
        self.assertEqual(r.status_code, 409, r.content)

    def test_dos_dispositivos_de_la_misma_cuenta_no_dirigen_a_la_vez(self):
        r = self.client.post(self.director, {'sesion': 'telefono', 'version_layout': VERSION_LAYOUT}, format='json')
        self.assertTrue(r.json()['es_director'])
        r = self.client.post(self.director, {'sesion': 'laptop', 'version_layout': VERSION_LAYOUT}, format='json')
        self.assertFalse(r.json()['es_director'])
        r = self.client.post(self.posiciones, {
            'sesion': 'laptop', 'version_layout': VERSION_LAYOUT, 'actores': [
                {'actor': 'persona-4', 'x': 10, 'y': 10, 'pose': 'pie'},
            ]}, format='json')
        self.assertEqual(r.status_code, 409, r.content)
        r = self.client.post(self.posiciones, {
            'sesion': 'telefono', 'version_layout': VERSION_LAYOUT, 'actores': [
                {'actor': 'persona-4', 'x': 10, 'y': 10, 'pose': 'pie'},
            ]}, format='json')
        self.assertEqual(r.status_code, 200, r.content)

    def test_la_instantanea_descarta_posiciones_invalidas(self):
        self.client.post(self.director, {'sesion': 'm1', 'version_layout': VERSION_LAYOUT}, format='json')
        r = self.client.post(self.posiciones, {
            'sesion': 'm1', 'version_layout': VERSION_LAYOUT, 'actores': [
                {'actor': 'persona-4', 'x': 80, 'y': 90, 'estado': 'x' * 200},
                {'actor': '', 'x': 10, 'y': 10},
                {'actor': 'persona-3', 'x': 'no-es-numero', 'y': 20},
            ]}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()['actores'], 1)
        fila = EscenaProyecto.objects.get(proyecto_id=1)
        self.assertEqual(fila.snapshot['version_layout'], VERSION_LAYOUT)
        actor = fila.snapshot['actores'][0]
        self.assertEqual(actor['estado'][:80], 'x' * 80)
        self.assertEqual((actor['x'], actor['y']), (80, 90))

    def test_instantanea_valida_ids_y_limites_y_no_duplica_actores(self):
        self.client.post(self.director, {'sesion': 'm1', 'version_layout': VERSION_LAYOUT}, format='json')
        r = self.client.post(self.posiciones, {
            'sesion': 'm1', 'version_layout': VERSION_LAYOUT, 'actores': [
                {'actor': 'persona-4', 'x': 120, 'y': 120, 'pose': 'pie'},
                {'actor': 'persona-999', 'x': 50, 'y': 50, 'pose': 'pie'},
                {'actor': 'persona-4', 'x': 10, 'y': 10, 'pose': 'pie'},
                {'actor': 'luna', 'x': 121, 'y': 50, 'pose': 'pie'},
                {'actor': 'toby', 'x': 50, 'y': 50, 'pose': 'pie'},
                {'actor': 'persona-1', 'x': 30, 'y': 30, 'pose': 'pie'},
            ]}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()['actores'], 3)
        fila = EscenaProyecto.objects.get(proyecto_id=1)
        actores = {actor['actor']: actor for actor in fila.snapshot['actores']}
        self.assertEqual(set(actores), {'persona-4', 'toby', 'persona-1'})
        self.assertEqual((actores['persona-4']['x'], actores['persona-4']['y']), (120, 120))

    def test_escena_del_layout_viejo_no_se_comparte_ni_conserva_director(self):
        EscenaProyecto.objects.create(
            proyecto_id=1, director_id=ELIAS, director_sesion='vieja', latido=timezone.now(),
            version_layout=0, snapshot={'actores': [{'actor': 'persona-1', 'x': 100, 'y': 100, 'pose': 'pie'}]})

        datos = self.client.get(self.url).json()
        self.assertIsNone(datos['compartida'])

        r = self.client.post(self.director, {'sesion': 'm1', 'version_layout': VERSION_LAYOUT}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertTrue(r.json()['es_director'])
        fila = EscenaProyecto.objects.get(proyecto_id=1)
        self.assertEqual(fila.version_layout, VERSION_LAYOUT)
        self.assertEqual(fila.director_id, MAURICIO)
        self.assertIsNone(fila.snapshot)

    def test_snapshot_viejo_no_siembra_y_el_actual_si(self):
        actores = [{'actor': 'persona-1', 'x': 100, 'y': 100, 'pose': 'pie'}]
        fila = EscenaProyecto.objects.create(
            proyecto_id=1, director_id=MAURICIO, director_sesion='m1', latido=timezone.now(),
            version_layout=VERSION_LAYOUT, snapshot={'actores': actores})
        self.assertIsNone(self.client.get(self.url).json()['compartida'])

        fila.snapshot = {'version_layout': 1, 'actores': actores}
        fila.save(update_fields=['snapshot'])
        self.assertIsNone(self.client.get(self.url).json()['compartida'])

        fila.snapshot = {'version_layout': VERSION_LAYOUT, 'actores': actores}
        fila.save(update_fields=['snapshot'])
        datos = self.client.get(self.url).json()['compartida']
        self.assertIsNotNone(datos)
        self.assertEqual(datos['version_layout'], VERSION_LAYOUT)
        self.assertEqual([actor['actor'] for actor in datos['actores']], ['persona-1'])

    def test_filas_de_exmiembros_y_del_layout_viejo_no_se_leen_ni_quedan(self):
        exmiembro = Usuario.objects.create_user('ex.escena@ut-tijuana.edu.mx', 'Clave1234',
                                                nombre_pila='Ex', pri_ape='Miembro')
        EscenaAgente.objects.create(proyecto_id=1, usuario=exmiembro, x=100, y=100,
                                    version_layout=VERSION_LAYOUT)
        EscenaAgente.objects.create(proyecto_id=1, usuario_id=ELIAS, x=10, y=10, version_layout=1)

        datos = self.client.get(self.url).json()
        ids = {fila['usuario'] for fila in datos['actores']}
        self.assertNotIn(exmiembro.pk, ids)
        self.assertNotIn(ELIAS, ids)

        self.client.post(self.director, {'sesion': 'm1', 'version_layout': VERSION_LAYOUT}, format='json')
        self.assertFalse(EscenaAgente.objects.filter(proyecto_id=1, usuario=exmiembro).exists())
        self.assertFalse(EscenaAgente.objects.filter(proyecto_id=1, usuario_id=ELIAS).exists())


class LimpiezaEscena(ApiTestCase):
    """El barrido del despliegue borra la escena vieja y conserva la del layout actual."""

    def test_limpiar_escena_oficina(self):
        exmiembro = Usuario.objects.create_user('ex.limpieza@ut-tijuana.edu.mx', 'Clave1234',
                                                nombre_pila='Ex', pri_ape='Miembro')
        EscenaAgente.objects.create(proyecto_id=1, usuario=exmiembro, x=100, y=100,
                                    version_layout=VERSION_LAYOUT)
        EscenaAgente.objects.create(proyecto_id=1, usuario_id=LUIS, x=10, y=10, version_layout=1)
        vigente = EscenaAgente.objects.create(proyecto_id=1, usuario_id=ALEXA, x=30, y=30,
                                              version_layout=VERSION_LAYOUT)
        EscenaProyecto.objects.create(proyecto_id=1, director_id=MAURICIO, director_sesion='vieja',
                                      latido=timezone.now(), version_layout=0,
                                      snapshot={'actores': [{'actor': 'persona-4', 'x': 100, 'y': 100}]})
        actual = EscenaProyecto.objects.create(
            proyecto_id=3, director_id=ELIAS, director_sesion='actual', latido=timezone.now(),
            version_layout=VERSION_LAYOUT, snapshot={'version_layout': VERSION_LAYOUT, 'actores': []})

        salida = StringIO()
        call_command('limpiar_escena_oficina', stdout=salida)

        self.assertEqual(list(EscenaAgente.objects.filter(proyecto_id=1).values_list('pk', flat=True)),
                         [vigente.pk])
        vieja = EscenaProyecto.objects.get(proyecto_id=1)
        self.assertEqual(vieja.version_layout, VERSION_LAYOUT)
        self.assertIsNone(vieja.director_id)
        self.assertIsNone(vieja.snapshot)
        actual.refresh_from_db()
        self.assertEqual(actual.director_id, ELIAS)
        self.assertEqual(actual.snapshot, {'version_layout': VERSION_LAYOUT, 'actores': []})
        self.assertIn('escenas', salida.getvalue())


@override_settings(OFICINA_DIRECTOR='servidor', OFICINA_SIM_TOKEN='token-prueba')
class EscenaServidor(ApiTestCase):
    """El director de servidor no necesita sesión y los navegadores solo leen/envían órdenes."""

    def setUp(self):
        super().setUp()
        self.entrar(MAURICIO)
        self.url = '/api/agente/oficina/1/escena/'
        self.director = f'{self.url}director/'
        self.posiciones = f'{self.url}director/posiciones/'
        self.datos = '/api/agente/oficina/1/simulacion/datos/'
        self.estado = '/api/agente/oficina/1/simulacion/estado/'
        self.ordenes = '/api/agente/oficina/1/simulacion/ordenes/'
        self.orden = f'{self.url}orden/'
        self.cabecera = {'HTTP_X_OFICINA_TOKEN': 'token-prueba'}

    def test_datos_y_estado_internos_con_token(self):
        r = self.client.get(self.datos)
        self.assertEqual(r.status_code, 403)
        r = self.client.get(self.datos, **self.cabecera)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()['proyecto']['id'], 1)
        self.assertTrue(r.json()['servidor'])

        r = self.client.post(self.estado, {
            'version_layout': VERSION_LAYOUT,
            'actores': [
                {'actor': 'persona-4', 'x': 30, 'y': 40, 'pose': 'acostado', 'dormido': True},
                {'actor': 'persona-999', 'x': 10, 'y': 10, 'pose': 'pie'},
            ],
        }, format='json', **self.cabecera)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()['actores'], 1)
        fila = EscenaProyecto.objects.get(proyecto_id=1)
        self.assertIsNone(fila.director_id)
        self.assertEqual(fila.snapshot['actores'][0]['actor'], 'persona-4')

        datos = self.client.get(self.url).json()
        self.assertTrue(datos['servidor'])
        self.assertTrue(datos['compartida']['servidor'])
        self.assertIsNone(datos['compartida']['director'])
        self.assertEqual(datos['compartida']['actores'][0]['pose'], 'acostado')

    def test_navegador_no_reclama_director_en_modo_servidor(self):
        r = self.client.post(self.director, {'sesion': 'm1', 'version_layout': VERSION_LAYOUT}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertFalse(r.json()['es_director'])
        self.assertTrue(r.json()['servidor'])
        r = self.client.post(self.posiciones, {
            'sesion': 'm1', 'version_layout': VERSION_LAYOUT, 'actores': [],
        }, format='json')
        self.assertEqual(r.status_code, 409, r.content)

    def test_orden_del_propio_actor_y_cola(self):
        r = self.client.post(self.orden, {
            'actor': 'persona-4', 'version_layout': VERSION_LAYOUT,
            'orden': {'tipo': 'refri', 'x': 4, 'y': 7.1},
        }, format='json')
        self.assertEqual(r.status_code, 202, r.content)
        r = self.client.get(self.ordenes, **self.cabecera)
        self.assertEqual(r.status_code, 200, r.content)
        pendientes = r.json()['ordenes']
        self.assertEqual(len(pendientes), 1)
        self.assertEqual(pendientes[0]['actor'], 'persona-4')
        self.assertEqual(pendientes[0]['orden']['tipo'], 'refri')
        r = self.client.post(self.ordenes, {'ids': [pendientes[0]['id']]}, format='json', **self.cabecera)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(self.client.get(self.ordenes, **self.cabecera).json()['ordenes'], [])

    def test_orden_de_otro_actor_se_rechaza(self):
        r = self.client.post(self.orden, {
            'actor': 'persona-1', 'version_layout': VERSION_LAYOUT,
            'orden': {'tipo': 'refri'},
        }, format='json')
        self.assertEqual(r.status_code, 403, r.content)
