"""La guía gana a lo aprendido y a lo guardado; las frases de «paso a paso» y «dame la guía» se reconocen.

Fase 1.3 del plan `docs/plan-mejora-agente.md`.
"""
from .models import AccionAgente, AprendizajeAgente, RespuestaBanco
from .test_flujos import Flujos
from .tests import ELIAS


class GuiasPrioridad(Flujos):
    def aprendida(self, texto):
        return AprendizajeAgente.objects.create(
            frase=texto, frase_normal=texto, tool='preparar_asignar_actividad', tipo='intencion', origen='consola',
            activa=True, argumentos=None)

    def test_la_guia_gana_a_una_frase_aprendida(self):
        self.entrar(ELIAS)
        self.aprendida('cómo creo una nueva actividad')
        c = self.chat('¿Cómo creo una nueva actividad?', sidebar=1)
        self.assertNotIn('tool', c)
        self.assertIn('Nueva actividad', c['respuesta'])
        self.assertFalse(AccionAgente.objects.exists())
        self.sin_ia()

    def test_la_guia_gana_al_banco(self):
        self.entrar(ELIAS)
        RespuestaBanco.objects.create(pregunta='¿Cómo creo una nueva actividad?',
                                      pregunta_normal='como creo una nueva actividad',
                                      respuesta='Dime el título, el responsable y la fecha.')
        c = self.chat('¿Cómo creo una nueva actividad?', sidebar=1)
        self.assertIn('Nueva actividad', c['respuesta'])
        self.assertNotIn('Dime el título', c['respuesta'])
        self.assertFalse(AccionAgente.objects.exists())
        self.sin_ia()

    def test_paso_a_paso_y_dame_la_guia_se_reconocen(self):
        self.entrar(ELIAS)
        for frase in ('Paso a paso para crear una actividad',
                      'Dame la guía para crear una actividad',
                      'Guíame para asignar una tarea',
                      'Explícame cómo agendar una reunión'):
            with self.subTest(frase=frase):
                c = self.chat(frase, sidebar=1)
                self.assertNotIn('tool', c, c)
                self.assertGreater(len(c['respuesta']), 80, c)
        self.sin_ia()

    def test_paso_a_paso_sin_tema_ofrece_opciones(self):
        self.entrar(ELIAS)
        c = self.chat('Paso a paso')
        self.assertEqual(c['codigo'], 'guia_opciones', c)
        self.assertTrue(c['opciones'])
        self.assertTrue(any('actividad' in o['texto'].lower() for o in c['opciones']))
        self.sin_ia()

    def test_la_opcion_de_guia_por_titulo_responde_la_guia(self):
        self.entrar(ELIAS)
        c = self.chat('Guía: Crear, asignar o editar una actividad', sidebar=1)
        self.assertIn('Nueva actividad', c['respuesta'])
        self.sin_ia()

    def test_la_guia_conserva_una_accion_por_confirmar(self):
        preparada = self.reunion_preparada()
        c = self.chat('¿Cómo creo una nueva actividad?', preparada['contexto'], sidebar=1)
        self.assertIn('Nueva actividad', c['respuesta'])
        self.assertIn('pendiente_previo', c['contexto'])
        confirmada = self.chat('sí', c['contexto'])
        self.assertEqual(confirmada['respuesta'], 'Reunión agendada y participantes notificados.')
        self.sin_ia()

    def test_la_guia_conserva_una_pregunta_pendiente(self):
        self.entrar(ELIAS)
        pregunta = self.chat('¿Cuál es el presupuesto?')
        self.assertEqual(self.falta(pregunta), 'proyecto', pregunta)
        c = self.chat('¿Cómo creo una nueva actividad?', pregunta['contexto'], sidebar=1)
        self.assertIn('Nueva actividad', c['respuesta'])
        self.assertIn('pendiente_previo', c['contexto'])
        final = self.chat('de inventario', c['contexto'])
        self.assertEqual(final['tool'], 'consultar_presupuesto', final)
        self.sin_ia()
