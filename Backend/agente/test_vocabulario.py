"""Pruebas de la corrección de la voz transcrita (vocabulario.py) y del proyecto que la voz da por hecho."""
from unittest import mock

from django.test import SimpleTestCase
from rest_framework.test import APIClient

from .models import Agente
from . import tests as base
from .vocabulario import Vocabulario, corregir_con, distancia
from .voz import conversacion_del_dia

PROYECTOS = ['App de inventario', 'Sitio web del cliente', 'Manual de usuario']
PERSONAS = ['Elías Gómez', 'Luis Morales', 'Alexa Pérez', 'Mauricio Romero']


class Correccion(SimpleTestCase):
    """Funciones puras, con el vocabulario de los datos de prueba inyectado."""
    def setUp(self):
        self.vocabulario = Vocabulario(PROYECTOS, PERSONAS)

    def corregir(self, texto):
        return corregir_con(texto, self.vocabulario)

    def test_lana_mal_transcrita(self):
        self.assertEqual(self.corregir('¿Cuánta lena nos queda?'), '¿Cuánta lana nos queda?')
        self.assertIn('la lana', self.corregir('¿Cuánta es la nena nos queda?'))
        self.assertEqual(self.corregir('¿Cuánta llena hay?'), '¿Cuánta lana hay?')

    def test_nena_y_llena_comunes_no_cambian(self):
        for frase in ['La nena está llena de juguetes', 'Hola, ¿cómo estás?', 'Tienes una sala libre']:
            self.assertEqual(self.corregir(frase), frase)

    def test_quien_jala_en_el_proyecto(self):
        self.assertEqual(self.corregir('que encala en el proyecto'), 'quien jala en el proyecto')
        self.assertEqual(self.corregir('Tienes halas en el proyecto'), 'Quien jala en el proyecto')
        self.assertEqual(self.corregir('¿Quién halla en el equipo?'), '¿Quién jala en el equipo?')
        # Sin «en el proyecto» o «en el equipo» no hay contexto suficiente
        self.assertEqual(self.corregir('que encala'), 'que encala')

    def test_nombre_de_proyecto_parecido(self):
        self.assertEqual(self.corregir('Dame el presupuesto de app alimentario'),
                         'Dame el presupuesto de App de inventario')
        self.assertEqual(self.corregir('¿Cómo va App Dimentario?'), '¿Cómo va App de inventario?')

    def test_proyecto_empatado_no_se_toca(self):
        vocabulario = Vocabulario(['App de inventario', 'App de inventarios'], [])
        self.assertEqual(corregir_con('el app de inventaria', vocabulario), 'el app de inventaria')

    def test_palabras_del_dominio(self):
        self.assertEqual(self.corregir('Dame el presopuesto'), 'Dame el presupuesto')
        self.assertEqual(self.corregir('Las tareas vensidas'), 'Las tareas vencidas')
        self.assertEqual(self.corregir('Lee los abisos'), 'Lee los avisos')

    def test_nombres_de_integrantes(self):
        self.assertEqual(self.corregir('¿Qué tareas tiene Maurisio Moralez?'), '¿Qué tareas tiene Mauricio Morales?')

    def test_frase_normal_no_cambia(self):
        for frase in ['¿Qué actividades tengo pendientes esta semana?', '¿Cuántas juntas tengo mañana?',
                      'Avisa a Luis que la junta se movió', 'Estoy junto a la sala', 'Gasté mucho en la tienda',
                      '¿Ya se entregó el manual de usuario?', 'Ya entregado el reporte']:
            self.assertEqual(self.corregir(frase), frase)

    def test_otras_formas_de_la_misma_palabra_no_se_corrigen(self):
        self.assertEqual(self.corregir('quiero entregado'), 'quiero entregado')
        self.assertEqual(self.corregir('los minutos'), 'los minutos')

    def test_distancia(self):
        self.assertEqual(distancia('lena', 'lana', 2), 1)
        self.assertEqual(distancia('presopuesto', 'presupuesto', 2), 1)
        self.assertEqual(distancia('abc', 'xyzabc', 1), 2)


class VozConVocabulario(base.ToolsTestCase):
    """El Stick corrige lo transcrito antes de atenderlo y da por hecho el proyecto cuando es claro."""
    def setUp(self):
        super().setUp()
        from django.core.cache import cache

        cache.clear()
        self.stick(1)

    def stick(self, agente_id):
        agente = Agente.objects.get(pk=agente_id)
        clave = agente.generar_clave()
        agente.save(update_fields=['clave_hash'])
        self.esp = APIClient()
        self.esp.credentials(HTTP_AUTHORIZATION=f'Dispositivo {agente.identificador_dispositivo}:{clave}')
        return agente

    def enviar(self):
        return self.esp.generic('POST', '/api/dispositivo/voz/', base.VozDispositivo.AUDIO,
                                content_type='application/octet-stream')

    def hablar(self, texto):
        with mock.patch('agente.voz.transcribir', return_value=texto), \
                mock.patch('agente.voz.conversaciones.responder', return_value={'respuesta': 'ok'}) as responder:
            r = self.enviar()
        self.assertEqual(r.status_code, 200, r.content)
        return r.json(), responder

    def test_corrige_con_los_proyectos_de_la_cuenta(self):
        cuerpo, responder = self.hablar('Dame el presupuesto de app alimentario')
        self.assertEqual(cuerpo['texto'], 'Dame el presupuesto de App de inventario')
        self.assertEqual(responder.call_args.args[2], 'Dame el presupuesto de App de inventario')

    def test_corrige_modismos_e_integrantes(self):
        self.assertEqual(self.hablar('¿Cuánta lena nos queda?')[0]['texto'], '¿Cuánta lana nos queda?')
        self.assertEqual(self.hablar('que encala en el proyecto')[0]['texto'], 'quien jala en el proyecto')
        self.assertEqual(self.hablar('¿Qué tareas tiene Maurisio?')[0]['texto'], '¿Qué tareas tiene Mauricio?')

    def test_solo_conoce_proyectos_visibles(self):
        # «Sitio web del cliente» es solo de Elías: para Mauricio no es vocabulario
        self.assertEqual(self.hablar('el sitio web del clientes')[0]['texto'], 'el Sitio web del cliente')
        self.stick(2)
        self.assertEqual(self.hablar('el sitio web del clientes')[0]['texto'], 'el sitio web del clientes')

    def test_un_solo_proyecto_se_da_por_hecho(self):
        self.assertEqual(Agente.objects.get(pk=2).usuario_id, base.MAURICIO)
        self.stick(2)
        _, responder = self.hablar('¿Qué pendientes hay?')
        self.assertEqual(responder.call_args.kwargs['proyecto_activo'], 1)

    def test_varios_proyectos_usan_el_ultimo_del_dia(self):
        self.assertEqual(Agente.objects.get(pk=1).usuario_id, base.ELIAS)
        _, responder = self.hablar('¿Qué pendientes hay?')
        self.assertIsNone(responder.call_args.kwargs['proyecto_activo'])

        conversacion = conversacion_del_dia(Agente.objects.get(pk=1))
        conversacion.turnos.create(mensaje='Háblame del manual', resultado={
            'respuesta': 'Listo', 'contexto': {'proyecto_actual': 3}})
        _, responder = self.hablar('¿Qué pendientes hay?')
        self.assertEqual(responder.call_args.kwargs['proyecto_activo'], 3)

    def test_proyecto_previo_que_ya_no_es_visible_no_se_usa(self):
        from proyectos.models import ProyectoMiembro

        agente = self.stick(3)  # Luis: App de inventario y Manual
        conversacion = conversacion_del_dia(agente)
        conversacion.turnos.create(mensaje='Háblame del sitio', resultado={
            'respuesta': 'Listo', 'contexto': {'proyecto_actual': 2}})
        _, responder = self.hablar('¿Qué pendientes hay?')
        self.assertIsNone(responder.call_args.kwargs['proyecto_activo'])
        self.assertFalse(ProyectoMiembro.objects.filter(proyecto_id=2, usuario_id=agente.usuario_id).exists())
