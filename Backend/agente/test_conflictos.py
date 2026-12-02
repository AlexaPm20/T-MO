"""Conflictos entre lo enseñado y el sistema: no se aprende lo que ya está cubierto y se puede limpiar en lote."""
from io import StringIO

from django.core.management import call_command

from . import aprendizaje, conflictos
from .models import AprendizajeAgente, PreguntaAgente, RespuestaBanco
from .tests import ELIAS, MAURICIO, ToolsTestCase


class Detector(ToolsTestCase):
    def setUp(self):
        super().setUp()
        from usuarios.models import Usuario
        self.usuario = Usuario.objects.get(pk=ELIAS)
    def test_una_guia_gana_y_se_detecta(self):
        r = conflictos.revisar_aprendida(self.usuario, 'cómo creo una nueva actividad', 'preparar_asignar_actividad')
        self.assertEqual(r['estado'], 'conflicto')
        self.assertEqual(r['capa']['capa'], 'guia')

    def test_un_atajo_del_sistema_se_detecta(self):
        r = conflictos.revisar_aprendida(self.usuario, 'dame mi resumen', 'leer_avisos')
        self.assertEqual(r['estado'], 'conflicto')
        self.assertIn(r['capa']['capa'], ('atajo', 'consulta_breve'))

    def test_una_frase_nueva_queda_libre(self):
        r = conflictos.revisar_aprendida(self.usuario, 'mi frase única de prueba', 'leer_avisos')
        self.assertEqual(r['estado'], 'libre')

    def test_la_misma_funcion_es_redundante(self):
        r = conflictos.revisar_aprendida(self.usuario, 'mis avisos', 'leer_avisos')
        self.assertIn(r['estado'], ('redundante', 'conflicto'))

    def test_un_control_se_detecta(self):
        r = conflictos.revisar_aprendida(self.usuario, 'cancela', 'preparar_reunion')
        self.assertEqual(r['estado'], 'conflicto')
        self.assertEqual(r['capa']['capa'], 'control')


class PuertaDeCalidad(ToolsTestCase):
    def pregunta(self, mensaje, tool):
        return PreguntaAgente.objects.create(usuario_id=ELIAS, mensaje=mensaje, respuesta='x', via='ia', tool=tool,
                                             canal='web', argumentos={})

    def test_ensenar_rechaza_una_frase_que_es_guia(self):
        pregunta = self.pregunta('cómo creo una nueva actividad', 'preparar_asignar_actividad')
        with self.assertRaises(aprendizaje.EnsenanzaInvalida) as error:
            aprendizaje.ensenar(pregunta, 'preparar_asignar_actividad', {}, pregunta.usuario)
        self.assertIn('guía', str(error.exception))
        self.assertFalse(AprendizajeAgente.objects.exists())

    def test_like_no_aprende_una_frase_que_es_atajo(self):
        self.entrar(ELIAS)
        pregunta = self.pregunta('dame mi resumen', 'leer_avisos')
        r = aprendizaje.calificar(pregunta, 'like', pregunta.usuario)
        self.assertIsNone(r['aprendido'])
        self.assertIn('sistema', r['mensaje'])
        self.assertFalse(AprendizajeAgente.objects.exists())

    def test_aprender_directo_lanza_conflicto(self):
        from usuarios.models import Usuario

        with self.assertRaises(conflictos.ConflictoAprendizaje):
            aprendizaje.aprender('cómo creo una nueva actividad', 'preparar_asignar_actividad', {},
                                 AprendizajeAgente.Origen.CONSOLA, creada_por=Usuario.objects.get(pk=ELIAS))

    def test_una_frase_nueva_si_se_aprende(self):
        from usuarios.models import Usuario

        aprendida = aprendizaje.aprender('mi frase única de prueba', 'leer_avisos', {},
                                         AprendizajeAgente.Origen.CONSOLA, creada_por=Usuario.objects.get(pk=ELIAS))
        self.assertIsNotNone(aprendida)

    def test_el_banco_rechaza_una_frase_que_es_control(self):
        self.entrar(ELIAS)
        r = self.client.post('/api/agente/consola/banco/', {'pregunta': 'Hola', 'respuesta': 'Hola'}, format='json')
        self.assertEqual(r.status_code, 400, r.content)
        self.assertIn('sistema', r.json()['pregunta'][0])

    def test_el_banco_acepta_una_frase_nueva(self):
        self.entrar(ELIAS)
        r = self.client.post('/api/agente/consola/banco/', {'pregunta': 'color de la UTT',
                                                             'respuesta': 'Azul'}, format='json')
        self.assertEqual(r.status_code, 201, r.content)


class ConsolaConflictos(ToolsTestCase):
    def setUp(self):
        super().setUp()
        from usuarios.models import Usuario
        Usuario.objects.filter(pk=ELIAS).update(admin_agente=True)
        self.entrar(ELIAS)
        self.aprendida = AprendizajeAgente.objects.create(
            frase='cómo creo una nueva actividad', frase_normal='como creo una nueva actividad',
            tool='preparar_asignar_actividad', tipo='intencion', origen='consola', activa=True, argumentos=None)
        self.banco = RespuestaBanco.objects.create(
            pregunta='Hola', pregunta_normal='hola', respuesta='Hola', activa=True)

    def test_lista_y_desactiva_solo_aprendidas(self):
        filas = self.client.get('/api/agente/consola/aprendizaje/conflictos/').json()
        tipos = {(f['tipo'], f['id']) for f in filas}
        self.assertIn(('aprendida', self.aprendida.pk), tipos)
        self.assertIn(('banco', self.banco.pk), tipos)
        r = self.client.post('/api/agente/consola/aprendizaje/desactivar/',
                             {'ids': [self.aprendida.pk]}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertFalse(AprendizajeAgente.objects.get(pk=self.aprendida.pk).activa)
        self.assertTrue(RespuestaBanco.objects.get(pk=self.banco.pk).activa)

    def test_no_admin(self):
        self.entrar(MAURICIO)
        self.assertEqual(self.client.get('/api/agente/consola/aprendizaje/conflictos/').status_code, 403)

    def test_comandos_no_borran_y_aplican_solo_con_bandera(self):
        salida = StringIO()
        call_command('revisar_conflictos', stdout=salida)
        self.assertIn('cómo creo una nueva actividad', salida.getvalue())
        self.assertTrue(AprendizajeAgente.objects.get(pk=self.aprendida.pk).activa)
        salida = StringIO()
        call_command('desactivar_conflictos', stdout=salida)
        self.assertIn('Nada se cambió', salida.getvalue())
        self.assertTrue(AprendizajeAgente.objects.get(pk=self.aprendida.pk).activa)
        call_command('desactivar_conflictos', '--aplicar', stdout=StringIO())
        self.assertFalse(AprendizajeAgente.objects.get(pk=self.aprendida.pk).activa)
        self.assertTrue(RespuestaBanco.objects.get(pk=self.banco.pk).activa)
