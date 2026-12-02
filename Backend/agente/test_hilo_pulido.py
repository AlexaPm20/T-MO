"""Pulido del hilo: el contexto viejo caduca y una petición nueva gana a la pregunta pendiente.

Casos de la fase 1.1 y 1.2 de `docs/plan-mejora-agente.md`.
"""
from datetime import timedelta
from unittest import mock

from django.utils import timezone

from reuniones.models import Reunion

from . import campos, chat
from .interprete import normalizar
from .models import AccionAgente, RespuestaBanco, TurnoAgente
from .test_flujos import Flujos, proximo
from .tests import ELIAS
from usuarios.models import Usuario


class ContextoQueCaduca(Flujos):
    def preparar_reunion_guardada(self):
        self.entrar(ELIAS)
        c = self.guardada('Agenda una reunión de planeación el jueves a las 4 virtual con todo el equipo', activo=1)
        self.assertIn('accion', c, c)
        return c['conversacion']['id']

    def test_una_accion_de_ocho_minutos_sigue_vigente(self):
        pk = self.preparar_reunion_guardada()
        TurnoAgente.objects.filter(conversacion_id=pk).update(fecha=timezone.now() - timedelta(minutes=8))
        c = self.guardada('sí', pk)
        self.assertEqual(c['respuesta'], 'Reunión agendada y participantes notificados.')
        self.assertTrue(Reunion.objects.filter(titulo='Reunión de planeación').exists())
        self.sin_ia()

    def test_al_retomar_a_los_doce_minutos_empieza_limpio(self):
        pk = self.preparar_reunion_guardada()
        TurnoAgente.objects.filter(conversacion_id=pk).update(fecha=timezone.now() - timedelta(minutes=12))
        # El «sí» ya no tiene la acción vieja: la petición nueva no la confirma ni la recuerda.
        self.ia.return_value = ({'role': 'assistant', 'content': ''}, 10, 3)
        c = self.guardada('sí', pk)
        self.assertNotIn('accion', c['contexto'])
        self.assertNotIn('pendiente', c['contexto'])
        self.assertFalse(Reunion.objects.filter(titulo='Reunión de planeación').exists())


class PeticionNuevaGana(Flujos):
    def pregunta_presupuesto(self):
        self.entrar(ELIAS)
        c = self.chat('¿Cuál es el presupuesto?')
        self.assertEqual(self.falta(c), 'proyecto', c)
        return c

    def banco_de_prueba(self, respuesta='Una propuesta interna la revisa un líder.'):
        return RespuestaBanco.objects.create(pregunta='política de propuestas internas',
                                             pregunta_normal='politica de propuestas internas', respuesta=respuesta)

    def test_el_banco_gana_a_la_pregunta_pendiente_y_luego_se_retoma(self):
        self.banco_de_prueba()
        pregunta = self.pregunta_presupuesto()
        c = self.chat('política de propuestas internas', pregunta['contexto'])
        self.assertIn('Una propuesta interna la revisa un líder.', c['respuesta'])
        self.assertIn('pendiente_previo', c['contexto'])
        final = self.chat('de inventario', c['contexto'])
        self.assertEqual(final['tool'], 'consultar_presupuesto', final)
        self.assertIn('App de inventario', final['respuesta'])
        self.sin_ia()

    def test_la_guia_gana_a_la_pregunta_pendiente_y_luego_se_retoma(self):
        pregunta = self.pregunta_presupuesto()
        c = self.chat('¿Cómo creo un reporte?', pregunta['contexto'])
        self.assertIn('Nuevo reporte', c['respuesta'])
        self.assertIn('pendiente_previo', c['contexto'])
        final = self.chat('de inventario', c['contexto'])
        self.assertEqual(final['tool'], 'consultar_presupuesto', final)
        self.assertIn('App de inventario', final['respuesta'])
        self.sin_ia()

    def test_una_accion_completa_gana_a_la_pregunta_pendiente(self):
        pregunta = self.pregunta_presupuesto()
        c = self.chat('Agenda una reunión de planeación el jueves a las 4 virtual con todo el equipo',
                      pregunta['contexto'], sidebar=1)
        self.assertEqual(c['tool'], 'preparar_reunion', c)
        self.assertIn('accion', c)
        self.sin_ia()

    def test_el_banco_responde_aunque_haya_una_accion_por_confirmar(self):
        self.banco_de_prueba()
        preparada = self.reunion_preparada()
        c = self.chat('política de propuestas internas', preparada['contexto'])
        self.assertIn('Una propuesta interna la revisa un líder.', c['respuesta'])
        self.assertIn('pendiente_previo', c['contexto'])
        confirmada = self.chat('sí', c['contexto'])
        self.assertEqual(confirmada['respuesta'], 'Reunión agendada y participantes notificados.')
        self.sin_ia()


class ControlesDeConversacion(Flujos):
    def test_nueva_consulta_sale_de_un_titulo_pendiente(self):
        self.entrar(ELIAS)
        contexto = {'pendiente': {'tool': 'preparar_asignar_actividad', 'falta': 'titulo', 'argumentos': {}},
                    'ultima': '¿Cómo se llamará la actividad?'}
        c = self.chat('nueva consulta', contexto)
        self.assertIn('Empezamos de nuevo', c['respuesta'])
        self.assertNotIn('pendiente', c['contexto'])
        self.sin_ia()

    def test_olvida_lo_anterior_descarta_la_accion_preparada(self):
        preparada = self.reunion_preparada()
        c = self.chat('olvida lo anterior', preparada['contexto'])
        self.assertIn('Empezamos de nuevo', c['respuesta'])
        self.assertNotIn('accion', c['contexto'])
        self.assertFalse(AccionAgente.objects.exists())
        self.sin_ia()

    def test_en_que_quedamos_repite_la_pregunta_pendiente(self):
        self.entrar(ELIAS)
        contexto = {'pendiente': {'tool': 'consultar_presupuesto', 'falta': 'proyecto', 'argumentos': {}},
                    'ultima': '¿De cuál proyecto?'}
        c = self.chat('¿En qué quedamos?', contexto)
        self.assertIn('¿De cuál proyecto?', c['respuesta'])
        self.assertEqual(self.falta(c), 'proyecto')
        self.sin_ia()

    def test_en_que_quedamos_recuerda_la_accion_por_confirmar(self):
        preparada = self.reunion_preparada()
        c = self.chat('¿En qué quedamos?', preparada['contexto'])
        self.assertIn('Sigue pendiente', c['respuesta'])
        self.assertIn('Reunión de planeación', c['respuesta'])
        self.assertIn('accion', c['contexto'])
        self.sin_ia()


class ConfirmacionEstricta(Flujos):
    def test_palabras_fuertes_y_debiles(self):
        for frase in ('sí', 'sip', 'claro', 'confirmo', 'hazlo', 'adelante', 'dale', 'sí, adelante'):
            with self.subTest(frase=frase):
                self.assertTrue(campos.es_confirmacion(normalizar(frase)))
        for frase in ('ok', 'listo', 'va', 'sale', 'perfecto', 'gracias', 'por favor'):
            with self.subTest(frase=frase):
                self.assertFalse(campos.es_confirmacion(normalizar(frase)))
        for frase in ('ok', 'listo', 'va', 'sale', 'perfecto'):
            with self.subTest(frase=frase):
                self.assertTrue(campos.es_confirmacion_debil(normalizar(frase)))
        self.assertFalse(campos.es_confirmacion_debil('gracias'))

    def test_ok_pregunta_y_si_confirma(self):
        c = self.reunion_preparada()
        ok = self.chat('ok', c['contexto'])
        self.assertIn('¿Confirmas?', ok['respuesta'])
        self.assertIn('accion', ok['contexto'])
        self.assertFalse(Reunion.objects.filter(titulo='Reunión de planeación').exists())
        si = self.chat('sí', ok['contexto'])
        self.assertEqual(si['respuesta'], 'Reunión agendada y participantes notificados.')
        self.sin_ia()

    def test_ok_con_correccion_corrige_sin_ejecutar(self):
        c = self.reunion_preparada()
        c = self.chat('ok, mejor el martes', c['contexto'])
        self.assertIn('accion', c, c)
        self.assertFalse(Reunion.objects.filter(titulo='Reunión de planeación').exists())
        self.assertEqual(AccionAgente.objects.get().parametros['fecha'], proximo('martes').isoformat())
        self.sin_ia()


class HistorialYNoRepetir(Flujos):
    def test_el_historial_corto_conserva_dos_turnos_y_el_presupuesto(self):
        historial = [{'role': 'user' if i % 2 == 0 else 'assistant', 'content': f'mensaje {i} ' + 'x' * 180}
                     for i in range(6)]
        corto = chat._historial_corto(historial)
        self.assertLessEqual(len(corto), 4)
        self.assertLessEqual(sum(len(m['content']) for m in corto), chat.MAX_HISTORIAL_TOTAL)
        self.assertEqual(corto[-1]['content'], historial[-1]['content'][-200:] if len(historial[-1]['content']) > 200
                         else historial[-1]['content'])

    def test_no_repite_la_respuesta_anterior_en_una_consulta_nueva(self):
        self.entrar(ELIAS)
        self.ia.return_value = ({'role': 'assistant', 'content': 'No sé qué hacer.'}, 10, 5)
        primero = self.chat('estoy atorado con el login')
        self.assertEqual(primero['respuesta'], 'No sé qué hacer.')
        segundo = self.chat('estoy atorado con el correo', primero['contexto'])
        self.assertIn('No entendí esa consulta nueva', segundo['respuesta'])
        self.assertEqual(segundo['codigo'], 'no_repetir')

    def test_el_tema_anterior_queda_en_el_contexto(self):
        self.entrar(ELIAS)
        c = self.chat('¿Qué actividades tengo?')
        self.assertEqual(c['contexto']['tema']['tool'], 'consultar_actividades')

    def test_el_puente_recibe_cuatro_mensajes_previos_como_maximo(self):
        usuario = Usuario.objects.get(pk=ELIAS)
        self.ia.return_value = ({'role': 'assistant', 'content': ''}, 1, 1)
        historial = [{'role': 'user' if i % 2 == 0 else 'assistant', 'content': f'mensaje {i}'} for i in range(6)]
        chat.conversar_web(usuario, 'consulta rara', {}, historial=historial)
        mensajes = self.ia.call_args[0][0]
        self.assertEqual(len(mensajes), 6)  # system + 4 previos + el mensaje actual


class AtajosYAyuda(Flujos):
    def preparar_titulo(self):
        self.entrar(ELIAS)
        return self.guardada('Crea una actividad', activo=1)

    def test_ayuda_no_se_guarda_como_titulo(self):
        c = self.preparar_titulo()
        pk = c['conversacion']['id']
        c = self.guardada('ayuda', pk)
        self.assertEqual(self.falta(c), 'titulo', c)
        self.assertIn('puedo consultar', c['respuesta'])
        c = self.guardada('Diseño de login', pk)
        self.assertEqual(c['contexto']['pendiente']['argumentos']['titulo'], 'Diseño de login')
        self.sin_ia()

    def test_permisos_no_se_guardan_como_titulo(self):
        c = self.preparar_titulo()
        pk = c['conversacion']['id']
        c = self.guardada('¿Puedo asignar actividades?', pk)
        self.assertEqual(self.falta(c), 'titulo', c)
        self.assertIn('líder', c['respuesta'].lower())
        self.sin_ia()

    def test_un_atajo_con_contiene_funciona_en_el_chat_principal(self):
        self.entrar(ELIAS)
        c = self.guardada('puedo deshacer el cambio', activo=1)
        self.assertIn('no se deshace solo', c['respuesta'])
        self.sin_ia()

    def test_las_capas_deterministas_ganan_aunque_haya_proveedor_amplio(self):
        self.entrar(ELIAS)
        proveedor = mock.Mock()
        with mock.patch('agente.chat._proveedor', return_value=proveedor):
            c = self.chat('gracias')
        proveedor.assert_not_called()
        self.assertIn('Con gusto', c['respuesta'])
        self.sin_ia()
