"""Pruebas de las consultas por palabras clave (palabras_clave.py): se responden sin IA aunque traigan errores de
transcripción, palabras pegadas, muletillas o habla coloquial; las acciones y lo que no tiene palabras clave sigue
su flujo normal."""
from unittest import mock

from .models import PreguntaAgente
from .tests import ELIAS, LUIS, ToolsTestCase


class PalabrasClave(ToolsTestCase):
    def chat(self, mensaje, contexto=None, sugerencia=None):
        datos = {'mensaje': mensaje, 'contexto': contexto or {}}
        if sugerencia:
            datos['sugerencia'] = sugerencia
        r = self.client.post('/api/agente/chat/', datos, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        return r.json()

    def sin_ia(self, mensaje, **extra):
        with mock.patch('agente.chat.ollama') as ia:
            r = self.chat(mensaje, **extra)
        ia.assert_not_called()
        return r

    def test_muletillas_y_fecha_coloquial(self):
        self.entrar(LUIS)
        r = self.sin_ia('este… qué chamba me falta pa mañana')
        self.assertEqual(r['tool'], 'consultar_vencimientos')
        self.assertEqual(r['via'], PreguntaAgente.Via.ATAJO)
        self.assertEqual(PreguntaAgente.objects.latest('pk').argumentos, {'dias': 1})

    def test_errores_de_una_letra(self):
        self.entrar(ELIAS)
        r = self.sin_ia('fengo opendientes')
        self.assertEqual(r['tool'], 'consultar_actividades')
        self.assertTrue(r['respuesta'].startswith(('Tienes', 'No tienes')), r['respuesta'])

    def test_palabras_pegadas(self):
        self.entrar(LUIS)
        r = self.sin_ia('chambatengo')
        self.assertEqual(r['tool'], 'consultar_actividades')

    def test_lana_es_presupuesto(self):
        self.entrar(ELIAS)
        r = self.sin_ia('cuánta lana nos queda', contexto={'proyecto_sidebar': 1})
        self.assertEqual(r['tool'], 'consultar_presupuesto')
        # Frase que no está en el banco: la reconocen las palabras clave con el proyecto activo
        r = self.sin_ia('pues oye cuánto varo nos sobra', contexto={'proyecto_sidebar': 1})
        self.assertEqual(r['tool'], 'consultar_presupuesto')
        self.assertIn('de presupuesto', r['respuesta'])

    def test_junta_de_hoy(self):
        self.entrar(LUIS)
        r = self.sin_ia('hay junta hoy')
        self.assertEqual(r['tool'], 'consultar_reuniones')
        self.assertEqual(PreguntaAgente.objects.latest('pk').argumentos, {'desde': 'hoy'})

    def test_quien_anda_en_el_equipo(self):
        self.entrar(LUIS)
        r = self.sin_ia('quién anda en el equipo', contexto={'proyecto_sidebar': 1})
        self.assertEqual(r['tool'], 'listar_integrantes')
        self.assertEqual(r['datos']['proyecto_id'], 1)

    def test_accion_no_la_toman_las_palabras_clave(self):
        from . import palabras_clave
        from usuarios.models import Usuario

        self.assertIsNone(palabras_clave.interpretar('asignale la tarea del login a luis', Usuario.objects.get(pk=ELIAS)))
        self.entrar(ELIAS)
        with mock.patch('agente.chat.palabras_clave.interpretar') as interpretar, \
                mock.patch('agente.chat.ollama', return_value=({'content': ''}, 10, 2)):
            r = self.chat('asígnale la tarea del login a Luis')
        interpretar.assert_not_called()  # la regex de crear o asignar actividad lo manda a su flujo
        self.assertNotEqual(r.get('via'), PreguntaAgente.Via.ATAJO)

    def test_ambiguo_pregunta_y_la_opcion_se_elige_sin_ia(self):
        self.entrar(ELIAS)  # líder: «pendientes» puede ser lo suyo o lo del equipo
        r = self.sin_ia('a ver los pendientes')
        self.assertEqual(r['codigo'], 'ambiguo')
        self.assertNotIn('tool', r)
        self.assertEqual([s['texto'] for s in r['sugerencias']], ['Mis actividades', 'Actividades del equipo'])
        self.assertIn('«Actividades del equipo»', r['respuesta'])
        # Elegir la sugerencia (la web manda su id y su texto) ejecuta su tool sin IA
        s = r['sugerencias'][1]
        elegida = self.sin_ia(s['texto'], contexto=r['contexto'], sugerencia=s['id'])
        self.assertEqual(elegida['tool'], 'consultar_actividades')
        self.assertEqual(PreguntaAgente.objects.latest('pk').argumentos, {'alcance': 'liderados'})
        # Responder con palabras también sirve
        dicha = self.sin_ia('las mías', contexto=r['contexto'])
        self.assertEqual(dicha['tool'], 'consultar_actividades')
        self.assertTrue(dicha['respuesta'].startswith(('Tienes', 'No tienes')), dicha['respuesta'])

    def test_dos_conceptos_preguntan_cual(self):
        self.entrar(LUIS)
        r = self.sin_ia('reuniones y avisos')
        self.assertEqual(r['codigo'], 'ambiguo')
        self.assertEqual([o['tool'] for o in r['contexto']['opciones_clave']], ['consultar_reuniones', 'leer_avisos'])
        self.assertEqual(self.sin_ia('la segunda', contexto=r['contexto'])['tool'], 'leer_avisos')

    def test_sin_palabras_clave_llega_a_la_ia(self):
        self.entrar(LUIS)
        with mock.patch('agente.chat.ollama', return_value=({'content': 'Hola'}, 10, 2)) as ia:
            self.chat('cuéntame algo del clima de Tijuana')
        ia.assert_called_once()

    def test_acciones_con_aviso_o_nueva_actividad_no_se_toman_como_consulta(self):
        from . import palabras_clave
        from .interprete import normalizar
        from usuarios.models import Usuario

        usuario = Usuario.objects.get(pk=ELIAS)
        for frase in (
            'envíame un aviso por correo',
            'mándame un aviso',
            'necesito que me envíes un aviso',
            'reserva una reunión',
            'organiza una sesión de trabajo',
            'me gustaría que se proporcione una nueva tarea',
            'es necesario que se defina una nueva actividad',
        ):
            with self.subTest(frase=frase):
                self.assertIsNone(palabras_clave.interpretar(normalizar(frase), usuario), frase)
        self.assertEqual(palabras_clave.interpretar('mis avisos', usuario)[0], 'leer_avisos')
        self.assertEqual(palabras_clave.interpretar('que actividades tengo', usuario)[0], 'consultar_actividades')
