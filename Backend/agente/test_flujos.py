"""Flujos conversacionales de Tmo-T AI (casos 1-37 del plan del agente): el hilo no se pierde, los datos sueltos se
entienden sin IA, las peticiones completas llegan al resumen y los seguimientos («¿Los marco como leídos?») se
contestan con un «sí».

Datos de prueba: Elías (1) lidera todos los proyectos; Luis (2), Alexa (3) y Mauricio (4) son miembros.
Proyectos abiertos: 1 App de inventario (todos), 2 Sitio web (solo Elías), 3 Manual (Elías, Luis, Alexa).
«sin IA» = la IA simulada nunca se llama (ia.assert_not_called()).
"""
from datetime import timedelta
from unittest import mock

from django.utils import timezone

from actividades.models import Actividad
from documentos.models import PlantillaDocumento
from incidentes.models import Incidente
from notificaciones.models import Notificacion
from proyectos.models import Funcion, ProyectoMiembro
from reuniones.models import Reunion, UsuarioReunion
from usuarios.models import Usuario

from . import banco, conversaciones
from .models import AccionAgente, ConversacionAgente, PreguntaAgente, TurnoAgente
from .puente import IANoDisponible
from .tests import ALEXA, ELIAS, LUIS, MAURICIO, ToolsTestCase

DIAS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo']


def proximo(dia):
    """Fecha del próximo «lunes», «martes»… (nunca hoy), como la entiende el agente."""
    hoy = timezone.localdate()
    return hoy + timedelta(days=(DIAS.index(dia) - hoy.weekday() - 1) % 7 + 1)


class Flujos(ToolsTestCase):
    def setUp(self):
        super().setUp()
        self.ia = self.enterContext(mock.patch('agente.chat.ollama'))

    def chat(self, mensaje, contexto=None, sidebar=None):
        contexto = dict(contexto or {})
        if sidebar:
            contexto['proyecto_sidebar'] = sidebar
        r = self.client.post('/api/agente/chat/', {'mensaje': mensaje, 'contexto': contexto}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        return r.json()

    def guardada(self, mensaje, conversacion=None, activo=None):
        """Mensaje en una conversación guardada (como la web principal)."""
        datos = {'mensaje': mensaje, 'conversacion': conversacion}
        if activo:
            datos['proyecto_activo'] = activo
        r = self.client.post('/api/agente/chat/', datos, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        return r.json()

    def falta(self, c):
        return (c['contexto'].get('pendiente') or {}).get('falta')

    def sin_ia(self):
        self.ia.assert_not_called()

    def reunion_preparada(self, **extra):
        """Elías con una reunión lista para confirmar (el jueves a las 4, virtual, todo el equipo)."""
        self.entrar(ELIAS)
        c = self.chat('Agenda una reunión de planeación el jueves a las 4 virtual con todo el equipo', sidebar=1)
        self.assertIn('accion', c, c)
        return c


# ===================== Hilo y confirmación (1-12) =====================

class HiloYConfirmacion(Flujos):
    def test_01_la_respuesta_aviso_no_lee_los_avisos(self):
        self.entrar(ELIAS)
        c = self.chat('avísale a Alexa que mañana no hay junta')
        self.assertEqual(self.falta(c), 'canal', c)
        c = self.chat('aviso', c['contexto'])
        self.assertEqual(c['tool'], 'preparar_aviso', c)
        self.assertIn('accion', c)
        self.assertIn('El aviso para Alexa Pérez dirá: «Mañana no hay junta».', c['respuesta'])
        self.sin_ia()

    def test_02_la_respuesta_minuta_da_las_plantillas_de_minuta(self):
        self.entrar(ELIAS)
        # «¿Plantillas de reporte o de minuta?» (lo que pregunta listar_plantillas sin tipo)
        estado, cuerpo = self.tool('listar_plantillas', proyecto=1)
        self.assertEqual(cuerpo['faltantes'][0]['campo'], 'tipo')
        contexto = {'pendiente': {'tool': 'listar_plantillas', 'falta': 'tipo', 'argumentos': {'proyecto': 1}}}
        c = self.chat('minuta', contexto)
        self.assertEqual(c['tool'], 'listar_plantillas', c)
        self.assertIn('Minuta estándar', c['respuesta'])
        self.assertNotIn('Avance semanal', c['respuesta'])
        self.sin_ia()

    def preparar_incidente(self):
        self.entrar(ELIAS)
        contexto = {'pendiente': {'tool': 'preparar_incidente', 'falta': 'prioridad',
                                  'argumentos': {'actividad': 6, 'descripcion': 'No guarda las plantillas'}}}
        c = self.chat('alta', contexto)
        self.assertEqual(self.falta(c), 'avisar_lider', c)
        return c

    def test_03_no_a_avisar_al_lider_no_cancela_el_incidente(self):
        c = self.chat('no', self.preparar_incidente()['contexto'])
        self.assertIn('accion', c, c)
        self.assertNotIn('avisaré al líder', c['respuesta'])
        self.assertFalse(AccionAgente.objects.get().parametros['avisar_lider'])
        c = self.chat('sí', c['contexto'])
        self.assertTrue(Incidente.objects.filter(descripcion='No guarda las plantillas').exists())
        self.sin_ia()

    def test_03_si_a_avisar_al_lider(self):
        c = self.chat('sí, avísale', self.preparar_incidente()['contexto'])
        self.assertIn('avisaré al líder por correo', c['respuesta'])
        self.sin_ia()

    def test_04_la_plantilla_por_defecto(self):
        PlantillaDocumento.objects.filter(pk=3).update(predeterminada=True)
        for respuesta in ('la de por defecto', 'sí'):
            with self.subTest(respuesta=respuesta):
                self.entrar(ELIAS)
                contexto = {'pendiente': {'tool': 'preparar_reporte', 'falta': 'plantilla',
                                          'argumentos': {'proyecto': 1, 'equipo': 1},
                                          'opciones': [{'id': 3, 'texto': 'Avance semanal'},
                                                       {'id': 4, 'texto': 'Presupuesto'}]}}
                c = self.chat(respuesta, contexto)
                self.assertEqual(c['tool'], 'preparar_reporte', c)
                self.assertIn('Resumen', c['respuesta'])  # primer campo de «Avance semanal»
                self.assertEqual(self.falta(c), 'campos.Resumen')
        self.sin_ia()

    def test_04_otra_plantilla_lista_las_opciones(self):
        self.entrar(ELIAS)
        contexto = {'pendiente': {'tool': 'preparar_reporte', 'falta': 'plantilla', 'argumentos': {'proyecto': 1},
                                  'opciones': [{'id': 3, 'texto': 'Avance semanal'}, {'id': 4, 'texto': 'Presupuesto'}]}}
        c = self.chat('no, otra', contexto)
        self.assertIn('Avance semanal y Presupuesto', c['respuesta'])
        self.assertEqual(self.falta(c), 'plantilla')
        c = self.chat('la segunda', c['contexto'])
        self.assertEqual(c['contexto']['pendiente']['argumentos'].get('plantilla'), 4, c)
        self.sin_ia()

    def test_05_si_pero_mejor_el_martes_vuelve_a_preparar(self):
        c = self.reunion_preparada()
        anterior = c['accion']['id']
        c = self.chat('sí, pero mejor el martes', c['contexto'])
        self.assertIn('accion', c, c)
        self.assertNotEqual(c['accion']['id'], anterior)
        self.assertFalse(AccionAgente.objects.filter(pk=anterior).exists())
        self.assertEqual(AccionAgente.objects.get().parametros['fecha'], proximo('martes').isoformat())
        self.assertFalse(Reunion.objects.filter(titulo='Reunión de planeación').exists())
        self.sin_ia()

    def test_06_no_mejor_a_las_5_pregunta_antes_de_cambiar(self):
        preparada = self.reunion_preparada()
        c = self.chat('no, mejor a las 5', preparada['contexto'])
        self.assertEqual(c['respuesta'], '¿La cambio a las 17:00? Si prefieres cancelarla, dime «cancela».', c)
        self.assertEqual(AccionAgente.objects.get().parametros['hora'], '16:00')
        cambiada = self.chat('sí', c['contexto'])
        self.assertIn('a las 17:00', cambiada['respuesta'])
        self.assertEqual(AccionAgente.objects.get().parametros['hora'], '17:00')
        self.assertFalse(Reunion.objects.filter(titulo='Reunión de planeación').exists())
        self.sin_ia()

    def test_06_no_a_la_duda_deja_la_accion_y_cancela_la_cancela(self):
        preparada = self.reunion_preparada()
        duda = self.chat('no, mejor a las 5', preparada['contexto'])
        igual = self.chat('no', duda['contexto'])
        self.assertTrue(igual['respuesta'].startswith('La dejo como estaba. Agendo «Reunión de planeación»'), igual)
        self.assertEqual(AccionAgente.objects.get().parametros['hora'], '16:00')
        duda = self.chat('no, mejor a las 5', igual['contexto'])
        self.chat('cancela', duda['contexto'])
        self.assertFalse(AccionAgente.objects.exists())
        self.sin_ia()

    def test_07_ok_gracias_confirma_y_por_favor_cambia_la_fecha_no(self):
        c = self.reunion_preparada()
        cambio = self.chat('por favor cambia la fecha', c['contexto'])
        self.assertEqual(self.falta(cambio), 'fecha', cambio)
        self.assertFalse(Reunion.objects.filter(titulo='Reunión de planeación').exists())
        # «ok gracias», «listo» o «sí, adelante» confirman (decisión de la persona usuaria)
        c = self.chat('ok gracias', self.reunion_preparada()['contexto'])
        self.assertEqual(c['respuesta'], 'Reunión agendada y participantes notificados.', c)
        self.sin_ia()

    def test_08_una_consulta_en_medio_conserva_la_accion(self):
        c = self.reunion_preparada()
        consulta = self.chat('¿qué tengo el jueves?', c['contexto'])
        self.assertEqual(consulta['tool'], 'consultar_reuniones', consulta)
        self.assertIn('Sigue pendiente: Agendo «Reunión de planeación»', consulta['respuesta'])
        c = self.chat('sí', consulta['contexto'])
        self.assertEqual(c['respuesta'], 'Reunión agendada y participantes notificados.', c)
        self.sin_ia()

    def preparar_titulo(self):
        self.entrar(ELIAS)
        return self.guardada('Crea una actividad', activo=1)

    def test_09_ayuda_dentro_de_un_titulo(self):
        c = self.preparar_titulo()
        self.assertEqual(self.falta(c), 'titulo', c)
        c = self.guardada('Ayuda con el login', c['conversacion']['id'])
        self.assertEqual(c['contexto']['pendiente']['argumentos']['titulo'], 'Ayuda con el login', c)
        self.assertEqual(self.falta(c), 'responsable')
        self.sin_ia()

    def test_10_descripcion_con_objetivos_del_proyecto(self):
        self.entrar(ELIAS)
        contexto = {'pendiente': {'tool': 'preparar_incidente', 'falta': 'descripcion', 'argumentos': {'actividad': 6}}}
        c = self.chat('no cargan los objetivos del proyecto', contexto)
        self.assertEqual(c['contexto']['pendiente']['argumentos']['descripcion'], 'no cargan los objetivos del proyecto')
        self.assertEqual(self.falta(c), 'prioridad')
        self.sin_ia()

    def test_11_titulo_que_empieza_con_como(self):
        c = self.preparar_titulo()
        c = self.guardada('Cómo mejorar el reporte', c['conversacion']['id'])
        self.assertEqual(c['contexto']['pendiente']['argumentos']['titulo'], 'Cómo mejorar el reporte', c)
        self.sin_ia()

    def test_12_la_accion_sigue_vigente_en_la_conversacion_guardada(self):
        self.entrar(ELIAS)
        c = self.guardada('Agenda una reunión de planeación el jueves a las 4 virtual con todo el equipo', activo=1)
        pk = c['conversacion']['id']
        self.assertIn('accion', c, c)
        TurnoAgente.objects.filter(conversacion_id=pk).update(fecha=timezone.now() - timedelta(minutes=8))
        c = self.guardada('sí', pk)
        self.assertEqual(c['respuesta'], 'Reunión agendada y participantes notificados.', c)

    def test_12_vencida_se_prepara_de_nuevo(self):
        self.entrar(ELIAS)
        c = self.guardada('Agenda una reunión de planeación el jueves a las 4 virtual con todo el equipo', activo=1)
        pk = c['conversacion']['id']
        hace = timezone.now() - timedelta(minutes=16)
        TurnoAgente.objects.filter(conversacion_id=pk).update(fecha=hace)
        AccionAgente.objects.update(fecha_registro=hace)
        c = self.guardada('sí', pk)
        self.assertEqual((c['codigo'], c['respuesta']), ('accion_vencida', banco.error('accion_vencida')))
        c = self.guardada('sí', pk)
        self.assertIn('accion', c, c)
        self.assertTrue(c['respuesta'].startswith('Agendo «Reunión de planeación»'))
        self.sin_ia()


# ===================== Datos sin IA (13-22) =====================

class DatosSinIA(Flujos):
    def test_13_crear_actividad_completa_sin_ia(self):
        self.entrar(ELIAS)
        c = self.guardada('crea una actividad', activo=1)
        pk = c['conversacion']['id']
        for mensaje, siguiente in (('Diseño de login', 'responsable'), ('Alexa', 'fecha_limite'),
                                   ('el viernes', 'prioridad'), ('alta', None)):
            c = self.guardada(mensaje, pk)
            self.assertEqual(self.falta(c), siguiente, (mensaje, c))
        self.assertIn('Voy a crear la actividad «Diseño de login»', c['respuesta'])
        self.guardada('sí', pk)
        actividad = Actividad.objects.get(titulo='Diseño de login')
        self.assertEqual((actividad.responsable_id, actividad.prioridad, actividad.fecha_limite),
                         (ALEXA, 'alta', proximo('viernes')))
        self.sin_ia()

    def test_14_reunion_paso_a_paso_sin_ia(self):
        self.entrar(ELIAS)
        c = self.chat('agenda una reunión', sidebar=1)
        for mensaje, siguiente in (('el jueves', 'hora'), ('a las 4', 'modalidad'), ('virtual', 'participantes'),
                                   ('todo el equipo', None)):
            self.assertEqual(self.falta(c), {'hora': 'fecha', 'modalidad': 'hora', 'participantes': 'modalidad',
                                             None: 'participantes'}[siguiente], c)
            c = self.chat(mensaje, c['contexto'], sidebar=1)
        self.assertIn('accion', c, c)
        self.chat('sí', c['contexto'], sidebar=1)
        reunion = Reunion.objects.get(titulo='Reunión de equipo', fecha=proximo('jueves'))
        self.assertEqual((reunion.hora.hour, reunion.modalidad), (16, 'virtual'))
        self.sin_ia()

    def test_15_conflicto_de_horario_se_corrige_con_la_hora(self):
        Reunion.objects.create(titulo='Revisión', fecha=proximo('jueves'), hora='16:00', modalidad='virtual',
                               proyecto_id=1, creado_por_id=ELIAS)
        self.entrar(ELIAS)
        c = self.chat('agenda una reunión el jueves a las 4 virtual con todo el equipo', sidebar=1)
        self.assertEqual(c['codigo'], 'conflicto_horario', c)
        self.assertIn('«Revisión»', c['respuesta'])
        c = self.chat('a las 5', c['contexto'])
        self.assertIn('accion', c, c)
        self.assertIn('a las 17:00', c['respuesta'])
        self.sin_ia()

    def test_16_fecha_que_no_se_entiende_vuelve_a_preguntar(self):
        self.entrar(ELIAS)
        c = self.guardada('crea una actividad', activo=1)
        pk = c['conversacion']['id']
        for mensaje in ('Diseño de login', 'Alexa'):
            c = self.guardada(mensaje, pk)
        c = self.guardada('cuando se pueda', pk)
        self.assertIn('No entendí la fecha «cuando se pueda»', c['respuesta'])
        self.assertEqual(self.falta(c), 'fecha_limite')
        argumentos = c['contexto']['pendiente']['argumentos']
        self.assertEqual((argumentos['titulo'], argumentos['responsable']), ('Diseño de login', ALEXA))
        self.sin_ia()

    def test_17_responsable_ambiguo_por_ordinal(self):
        otro = self.agregar_luis_alberto()
        self.entrar(ELIAS)
        contexto = {'pendiente': {'tool': 'preparar_asignar_actividad', 'falta': 'responsable',
                                  'argumentos': {'proyecto': 1, 'titulo': 'Revisión'}}}
        c = self.chat('Luis', contexto)
        self.assertEqual(c['codigo'], 'ambiguo', c)
        segundo = c['opciones'][1]
        c = self.chat('el segundo', c['contexto'])
        self.assertEqual(c['contexto']['pendiente']['argumentos']['responsable'], segundo['id'], c)
        self.assertIn(segundo['id'], (otro.pk, LUIS))
        self.sin_ia()

    def test_18_el_otro_proyecto(self):
        self.entrar(ELIAS)
        contexto = {'proyecto_actual': 1, 'pendiente': {
            'tool': 'consultar_presupuesto', 'falta': 'proyecto', 'argumentos': {},
            'opciones': [{'id': 1, 'texto': 'App de inventario'}, {'id': 3, 'texto': 'Manual de usuario'}]}}
        c = self.chat('el otro proyecto', contexto)
        self.assertEqual(c['tool'], 'consultar_presupuesto', c)
        self.assertIn('Manual de usuario', c['respuesta'])
        self.sin_ia()

    def test_19_reporte_campo_por_campo(self):
        self.entrar(ELIAS)
        c = self.chat('Haz un reporte', sidebar=1)
        respuestas = {'equipo': 'Equipo de desarrollo', 'plantilla': 'Avance semanal', 'campos.Resumen': 'Vamos bien',
                      'campos.Logros': 'Terminamos el login', 'campos.Pendientes': 'El tablero'}
        while (falta := self.falta(c)) in respuestas:
            c = self.chat(respuestas.pop(falta), c['contexto'], sidebar=1)
        self.assertIn('Vista previa del reporte', c['respuesta'], c)
        self.assertIn('Logros: Terminamos el login.', c['respuesta'])
        self.sin_ia()

    def test_20_minuta_con_puntos_clave(self):
        hoy = timezone.localtime()
        reunion = Reunion.objects.create(titulo='Seguimiento', fecha=hoy.date(), hora=(hoy - timedelta(hours=1)).time(),
                                         modalidad='virtual', proyecto_id=3, creado_por_id=ELIAS)
        UsuarioReunion.objects.create(reunion=reunion, usuario_id=ELIAS)
        self.entrar(ELIAS)
        contexto = {'pendiente': {'tool': 'preparar_minuta', 'falta': 'puntos_clave',
                                  'argumentos': {'reunion': reunion.pk, 'plantilla': 2}}}
        redactado = {'role': 'assistant', 'content': '{"bien": "Avance", "mejorar": "Tiempos", "acciones": "Revisar"}'}
        with mock.patch('agente.tools.puente.pedir', return_value=(redactado, 10, 10)) as redactar:
            c = self.chat('Revisamos el avance y quedó pendiente el manual', contexto)
        redactar.assert_called_once()
        self.assertIn('Revisamos el avance y quedó pendiente el manual', redactar.call_args[0][0]['messages'][1]['content'])
        self.assertEqual(c['tool'], 'preparar_minuta', c)
        self.sin_ia()

    def test_21_prioridad_invalida_conserva_lo_demas(self):
        self.entrar(ELIAS)
        contexto = {'pendiente': {'tool': 'preparar_asignar_actividad', 'falta': 'prioridad', 'argumentos': {
            'proyecto': 1, 'titulo': 'Revisión', 'responsable': ALEXA, 'fecha_limite': proximo('viernes').isoformat()}}}
        c = self.chat('altísima', contexto)
        self.assertEqual(c['respuesta'], '«altísima» no es válido. ¿Qué prioridad tendrá la actividad: baja, media, '
                                         'alta o urgente?')
        self.assertEqual(self.falta(c), 'prioridad')
        self.assertEqual(c['contexto']['pendiente']['argumentos']['titulo'], 'Revisión')
        self.sin_ia()

    def test_22_cambio_de_proyecto_activo_a_mitad(self):
        self.entrar(ELIAS)
        contexto = {'pendiente': {'tool': 'preparar_asignar_actividad', 'falta': 'titulo', 'argumentos': {'proyecto': 1}}}
        c = self.chat('Diseño de login', contexto, sidebar=3)
        self.assertEqual(self.falta(c), 'responsable', c)
        self.assertIn('Sigo con «App de inventario», donde empezaste', c['respuesta'])
        # Se avisa una vez
        c = self.chat('Alexa', c['contexto'], sidebar=3)
        self.assertNotIn('Sigo con', c['respuesta'])
        self.sin_ia()


# ===================== Petición completa y seguimientos (23-30) =====================

class PeticionCompleta(Flujos):
    def test_23_reunion_dicha_completa(self):
        c = self.reunion_preparada()
        self.assertTrue(c['respuesta'].startswith('Agendo «Reunión de planeación»'), c)
        self.assertIn('a las 16:00, virtual, con los', c['respuesta'])
        parametros = AccionAgente.objects.get().parametros
        self.assertEqual((parametros['fecha'], parametros['hora']), (proximo('jueves').isoformat(), '16:00'))
        self.sin_ia()

    def test_24_marca_como_terminada(self):
        self.entrar(ELIAS)
        c = self.chat('marca Tablero de actividades como terminada')
        self.assertEqual(c['respuesta'], 'Voy a marcar «Tablero de actividades» como terminada. ¿Confirmas?', c)
        sin = self.chat('pon Plantillas de minuta como terminada')
        self.assertEqual(sin['codigo'], 'sin_entregables', sin)
        self.sin_ia()

    def test_25_reasigna(self):
        self.entrar(ELIAS)
        c = self.chat('reasigna Plantillas de minuta a Alexa')
        self.assertEqual(c['codigo'], 'ya_asignada', c)
        c = self.chat('sí', c['contexto'])
        self.assertTrue(c['respuesta'].startswith('Voy a reasignar «Plantillas de minuta» de '), c)
        self.assertIn(' a Alexa Pérez.', c['respuesta'])
        self.chat('sí', c['contexto'])
        self.assertEqual(Actividad.objects.get(pk=6).responsable_id, ALEXA)
        self.sin_ia()

    def test_26_aviso_por_correo_completo(self):
        self.entrar(ELIAS)
        c = self.chat('avísale a Alexa por correo que la entrega se movió al lunes')
        self.assertEqual(c['respuesta'], 'El correo para Alexa Pérez dirá: «La entrega se movió al lunes». ¿Lo envío?', c)
        self.sin_ia()

    def test_27_leer_y_marcar_avisos(self):
        self.entrar(MAURICIO)
        Notificacion.objects.filter(usuario_id=MAURICIO).update(leida=True)
        Notificacion.objects.create(usuario_id=MAURICIO, tipo=Notificacion.Tipo.AVISO, mensaje='Revisa el tablero')
        c = self.chat('léeme mis avisos')
        self.assertTrue(c['respuesta'].endswith('¿Los marco como leídos?'), c)
        c = self.chat('sí', c['contexto'])
        self.assertEqual(c['respuesta'], 'Listo, los marqué como leídos.', c)
        self.assertFalse(Notificacion.objects.filter(usuario_id=MAURICIO, leida=False, mensaje='Revisa el tablero').exists())
        self.sin_ia()

    def actividades_de_elias(self, cuantas=6):
        hoy = timezone.localdate()
        for i in range(cuantas):
            Actividad.objects.create(titulo=f'Tarea {i + 1}', fecha_inicio=hoy, fecha_limite=hoy + timedelta(days=10 + i),
                                     prioridad='media', responsable_id=ELIAS, proyecto_id=1, creado_por_id=ELIAS,
                                     funcion=Funcion.objects.filter(proyecto_id=1).first())

    def test_28_sigue_con_las_demas(self):
        self.actividades_de_elias()
        self.entrar(ELIAS)
        c = self.chat('¿qué actividades tengo?')
        self.assertIn('¿Quieres que siga con las demás?', c['respuesta'], c)
        primera = c['respuesta']
        c = self.chat('sí', c['contexto'])
        self.assertTrue(c['respuesta'].startswith('Siguen 6 a'), c)
        self.assertNotEqual(c['respuesta'], primera)
        self.sin_ia()

    def test_28_la_lista_larga_tambien_ofrece_la_pantalla(self):
        self.actividades_de_elias()
        self.entrar(ELIAS)
        c = self.chat('¿qué actividades tengo?')
        self.assertIn({'texto': 'Ver todas en Actividades', 'ruta': '/actividades'}, c['datos']['enlaces'])
        # La última página ya no ofrece el enlace
        c = self.chat('sí', c['contexto'])
        self.assertNotIn('Ver todas en Actividades', [e['texto'] for e in c['datos']['enlaces']])

    def test_29_la_segunda_de_la_lista(self):
        self.entrar(ELIAS)
        c = self.chat('¿qué actividades tengo?')
        segunda = c['datos']['actividades'][1]
        self.assertEqual(Actividad.objects.get(pk=segunda['id']).estado, 'pendiente', segunda)
        c = self.chat('márcala en proceso la segunda', c['contexto'])
        self.assertEqual(c['tool'], 'preparar_estado_actividad', c)
        self.assertIn(f'«{segunda["titulo"]}»', c['respuesta'])
        self.sin_ia()

    def test_30_consultas_con_persona_y_dia(self):
        self.entrar(ELIAS)
        c = self.chat('¿qué tiene Luis?')
        self.assertEqual(c['tool'], 'consultar_actividades', c)
        self.assertTrue(c['respuesta'].startswith('Luis Morales tiene'), c)
        jueves = proximo('jueves')
        r = Reunion.objects.create(titulo='Revisión del jueves', fecha=jueves, hora='10:00', modalidad='virtual',
                                   proyecto_id=1, creado_por_id=ELIAS)
        UsuarioReunion.objects.create(reunion=r, usuario_id=ELIAS)
        c = self.chat('¿qué reuniones tengo el jueves?')
        self.assertEqual(c['tool'], 'consultar_reuniones', c)
        self.assertIn('Revisión del jueves', c['respuesta'])
        self.sin_ia()


# ===================== Permisos, banco y caídas (31-37) =====================

class PermisosYCaidas(Flujos):
    def test_31_miembro_en_b_lider_en_a(self):
        ProyectoMiembro.objects.filter(proyecto_id=3, usuario_id=LUIS).update(rol='lider')
        self.entrar(LUIS)
        c = self.guardada('crea una actividad', activo=1)
        self.assertEqual(c['codigo'], 'sin_permiso', c)
        self.assertIn('En «App de inventario» eres miembro', c['respuesta'])
        self.assertIn('Puedes crear actividades en «Manual de usuario»', c['respuesta'])
        sugeridas = self.chat('¿qué actividades tengo?', sidebar=1).get('sugerencias') or []
        self.assertNotIn('presupuesto', [s['id'] for s in sugeridas])
        self.sin_ia()

    def test_32_hay_incidentes_solo_abiertos_por_el_atajo(self):
        self.entrar(ELIAS)
        c = self.chat('hay incidentes')
        self.assertEqual(c.get('atajo'), 'incidentes_abiertos', c)
        self.assertEqual(PreguntaAgente.objects.get(pk=c['pregunta']).via, 'atajo')
        self.sin_ia()

    def test_33_miembro_sin_permiso_de_presupuesto(self):
        self.entrar(MAURICIO)
        c = self.chat('¿cuánto presupuesto queda?')
        self.assertEqual(c['codigo'], 'sin_permiso', c)
        self.assertIn('líder', c['respuesta'])
        self.assertNotIn('datos', c)
        self.sin_ia()

    def test_34_puente_caido_con_creacion_a_medias(self):
        self.puente_vivo(False)
        self.entrar(ELIAS)
        contexto = {'pendiente': {'tool': 'preparar_asignar_actividad', 'falta': 'fecha_limite',
                                  'argumentos': {'proyecto': 1, 'titulo': 'Revisión', 'responsable': ALEXA}}}
        c = self.chat('el viernes', contexto)
        self.assertEqual(self.falta(c), 'prioridad', c)
        self.sin_ia()

    def test_35_ia_lenta_dice_lo_que_si_funciona(self):
        self.ia.side_effect = IANoDisponible('sin respuesta a tiempo')
        self.entrar(ELIAS)
        c = self.chat('Redacta un poema para el cliente')
        self.assertEqual(c['codigo'], 'ia_no_disponible', c)
        self.assertIn('¿qué actividades tengo?', c['respuesta'])
        self.assertTrue(c.get('sugerencias'))

    def test_36_hola_con_pregunta_pendiente(self):
        self.entrar(ELIAS)
        contexto = {'ultima': '¿Qué día será la reunión?', 'pendiente': {
            'tool': 'preparar_reunion', 'falta': 'fecha', 'argumentos': {'proyecto': 1}}}
        c = self.chat('hola', contexto)
        self.assertIn('¿Qué día será la reunión?', c['respuesta'])
        self.assertEqual(self.falta(c), 'fecha')
        self.sin_ia()

    def test_37_cancela_descarta_todo(self):
        c = self.reunion_preparada()
        consulta = self.chat('mis avisos', c['contexto'])
        self.assertIn('pendiente_previo', consulta['contexto'])
        c = self.chat('cancela', consulta['contexto'])
        self.assertNotIn('pendiente_previo', c['contexto'])
        self.assertNotIn('accion', c['contexto'])
        self.sin_ia()


# ===================== Medición =====================

class Medicion(Flujos):
    def test_registra_que_pregunta_contestaba_el_mensaje(self):
        self.entrar(ELIAS)
        c = self.chat('agenda una reunión', sidebar=1)
        c = self.chat('el jueves', c['contexto'], sidebar=1)
        pregunta = PreguntaAgente.objects.get(pk=c['pregunta'])
        self.assertEqual((pregunta.pendiente_tool, pregunta.pendiente_campo, pregunta.ms_ia),
                         ('preparar_reunion', 'fecha', None))

    def test_registra_el_tiempo_de_la_ia(self):
        self.ia.return_value = ({'role': 'assistant', 'content': 'Hola'}, 10, 3)
        self.entrar(ELIAS)
        c = self.chat('Redacta un poema para el cliente')
        self.assertIsNotNone(PreguntaAgente.objects.get(pk=c['pregunta']).ms_ia)

    def test_la_conversacion_guardada_olvida_la_pregunta_pero_no_la_accion(self):
        usuario = Usuario.objects.get(pk=ELIAS)
        self.ia.return_value = ({'role': 'assistant', 'content': ''}, 10, 3)
        self.entrar(ELIAS)
        primero = conversaciones.responder(usuario, None, 'agenda una reunión', None, proyecto_activo=1)
        pk = primero['conversacion']['id']
        TurnoAgente.objects.filter(conversacion_id=pk).update(fecha=timezone.now() - timedelta(minutes=6))
        siguiente = conversaciones.responder(usuario, pk, 'el jueves', None, proyecto_activo=1)
        self.assertNotEqual(siguiente.get('tool'), 'preparar_reunion')
        self.assertTrue(ConversacionAgente.objects.filter(pk=pk).exists())


class ConsolaGuardada(Flujos):
    def test_la_consola_guarda_su_conversacion_fuera_de_la_lista(self):
        Usuario.objects.filter(pk=ELIAS).update(admin_agente=True)
        self.entrar(ELIAS)
        r = self.client.post('/api/agente/consola/chat/', {'mensaje': 'agenda una reunión', 'conversacion': None,
                                                           'proyecto_activo': 1}, format='json').json()
        pk = r['conversacion']['id']
        self.assertEqual(r['contexto']['pendiente']['falta'], 'fecha', r)
        r = self.client.post('/api/agente/consola/chat/', {'mensaje': 'el jueves', 'conversacion': pk},
                             format='json').json()
        self.assertEqual(r['contexto']['pendiente']['falta'], 'hora', r)
        self.assertEqual(set(PreguntaAgente.objects.values_list('canal', flat=True)), {'consola'})
        self.assertTrue(ConversacionAgente.objects.get(pk=pk).consola)
        self.assertEqual(self.client.get('/api/agente/conversaciones/').json(), [])
        self.assertEqual(self.client.get(f'/api/agente/conversaciones/{pk}/').status_code, 404)
        # El chat principal no puede seguir una conversación de la consola
        self.assertEqual(self.client.post('/api/agente/chat/', {'mensaje': 'a las 4', 'conversacion': pk},
                                          format='json').status_code, 404)
        self.sin_ia()
