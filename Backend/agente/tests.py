"""Pruebas de las tools de Tmo-T AI: caso exitoso, datos faltantes, ambigüedad, falta de permiso y confirmación.

Datos de prueba: Elías (1) lidera todos los proyectos; Luis (2), Alexa (3) y Mauricio (4) son miembros.
Proyectos abiertos: 1 App de inventario (todos), 2 Sitio web (solo Elías), 3 Manual (Elías, Luis, Alexa).
"""
import json
from datetime import timedelta
from unittest import mock

from django.core import signing
from django.utils import timezone

from actividades.models import Actividad, Entregable
from comun.tests import PASSWORD, ApiTestCase
from incidentes.models import Incidente
from notificaciones.models import Notificacion
from proyectos.models import Invitacion, Proyecto, ProyectoMiembro
from reuniones.models import Reunion, UsuarioReunion
from usuarios.models import Usuario

from . import banco, eventos_oficina
from .interprete import normalizar
from .models import AccionAgente, Agente, DiaLibre, PeticionAgente, TrabajoPuente
from .tools import TOOLS

ELIAS, LUIS, ALEXA, MAURICIO = 1, 2, 3, 4


class ToolsTestCase(ApiTestCase):
    def setUp(self):
        super().setUp()
        self.enterContext(mock.patch.dict('os.environ', {'IA_OLLAMA_URL': '', 'IA_PROVEEDOR_WEB': ''}))
        self.puente_vivo()

    def puente_vivo(self, vivo=True):
        """El ESP puente del agente (dispositivo de Elías) consultó hace poco, o hace mucho."""
        Agente.objects.filter(pk=1).update(
            ultima_consulta_puente=timezone.now() - timedelta(seconds=0 if vivo else 600))

    def tool(self, _tool, **argumentos):
        r = self.client.post(f'/api/agente/tools/{_tool}/', argumentos, format='json')
        return r.status_code, r.json()

    def confirmar(self, cuerpo):
        r = self.client.post(f'/api/agente/acciones/{cuerpo["accion"]["id"]}/confirmar/')
        return r.status_code, r.json()

    def preparada(self, nombre, **argumentos):
        estado, cuerpo = self.tool(nombre, **argumentos)
        self.assertEqual(estado, 200, cuerpo)
        self.assertIn('accion', cuerpo)
        return cuerpo

    def falta(self, cuerpo, campo):
        self.assertEqual(cuerpo['codigo'], 'datos_faltantes', cuerpo)
        self.assertEqual(cuerpo['faltantes'][0]['campo'], campo)
        return cuerpo['faltantes'][0]['pregunta']

    def manana(self):
        return (timezone.localdate() + timedelta(days=1)).isoformat()

    def agregar_luis_alberto(self):
        """Segundo «Luis» en el proyecto 1 para probar nombres ambiguos."""
        otro = Usuario.objects.create(nombre_pila='Luis Alberto', pri_ape='Vega', correo='luisalberto@ut-tijuana.edu.mx',
                                      correo_verificado=True)
        ProyectoMiembro.objects.create(proyecto_id=1, usuario=otro, rol='miembro', funcion_id=2)
        return otro


class Catalogo(ToolsTestCase):
    def test_catalogo_en_formato_function_calling(self):
        self.entrar(MAURICIO)
        r = self.client.get('/api/agente/tools/')
        self.assertEqual(r.status_code, 200)
        nombres = [t['function']['name'] for t in r.json()['tools']]
        self.assertEqual(set(nombres), set(TOOLS))
        reunion = next(t for t in r.json()['tools'] if t['function']['name'] == 'preparar_reunion')
        self.assertEqual(reunion['type'], 'function')
        self.assertIn('modalidad', reunion['function']['parameters']['properties'])
        minutas = next(t for t in r.json()['tools'] if t['function']['name'] == 'consultar_minutas_pendientes')
        self.assertIn('periodo', minutas['function']['parameters']['properties'])
        self.assertEqual(minutas['function']['parameters']['properties']['periodo']['enum'],
                         ['hoy', 'semana', 'mes', 'mes_pasado', 'todo'])

    def test_requiere_sesion(self):
        self.assertEqual(self.client.get('/api/agente/tools/').status_code, 401)
        self.assertEqual(self.client.post('/api/agente/tools/resumen_inicio/').status_code, 401)

    def test_tool_desconocida(self):
        self.entrar(MAURICIO)
        self.assertEqual(self.client.post('/api/agente/tools/borrar_todo/').status_code, 404)

    def test_toda_tool_con_intencion_tiene_sus_preguntas_en_el_banco(self):
        for nombre, intencion in banco.banco()['intenciones'].items():
            if intencion['tool']:
                self.assertIn(intencion['tool'], TOOLS, nombre)


class BancoMemoria(ToolsTestCase):
    def test_por_intencion(self):
        self.entrar(MAURICIO)
        estado, c = self.tool('consultar_banco_memoria', intencion='agendar_reunion')
        self.assertEqual(estado, 200)
        self.assertEqual(c['datos']['obligatorios']['modalidad']['pregunta'], '¿Será presencial o virtual?')

    def test_por_palabras_devuelve_respuesta_fija_segun_rol(self):
        self.entrar(MAURICIO)
        c = self.tool('consultar_banco_memoria', palabras='¿qué puedes hacer?')[1]
        faq = next(x for x in c['datos']['coincidencias'] if x['tipo'] == 'faq')
        self.assertIn('proponer reuniones', faq['respuesta_fija'])
        self.entrar(ELIAS)
        c = self.tool('consultar_banco_memoria', palabras='¿qué puedes hacer?')[1]
        faq = next(x for x in c['datos']['coincidencias'] if x['tipo'] == 'faq')
        self.assertIn('enviar avisos', faq['respuesta_fija'])

    def test_por_palabras_encuentra_la_intencion(self):
        self.entrar(MAURICIO)
        c = self.tool('consultar_banco_memoria', palabras='qué vence esta semana')[1]
        self.assertEqual(c['datos']['coincidencias'][0]['intencion'], 'consultar_vencimientos')

    def test_seccion_permisos_y_no_encontrado(self):
        self.entrar(MAURICIO)
        c = self.tool('consultar_banco_memoria', seccion='permisos')[1]
        self.assertEqual(c['datos']['permisos']['consultar_presupuesto']['miembro'], 'no')
        estado, c = self.tool('consultar_banco_memoria', intencion='volar')
        self.assertEqual((estado, c['codigo']), (404, 'no_encontrado'))

    def test_rol_del_proyecto_consultado_y_no_el_global(self):
        # Luis lidera el 3 y es miembro del 1: la respuesta debe usar el rol del proyecto consultado.
        ProyectoMiembro.objects.filter(proyecto_id=3, usuario_id=LUIS).update(rol='lider')
        self.entrar(LUIS)
        miembro = self.tool('consultar_banco_memoria', proyecto=1, palabras='¿qué puedes hacer?')[1]
        faq_miembro = next(x for x in miembro['datos']['coincidencias'] if x['tipo'] == 'faq')
        self.assertIn('proponer reuniones', faq_miembro['respuesta_fija'])
        self.assertNotIn('asignar actividades', faq_miembro['respuesta_fija'])
        lider = self.tool('consultar_banco_memoria', proyecto=3, palabras='¿qué puedes hacer?')[1]
        faq_lider = next(x for x in lider['datos']['coincidencias'] if x['tipo'] == 'faq')
        self.assertIn('asignar actividades', faq_lider['respuesta_fija'])
        # Sin proyecto y con roles mezclados tampoco se usa es_lider global: responde como miembro.
        sin_proyecto = self.tool('consultar_banco_memoria', palabras='¿qué puedes hacer?')[1]
        faq_general = next(x for x in sin_proyecto['datos']['coincidencias'] if x['tipo'] == 'faq')
        self.assertIn('proponer reuniones', faq_general['respuesta_fija'])
        self.assertNotIn('asignar actividades', faq_general['respuesta_fija'])

    def test_banco_de_actividades_solo_para_lideres(self):
        datos = banco.banco()
        self.assertEqual(datos['intenciones']['asignar_actividad']['roles'], ['lider'])
        self.assertEqual(datos['permisos']['asignar_actividades']['miembro'], 'no')
        ayuda = next(f for f in datos['preguntas_frecuentes'] if f['intencion'] == 'ayuda')
        self.assertNotIn('asignaciones', ayuda['respuesta_fija']['miembro'])
        self.assertNotIn('asignar actividades', ayuda['respuesta_fija']['miembro'])
        self.assertTrue(datos['intenciones']['marcar_avisos_leidos']['modifica'])


class Resumen(ToolsTestCase):
    def test_con_pendientes_y_avisos(self):
        Notificacion.objects.create(usuario_id=MAURICIO, tipo='aviso', mensaje='Hola')
        self.entrar(MAURICIO)
        estado, c = self.tool('resumen_inicio')
        self.assertEqual(estado, 200)
        self.assertGreater(c['datos']['pendientes'], 0)
        self.assertIn('¿Quieres que te los lea?', c['mensaje'])

    def test_sin_pendientes(self):
        otro = Usuario.objects.create(nombre_pila='Nadia', pri_ape='Ruiz', correo='nadia@ut-tijuana.edu.mx')
        ProyectoMiembro.objects.create(proyecto_id=1, usuario=otro, rol='miembro')
        self.client.force_authenticate(otro)
        c = self.tool('resumen_inicio')[1]
        self.assertTrue(c['mensaje'].endswith('No tienes actividades pendientes ni avisos nuevos.'))

    def test_lider_ve_propuestas_por_aprobar(self):
        self.entrar(ELIAS)
        self.assertIn('por_aprobar', self.tool('resumen_inicio')[1]['datos'])


class ConsultarActividades(ToolsTestCase):
    def test_propias(self):
        self.entrar(MAURICIO)
        c = self.tool('consultar_actividades')[1]
        self.assertTrue(c['ok'])
        self.assertEqual({a['id'] for a in c['datos']['actividades']}, {4, 6})

    def test_de_otro_integrante_por_nombre(self):
        self.entrar(MAURICIO)
        c = self.tool('consultar_actividades', miembro='Alexa')[1]
        self.assertTrue(c['mensaje'].startswith('Alexa Pérez tiene'))

    def test_en_que_va_una_actividad(self):
        self.entrar(MAURICIO)
        c = self.tool('consultar_actividades', actividad='tablero')[1]
        self.assertEqual(c['datos']['id'], 4)
        self.assertIn('en proceso', c['mensaje'])

    def test_miembro_ambiguo(self):
        self.agregar_luis_alberto()
        self.entrar(MAURICIO)
        estado, c = self.tool('consultar_actividades', miembro='Luis')
        self.assertEqual((estado, c['codigo']), (400, 'ambiguo'))
        self.assertEqual(len(c['opciones']), 2)
        self.assertIn('¿Te refieres a', c['mensaje'])

    def test_actividad_de_otro_proyecto_no_se_ve(self):
        self.entrar(MAURICIO)
        estado, c = self.tool('consultar_actividades', actividad=9)
        self.assertEqual((estado, c['codigo']), (404, 'no_encontrado'))

    def test_proyecto_no_indicado_es_ambiguo_para_quien_tiene_varios(self):
        self.entrar(ELIAS)
        c = self.tool('listar_plantillas', tipo='reporte')[1]
        self.assertEqual(self.falta(c, 'proyecto'), '¿De cuál proyecto?')
        self.assertEqual(c['mensaje'], '¿De cuál proyecto?')
        self.assertEqual(len(c['opciones']), 3)


class Vencimientos(ToolsTestCase):
    def test_retrasadas_del_proyecto_con_responsable(self):
        self.entrar(MAURICIO)
        c = self.tool('consultar_vencimientos', alcance='proyecto')[1]
        self.assertTrue(c['datos']['retrasadas'])
        self.assertIn(' de ', c['mensaje'])

    def test_proximas_en_los_dias_indicados(self):
        Actividad.objects.filter(pk=6).update(fecha_limite=timezone.localdate() + timedelta(days=6))
        self.entrar(MAURICIO)
        self.assertEqual([a['id'] for a in self.tool('consultar_vencimientos')[1]['datos'].get('por_vencer', [])], [])
        c = self.tool('consultar_vencimientos', dias=7)[1]
        self.assertEqual([a['id'] for a in c['datos']['por_vencer']], [6])


class Reuniones(ToolsTestCase):
    def test_reuniones_de_hoy(self):
        hoy = timezone.localdate()
        r = Reunion.objects.create(titulo='Diaria', fecha=hoy, hora='23:59', modalidad='virtual', proyecto_id=1,
                                   creado_por_id=ELIAS)
        UsuarioReunion.objects.create(reunion=r, usuario_id=MAURICIO)
        self.entrar(MAURICIO)
        c = self.tool('consultar_reuniones', desde='hoy')[1]
        self.assertEqual([x['titulo'] for x in c['datos']['reuniones']], ['Diaria'])
        self.assertIn('hoy', c['mensaje'])

    def test_fecha_no_entendida(self):
        self.entrar(MAURICIO)
        estado, c = self.tool('consultar_reuniones', desde='cuando llueva')
        self.assertEqual((estado, c['codigo']), (400, 'invalido'))


class MinutasPendientes(ToolsTestCase):
    def test_periodo_filtra_las_reuniones_sin_minuta(self):
        hoy = timezone.localdate()
        fin_mes_pasado = hoy.replace(day=1) - timedelta(days=1)
        actual = Reunion.objects.create(titulo='Minuta pendiente de hoy', fecha=hoy, hora='10:00',
                                        modalidad='presencial', proyecto_id=1, creado_por_id=ELIAS)
        anterior = Reunion.objects.create(titulo='Minuta pendiente del mes pasado', fecha=fin_mes_pasado,
                                          hora='10:00', modalidad='presencial', proyecto_id=1,
                                          creado_por_id=ELIAS)
        self.entrar(ELIAS)
        c = self.tool('consultar_minutas_pendientes', periodo='mes_pasado')[1]
        self.assertIn(anterior.titulo, c['mensaje'])
        self.assertNotIn(actual.titulo, c['mensaje'])
        c = self.tool('consultar_minutas_pendientes', periodo='hoy')[1]
        self.assertIn(actual.titulo, c['mensaje'])
        self.assertNotIn(anterior.titulo, c['mensaje'])


class Avisos(ToolsTestCase):
    def test_leer_y_marcar(self):
        n = Notificacion.objects.create(usuario_id=MAURICIO, tipo='aviso', mensaje='La entrega venció')
        self.entrar(MAURICIO)
        c = self.tool('leer_avisos', limite=10)[1]
        self.assertIn('1) La entrega venció', c['mensaje'])
        self.assertTrue(c['mensaje'].endswith('¿Los marco como leídos?'))
        c = self.tool('marcar_avisos_leidos', ids=[n.pk])[1]
        self.assertEqual(c['datos']['marcados'], 1)
        n.refresh_from_db()
        self.assertTrue(n.leida)

    def test_no_marca_avisos_ajenos(self):
        n = Notificacion.objects.create(usuario_id=ALEXA, tipo='aviso', mensaje='Privado')
        self.entrar(MAURICIO)
        self.assertEqual(self.tool('marcar_avisos_leidos', ids=[n.pk])[1]['datos']['marcados'], 0)
        n.refresh_from_db()
        self.assertFalse(n.leida)


class Plantillas(ToolsTestCase):
    def test_lista_las_de_reporte(self):
        self.entrar(MAURICIO)
        c = self.tool('listar_plantillas', tipo='reporte')[1]
        self.assertEqual([p['nombre'] for p in c['datos']['plantillas']], ['Avance semanal', 'Presupuesto'])
        self.assertTrue(c['mensaje'].endswith('.'))

    def test_falta_el_tipo(self):
        self.entrar(MAURICIO)
        c = self.tool('listar_plantillas')[1]
        self.assertEqual(self.falta(c, 'tipo'), '¿Plantillas de reporte o de minuta?')


class Busquedas(ToolsTestCase):
    def test_miembro_actividad_y_proyecto(self):
        self.entrar(MAURICIO)
        self.assertEqual(self.tool('buscar_miembro', nombre='elias')[1]['datos']['id'], ELIAS)
        self.assertEqual(self.tool('buscar_actividad', texto='inicio de sesion')[1]['datos']['id'], 3)
        self.assertEqual(self.tool('buscar_proyecto')[1]['datos'], {'id': 1, 'nombre': 'App de inventario',
                                                                    'rol': 'miembro'})

    def test_no_encontrado(self):
        self.entrar(MAURICIO)
        estado, c = self.tool('buscar_miembro', nombre='Zacarías')
        self.assertEqual((estado, c['codigo']), (404, 'no_encontrado'))

    def test_invitacion_pendiente_a_un_proyecto_no_aceptado(self):
        # Mauricio no pertenece al proyecto 2: la invitación se resuelve desde su correo, no desde sus proyectos.
        invitacion = Invitacion.objects.create(correo='mauricio@ut-tijuana.edu.mx', proyecto_id=2,
                                               invitado_por_id=ELIAS)
        self.entrar(MAURICIO)
        for proyecto in (2, 'Sitio web'):
            with self.subTest(proyecto=proyecto):
                estado, c = self.tool('listar_mis_invitaciones', proyecto=proyecto)
                self.assertEqual(estado, 200, c)
                self.assertEqual(c['datos']['total'], 1)
                self.assertEqual(c['datos']['invitaciones'][0]['id'], invitacion.pk)
                self.assertIn('Sitio web', c['mensaje'])


class PresupuestoYDashboard(ToolsTestCase):
    def test_presupuesto_lider(self):
        self.entrar(ELIAS)
        c = self.tool('consultar_presupuesto', proyecto='inventario')[1]
        self.assertTrue(c['ok'])
        self.assertIn('quedan', c['mensaje'])

    def test_presupuesto_miembro_sin_permiso(self):
        self.entrar(MAURICIO)
        estado, c = self.tool('consultar_presupuesto')
        self.assertEqual((estado, c['codigo']), (403, 'sin_permiso'))
        self.assertEqual(c['mensaje'], 'Solo un líder puede consultar el presupuesto, y no lideras ningún proyecto.')
        self.assertNotIn('datos', c)

    def test_presupuesto_miembro_que_lidera_otro_proyecto_sabe_donde_si_puede(self):
        ProyectoMiembro.objects.filter(proyecto_id=3, usuario_id=LUIS).update(rol='lider')
        self.entrar(LUIS)
        estado, c = self.tool('consultar_presupuesto', proyecto=1)
        self.assertEqual((estado, c['codigo']), (403, 'sin_permiso'))
        self.assertEqual(c['mensaje'], 'En «App de inventario» tienes rol de miembro y solo el líder del proyecto puede '
                                       'consultar el presupuesto. Puedes hacerlo en «Manual de usuario».')

    def test_dashboard_completo_para_lider_y_de_sus_actividades_para_miembro(self):
        self.entrar(ELIAS)
        lider = self.tool('consultar_dashboard', proyecto=1)[1]['datos']
        self.assertIn('carga', lider)
        self.entrar(MAURICIO)
        c = self.tool('consultar_dashboard')[1]
        mias = Actividad.objects.filter(proyecto_id=1, responsable_id=MAURICIO)
        self.assertNotIn('carga', c['datos'])
        self.assertEqual(c['datos']['actividades'], mias.count())
        self.assertEqual(c['datos']['terminadas'], mias.filter(estado='terminada').count())
        self.assertIn('de tus actividades', c['mensaje'])


class AsignarActividad(ToolsTestCase):
    def test_lider_crea_y_confirma(self):
        self.entrar(ELIAS)
        c = self.preparada('preparar_asignar_actividad', proyecto=1, titulo='Login', responsable='Mauricio',
                           fecha_limite=self.manana(), prioridad='alta')
        self.assertIn('Mauricio Romero', c['mensaje'])
        self.assertIn('función Backend', c['mensaje'])
        self.assertFalse(c['accion']['propuesta'])
        self.assertFalse(Actividad.objects.filter(titulo='Login').exists())
        estado, c = self.confirmar(c)
        self.assertEqual(estado, 200, c)
        actividad = Actividad.objects.get(titulo='Login')
        self.assertEqual((actividad.responsable_id, actividad.creado_por_id, actividad.prioridad), (MAURICIO, ELIAS, 'alta'))
        peticion = PeticionAgente.objects.get(pk=c['datos']['peticion'])
        self.assertEqual((peticion.estado, peticion.canal, peticion.agente_id), ('ejecutada', 'web', None))
        self.assertFalse(AccionAgente.objects.exists())

    def test_falta_la_prioridad(self):
        self.entrar(ELIAS)
        c = self.tool('preparar_asignar_actividad', proyecto=1, titulo='Login', responsable='Mauricio',
                      fecha_limite=self.manana())[1]
        self.assertEqual(self.falta(c, 'prioridad'),
                         '¿Qué prioridad tendrá la actividad: baja, media, alta o urgente?')
        self.assertFalse(AccionAgente.objects.exists())

    def test_responsable_ambiguo(self):
        self.agregar_luis_alberto()
        self.entrar(ELIAS)
        c = self.tool('preparar_asignar_actividad', proyecto=1, titulo='Login', responsable='Luis',
                      fecha_limite=self.manana(), prioridad='alta')[1]
        self.assertEqual(c['codigo'], 'ambiguo')
        self.assertEqual({o['texto'] for o in c['opciones']}, {'Luis Morales', 'Luis Alberto Vega'})

    def test_fecha_pasada(self):
        self.entrar(ELIAS)
        c = self.tool('preparar_asignar_actividad', proyecto=1, titulo='Login', responsable='Mauricio',
                      fecha_limite='2020-01-01', prioridad='alta')[1]
        self.assertEqual(c['codigo'], 'fecha_pasada')

    def test_ya_asignada_pide_reasignar_y_funcion_distinta(self):
        self.entrar(ELIAS)
        c = self.tool('preparar_asignar_actividad', actividad='tablero', responsable='Luis')[1]
        self.assertEqual(c['codigo'], 'ya_asignada')
        self.assertEqual(c['mensaje'], 'Esa actividad ya tiene responsable. ¿Deseas reasignarla?')
        c = self.tool('preparar_asignar_actividad', actividad='tablero', responsable='Luis', reasignar=True)[1]
        self.assertEqual(c['codigo'], 'funcion_distinta')
        self.assertIn('¿Quieres continuar?', c['mensaje'])
        c = self.preparada('preparar_asignar_actividad', actividad='tablero', responsable='Luis', reasignar=True,
                           ignorar_funcion=True)
        self.assertEqual(self.confirmar(c)[0], 200)
        self.assertEqual(Actividad.objects.get(pk=4).responsable_id, LUIS)

    def test_miembro_no_puede_crear_ni_proponer_actividades(self):
        # Solo un líder crea, asigna o reasigna actividades: el miembro ya no deja propuestas
        self.entrar(MAURICIO)
        peticiones = PeticionAgente.objects.count()
        for argumentos in ({}, {'proyecto': 1},
                           {'titulo': 'Documentar API', 'responsable': 'Alexa', 'fecha_limite': self.manana(),
                            'prioridad': 'media'},
                           {'actividad': 'tablero', 'responsable': 'Luis', 'reasignar': True}):
            with self.subTest(argumentos=argumentos):
                estado, c = self.tool('preparar_asignar_actividad', **argumentos)
                self.assertEqual((estado, c['codigo']), (403, 'sin_permiso'))
                self.assertEqual(c['mensaje'], 'Solo un líder puede crear, asignar o reasignar actividades, y no '
                                               'lideras ningún proyecto.')
                self.assertNotIn('accion', c)
                self.assertNotIn('propuesta', c['mensaje'])
        self.assertFalse(AccionAgente.objects.exists())
        self.assertEqual(PeticionAgente.objects.count(), peticiones)
        self.assertFalse(Actividad.objects.filter(titulo='Documentar API').exists())
        self.assertEqual(Actividad.objects.get(pk=4).responsable_id, MAURICIO)

    def test_solo_ofrece_los_proyectos_que_lidera(self):
        # Luis lidera «Manual de usuario» (3) y es miembro de «App de inventario» (1)
        ProyectoMiembro.objects.filter(proyecto_id=3, usuario_id=LUIS).update(rol='lider')
        self.entrar(LUIS)
        # Sin decir proyecto se resuelve solo al único que lidera y sigue con lo que falta
        estado, c = self.tool('preparar_asignar_actividad')
        self.assertEqual(self.falta(c, 'titulo'), c['mensaje'])
        c = self.preparada('preparar_asignar_actividad', titulo='Revisar índice', responsable='Alexa',
                           fecha_limite=self.manana(), prioridad='media')
        self.assertIn('«Manual de usuario»', c['mensaje'])
        self.assertFalse(c['accion']['propuesta'])
        self.assertEqual(self.confirmar(c)[0], 200)
        self.assertEqual(Actividad.objects.get(titulo='Revisar índice').proyecto_id, 3)
        # En el proyecto donde es miembro se niega y le dice dónde sí puede
        estado, c = self.tool('preparar_asignar_actividad', proyecto='App de inventario', titulo='Otra')
        self.assertEqual((estado, c['codigo']), (403, 'sin_permiso'))
        self.assertEqual(c['mensaje'], 'En «App de inventario» tienes rol de miembro y solo el líder del proyecto puede '
                                       'crear, asignar o reasignar actividades. Puedes hacerlo en «Manual de usuario».')
        # Con dos proyectos liderados, las opciones son esos dos y nunca el de miembro
        ProyectoMiembro.objects.create(proyecto_id=2, usuario_id=LUIS, rol='lider')
        estado, c = self.tool('preparar_asignar_actividad')
        self.assertEqual(self.falta(c, 'proyecto'), '¿De cuál proyecto?')
        self.assertEqual({o['id'] for o in c['opciones']}, {2, 3})
        self.assertFalse(Actividad.objects.filter(titulo='Otra').exists())


class EstadoActividad(ToolsTestCase):
    def test_responsable_cambia_y_confirma(self):
        self.entrar(MAURICIO)
        c = self.preparada('preparar_estado_actividad', actividad='plantillas de minuta', estado='en proceso')
        self.assertEqual(c['mensaje'], 'Voy a marcar «Plantillas de minuta» como en proceso. ¿Confirmas?')
        self.assertEqual(self.confirmar(c)[0], 200)
        self.assertEqual(Actividad.objects.get(pk=6).estado, 'en_proceso')

    def test_falta_el_estado(self):
        self.entrar(MAURICIO)
        c = self.tool('preparar_estado_actividad', actividad=6)[1]
        self.assertEqual(self.falta(c, 'estado'), '¿A qué estado: pendiente, en proceso o terminada?')

    def test_actividad_ambigua(self):
        Actividad.objects.create(titulo='Plantillas de reporte', fecha_inicio='2026-11-01', fecha_limite='2026-12-01',
                                 responsable_id=MAURICIO, creado_por_id=ELIAS, proyecto_id=1, funcion_id=2)
        self.entrar(MAURICIO)
        c = self.tool('preparar_estado_actividad', actividad='plantillas', estado='en_proceso')[1]
        self.assertEqual(c['codigo'], 'ambiguo')

    def test_sin_permiso_sobre_actividad_ajena(self):
        self.entrar(MAURICIO)
        estado, c = self.tool('preparar_estado_actividad', actividad=3, estado='terminada')
        self.assertEqual((estado, c['codigo']), (403, 'sin_permiso'))

    def test_terminar_sin_entregables(self):
        self.entrar(MAURICIO)
        c = self.tool('preparar_estado_actividad', actividad=6, estado='terminada')[1]
        self.assertEqual(c['codigo'], 'sin_entregables')
        Entregable.objects.create(nombre='Doc', tipo='enlace', url='https://ejemplo.com', actividad_id=6,
                                  usuario_id=MAURICIO)
        c = self.preparada('preparar_estado_actividad', actividad=6, estado='terminada')
        self.assertEqual(self.confirmar(c)[0], 200)
        self.assertEqual(Actividad.objects.get(pk=6).estado, 'terminada')


class EnviarAviso(ToolsTestCase):
    def test_lider_envia_aviso(self):
        self.entrar(ELIAS)
        c = self.preparada('preparar_aviso', destinatario='Mauricio', mensaje='La entrega venció', canal='aviso')
        self.assertEqual(c['mensaje'], 'El aviso para Mauricio Romero dirá: «La entrega venció». ¿Lo envío?')
        estado, c = self.confirmar(c)
        self.assertEqual((estado, c['mensaje']), (200, 'Aviso enviado.'))
        self.assertTrue(Notificacion.objects.filter(usuario_id=MAURICIO, tipo='aviso', canal='app').exists())

    def test_correo_enviado_y_correo_fallido(self):
        self.entrar(ELIAS)
        with mock.patch('agente.tools.correo.enviar', return_value=True) as enviar:
            c = self.confirmar(self.preparada('preparar_aviso', destinatario=MAURICIO, mensaje='Hola', canal='correo'))[1]
        self.assertEqual(c['mensaje'], 'Correo enviado.')
        enviar.assert_called_once()
        with mock.patch('agente.tools.correo.enviar', return_value=False):
            c = self.confirmar(self.preparada('preparar_aviso', destinatario=MAURICIO, mensaje='Hola', canal='correo'))[1]
        self.assertEqual(c['codigo'], 'correo_fallido')
        self.assertTrue(c['mensaje'].startswith('No pude enviar el correo.'))

    def test_falta_el_canal(self):
        self.entrar(ELIAS)
        c = self.tool('preparar_aviso', destinatario='Mauricio', mensaje='Hola')[1]
        self.assertEqual(self.falta(c, 'canal'), '¿Lo envío como aviso en la aplicación, por correo, o ambos?')

    def test_destinatario_ambiguo(self):
        self.agregar_luis_alberto()
        self.entrar(ELIAS)
        self.assertEqual(self.tool('preparar_aviso', destinatario='Luis', mensaje='Hola', canal='aviso')[1]['codigo'],
                         'ambiguo')

    def test_miembro_envia_aviso_urgente_con_copia_al_lider(self):
        self.entrar(MAURICIO)
        c = self.preparada('preparar_aviso', destinatario='Alexa', mensaje='Se cayó el servidor', canal='aviso')
        self.assertIn('irá como aviso urgente y el líder recibirá una copia', c['mensaje'])
        estado, c = self.confirmar(c)
        self.assertEqual((estado, c['mensaje']), (200, 'Aviso enviado. El líder recibió una copia.'))
        aviso = Notificacion.objects.get(usuario__nombre_pila='Alexa', tipo='aviso')
        self.assertTrue(aviso.mensaje.startswith('Urgente · Mauricio'))
        self.assertTrue(Notificacion.objects.filter(usuario_id=ELIAS, tipo='aviso',
                                                    mensaje__contains='aviso urgente a').exists())

    def test_no_se_envia_aviso_a_si_mismo(self):
        self.entrar(MAURICIO)
        self.assertEqual(self.tool('preparar_aviso', destinatario=MAURICIO, mensaje='x', canal='aviso')[1]['codigo'],
                         'invalido')


class AgendarReunion(ToolsTestCase):
    def test_lider_agenda_con_todo_el_equipo(self):
        self.entrar(ELIAS)
        c = self.preparada('preparar_reunion', proyecto=1, fecha=self.manana(), hora='a las 4', modalidad='virtual',
                           participantes='todo el equipo')
        self.assertIn('16:00, virtual, con los 4 integrantes', c['mensaje'])
        estado, c = self.confirmar(c)
        self.assertEqual((estado, c['datos']['estado']), (200, 'aprobada'))
        reunion = Reunion.objects.get(pk=c['datos']['reunion'])
        self.assertEqual((reunion.titulo, reunion.participantes.count()), ('Reunión de equipo', 4))

    def test_miembro_propone(self):
        pendientes = PeticionAgente.objects.filter(estado=PeticionAgente.Estado.PENDIENTE).count()
        self.entrar(MAURICIO)
        c = self.preparada('preparar_reunion', fecha=self.manana(), hora='10:00', modalidad='presencial',
                           participantes=['Alexa'], titulo='Revisión del tablero')
        self.assertIn('Quedará pendiente hasta que el líder la apruebe', c['mensaje'])
        self.assertTrue(c['accion']['propuesta'])
        estado, confirmada = self.confirmar(c)
        self.assertEqual((estado, confirmada['datos']['estado']), (200, 'propuesta'))
        # Queda una reunión real en el calendario, no una petición pendiente que no se ve allí.
        reunion = Reunion.objects.get(pk=confirmada['datos']['reunion'])
        self.assertEqual((reunion.estado, reunion.creado_por_id), ('propuesta', MAURICIO))
        self.assertEqual(PeticionAgente.objects.filter(estado=PeticionAgente.Estado.PENDIENTE).count(), pendientes)
        peticion = PeticionAgente.objects.filter(tipo=PeticionAgente.Tipo.AGENDAR_REUNION,
                                                 estado=PeticionAgente.Estado.EJECUTADA).latest('pk')
        self.assertEqual(peticion.reunion_id, reunion.pk)
        # El líder la ve en Calendario → Reuniones por aprobar.
        self.entrar(ELIAS)
        visibles = {r['id'] for r in self.client.get('/api/reuniones/?estado=propuesta&proyecto=1').json()}
        self.assertIn(reunion.pk, visibles)

    def test_lider_de_otro_proyecto_no_aprueba_la_reunion(self):
        # Luis lidera «Manual de usuario» (3) pero es miembro de «App de inventario» (1): no puede aprobar
        # una propuesta de una reunión del proyecto 1.
        ProyectoMiembro.objects.filter(proyecto_id=3, usuario_id=LUIS).update(rol='lider')
        peticion = PeticionAgente.objects.create(
            comando='Agenda una reunión propuesta por Alexa', accion='preparar_reunion',
            tipo=PeticionAgente.Tipo.AGENDAR_REUNION, estado=PeticionAgente.Estado.PENDIENTE,
            riesgo=PeticionAgente.Riesgo.ALTO, usuario_id=ALEXA, canal=PeticionAgente.Canal.WEB,
            parametros={'proyecto': 1, 'titulo': 'Propuesta de Alexa', 'fecha': self.manana(), 'hora': '11:00',
                        'modalidad': 'virtual', 'participantes': [ALEXA]})
        self.entrar(LUIS)
        r = self.client.post(f'/api/peticiones/{peticion.pk}/resolver/', {'aprobar': True}, format='json')
        self.assertEqual(r.status_code, 403, r.content)
        peticion.refresh_from_db()
        self.assertEqual(peticion.estado, PeticionAgente.Estado.PENDIENTE)
        self.assertFalse(Reunion.objects.filter(titulo='Propuesta de Alexa').exists())
        # Un líder del proyecto sí puede aprobarla.
        self.entrar(ELIAS)
        r = self.client.post(f'/api/peticiones/{peticion.pk}/resolver/', {'aprobar': True}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        peticion.refresh_from_db()
        self.assertEqual((peticion.estado, peticion.reunion.estado), ('aprobada', 'aprobada'))

    def test_faltan_hora_y_modalidad(self):
        self.entrar(MAURICIO)
        c = self.tool('preparar_reunion', fecha=self.manana(), participantes='todos')[1]
        self.assertEqual(self.falta(c, 'hora'), '¿A qué hora será?')
        self.assertEqual([f['campo'] for f in c['faltantes']], ['hora', 'modalidad'])

    def test_participante_ambiguo(self):
        self.agregar_luis_alberto()
        self.entrar(MAURICIO)
        c = self.tool('preparar_reunion', fecha=self.manana(), hora='10:00', modalidad='virtual', participantes=['Luis'])[1]
        self.assertEqual(c['codigo'], 'ambiguo')

    def test_conflicto_de_horario(self):
        Reunion.objects.create(titulo='Otra', fecha=timezone.localdate() + timedelta(days=1), hora='16:00',
                               modalidad='virtual', proyecto_id=1, creado_por_id=ELIAS)
        self.entrar(ELIAS)
        estado, c = self.tool('preparar_reunion', proyecto=1, fecha=self.manana(), hora='16:00', modalidad='virtual',
                              participantes='todos')
        self.assertEqual((estado, c['codigo']), (409, 'conflicto_horario'))
        # La hora queda a medias: la siguiente respuesta («a las 5») completa la reunión
        self.assertEqual(c['mensaje'], 'Ya hay una reunión («Otra») mañana a las 16:00. ¿A qué otra hora?')
        self.assertEqual(c['faltantes'][0]['campo'], 'hora')

    def test_fecha_pasada(self):
        self.entrar(MAURICIO)
        c = self.tool('preparar_reunion', fecha='2020-01-01', hora='10:00', modalidad='virtual', participantes='todos')[1]
        self.assertEqual(c['codigo'], 'fecha_pasada')

    def test_sin_acceso_al_proyecto(self):
        self.entrar(MAURICIO)
        estado, c = self.tool('preparar_reunion', proyecto=3, fecha=self.manana(), hora='10:00', modalidad='virtual',
                              participantes='todos')
        self.assertEqual((estado, c['codigo']), (404, 'no_encontrado'))


class RegistrarIncidente(ToolsTestCase):
    def test_miembro_registra_y_confirma(self):
        self.entrar(MAURICIO)
        c = self.preparada('preparar_incidente', actividad='tablero', descripcion='El servidor no responde',
                           prioridad='media')
        self.assertIn('en la actividad «Tablero de actividades», prioridad media', c['mensaje'])
        estado, c = self.confirmar(c)
        self.assertEqual(estado, 200)
        incidente = Incidente.objects.get(pk=c['datos']['incidente'])
        self.assertEqual((incidente.reportado_por_id, incidente.nombre), (MAURICIO, 'El servidor no responde'))
        # El agente lo registra sin evidencia (la web sí la exige) y le recuerda subirla después.
        self.assertIsNone(incidente.evidencia)
        self.assertIn('Falta subir la evidencia', c['mensaje'])
        self.assertIn('web', c['mensaje'])
        self.assertTrue(Notificacion.objects.filter(
            usuario_id=MAURICIO, tipo=Notificacion.Tipo.INCIDENTE,
            mensaje__startswith='Falta subir la evidencia').exists())

    def test_alta_pregunta_si_avisa_al_lider(self):
        self.entrar(MAURICIO)
        c = self.tool('preparar_incidente', actividad='tablero', descripcion='Caído', prioridad='alta')[1]
        self.assertEqual(self.falta(c, 'avisar_lider'), '¿Aviso también al líder por correo?')
        with mock.patch('agente.tools.correo.enviar', return_value=True) as enviar:
            c = self.confirmar(self.preparada('preparar_incidente', actividad='tablero', descripcion='Caído',
                                              prioridad='alta', avisar_lider=True))[1]
        self.assertIn('avisado por correo', c['mensaje'])
        self.assertEqual(enviar.call_args[0][0], 'elias@ut-tijuana.edu.mx')

    def test_falta_la_descripcion(self):
        self.entrar(MAURICIO)
        c = self.tool('preparar_incidente', actividad='tablero')[1]
        self.assertEqual(self.falta(c, 'descripcion'), '¿Cuál es el problema?')

    def test_actividad_ambigua(self):
        self.entrar(MAURICIO)
        self.assertEqual(self.tool('preparar_incidente', actividad='de', descripcion='x', prioridad='baja')[1]['codigo'],
                         'ambiguo')

    def test_actividad_de_otro_proyecto(self):
        self.entrar(MAURICIO)
        estado, c = self.tool('preparar_incidente', actividad=9, descripcion='x', prioridad='baja')
        self.assertEqual((estado, c['codigo']), (404, 'no_encontrado'))


class EstadoIncidente(ToolsTestCase):
    def test_lider_cambia_y_confirma(self):
        incidente = Incidente.objects.filter(estado='abierto').first()
        self.entrar(ELIAS)
        c = self.preparada('preparar_estado_incidente', incidente=incidente.nombre, estado='resuelto')
        self.assertEqual(self.confirmar(c)[0], 200)
        incidente.refresh_from_db()
        self.assertEqual(incidente.estado, 'resuelto')

    def test_miembro_sin_permiso(self):
        self.entrar(MAURICIO)
        estado, c = self.tool('preparar_estado_incidente', incidente=Incidente.objects.first().pk, estado='resuelto')
        self.assertEqual((estado, c['codigo']), (403, 'sin_permiso'))

    def test_falta_el_estado(self):
        self.entrar(ELIAS)
        c = self.tool('preparar_estado_incidente', incidente=1)[1]
        self.assertEqual(self.falta(c, 'estado'), '¿A qué estado: abierto, en atención o resuelto?')

    def test_incidente_ambiguo(self):
        base = Incidente.objects.first()
        for nombre in ('Error de red A', 'Error de red B'):
            Incidente.objects.create(nombre=nombre, descripcion='x', equipo=base.equipo, actividad=base.actividad,
                                     reportado_por_id=MAURICIO)
        self.entrar(ELIAS)
        self.assertEqual(self.tool('preparar_estado_incidente', incidente='error de red', estado='resuelto')[1]['codigo'],
                         'ambiguo')


class Confirmacion(ToolsTestCase):
    def preparar(self):
        return self.preparada('preparar_estado_actividad', actividad=6, estado='en_proceso')

    def test_cancelar_descarta(self):
        self.entrar(MAURICIO)
        c = self.preparar()
        r = self.client.post(f'/api/agente/acciones/{c["accion"]["id"]}/cancelar/')
        self.assertEqual(r.json()['mensaje'], 'Listo, cancelé la acción.')
        self.assertEqual(self.confirmar(c)[1]['codigo'], 'accion_vencida')
        self.assertEqual(Actividad.objects.get(pk=6).estado, 'pendiente')

    def test_otro_usuario_no_puede_confirmar(self):
        self.entrar(MAURICIO)
        c = self.preparar()
        self.entrar(ELIAS)
        estado, cuerpo = self.confirmar(c)
        self.assertEqual((estado, cuerpo['codigo']), (404, 'accion_vencida'))

    def test_vence(self):
        self.entrar(MAURICIO)
        c = self.preparar()
        AccionAgente.objects.update(fecha_registro=timezone.now() - timedelta(minutes=AccionAgente.VIGENCIA_MINUTOS + 1))
        self.assertEqual(self.confirmar(c)[1]['codigo'], 'accion_vencida')
        self.assertFalse(AccionAgente.objects.exists())

    def test_confirmar_como_tool_y_no_dos_veces(self):
        self.entrar(MAURICIO)
        c = self.preparar()
        self.assertTrue(self.tool('confirmar_accion', accion_id=c['accion']['id'])[1]['ok'])
        self.assertEqual(self.tool('confirmar_accion', accion_id=c['accion']['id'])[1]['codigo'], 'accion_vencida')
        self.assertEqual(self.tool('confirmar_accion', accion_id='no-es-uuid')[1]['codigo'], 'accion_vencida')

    def test_si_algo_cambio_al_confirmar_no_se_ejecuta(self):
        self.entrar(ELIAS)
        c = self.preparada('preparar_estado_incidente', incidente=1, estado='resuelto')
        ProyectoMiembro.objects.filter(proyecto_id=1, usuario_id=MAURICIO).update(rol='lider')
        ProyectoMiembro.objects.filter(proyecto_id=1, usuario_id=ELIAS).update(rol='miembro')
        estado, cuerpo = self.confirmar(c)
        self.assertEqual((estado, cuerpo['codigo']), (403, 'sin_permiso'))
        self.assertFalse(PeticionAgente.objects.filter(accion='preparar_estado_incidente').exists())


def llamada(nombre, **argumentos):
    """Respuesta de Ollama que llama una tool."""
    return {'role': 'assistant', 'content': '', 'tool_calls': [{'function': {'name': nombre, 'arguments': argumentos}}]}, 300, 20


class EventosOficina(ToolsTestCase):
    """Eventos en vivo de la oficina: proyectos del usuario y token de suscripción."""

    def test_emitir_a_los_proyectos_del_usuario(self):
        usuario = Usuario.objects.get(pk=MAURICIO)
        with mock.patch('agente.eventos_oficina._notificar') as notificar:
            with self.captureOnCommitCallbacks(execute=True):
                eventos_oficina.emitir(usuario, 'escuchando', origen='stick')
        eventos = [llamada.args[0] for llamada in notificar.call_args_list]
        suyos = set(ProyectoMiembro.objects.filter(usuario=usuario).values_list('proyecto_id', flat=True))
        self.assertEqual({evento['proyecto'] for evento in eventos}, suyos)
        self.assertTrue(eventos)
        self.assertEqual(eventos[0]['texto'], 'Escuchando…')
        self.assertEqual(eventos[0]['estado'], 'escuchando')
        self.assertNotIn('mensaje', eventos[0])

    def test_token_solo_para_integrantes_del_proyecto(self):
        self.entrar(MAURICIO)
        r = self.client.post('/api/agente/oficina/1/eventos/token/')
        self.assertEqual(r.status_code, 200)
        datos = signing.loads(r.json()['token'], salt=eventos_oficina.SAL_TOKEN)
        self.assertEqual((datos['p'], datos['u']), (1, MAURICIO))
        self.assertEqual(self.client.post('/api/agente/oficina/2/eventos/token/').status_code, 403)
        self.assertEqual(self.client.post('/api/agente/oficina/9999/eventos/token/').status_code, 404)


class OficinaVirtual(ToolsTestCase):
    """La oficina virtual muestra solo los proyectos de cada persona, con lo que pasa en ellos y sin correos."""

    def test_cada_persona_ve_solo_sus_proyectos(self):
        self.entrar(MAURICIO)
        r = self.client.get('/api/agente/oficina/')
        self.assertEqual(r.status_code, 200)
        self.assertEqual({p['id'] for p in r.json()['proyectos']}, {1})
        self.assertEqual(self.client.get('/api/agente/oficina/1/').status_code, 200)
        self.assertEqual(self.client.get('/api/agente/oficina/2/').status_code, 403)

    def test_lista_solo_proyectos_del_usuario(self):
        self.entrar(ALEXA)
        proyectos = self.client.get('/api/agente/oficina/').json()['proyectos']
        suyos = set(ProyectoMiembro.objects.filter(usuario_id=ALEXA).values_list('proyecto_id', flat=True))
        self.assertEqual({p['id'] for p in proyectos}, suyos)
        self.assertNotIn(2, suyos)
        self.assertEqual(set(proyectos[0]), {'id', 'nombre', 'estado', 'archivado', 'integrantes'})
        self.assertIn('ahora', self.client.get('/api/agente/oficina/').json())

    def test_sin_cambios_responde_304(self):
        self.entrar(ALEXA)
        r = self.client.get('/api/agente/oficina/1/')
        etiqueta = r['ETag']
        self.assertEqual(r['Cache-Control'], 'private, no-cache')
        self.assertEqual(self.client.get('/api/agente/oficina/1/', HTTP_IF_NONE_MATCH=etiqueta).status_code, 304)
        Usuario.objects.filter(pk=MAURICIO).update(ultima_actividad=timezone.now())
        r = self.client.get('/api/agente/oficina/1/', HTTP_IF_NONE_MATCH=etiqueta)
        self.assertEqual(r.status_code, 200)
        self.assertNotEqual(r['ETag'], etiqueta)

    def test_proyecto_inexistente(self):
        self.entrar(ALEXA)
        self.assertEqual(self.client.get('/api/agente/oficina/9999/').status_code, 404)

    def test_oficina_de_un_proyecto(self):
        hoy = timezone.localdate()
        Usuario.objects.filter(pk=MAURICIO).update(ultima_actividad=timezone.now())
        Usuario.objects.filter(pk=ELIAS).update(ultima_actividad=timezone.now() - timedelta(minutes=20))
        reunion = Reunion.objects.create(titulo='Diaria', fecha=hoy, hora='10:00', modalidad='presencial',
                                         proyecto_id=1, creado_por_id=ELIAS)
        UsuarioReunion.objects.create(reunion=reunion, usuario_id=MAURICIO)
        propia = PeticionAgente.objects.create(comando='asígname una actividad', tipo='asignar_actividad',
                                               estado='ejecutada', usuario_id=MAURICIO, canal='web')
        ajena = Actividad.objects.exclude(proyecto_id=1).first()
        self.assertIsNotNone(ajena)
        PeticionAgente.objects.create(comando='otra', tipo='estado_actividad', estado='ejecutada',
                                      usuario_id=MAURICIO, canal='web', actividad=ajena)

        self.entrar(ALEXA)
        r = self.client.get('/api/agente/oficina/1/')
        self.assertEqual(r.status_code, 200)
        datos = r.json()
        miembros = set(ProyectoMiembro.objects.filter(proyecto_id=1).values_list('usuario_id', flat=True))
        integrantes = {i['id']: i for i in datos['integrantes']}
        self.assertEqual(set(integrantes), miembros)
        self.assertNotIn('correo', integrantes[MAURICIO])
        self.assertTrue(integrantes[MAURICIO]['en_linea'])
        self.assertFalse(integrantes[ELIAS]['en_linea'])
        self.assertFalse(integrantes[ELIAS]['stick_encendido'])

        diaria = next(x for x in datos['reuniones'] if x['id'] == reunion.pk)
        self.assertEqual(diaria['participantes'], [MAURICIO])
        self.assertEqual(diaria['modalidad'], 'presencial')
        self.assertIn('T10:00:00', diaria['inicio'])
        self.assertIn('T11:00:00', diaria['fin'])

        peticiones = [p['id'] for p in datos['peticiones']]
        self.assertEqual(peticiones, [propia.pk])
        self.assertEqual(datos['peticiones'][0]['tipo'], 'asignar_actividad')

    def test_stick_encendido(self):
        """Con señal reciente del Stick, el agente cuenta como encendido aunque la persona no use la web."""
        agente, _ = Agente.objects.get_or_create(usuario_id=LUIS, defaults={
            'nombre': 'Stick de Luis', 'identificador_dispositivo': 'stick-luis-oficina'})
        Agente.objects.filter(pk=agente.pk).update(ultima_conexion=timezone.now())
        self.entrar(ALEXA)
        integrantes = {i['id']: i for i in self.client.get('/api/agente/oficina/1/').json()['integrantes']}
        self.assertTrue(integrantes[LUIS]['stick_encendido'])
        Agente.objects.filter(pk=agente.pk).update(ultima_conexion=timezone.now() - timedelta(minutes=10))
        integrantes = {i['id']: i for i in self.client.get('/api/agente/oficina/1/').json()['integrantes']}
        self.assertFalse(integrantes[LUIS]['stick_encendido'])

    def test_el_token_anota_la_ultima_actividad_una_vez_por_minuto(self):
        Usuario.objects.filter(pk=ALEXA).update(ultima_actividad=None)
        token = self.client.post('/api/auth/login/', {'correo': 'alexa@ut-tijuana.edu.mx',
                                                       'password': PASSWORD}).json()['access']
        self.client.credentials(HTTP_AUTHORIZATION='Bearer ' + token)
        self.client.get('/api/auth/yo/')
        primera = Usuario.objects.get(pk=ALEXA).ultima_actividad
        self.assertIsNotNone(primera)
        self.client.get('/api/auth/yo/')
        self.assertEqual(Usuario.objects.get(pk=ALEXA).ultima_actividad, primera)

    def test_lider_da_y_quita_el_dia_libre(self):
        self.entrar(ELIAS)
        r = self.client.post('/api/agente/oficina/1/dia-libre/')
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.json()['dia_libre'])
        self.assertTrue(self.client.get('/api/agente/oficina/1/').json()['dia_libre'])
        self.assertEqual(DiaLibre.objects.filter(proyecto_id=1, fecha=timezone.localdate()).count(), 1)
        self.client.post('/api/agente/oficina/1/dia-libre/')
        self.assertEqual(DiaLibre.objects.filter(proyecto_id=1, fecha=timezone.localdate()).count(), 1)
        self.assertEqual(self.client.delete('/api/agente/oficina/1/dia-libre/').status_code, 204)
        self.assertFalse(self.client.get('/api/agente/oficina/1/').json()['dia_libre'])

    def test_solo_el_lider_puede_dar_el_dia_libre(self):
        self.entrar(LUIS)
        r = self.client.post('/api/agente/oficina/1/dia-libre/')
        self.assertEqual(r.status_code, 403)
        self.assertIn('líder', self.detalle(r))
        self.assertEqual(self.client.post('/api/agente/oficina/2/dia-libre/').status_code, 404)

    def test_un_dia_libre_de_ayer_no_cuenta(self):
        DiaLibre.objects.create(proyecto_id=1, fecha=timezone.localdate() - timedelta(days=1), creado_por_id=ELIAS)
        self.entrar(ELIAS)
        self.assertFalse(self.client.get('/api/agente/oficina/1/').json()['dia_libre'])


class OficinaSlots(ToolsTestCase):
    """Puestos fijos de escritorio y cama: se reparten una vez y solo se liberan cuando la persona sale."""

    ORDEN = (MAURICIO, ALEXA, ELIAS, LUIS)

    def setUp(self):
        super().setUp()
        base = timezone.now() - timedelta(hours=4)
        ProyectoMiembro.objects.filter(proyecto_id=1).update(escritorio_slot=None, cama_slot=None)
        for posicion, usuario_id in enumerate(self.ORDEN):
            ProyectoMiembro.objects.filter(proyecto_id=1, usuario_id=usuario_id).update(
                fecha_registro=base + timedelta(minutes=posicion))
        self.entrar(ALEXA)

    def integrantes(self):
        r = self.client.get('/api/agente/oficina/1/')
        self.assertEqual(r.status_code, 200, r.content)
        return {fila['id']: fila for fila in r.json()['integrantes']}

    def agregar_integrante(self, nombre='Nuevo'):
        usuario = Usuario.objects.create_user(f'{nombre.lower()}@ut-tijuana.edu.mx', 'Clave1234',
                                              nombre_pila=nombre, pri_ape='Integrante')
        ProyectoMiembro.objects.create(proyecto_id=1, usuario=usuario, rol='miembro')
        return usuario

    def test_asigna_slots_ordenados_y_los_expone_para_el_frontend(self):
        integrantes = self.integrantes()
        esperado = {usuario_id: (slot, slot) for slot, usuario_id in enumerate(self.ORDEN)}
        self.assertEqual({usuario_id: (fila['escritorio_slot'], fila['cama_slot'])
                          for usuario_id, fila in integrantes.items()}, esperado)
        for fila in integrantes.values():
            self.assertIn('escritorio_slot', fila)
            self.assertIn('cama_slot', fila)

        guardados = {usuario_id: (escritorio, cama) for usuario_id, escritorio, cama in
                     ProyectoMiembro.objects.filter(proyecto_id=1)
                     .values_list('usuario_id', 'escritorio_slot', 'cama_slot')}
        self.assertEqual(guardados, esperado)

    def test_conserva_los_slots_y_el_nuevo_toma_el_siguiente(self):
        antes = self.integrantes()
        nuevo = self.agregar_integrante()
        despues = self.integrantes()

        for usuario_id in self.ORDEN:
            self.assertEqual((despues[usuario_id]['escritorio_slot'], despues[usuario_id]['cama_slot']),
                             (antes[usuario_id]['escritorio_slot'], antes[usuario_id]['cama_slot']))
        self.assertEqual((despues[nuevo.pk]['escritorio_slot'], despues[nuevo.pk]['cama_slot']), (4, 4))

    def test_al_salir_se_libera_el_slot_y_se_reutiliza_el_primero(self):
        antes = self.integrantes()
        self.assertEqual((antes[MAURICIO]['escritorio_slot'], antes[MAURICIO]['cama_slot']), (0, 0))
        ProyectoMiembro.objects.filter(proyecto_id=1, usuario_id=MAURICIO).delete()

        nuevo = self.agregar_integrante()
        despues = self.integrantes()

        self.assertNotIn(MAURICIO, despues)
        self.assertEqual((despues[nuevo.pk]['escritorio_slot'], despues[nuevo.pk]['cama_slot']), (0, 0))
        for usuario_id in (ALEXA, ELIAS, LUIS):
            self.assertEqual((despues[usuario_id]['escritorio_slot'], despues[usuario_id]['cama_slot']),
                             (antes[usuario_id]['escritorio_slot'], antes[usuario_id]['cama_slot']))

    def test_sin_puestos_libres_el_nuevo_queda_sin_slot(self):
        self.integrantes()  # Los cuatro integrantes actuales ocupan del 0 al 3.
        usuarios = [Usuario(correo=f'extra{i}@ut-tijuana.edu.mx', password='x', nombre_pila=f'Extra{i}', pri_ape='Prueba')
                    for i in range(21)]
        Usuario.objects.bulk_create(usuarios)
        ProyectoMiembro.objects.bulk_create([
            ProyectoMiembro(proyecto_id=1, usuario=usuario, rol='miembro') for usuario in usuarios
        ], batch_size=100)

        integrantes = self.integrantes()
        slots = [fila['escritorio_slot'] for fila in integrantes.values() if fila['escritorio_slot'] is not None]
        self.assertEqual(sorted(slots), list(range(18)))
        self.assertEqual(sum(fila['escritorio_slot'] is None for fila in integrantes.values()), 7)


class Chat(ToolsTestCase):
    def chat(self, mensaje='', contexto=None):
        r = self.client.post('/api/agente/chat/', {'mensaje': mensaje, 'contexto': contexto or {}}, format='json')
        self.assertEqual(r.status_code, 200)
        return r.json()

    def test_objetivos_del_proyecto_activo_sin_ia(self):

        Proyecto.objects.filter(pk=1).update(objetivos='<p>Entregar el prototipo</p><ul><li>Validar inventario</li></ul>')
        self.entrar(MAURICIO)
        self.puente_vivo(False)
        ruta = '/api/agente/chat/'
        r = self.client.post(ruta, {
            'mensaje': '¿Qué objetivos tiene mi proyecto?', 'conversacion': None, 'proyecto_activo': 1,
        }, format='json').json()
        self.assertEqual(r['tool'], 'buscar_proyecto')
        self.assertEqual(r['datos']['objetivos'], 'Entregar el prototipo\nValidar inventario')
        ajeno = self.client.post(ruta, {
            'mensaje': '¿Qué objetivos tiene mi proyecto?', 'conversacion': None, 'proyecto_activo': 2,
        }, format='json').json()
        self.assertNotIn('datos', ajeno)

    def test_consulta_flexible_agrupa_actividades_y_filtra_proyectos_visibles(self):
        from comun.api import proyectos_visibles

        self.entrar(MAURICIO)
        actividades = Actividad.objects.filter(proyecto__in=proyectos_visibles(Usuario.objects.get(pk=MAURICIO)))
        with mock.patch.dict('os.environ', {'IA_OLLAMA_URL': '', 'IA_PROVEEDOR_WEB': 'openai', 'OPENAI_API_KEY': 'prueba'}):
            with mock.patch('agente.proveedor_openai.interpretar', return_value=llamada(
                'consultar_datos', recurso='actividades', operacion='contar', agrupar_por='proyecto',
            )):
                respuesta = self.client.post('/api/agente/chat/', {
                    'mensaje': 'Agrupa por proyecto cuántas actividades tengo visibles.',
                    'conversacion': None,
                }, format='json').json()
        self.assertEqual(respuesta['tool'], 'consultar_datos')
        self.assertGreater(actividades.count(), 0)
        self.assertEqual(respuesta['datos']['total'], actividades.count())
        self.assertEqual({fila['proyecto'] for fila in respuesta['datos']['grupos']},
                         set(actividades.values_list('proyecto__nombre', flat=True)))

    def test_consulta_flexible_de_gastos_exige_lider_del_proyecto(self):
        self.entrar(MAURICIO)
        estado, resultado = self.tool('consultar_datos', recurso='gastos', operacion='sumar', proyecto=1)
        self.assertEqual((estado, resultado['codigo']), (403, 'sin_permiso'))
        self.assertNotIn('datos', resultado)

    def test_consulta_flexible_rechaza_filtros_no_admitidos(self):
        self.entrar(ELIAS)
        estado, resultado = self.tool('consultar_datos', recurso='minutas', estados=['abierto'])
        self.assertEqual((estado, resultado['codigo']), (400, 'invalido'))

    def test_al_abrir_responde_el_resumen_sin_ia(self):
        self.entrar(MAURICIO)
        with mock.patch('agente.chat.ollama') as ia:
            c = self.chat()
        ia.assert_not_called()
        self.assertEqual(c['tool'], 'resumen_inicio')

    def test_reanudar_conversacion_recuerda_el_proyecto_y_es_privada(self):
        self.puente_vivo(False)
        self.entrar(ELIAS)
        mensaje = '¿Quién es estamos en este proyecto? El proyecto llamado App de inventario'
        inicio = self.client.post('/api/agente/chat/', {'mensaje': mensaje, 'conversacion': None}, format='json')
        self.assertEqual(inicio.status_code, 200, inicio.data)
        self.assertEqual(inicio.json()['tool'], 'listar_integrantes')
        self.assertEqual(inicio.json()['contexto']['proyecto_actual'], 1)
        pk = inicio.json()['conversacion']['id']
        ruta = f'/api/agente/conversaciones/{pk}/'
        detalle = self.client.get(ruta).json()
        self.assertEqual(detalle['turnos'][0]['mensaje'], mensaje)
        siguiente = self.client.post('/api/agente/chat/', {
            'mensaje': '¿Quiénes estamos en este proyecto?', 'conversacion': pk,
            'contexto': {'proyecto_actual': 2},
        }, format='json')
        self.assertEqual(siguiente.json()['datos']['proyecto_id'], 1)
        self.assertEqual(len(self.client.get(ruta).json()['turnos']), 2)
        self.entrar(MAURICIO)
        self.assertEqual(self.client.get(ruta).status_code, 404)
        self.assertEqual(self.client.get('/api/agente/conversaciones/').json(), [])
        self.assertEqual(self.client.post('/api/agente/chat/', {
            'mensaje': '¿Quiénes estamos?', 'conversacion': pk,
        }, format='json').status_code, 404)

    def test_conversacion_consulta_la_ia_fuera_de_transaccion(self):
        # El ESP puente toma el trabajo desde otra conexión: dentro de una transacción nunca lo vería
        from django.db import connection

        self.entrar(ELIAS)
        base = len(connection.atomic_blocks)
        bloques = []

        def ia(_mensajes, herramientas):
            bloques.append(len(connection.atomic_blocks))
            return llamada(herramientas[0]['function']['name'])

        # Sin palabras clave, para que el mensaje llegue a la IA
        with mock.patch('agente.chat.ollama', side_effect=ia), \
                mock.patch('agente.chat.palabras_clave.interpretar', return_value=None):
            r = self.client.post('/api/agente/chat/', {
                'mensaje': 'Dime en qué actividades voy atrasado y cómo van', 'conversacion': None,
            }, format='json')
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(bloques, [base])

    def test_en_pausa_por_despliegue_no_encola_y_el_chat_sigue_sin_ia(self):
        from agente import puente
        from agente.models import TrabajoPuente

        self.entrar(ELIAS)
        with mock.patch('agente.puente.pausada', return_value=True):
            with self.assertRaises(puente.IANoDisponible):
                puente.pedir({})
            r = self.client.post('/api/agente/chat/', {
                'mensaje': 'Dime en qué actividades voy atrasado y cómo van', 'conversacion': None,
            }, format='json')
            directo = self.client.post('/api/agente/chat/', {'mensaje': '¿Cuáles son mis proyectos?'}, format='json')
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(TrabajoPuente.objects.count(), 0)
        self.assertEqual(directo.json()['tool'], 'listar_mis_proyectos')

    def test_marca_de_pausa_vence_si_queda_olvidada(self):
        import os
        import tempfile
        import time
        from pathlib import Path

        from django.test import override_settings

        from agente import puente

        with tempfile.TemporaryDirectory() as carpeta, override_settings(BASE_DIR=Path(carpeta)):
            self.assertFalse(puente.pausada())
            marca = Path(carpeta) / puente.ARCHIVO_PAUSA
            marca.touch()
            self.assertTrue(puente.pausada())
            antigua = time.time() - puente.PAUSA_MAXIMA - 1
            os.utime(marca, (antigua, antigua))
            self.assertFalse(puente.pausada())

    def test_conversacion_guarda_respuestas_con_fechas_e_importes(self):
        from datetime import date
        from decimal import Decimal

        self.entrar(ELIAS)
        resultado = {'respuesta': 'Listo', 'contexto': {}, 'datos': {'fecha': date(2026, 11, 18), 'monto': Decimal('10.50')}}
        with mock.patch('agente.chat.conversar_web', return_value=resultado):
            r = self.client.post('/api/agente/chat/', {'mensaje': 'Gastos', 'conversacion': None}, format='json')
        self.assertEqual(r.status_code, 200, r.data)
        detalle = self.client.get(f'/api/agente/conversaciones/{r.json()["conversacion"]["id"]}/').json()
        self.assertEqual(detalle['turnos'][0]['resultado']['datos'], {'fecha': '2026-11-18', 'monto': '10.50'})

    def test_conversacion_no_contesta_con_vencimientos_a_una_pregunta_sin_ia(self):
        self.puente_vivo(False)
        self.entrar(ELIAS)
        with mock.patch.dict('os.environ', {'IA_OLLAMA_URL': '', 'IA_PROVEEDOR_WEB': ''}):
            respuesta = self.client.post('/api/agente/chat/', {
                'mensaje': 'Compara la relevancia de los hitos que vencen con el presupuesto',
                'conversacion': None,
            }, format='json')
        self.assertEqual(respuesta.json()['codigo'], 'ia_no_disponible')
        self.assertNotEqual(respuesta.json().get('tool'), 'consultar_vencimientos')

    def test_el_proyecto_activo_del_sidebar_prevalece_sobre_el_historial(self):
        self.entrar(LUIS)
        anterior = self.client.post('/api/agente/chat/', {
            'mensaje': '¿Quiénes participan en App de inventario?', 'conversacion': None,
        }, format='json').json()
        self.assertEqual(anterior['datos']['proyecto_id'], 1)
        respuesta = self.client.post('/api/agente/chat/', {
            'mensaje': '¿Quiénes estamos en el proyecto activo?',
            'conversacion': anterior['conversacion']['id'], 'proyecto_activo': 3,
        }, format='json').json()
        self.assertEqual(respuesta['datos']['proyecto_id'], 3)

    def test_crear_actividad_en_proyecto_activo_explica_el_permiso_sin_ia(self):
        self.entrar(MAURICIO)
        self.puente_vivo(False)
        pendientes = PeticionAgente.objects.filter(estado='pendiente').count()
        with mock.patch('agente.chat.ollama') as ia:
            respuesta = self.client.post('/api/agente/chat/', {
                'mensaje': 'Realiza una actividad en el proyecto que está activo, la actividad se llama prueba',
                'conversacion': None, 'proyecto_activo': 1,
            }, format='json').json()
        ia.assert_not_called()
        self.assertEqual(respuesta['codigo'], 'sin_permiso')
        self.assertEqual(respuesta['respuesta'], 'Sin permisos. En «App de inventario» eres miembro y solo un líder puede '
                                                 'crear actividades. No lideras ningún proyecto.')
        self.assertNotIn('propuesta', respuesta['respuesta'])
        self.assertFalse(AccionAgente.objects.exists())
        self.assertEqual(PeticionAgente.objects.filter(estado='pendiente').count(), pendientes)

    def test_crear_actividad_donde_es_miembro_indica_los_proyectos_que_lidera(self):
        ProyectoMiembro.objects.filter(proyecto_id=3, usuario_id=LUIS).update(rol='lider')
        self.entrar(LUIS)
        self.puente_vivo(False)
        with mock.patch('agente.chat.ollama') as ia:
            respuesta = self.client.post('/api/agente/chat/', {
                'mensaje': 'Crea una actividad llamada Prueba', 'conversacion': None, 'proyecto_activo': 1,
            }, format='json').json()
        ia.assert_not_called()
        self.assertEqual(respuesta['codigo'], 'sin_permiso')
        self.assertEqual(respuesta['respuesta'], 'Sin permisos. En «App de inventario» eres miembro y solo un líder puede '
                                                 'crear actividades. Puedes crear actividades en «Manual de usuario».')
        self.assertFalse(AccionAgente.objects.exists())

    def test_dictado_de_creacion_sin_mencionar_proyecto_activo(self):
        self.entrar(MAURICIO)
        self.puente_vivo(False)
        for texto in ('creo una actividad llamada Prueba transcripcion',
                      'Crea una actividad llamada Pueva Transcripción.',
                      'Cree una actividad llamada Pueva Transcripción.'):
            with self.subTest(texto=texto), mock.patch('agente.chat.ollama') as ia:
                respuesta = self.client.post('/api/agente/chat/', {
                    'mensaje': texto, 'conversacion': None, 'proyecto_activo': 1,
                }, format='json').json()
                ia.assert_not_called()
                self.assertEqual(respuesta['codigo'], 'sin_permiso')
                self.assertIn('eres miembro y solo un líder puede crear actividades', respuesta['respuesta'])
                self.assertNotIn('propuesta', respuesta['respuesta'])
                self.assertNotIn('sugerencias', respuesta)
        self.assertFalse(AccionAgente.objects.exists())

    def test_preguntar_a_quien_asignar_conserva_la_actividad_sin_ia(self):
        self.entrar(ELIAS)
        self.puente_vivo(False)
        ruta = '/api/agente/chat/'
        with mock.patch.dict('os.environ', {'IA_OLLAMA_URL': '', 'IA_PROVEEDOR_WEB': ''}):
            inicio = self.client.post(ruta, {
                'mensaje': 'Cree a una actividad llamada Prueba transcripción.',
                'conversacion': None, 'proyecto_activo': 1,
            }, format='json').json()
            pk = inicio['conversacion']['id']
            respuesta = self.client.post(ruta, {
                'mensaje': '¿A quién se lo puedo asignar?',
                'conversacion': pk, 'proyecto_activo': 1,
            }, format='json').json()
            self.assertEqual(respuesta['contexto']['pendiente']['falta'], 'responsable')
            self.assertEqual(respuesta['contexto']['pendiente']['argumentos']['proyecto'], 1)
            self.assertEqual(respuesta['contexto']['pendiente']['argumentos']['titulo'], 'Prueba transcripción')
            self.assertIn(MAURICIO, {o['id'] for o in respuesta['opciones']})
            siguiente = self.client.post(ruta, {
                'mensaje': respuesta['opciones'][0]['texto'], 'conversacion': pk, 'proyecto_activo': 1,
            }, format='json').json()
        self.assertEqual(siguiente['contexto']['pendiente']['falta'], 'fecha_limite')
        self.assertFalse(AccionAgente.objects.exists())

    def test_guia_para_invitar_al_proyecto_activo_funciona_sin_openai(self):
        self.puente_vivo(False)
        for usuario, esperado in ((ELIAS, 'Enviar invitación'), (MAURICIO, 'Solo un líder del proyecto')):
            with self.subTest(usuario=usuario), mock.patch('agente.proveedor_openai.interpretar') as ia:
                self.entrar(usuario)
                r = self.client.post('/api/agente/chat/', {
                    'mensaje': 'como puede invitar a más miembros a este proyecto',
                    'conversacion': None, 'proyecto_activo': 1,
                }, format='json').json()
                ia.assert_not_called()
                self.assertIn(esperado, r['respuesta'])
        self.assertEqual(r['codigo'], 'sin_permiso')

    def test_proyecto_activo_ajeno_no_se_consulta(self):
        self.entrar(MAURICIO)
        respuesta = self.client.post('/api/agente/chat/', {
            'mensaje': '¿Quiénes participan en el proyecto activo?',
            'conversacion': None, 'proyecto_activo': 2,
        }, format='json').json()
        self.assertEqual(respuesta['codigo'], 'sin_permiso')
        self.assertNotIn('datos', respuesta)

    def test_guia_de_reportes_calendario_y_avisos_sin_modelo(self):
        self.entrar(MAURICIO)
        self.puente_vivo(False)
        ejemplos = (
            ('¿Cómo puedo crear un reporte?', 'Nuevo reporte'),
            ('¿Cómo agendo una reunión en el calendario?', 'Enviar propuesta'),
            ('¿Cómo reviso las notificaciones de un proyecto?', 'Marcar todas como leídas'),
            ('¿Cómo acepto una invitación?', 'correo invitado'),
        )
        for pregunta, esperado in ejemplos:
            with self.subTest(pregunta=pregunta), mock.patch('agente.proveedor_openai.interpretar') as ia:
                r = self.client.post('/api/agente/chat/', {
                    'mensaje': pregunta, 'conversacion': None, 'proyecto_activo': 1,
                }, format='json').json()
                self.assertIn(esperado, r['respuesta'])
                self.assertNotIn('accion', r)
                ia.assert_not_called()

    def test_dictado_con_futuro_y_responsable_avanza_aun_si_openai_falla(self):
        from .puente import IANoDisponible

        self.entrar(ELIAS)
        self.puente_vivo(False)
        ruta = '/api/agente/chat/'
        with mock.patch.dict('os.environ', {'IA_OLLAMA_URL': '', 'IA_PROVEEDOR_WEB': 'openai', 'OPENAI_API_KEY': 'prueba'}):
            with mock.patch('agente.proveedor_openai.interpretar', side_effect=IANoDisponible('sin saldo')):
                inicio = self.client.post(ruta, {
                    'mensaje': 'Realiza una actividad y asignasela a Mauricio, la actividad se llamará prueba transcripciono.',
                    'conversacion': None, 'proyecto_activo': 1,
                }, format='json').json()
                pk = inicio['conversacion']['id']
                pendiente = inicio['contexto']['pendiente']
                self.assertEqual(pendiente['falta'], 'fecha_limite')
                self.assertEqual(pendiente['argumentos']['titulo'], 'prueba transcripciono')
                siguiente = self.client.post(ruta, {'mensaje': 'mañana', 'conversacion': pk}, format='json').json()
                self.assertEqual(siguiente['contexto']['pendiente']['falta'], 'prioridad')
                saludo = self.client.post(ruta, {'mensaje': 'Hola', 'conversacion': pk}, format='json').json()
                self.assertTrue(saludo['respuesta'].startswith('¡Hola, Elías!'), saludo['respuesta'])
                self.assertEqual(saludo['contexto']['pendiente']['falta'], 'prioridad')
        self.assertFalse(AccionAgente.objects.exists())

    def test_repara_responsable_dictado_y_pide_corregir_anio_pasado(self):
        self.entrar(ELIAS)
        self.puente_vivo(False)
        ruta = '/api/agente/chat/'
        with mock.patch.dict('os.environ', {'IA_OLLAMA_URL': '', 'IA_PROVEEDOR_WEB': ''}):
            inicio = self.client.post(ruta, {
                'mensaje': 'Quiero una actividad llamada Prueba.',
                'conversacion': None, 'proyecto_activo': 1,
            }, format='json').json()
            pk = inicio['conversacion']['id']

            def decir(mensaje):
                return self.client.post(ruta, {'mensaje': mensaje, 'conversacion': pk}, format='json').json()

            incorrecto = decir('Persona inexistente')
            self.assertEqual(incorrecto['contexto']['pendiente']['falta'], 'responsable')
            self.assertNotIn('responsable', incorrecto['contexto']['pendiente']['argumentos'])
            responsable = decir('Asignas la A Mauricio')
            self.assertEqual(responsable['contexto']['pendiente']['falta'], 'fecha_limite')
            vencida = decir('para el 16 de noviembre de el 2016.')
            self.assertEqual(vencida['codigo'], 'fecha_pasada')
            self.assertEqual(vencida['contexto']['pendiente']['falta'], 'fecha_limite')
            self.assertNotIn('fecha_limite', vencida['contexto']['pendiente']['argumentos'])
            corregida = decir(self.manana())
            self.assertEqual(corregida['contexto']['pendiente']['falta'], 'prioridad')
        self.assertFalse(AccionAgente.objects.exists())

    def test_lider_puede_iniciar_creacion_en_proyecto_activo_sin_ia(self):
        self.entrar(ELIAS)
        self.puente_vivo(False)
        with mock.patch.dict('os.environ', {'IA_OLLAMA_URL': '', 'IA_PROVEEDOR_WEB': ''}):
            respuesta = self.client.post('/api/agente/chat/', {
                'mensaje': 'Realiza una actividad en el proyecto activo. La actividad se llama Prueba.',
                'conversacion': None, 'proyecto_activo': 3,
            }, format='json').json()
        self.assertEqual(respuesta['codigo'], 'datos_faltantes')
        self.assertEqual(respuesta['contexto']['pendiente']['argumentos'], {'proyecto': 3, 'titulo': 'Prueba'})

    def test_consulta_con_ia_manda_solo_la_tool_de_la_intencion_y_registra_tokens(self):
        self.entrar(MAURICIO)
        with mock.patch('agente.chat.ollama', return_value=llamada('consultar_vencimientos', dias=7)) as ia:
            c = self.chat('¿Qué vence esta semana para Luis y para mí?')
        herramientas = ia.call_args[0][1]
        self.assertEqual([t['function']['name'] for t in herramientas], ['consultar_vencimientos'])
        self.assertEqual((c['tool'], c['tokens']), ('consultar_vencimientos', {'entrada': 300, 'salida': 20}))
        peticion = PeticionAgente.objects.get(canal='web')
        self.assertEqual((peticion.tipo, peticion.estado, peticion.tokens_entrada), ('consultar', 'respondida', 300))

    def test_flujo_completo_faltante_y_confirmacion_por_si(self):
        self.entrar(ELIAS)
        # La petición dicha completa y la hora que faltaba se entienden sin IA; los demás datos se conservan
        with mock.patch('agente.chat.ollama') as ia:
            c = self.chat('Agenda reunión mañana con todo el equipo, virtual', {'proyecto_sidebar': 1})
            self.assertEqual(c['respuesta'], '¿A qué hora será?')
            self.assertEqual(c['contexto']['pendiente']['tool'], 'preparar_reunion')
            c = self.chat('a las 4', c['contexto'])
        ia.assert_not_called()
        self.assertIn('accion', c)
        self.assertTrue(c['respuesta'].endswith('¿Confirmas?'))
        with mock.patch('agente.chat.ollama') as ia:
            c = self.chat('Sí', c['contexto'])
        ia.assert_not_called()
        self.assertEqual(c['respuesta'], 'Reunión agendada y participantes notificados.')
        self.assertNotIn('accion', c['contexto'])
        self.assertTrue(Reunion.objects.filter(titulo='Reunión de equipo', estado='aprobada').exists())

    def test_no_cancela_la_accion(self):
        self.entrar(MAURICIO)
        with mock.patch('agente.chat.ollama', return_value=llamada('preparar_estado_actividad', actividad=6,
                                                                   estado='en_proceso')), \
                mock.patch('agente.chat.palabras_clave.interpretar', return_value=None):
            c = self.chat('quiero cambiar el estado del trámite')
        c = self.chat('no', c['contexto'])
        self.assertEqual(c['respuesta'], 'Listo, cancelé la acción.')
        self.assertEqual(Actividad.objects.get(pk=6).estado, 'pendiente')

    def test_si_a_reasignar_repite_la_tool_sin_ia(self):
        self.entrar(ELIAS)
        Actividad.objects.filter(pk=4).update(responsable_id=ALEXA)
        with mock.patch('agente.chat.ollama', return_value=llamada('preparar_asignar_actividad', actividad='tablero',
                                                                   responsable='Mauricio')):
            c = self.chat('Asigna el tablero a Mauricio')
        self.assertEqual(c['codigo'], 'ya_asignada')
        with mock.patch('agente.chat.ollama') as ia:
            c = self.chat('sí', c['contexto'])
            self.assertEqual(c['codigo'], 'funcion_distinta')
            c = self.chat('sí', c['contexto'])
        ia.assert_not_called()
        self.assertIn('Voy a reasignar «Tablero de actividades» de Alexa Pérez a Mauricio Romero', c['respuesta'])

    def test_respuestas_fijas_sin_ia(self):
        self.entrar(MAURICIO)
        with mock.patch('agente.chat.ollama') as ia:
            ayuda = self.chat('¿Qué puedes hacer?')
            repite = self.chat('repite', {'ultima': 'Hola de nuevo'})
            cancela = self.chat('cancela')
        ia.assert_not_called()
        self.assertIn('proponer reuniones', ayuda['respuesta'])
        self.assertEqual(repite['respuesta'], 'Hola de nuevo')
        self.assertEqual(cancela['respuesta'], 'Listo, cancelé la acción.')

    def test_apoyo_cognitivo_usa_el_texto_de_la_ia(self):
        self.entrar(MAURICIO)
        with mock.patch('agente.chat.ollama', return_value=({'role': 'assistant', 'content': '¿Qué parte te cuesta?'}, 80, 8)):
            c = self.chat('Estoy atorado con el diseño de la base de datos')
        self.assertEqual(c['respuesta'], '¿Qué parte te cuesta?')

    def test_crear_actividad_va_a_su_tool(self):
        from agente.chat import _tools_para
        for texto in ('crear nueva actividad', 'Quiero hacer una nueva actividad', 'crea una tarea para Luis'):
            self.assertEqual(_tools_para(texto), ['preparar_asignar_actividad'], texto)
        self.assertNotIn('preparar_asignar_actividad', _tools_para('¿Qué actividades tengo?'))
        for texto in ('Asigna la actividad', 'asignale una tarea a Luis', 'reasigna la actividad Plan Basico'):
            self.assertEqual(_tools_para(texto), ['preparar_asignar_actividad'], texto)

    def test_asignar_sin_tool_del_modelo_pregunta_lo_que_falta(self):
        # Si el modelo no llama la tool, el agente no debe decir «no lo puedo hacer»: al líder le pregunta lo que falta
        # y al miembro le explica que solo un líder puede hacerlo
        self.entrar(ELIAS)
        with mock.patch('agente.chat.ollama', return_value=({'role': 'assistant', 'content': ''}, 50, 5)):
            c = self.chat('Asigna la actividad')
            self.entrar(MAURICIO)
            miembro = self.chat('Asigna la actividad')
        self.assertNotEqual(c['respuesta'], banco.error('fuera_de_alcance'))
        self.assertEqual(c.get('codigo'), 'datos_faltantes', c)
        self.assertEqual(miembro.get('codigo'), 'sin_permiso', miembro)
        self.assertNotEqual(miembro['respuesta'], banco.error('fuera_de_alcance'))
        self.assertFalse(AccionAgente.objects.exists())

    def test_responder_la_pregunta_no_la_repite(self):
        # «¿De cuál proyecto?» → el usuario escribe el nombre: no se vuelve a preguntar lo mismo aunque el modelo no llame la tool
        # (con el líder: el miembro ya no puede asignar actividades)
        self.entrar(ELIAS)
        sin_tool = mock.patch('agente.chat.ollama', return_value=({'role': 'assistant', 'content': ''}, 50, 5))
        with sin_tool:
            c = self.chat('Asigna la actividad')
            preguntas = [c['respuesta']]
            for _ in range(3):
                pendiente = c['contexto'].get('pendiente') or {}
                if not pendiente.get('falta'):
                    break
                opciones = pendiente.get('opciones') or []
                respuesta = opciones[0]['texto'] if opciones else 'Revisar el documento'
                c = self.chat(respuesta, c['contexto'])
                self.assertNotEqual(c['respuesta'], preguntas[-1], (respuesta, c))
                preguntas.append(c['respuesta'])
        self.assertGreater(len(preguntas), 2, preguntas)

    def test_fuera_de_alcance(self):
        self.entrar(MAURICIO)
        with mock.patch('agente.chat.ollama', return_value=({'role': 'assistant', 'content': 'La capital es París.'}, 50, 5)):
            c = self.chat('¿Cuál es la capital de Francia?')
        self.assertEqual(c['respuesta'], banco.error('fuera_de_alcance'))

    def test_sin_ia_responde_consultas_simples_y_avisa_lo_demas(self):
        from .chat import IANoDisponible
        self.entrar(MAURICIO)
        with mock.patch('agente.chat.ollama', side_effect=IANoDisponible('apagado')):
            consulta = self.chat('Léeme mis avisos')
            accion = self.chat('Agenda una reunión el jueves')
            libre = self.chat('Redacta un poema para el cliente')
        self.assertEqual(consulta['tool'], 'leer_avisos')
        # La reunión se entiende sin IA y pregunta lo que falta; lo que solo la IA entiende avisa que no está
        self.assertEqual(accion['contexto']['pendiente']['falta'], 'hora')
        self.assertEqual(libre['respuesta'], banco.error('ia_no_disponible'))

    def test_la_ia_no_puede_llamar_tools_que_no_se_le_dieron(self):
        self.entrar(MAURICIO)
        with mock.patch('agente.chat.ollama', return_value=llamada('preparar_aviso', destinatario='Alexa', mensaje='x',
                                                                   canal='aviso')):
            c = self.chat('¿Qué vence esta semana para Luis y para mí?')
        self.assertNotIn('tool', c)
        self.assertFalse(Notificacion.objects.filter(tipo='aviso').exists())


class ChatDiaLibre(ToolsTestCase):
    """Día libre: el chat no ejecuta consultas ni acciones; solo avisa y cierra el estado de la oficina."""

    def chat(self, mensaje='', contexto=None):
        r = self.client.post('/api/agente/chat/', {'mensaje': mensaje, 'contexto': contexto or {}}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        return r.json()

    def dia_libre(self, proyecto):
        DiaLibre.objects.create(proyecto_id=proyecto, fecha=timezone.localdate(), creado_por_id=ELIAS)

    def test_dia_libre_del_proyecto_del_contexto_no_usa_tools_ni_ia(self):
        self.dia_libre(2)
        self.entrar(ELIAS)
        peticiones = PeticionAgente.objects.count()
        for clave in ('proyecto_sidebar', 'proyecto_actual'):
            with self.subTest(clave=clave), \
                    mock.patch('agente.chat.ollama') as ia, \
                    mock.patch('agente.chat.tools.llamar') as llamar, \
                    mock.patch('agente.chat.eventos_oficina.emitir') as emitir:
                c = self.chat('Agenda una reunión el jueves a las 4', {clave: 2})
                ia.assert_not_called()
                llamar.assert_not_called()
                self.assertEqual([llamada.args[1] for llamada in emitir.call_args_list], ['listo'])
            self.assertIn('día libre', c['respuesta'])
            self.assertIn('no puedo atender', c['respuesta'])
            self.assertEqual(c['tokens'], {'entrada': 0, 'salida': 0})
            self.assertEqual(c['sugerencias'], [])
            self.assertEqual(c['codigo'], 'dia_libre')
            self.assertNotIn('tool', c)
            self.assertNotIn('accion', c)
        self.assertFalse(AccionAgente.objects.exists())
        self.assertEqual(PeticionAgente.objects.count(), peticiones)

    def test_dia_libre_sin_proyecto_en_contexto_no_bloquea(self):
        self.dia_libre(2)  # Elías ve 1, 2 y 3; solo el 2 está de día libre
        self.entrar(ELIAS)
        with mock.patch('agente.chat.ollama') as ia:
            c = self.chat('¿Cuáles son mis proyectos?')
        ia.assert_not_called()
        self.assertEqual(c['tool'], 'listar_mis_proyectos')
        self.assertNotEqual(c.get('codigo'), 'dia_libre')

    def test_consulta_general_excluye_el_proyecto_de_dia_libre_y_avisa(self):
        self.dia_libre(2)
        from actividades.models import Actividad
        from proyectos.models import Funcion
        hoy = timezone.localdate()
        Actividad.objects.create(titulo='Tarea del proyecto libre', fecha_inicio=hoy, fecha_limite=hoy + timedelta(days=5),
                                 prioridad='media', responsable_id=ELIAS, proyecto_id=1, creado_por_id=ELIAS,
                                 funcion=Funcion.objects.filter(proyecto_id=1).first())
        funcion_2 = Funcion.objects.create(nombre='Prueba', color='#123456', proyecto_id=2)
        Actividad.objects.create(titulo='Tarea del dia libre', fecha_inicio=hoy, fecha_limite=hoy + timedelta(days=5),
                                 prioridad='media', responsable_id=ELIAS, proyecto_id=2, creado_por_id=ELIAS,
                                 funcion=funcion_2)
        self.entrar(ELIAS)
        with mock.patch('agente.chat.ollama') as ia:
            c = self.chat('¿Qué actividades tengo?')
        ia.assert_not_called()
        self.assertEqual(c['tool'], 'consultar_actividades', c)
        self.assertIn('Tarea del proyecto libre', c['respuesta'])
        self.assertNotIn('Tarea del dia libre', c['respuesta'])
        self.assertIn('día libre', c['respuesta'])
        self.assertIn('no lo incluí', c['respuesta'])

    def test_voz_en_dia_libre_devuelve_el_aviso(self):
        from . import conversaciones
        from .models import PreguntaAgente
        self.dia_libre(2)
        usuario = Usuario.objects.get(pk=ELIAS)
        with mock.patch('agente.chat.ollama') as ia:
            c = conversaciones.responder(usuario, None, '¿Qué actividades tengo?', None, proyecto_activo=2,
                                         canal=PreguntaAgente.Canal.VOZ)
        ia.assert_not_called()
        self.assertEqual(c['codigo'], 'dia_libre')
        self.assertIn('día libre', c['respuesta'])

    def test_con_proyecto_en_contexto_solo_importa_ese_proyecto(self):
        self.dia_libre(2)
        self.entrar(ELIAS)
        with mock.patch('agente.chat.ollama') as ia:
            c = self.chat('¿Cuáles son mis proyectos?', {'proyecto_sidebar': 1})
        ia.assert_not_called()
        self.assertNotIn('día libre', c['respuesta'])
        self.assertEqual(c['tool'], 'listar_mis_proyectos')

    def test_sin_dia_libre_el_flujo_normal_sigue(self):
        self.entrar(ELIAS)
        with mock.patch('agente.chat.ollama') as ia:
            c = self.chat('¿Cuáles son mis proyectos?')
        ia.assert_not_called()
        self.assertNotIn('día libre', c['respuesta'])
        self.assertEqual(c['tool'], 'listar_mis_proyectos')


class Puente(ToolsTestCase):
    """El ESP puente lleva las peticiones a la IA: sin él, el agente no atiende."""

    def dispositivo(self):
        from rest_framework.test import APIClient
        agente = Agente.objects.get(pk=1)
        clave = agente.generar_clave()
        agente.save(update_fields=['clave_hash'])
        cliente = APIClient()
        cliente.credentials(HTTP_AUTHORIZATION=f'Dispositivo {agente.identificador_dispositivo}:{clave}')
        return cliente

    def test_sin_puente_vivo_el_chat_web_puede_consultar(self):
        self.puente_vivo(False)
        self.entrar(MAURICIO)
        estado, c = self.tool('consultar_actividades')
        self.assertEqual((estado, c['codigo']), (503, 'agente_inactivo'))
        r = self.client.post('/api/agente/chat/', {'mensaje': ''}, format='json').json()
        self.assertEqual(r['tool'], 'resumen_inicio')
        self.assertTrue(self.client.get('/api/agente/chat/').json()['activo'])

    def test_listar_proyectos_por_mcp_respeta_la_cuenta(self):
        self.puente_vivo(False)
        self.entrar(MAURICIO)
        r = self.client.post('/api/agente/chat/', {'mensaje': '¿Cuáles son mis proyectos?'}, format='json').json()
        self.assertEqual(r['tool'], 'listar_mis_proyectos')
        self.assertEqual([p['id'] for p in r['datos']['proyectos']], [1])
        self.entrar(ELIAS)
        r = self.client.post('/api/agente/chat/', {'mensaje': '¿Cuáles son mis proyectos?'}, format='json').json()
        self.assertIn(2, [p['id'] for p in r['datos']['proyectos']])

    def test_pregunta_libre_elige_una_herramienta_sin_atajo(self):
        self.puente_vivo(False)
        self.entrar(MAURICIO)
        with mock.patch.dict('os.environ', {'IA_OLLAMA_URL': 'http://127.0.0.1:11434'}), mock.patch(
            'agente.chat.ollama_directo', return_value=llamada('listar_mis_proyectos')
        ) as ia:
            r = self.client.post('/api/agente/chat/', {'mensaje': 'Dame un panorama general de la situación'}, format='json')
        disponibles = {t['function']['name'] for t in ia.call_args.args[1]}
        self.assertIn('listar_mis_proyectos', disponibles)
        self.assertNotIn('confirmar_accion', disponibles)
        self.assertEqual([p['id'] for p in r.json()['datos']['proyectos']], [1])

    def test_tomar_marca_vivo_y_sin_trabajo_responde_204(self):
        self.puente_vivo(False)
        with mock.patch('agente.puente.ESPERA_TOMAR', 0):
            r = self.dispositivo().get('/api/dispositivo/puente/tomar/')
        self.assertEqual(r.status_code, 204)
        self.entrar(MAURICIO)
        self.assertTrue(self.client.get('/api/agente/chat/').json()['activo'])

    def test_tomar_y_entregar(self):
        from . import puente
        trabajo = TrabajoPuente.objects.create(cuerpo={'messages': []}, vence=timezone.now() + timedelta(seconds=30))
        cliente = self.dispositivo()
        r = cliente.get('/api/dispositivo/puente/tomar/')
        self.assertEqual((r.status_code, r.json()['id']), (200, str(trabajo.pk)))
        r = cliente.post('/api/dispositivo/puente/entregar/', {'id': str(trabajo.pk), 'tokens_entrada': 90,
                         'tokens_salida': 12, 'mensaje': {'role': 'assistant', 'content': 'hola'}}, format='json')
        self.assertEqual(r.status_code, 204)
        trabajo.refresh_from_db()
        self.assertEqual((trabajo.respuesta['content'], trabajo.tokens_entrada), ('hola', 90))
        # Un trabajo ya tomado no se vuelve a entregar a otro ESP
        with mock.patch('agente.puente.ESPERA_TOMAR', 0):
            self.assertEqual(cliente.get('/api/dispositivo/puente/tomar/').status_code, 204)
        self.assertIsNone(puente.tomar(Agente.objects.get(pk=1), espera=0))

    def test_pedir_espera_la_respuesta_del_esp(self):
        from . import puente

        def responder(*_):  # mientras el chat espera, el ESP toma el trabajo y entrega la respuesta
            esp = Agente.objects.get(pk=1)
            if trabajo := puente.tomar(esp, espera=0):
                puente.entregar(esp, trabajo['id'], {'role': 'assistant', 'content': 'ok'}, None, 5, 2)

        with mock.patch('agente.puente.time.sleep', side_effect=responder):
            self.assertEqual(puente.pedir(puente.cuerpo([])), ({'role': 'assistant', 'content': 'ok'}, 5, 2))
        self.assertFalse(TrabajoPuente.objects.exists())

    def test_error_del_esp_y_cola_llena(self):
        from . import puente
        with mock.patch('agente.puente.MAX_EN_COLA', 0), self.assertRaises(puente.IANoDisponible):
            puente.pedir(puente.cuerpo([]))
        self.puente_vivo(False)
        with self.assertRaises(puente.AgenteInactivo):
            puente.pedir(puente.cuerpo([]))

    def test_modelos_que_razonan_responden_sin_pensar(self):
        from . import puente
        with self.settings(IA_MODELO='qwen3:4b'):
            self.assertIs(puente.cuerpo([])['think'], False)
        for modelo in ('qwen2.5:3b', 'qwen3:4b-instruct', 'qwen3:4b-instruct-2507-q4_K_M', 'llama3.2:3b'):
            with self.settings(IA_MODELO=modelo):
                self.assertNotIn('think', puente.cuerpo([]))
        mensaje = {'role': 'assistant', 'content': '<think>\nreviso\n</think>\n\nListo', 'thinking': 'x'}
        self.assertEqual(puente.limpiar(mensaje), {'role': 'assistant', 'content': 'Listo'})

    def test_ollama_directo_usa_modelo_web_y_espera_configurable(self):
        from . import chat

        class Respuesta:
            def raise_for_status(self):
                pass

            def json(self):
                return {'message': {'role': 'assistant', 'content': '<think></think>ok'}, 'prompt_eval_count': 3}

        entorno = {'IA_OLLAMA_URL': 'http://127.0.0.1:11434/', 'IA_MODELO_WEB': 'qwen3:1.7b', 'IA_ESPERA_WEB': '90'}
        with mock.patch.dict('os.environ', entorno), mock.patch('agente.chat.httpx.post',
                                                                return_value=Respuesta()) as post:
            self.assertEqual(chat.ollama_directo([], []), ({'role': 'assistant', 'content': 'ok'}, 3, 0))
        self.assertEqual(post.call_args.args[0], 'http://127.0.0.1:11434/api/chat')
        cuerpo = post.call_args.kwargs['json']
        self.assertEqual((cuerpo['model'], cuerpo['think']), ('qwen3:1.7b', False))
        self.assertEqual(post.call_args.kwargs['timeout'].read, 90)

    def test_dispositivo_no_configurado_como_puente(self):
        with self.settings(IA_PUENTE_DISPOSITIVOS=['OTRO']):
            self.assertEqual(self.dispositivo().get('/api/dispositivo/puente/tomar/').status_code, 403)


class Sugerencias(ToolsTestCase):
    """Banco de atajos y sugerencias en tiempo real: todo sin modelo."""

    def chat(self, mensaje='', contexto=None, sugerencia=None):
        datos = {'mensaje': mensaje, 'contexto': contexto or {}}
        if sugerencia:
            datos['sugerencia'] = sugerencia
        r = self.client.post('/api/agente/chat/', datos, format='json')
        self.assertEqual(r.status_code, 200)
        return r.json()

    def ids(self):
        return {s['id'] for s in self.client.get('/api/agente/sugerencias/').json()['sugerencias']}

    def test_lista_por_rol_con_datos_del_usuario(self):
        self.entrar(ELIAS)
        lider = self.ids()
        self.assertIn('presupuesto', lider)
        self.assertTrue(any(i.startswith('actividades_de:') for i in lider))
        en_proceso = Actividad.objects.filter(responsable_id=ELIAS, estado='en_proceso').first()
        self.assertIn(f'terminar_actividad:{en_proceso.pk}', lider)
        self.entrar(MAURICIO)
        miembro = self.ids()
        self.assertNotIn('presupuesto', miembro)
        self.assertFalse(any(i.startswith('actividades_de:') for i in miembro))
        s = self.client.get('/api/agente/sugerencias/').json()['sugerencias']
        vence = next(x for x in s if x['id'] == 'vence_semana')
        self.assertEqual((vence['modo'], vence['tipo']), ('enviar', 'consulta'))
        self.assertIn('que vence pronto', vence['claves'])  # normalizadas para filtrar en la web

    def test_sin_puente_el_chat_web_conserva_las_sugerencias(self):
        self.puente_vivo(False)
        self.entrar(MAURICIO)
        self.assertIn('mis_actividades', self.ids())

    def test_sugerencia_elegida_se_atiende_sin_ia_y_se_registra(self):
        self.entrar(MAURICIO)
        with mock.patch('agente.chat.ollama') as ia:
            c = self.chat('¿Qué vence esta semana?', sugerencia='vence_semana')
        ia.assert_not_called()
        self.assertEqual((c['tool'], c['tokens']), ('consultar_vencimientos', {'entrada': 0, 'salida': 0}))
        self.assertTrue(c['sugerencias'])
        self.assertNotIn('vence_semana', {s['id'] for s in c['sugerencias']})
        self.assertTrue(PeticionAgente.objects.filter(usuario_id=MAURICIO, accion='consultar_vencimientos',
                                                      comando='¿Qué vence esta semana?').exists())

    def test_sugerencia_dinamica_prepara_la_accion(self):
        actividad = Actividad.objects.filter(responsable_id=ELIAS, estado='en_proceso').first()
        self.entrar(ELIAS)
        with mock.patch('agente.chat.ollama') as ia:
            c = self.chat(sugerencia=f'terminar_actividad:{actividad.pk}')
        ia.assert_not_called()
        self.assertEqual(c['tool'], 'preparar_estado_actividad')
        self.assertNotIn('sugerencias', c)  # se espera el «sí» o la respuesta
        self.assertIn('accion' if 'accion' in c else 'codigo', c)

    def test_id_manipulado_no_da_acceso(self):
        self.entrar(MAURICIO)
        with mock.patch('agente.chat.ollama') as ia:
            c = self.chat(sugerencia='estado_actividad:999999')
            self.assertEqual(c['codigo'], 'no_encontrado')
            # Atajo de líder pedido por un miembro: se ignora y queda el mensaje vacío (resumen)
            self.assertEqual(self.chat(sugerencia='presupuesto')['tool'], 'resumen_inicio')
            self.assertEqual(self.chat(sugerencia='actividades_de:1')['tool'], 'resumen_inicio')
        ia.assert_not_called()

    def test_texto_igual_a_un_atajo_y_respuestas_fijas(self):
        self.entrar(MAURICIO)
        with mock.patch('agente.chat.ollama') as ia:
            self.assertEqual(self.chat('Mis pendientes, por favor')['tool'], 'resumen_inicio')
            c = self.chat('oye, ¿qué es una propuesta? no entiendo')
            self.assertTrue(c['respuesta'].startswith('Cuando un miembro pide algo'))
            self.assertEqual(self.chat('¡Gracias!')['respuesta'], 'Con gusto. Aquí estoy si necesitas algo más.')
            como = self.chat('¿Cómo apruebo una propuesta?')['respuesta']
        ia.assert_not_called()
        # La guía de la web y la respuesta fija del banco lo explican con palabras distintas.
        self.assertIn('líder', como)
        self.assertIn('rechaz', como.lower())

    def test_crear_documento_ya_no_va_a_la_ia(self):
        self.entrar(MAURICIO)
        with mock.patch('agente.chat.ollama') as ia:
            c = self.chat('haz un reporte de avance con la plantilla por defecto')
        ia.assert_not_called()
        self.assertIn('Ya no creo reportes ni minutas', c['respuesta'])

    def test_consulta_breve_de_avisos_cierra_la_accion_a_medias(self):
        self.entrar(MAURICIO)
        contexto = {'pendiente': {'tool': 'preparar_incidente', 'argumentos': {}}}
        with mock.patch('agente.chat.ollama') as ia:
            respuesta = self.chat('mis avisos', contexto)
        ia.assert_not_called()
        self.assertEqual(respuesta['tool'], 'leer_avisos')
        self.assertNotIn('pendiente', respuesta['contexto'])

    def test_siguientes_del_banco(self):
        self.entrar(MAURICIO)
        with mock.patch('agente.chat.ollama'):
            c = self.chat()
        self.assertEqual([s['id'] for s in c['sugerencias']], ['avisos', 'vence_semana', 'reuniones_hoy'])


class Consola(ToolsTestCase):
    """Consola del agente (/consola): solo para quien la administra; banco de respuestas y registro de preguntas."""

    def setUp(self):
        super().setUp()
        from .models import PreguntaAgente
        PreguntaAgente.objects.all().delete()
        Usuario.objects.filter(pk=ELIAS).update(admin_agente=True)

    def chat(self, mensaje, contexto=None):
        r = self.client.post('/api/agente/chat/', {'mensaje': mensaje, 'contexto': contexto or {}}, format='json')
        self.assertEqual(r.status_code, 200)
        return r.json()

    def test_solo_quien_administra_el_agente_entra(self):
        self.entrar(LUIS)
        for ruta in ('resumen/', 'banco/', 'registro/', 'banco/incluidas/'):
            self.assertEqual(self.client.get(f'/api/agente/consola/{ruta}').status_code, 403, ruta)
        self.entrar(ELIAS)
        self.assertEqual(self.client.get('/api/agente/consola/resumen/').status_code, 200)
        self.assertTrue(self.client.get('/api/auth/yo/').json()['admin_agente'])

    def test_banco_responde_tal_cual_y_queda_en_el_registro(self):
        self.entrar(ELIAS)
        r = self.client.post('/api/agente/consola/banco/', {'pregunta': '¿Cuál es el color de la UTT?',
                                                             'respuesta': 'Un equipo de la UTT.'}, format='json')
        self.assertEqual(r.status_code, 201, r.json())
        self.entrar(LUIS)
        with mock.patch('agente.chat.ollama') as ia:
            c = self.chat('cual es el color de la utt')
        ia.assert_not_called()
        self.assertEqual(c['respuesta'], 'Un equipo de la UTT.')
        self.assertNotIn('respuesta_banco', c)
        from .models import PreguntaAgente, RespuestaBanco
        self.assertEqual(RespuestaBanco.objects.get().usos, 1)
        pregunta = PreguntaAgente.objects.get(usuario_id=LUIS)
        self.assertEqual((pregunta.via, pregunta.canal), ('banco', 'web'))

    def test_banco_no_tapa_acciones_ni_confirmaciones_ni_repite(self):
        self.entrar(ELIAS)
        for pregunta in ('Crea una actividad', 'sí', 'cancela'):
            r = self.client.post('/api/agente/consola/banco/', {'pregunta': pregunta, 'respuesta': 'x'}, format='json')
            self.assertEqual(r.status_code, 400, pregunta)
        datos = {'pregunta': 'frase única de banco', 'respuesta': 'Respuesta de prueba'}
        self.assertEqual(self.client.post('/api/agente/consola/banco/', datos, format='json').status_code, 201)
        self.assertEqual(self.client.post('/api/agente/consola/banco/', {**datos, 'pregunta': '¡frase única de banco!'},
                                          format='json').status_code, 400)

    def test_registro_y_resumen_cuentan_por_via(self):
        self.entrar(MAURICIO)
        with mock.patch('agente.chat.ollama', return_value=({'role': 'assistant', 'content': 'París.'}, 50, 5)):
            self.chat('¿Cuál es la capital de Francia?')
        self.chat('')  # el resumen al abrir el chat no cuenta
        self.entrar(ELIAS)
        registro = self.client.get('/api/agente/consola/registro/?via=fuera').json()
        self.assertEqual([p['mensaje'] for p in registro['preguntas']], ['¿Cuál es la capital de Francia?'])
        resumen = self.client.get('/api/agente/consola/resumen/').json()
        self.assertEqual((resumen['preguntas'], resumen['no_entendidas']), (1, 1))
        self.assertEqual(len(resumen['por_dia']), 14)

    def test_catalogo_trae_todas_las_funciones_con_nombre_claro(self):
        from . import aprendizaje
        catalogo = aprendizaje.catalogo_ensenar()
        nombres = {t['nombre'] for r in catalogo for t in r['tools']}
        self.assertEqual(nombres, set(aprendizaje.ensenables()))
        self.assertTrue(all(t['etiqueta'] != t['nombre'] for r in catalogo for t in r['tools']))

    def test_chat_de_la_consola_queda_con_su_canal(self):
        self.entrar(ELIAS)
        r = self.client.post('/api/agente/consola/chat/', {'mensaje': '¿Qué puedes hacer?'}, format='json')
        self.assertEqual(r.status_code, 200)
        from .models import PreguntaAgente
        self.assertEqual(PreguntaAgente.objects.get().canal, 'consola')


class PermisosPorRol(ToolsTestCase):
    """Antes de una acción el agente valida si la persona está en un proyecto y su rol, y lo dice desde el principio."""

    def chat(self, mensaje, contexto=None):
        r = self.client.post('/api/agente/chat/', {'mensaje': mensaje, 'contexto': contexto or {}}, format='json')
        self.assertEqual(r.status_code, 200)
        return r.json()

    def test_sin_proyectos_no_puede_y_no_le_pide_datos(self):
        nadie = Usuario.objects.create(nombre_pila='Sin', pri_ape='Proyecto', correo='sinproyecto@ut-tijuana.edu.mx',
                                       correo_verificado=True)
        self.client.force_authenticate(nadie)
        estado, c = self.tool('preparar_asignar_actividad')
        self.assertEqual((estado, c['codigo']), (403, 'sin_proyecto'))
        self.assertIn('necesitas pertenecer a un proyecto', c['mensaje'])
        self.assertNotIn('faltantes', c)

    def test_miembro_sabe_desde_el_principio_que_la_reunion_sera_propuesta_y_no_se_repite(self):
        # Las reuniones siguen pudiendo proponerse: el aviso va en la primera respuesta y no se repite
        self.entrar(MAURICIO)
        with mock.patch('agente.chat.ollama', return_value=llamada('preparar_reunion')):
            c = self.chat('Agenda una reunión')
        self.assertEqual(c['codigo'], 'datos_faltantes', c)
        self.assertIn('eres miembro', c['respuesta'])
        self.assertIn('propuesta', c['respuesta'])
        sin_tool = mock.patch('agente.chat.ollama', return_value=({'role': 'assistant', 'content': ''}, 50, 5))
        with sin_tool:
            siguiente = self.chat(self.manana(), c['contexto'])
        self.assertEqual(siguiente.get('tool'), 'preparar_reunion', siguiente)
        self.assertNotIn('eres miembro', siguiente['respuesta'])

    def test_miembro_no_puede_asignar_actividades_ni_como_propuesta(self):
        self.entrar(MAURICIO)
        sin_tool = mock.patch('agente.chat.ollama', return_value=({'role': 'assistant', 'content': ''}, 50, 5))
        with sin_tool:
            c = self.chat('Asigna una actividad')
        self.assertEqual(c['codigo'], 'sin_permiso', c)
        self.assertEqual(c['respuesta'], 'Solo un líder puede crear, asignar o reasignar actividades, y no lideras ningún '
                                         'proyecto.')
        self.assertNotIn('pendiente', c['contexto'])
        self.assertFalse(AccionAgente.objects.exists())
        self.assertFalse(PeticionAgente.objects.filter(tipo=PeticionAgente.Tipo.CREAR_ACTIVIDAD, canal='web').exists())

    def test_lider_no_recibe_aviso(self):
        self.entrar(ELIAS)
        estado, c = self.tool('preparar_asignar_actividad', proyecto='App de inventario')
        self.assertEqual(c['codigo'], 'datos_faltantes')
        self.assertNotIn('aviso_rol', c)

    def test_accion_solo_de_lider_se_niega_antes_de_pedir_datos(self):
        self.entrar(MAURICIO)
        estado, c = self.tool('preparar_estado_incidente')
        self.assertEqual((estado, c['codigo']), (403, 'sin_permiso'))
        self.assertEqual(c['mensaje'], 'Solo un líder puede cambiar el estado de un incidente, y no lideras ningún '
                                       'proyecto.')
        self.assertNotIn('faltantes', c)
        # Si lidera otro proyecto, se le dice dónde sí puede
        ProyectoMiembro.objects.filter(proyecto_id=3, usuario_id=LUIS).update(rol='lider')
        self.entrar(LUIS)
        estado, c = self.tool('preparar_estado_incidente', proyecto='App de inventario')
        self.assertEqual((estado, c['codigo']), (403, 'sin_permiso'))
        self.assertEqual(c['mensaje'], 'En «App de inventario» tienes rol de miembro y solo el líder del proyecto puede '
                                       'cambiar el estado de un incidente. Puedes hacerlo en «Manual de usuario».')
        self.assertNotIn('faltantes', c)

    def test_proyecto_al_que_no_pertenece(self):
        self.entrar(MAURICIO)
        estado, c = self.tool('preparar_reunion', proyecto='Sitio web')
        self.assertEqual((estado, c['codigo']), (404, 'no_encontrado'))
        self.assertIn('No perteneces al proyecto «Sitio web»', c['mensaje'])

    def test_puedo_y_que_puedo_hacer_segun_su_rol_en_cada_proyecto(self):
        ProyectoMiembro.objects.filter(proyecto_id=3, usuario_id=LUIS).update(rol='lider')
        self.entrar(LUIS)
        with mock.patch('agente.chat.ollama') as ia:
            puedo = self.chat('¿Puedo asignar actividades?')
            reunion = self.chat('¿Puedo agendar reuniones?')
            presupuesto = self.chat('¿puedo ver el presupuesto?')
            todo = self.chat('¿Qué puedo hacer?')
        ia.assert_not_called()
        self.assertEqual(puedo['respuesta'], 'En «App de inventario» eres miembro, así que no puedes crear, asignar o '
                                             'reasignar actividades; en «Manual de usuario» eres líder, así que sí puedes '
                                             'crear, asignar o reasignar actividades.')
        self.assertNotIn('propuesta', puedo['respuesta'])
        self.assertIn('como propuesta', reunion['respuesta'])
        self.assertNotIn('proponer actividades', todo['respuesta'])
        self.assertIn('no crear ni asignar actividades', todo['respuesta'])
        self.assertIn('no puedes consultar el presupuesto', presupuesto['respuesta'])
        self.assertIn('eres líder', todo['respuesta'])
        self.assertIn('eres miembro', todo['respuesta'])


class VozDispositivo(ToolsTestCase):
    """Audio del Stick: se transcribe aparte y se atiende como un mensaje del chat."""
    AUDIO = bytes(32000)
    PREGUNTA = '¿Cuáles son mis proyectos?'

    def setUp(self):
        super().setUp()
        from django.core.cache import cache
        from rest_framework.test import APIClient

        cache.clear()
        agente = Agente.objects.get(pk=1)
        clave = agente.generar_clave()
        agente.save(update_fields=['clave_hash'])
        self.esp = APIClient()
        self.esp.credentials(HTTP_AUTHORIZATION=f'Dispositivo {agente.identificador_dispositivo}:{clave}')

    def enviar(self, audio=None, tipo='application/octet-stream', consulta=''):
        return self.esp.generic('POST', f'/api/dispositivo/voz/{consulta}', self.AUDIO if audio is None else audio,
                                content_type=tipo)

    def test_nueva_conversacion_crea_otra_sesion_y_conserva_la_anterior(self):
        from .models import ConversacionAgente
        from .voz import conversacion_del_dia

        agente = Agente.objects.get(pk=1)
        primera = conversacion_del_dia(agente)
        r = self.esp.post('/api/dispositivo/conversacion/nueva/')
        self.assertEqual(r.status_code, 200, r.content)
        segunda = ConversacionAgente.objects.get(pk=r.json()['conversacion'])
        self.assertEqual((primera.sesion, segunda.sesion), (1, 2))
        self.assertTrue(ConversacionAgente.objects.filter(pk=primera.pk).exists())
        self.assertEqual(conversacion_del_dia(agente).pk, segunda.pk)
        self.assertIn('Stick ·', segunda.titulo)

    def test_exige_dispositivo(self):
        from rest_framework.test import APIClient

        r = APIClient().generic('POST', '/api/dispositivo/voz/', self.AUDIO, content_type='application/octet-stream')
        self.assertEqual(r.status_code, 401)

    def test_valida_formato_y_duracion(self):
        with mock.patch('agente.voz.transcribir') as transcribir:
            self.assertEqual(self.enviar(tipo='audio/webm').status_code, 415)
            self.assertEqual(self.enviar(bytes(100)).status_code, 400)
            self.assertEqual(self.enviar(bytes(32000 * 16)).status_code, 400)
            self.assertEqual(self.enviar(bytes(32001)).status_code, 400)
        transcribir.assert_not_called()

    def test_se_pausa_en_despliegues_y_si_ollama_esta_detenido(self):
        with mock.patch('agente.voz.transcribir') as transcribir:
            with mock.patch('agente.puente.pausada', return_value=True):
                r = self.enviar()
            self.assertEqual((r.status_code, r.json()['codigo']), (503, 'voz_en_pausa'))
            with mock.patch.dict('os.environ', {'VOZ_VIGILAR_OLLAMA': '127.0.0.1:1'}):
                r = self.enviar()
            self.assertEqual((r.status_code, r.json()['codigo']), (503, 'voz_en_pausa'))
        transcribir.assert_not_called()

    def test_avisa_si_la_voz_no_esta_instalada(self):
        with mock.patch.dict('os.environ', {'VOZ_PYTHON': '/no/existe/python'}):
            r = self.enviar()
        self.assertEqual((r.status_code, r.json()['codigo']), (503, 'voz_no_instalada'))

    def test_atiende_un_audio_a_la_vez(self):
        import fcntl
        import sys
        from pathlib import Path

        from agente import voz

        with open(voz.CANDADO, 'w') as candado, mock.patch('agente.voz._python_voz', return_value=Path(sys.executable)), \
                mock.patch('agente.voz.subprocess.run') as proceso:
            fcntl.flock(candado, fcntl.LOCK_EX)
            r = self.enviar()
        self.assertEqual((r.status_code, r.json()['codigo']), (503, 'voz_ocupada'))
        proceso.assert_not_called()

    def test_un_fallo_del_transcriptor_no_tumba_la_peticion(self):
        import subprocess
        import sys
        from pathlib import Path

        with mock.patch('agente.voz._python_voz', return_value=Path(sys.executable)), \
                mock.patch('agente.voz.subprocess.run', side_effect=subprocess.TimeoutExpired('python', 60)):
            r = self.enviar()
        self.assertEqual((r.status_code, r.json()['codigo']), (503, 'voz_error'))

    def test_sin_voz_no_guarda_conversacion(self):
        from agente.models import ConversacionAgente

        with mock.patch('agente.voz.transcribir', return_value=''):
            r = self.enviar()
        self.assertEqual((r.status_code, r.json()['codigo']), (200, 'sin_voz'))
        self.assertFalse(ConversacionAgente.objects.exists())

    def test_guarda_el_tiempo_del_agente_en_la_voz(self):
        from agente.models import PreguntaAgente

        with mock.patch('agente.voz.transcribir', return_value=self.PREGUNTA):
            self.assertEqual(self.enviar().status_code, 200)
        pregunta = PreguntaAgente.objects.filter(canal=PreguntaAgente.Canal.VOZ).order_by('-id').first()
        self.assertIsNotNone(pregunta)
        self.assertGreater(pregunta.milisegundos, 0)

    def test_responde_y_continua_la_misma_conversacion(self):
        from agente.models import ConversacionAgente

        with mock.patch('agente.voz.transcribir', return_value=self.PREGUNTA):
            primera = self.enviar().json()
            segunda = self.enviar(consulta=f'?conversacion={primera["conversacion"]}').json()
        self.assertEqual(primera['texto'], self.PREGUNTA)
        self.assertIn('App de inventario', primera['respuesta'])
        self.assertFalse(primera['confirmar'])
        self.assertEqual(segunda['conversacion'], primera['conversacion'])
        conversacion = ConversacionAgente.objects.get(pk=primera['conversacion'])
        self.assertEqual(conversacion.usuario_id, Agente.objects.get(pk=1).usuario_id)
        self.assertEqual(conversacion.turnos.count(), 2)

    def test_una_conversacion_eliminada_empieza_otra(self):
        import uuid

        with mock.patch('agente.voz.transcribir', return_value=self.PREGUNTA):
            r = self.enviar(consulta=f'?conversacion={uuid.uuid4()}')
        self.assertEqual(r.status_code, 200, r.data)
        self.assertTrue(r.json()['conversacion'])


class HablarDispositivo(VozDispositivo):
    """Respuesta hablada: se genera aparte y se envía al Stick mientras sale."""

    def hablar(self, texto='Tienes dos actividades.'):
        return self.esp.post('/api/dispositivo/voz/hablar/', {'texto': texto}, format='json')

    def test_quita_marcas_que_no_se_leen(self):
        from agente.voz import para_hablar

        self.assertEqual(para_hablar('**Objetivos** de «App»\n- uno\n- dos https://x.y/z'), 'Objetivos de App uno dos')

    def test_exige_dispositivo_y_texto(self):
        from rest_framework.test import APIClient

        self.assertEqual(APIClient().post('/api/dispositivo/voz/hablar/', {'texto': 'hola'}, format='json').status_code,
                         401)
        self.assertEqual(self.hablar('  ').status_code, 400)

    def test_se_pausa_y_avisa_si_no_esta_instalada(self):
        with mock.patch('agente.puente.pausada', return_value=True):
            self.assertEqual(self.hablar().json()['codigo'], 'voz_en_pausa')
        with mock.patch.dict('os.environ', {'VOZ_PYTHON': '/no/existe/python'}):
            self.assertEqual(self.hablar().json()['codigo'], 'voz_no_instalada')

    def test_envia_el_audio_conforme_sale_y_termina_el_proceso(self):
        import io
        import sys
        from pathlib import Path

        proceso = mock.Mock(stdout=io.BytesIO(b'\x01\x00' * 5000), stdin=io.BytesIO())
        proceso.stdin.close = mock.Mock()
        with mock.patch('agente.voz._python_voz', return_value=Path(sys.executable)), \
                mock.patch('agente.voz.subprocess.Popen', return_value=proceso) as popen:
            r = self.hablar('**Hola** «mundo»')
            audio = b''.join(r.streaming_content)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(len(audio), 10000)
        self.assertEqual(popen.call_args.args[0][1].rsplit('/', 1)[-1], 'locutor.py')
        proceso.kill.assert_called_once()

    def test_no_coincide_con_una_transcripcion(self):
        import fcntl
        import sys
        from pathlib import Path

        from agente import voz

        with open(voz.CANDADO, 'w') as candado, mock.patch('agente.voz._python_voz', return_value=Path(sys.executable)):
            fcntl.flock(candado, fcntl.LOCK_EX)
            self.assertEqual(self.hablar().json()['codigo'], 'voz_ocupada')


class HistorialVozPorDia(VozDispositivo):
    """Lo hablado con un Stick se agrupa en una conversación por día."""

    def test_agrupa_por_dia_con_la_fecha_en_el_titulo(self):
        from datetime import date

        from agente.models import ConversacionAgente

        with mock.patch('agente.voz.transcribir', return_value=self.PREGUNTA):
            with mock.patch('django.utils.timezone.localdate', return_value=date(2026, 11, 18)):
                primera = self.enviar().json()
                segunda = self.enviar(consulta='?conversacion=00000000-0000-0000-0000-000000000000').json()
            with mock.patch('django.utils.timezone.localdate', return_value=date(2026, 11, 19)):
                otro_dia = self.enviar().json()
        self.assertEqual(primera['conversacion'], segunda['conversacion'])
        self.assertNotEqual(primera['conversacion'], otro_dia['conversacion'])
        dia = ConversacionAgente.objects.get(pk=primera['conversacion'])
        self.assertEqual((dia.titulo, dia.turnos.count()), ('Stick · 18 nov 2026', 2))
        self.assertEqual(ConversacionAgente.objects.get(pk=otro_dia['conversacion']).titulo, 'Stick · 19 nov 2026')

    def test_si_borran_la_del_dia_empieza_otra_y_no_toca_las_escritas(self):
        from agente.models import ConversacionAgente

        escrita = ConversacionAgente.objects.create(usuario_id=Agente.objects.get(pk=1).usuario_id, titulo='Escrita')
        with mock.patch('agente.voz.transcribir', return_value=self.PREGUNTA):
            primera = self.enviar().json()
            ConversacionAgente.objects.filter(pk=primera['conversacion']).delete()
            nueva = self.enviar().json()
        self.assertNotEqual(primera['conversacion'], nueva['conversacion'])
        escrita.refresh_from_db()
        self.assertEqual((escrita.dispositivo, escrita.dia, escrita.turnos.count()), (None, None, 0))


class AprendizajeTestCase(ToolsTestCase):
    """Base de las pruebas del aprendizaje por calificaciones (like / dislike)."""

    def setUp(self):
        super().setUp()
        self.disparar = self.enterContext(mock.patch('agente.aprendizaje.disparar_variantes'))

    def chat(self, mensaje, contexto=None, **extra):
        r = self.client.post('/api/agente/chat/', {'mensaje': mensaje, 'contexto': contexto or {}, **extra}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        return r.json()

    def calificar(self, pregunta, valor, estado=200):
        r = self.client.post('/api/agente/calificar/', {'pregunta': pregunta, 'valor': valor}, format='json')
        self.assertEqual(r.status_code, estado, r.content)
        return r.json()


class AprenderConLike(AprendizajeTestCase):
    FRASE = '¿Cuándo se reúne el escuadrón?'

    def test_like_de_consulta_aprende_sin_proyecto_y_responde_sin_ia_respetando_permisos(self):
        from .models import AprendizajeAgente, PreguntaAgente

        self.entrar(ELIAS)
        # Sin palabras clave, para que la respuesta salga de la IA y se pueda aprender con el like
        with mock.patch('agente.chat.ollama', return_value=llamada('consultar_reuniones', proyecto=1)), \
                mock.patch('agente.chat.palabras_clave.interpretar', return_value=None):
            c = self.chat(self.FRASE)
        self.assertEqual(c.get('tool'), 'consultar_reuniones', c)
        self.assertIsInstance(c['pregunta'], int)
        self.assertNotIn('argumentos', c)
        self.assertEqual(PreguntaAgente.objects.get(pk=c['pregunta']).argumentos, {'proyecto': 1})

        r = self.calificar(c['pregunta'], 'like')
        self.assertEqual((r['calificacion'], r['aclarar']), ('like', None))
        self.assertEqual({k: r['aprendido'][k] for k in ('frase', 'tool', 'tipo')},
                         {'frase': self.FRASE, 'tool': 'consultar_reuniones', 'tipo': 'consulta'})
        aprendida = AprendizajeAgente.objects.get()
        self.assertEqual((aprendida.argumentos, aprendida.origen, aprendida.creada_por_id), ({}, 'like', ELIAS))
        self.assertEqual(PreguntaAgente.objects.get(pk=c['pregunta']).calificacion, 'like')
        self.disparar.assert_called_once()

        # Otra cuenta, sin IA y con su propio proyecto activo; la tool vuelve a revisar los permisos
        self.entrar(MAURICIO)
        with mock.patch('agente.chat.ollama') as ia:
            propio = self.client.post('/api/agente/chat/', {'mensaje': 'cuando se reune el escuadron',
                                                            'conversacion': None, 'proyecto_activo': 1},
                                      format='json').json()
            ajeno = self.client.post('/api/agente/chat/', {'mensaje': self.FRASE, 'conversacion': None,
                                                           'proyecto_activo': 2}, format='json').json()
        ia.assert_not_called()
        self.assertEqual((propio['tool'], propio['tokens']), ('consultar_reuniones', {'entrada': 0, 'salida': 0}))
        self.assertNotIn('codigo', propio)
        self.assertIn(ajeno['codigo'], ('sin_permiso', 'no_encontrado'))
        self.assertNotIn('datos', ajeno)
        self.assertEqual(PreguntaAgente.objects.get(pk=propio['pregunta']).via, 'aprendida')
        self.assertEqual(AprendizajeAgente.objects.get().usos, 2)

    def test_like_de_accion_aprende_la_intencion_y_despues_pide_los_datos_con_confirmacion(self):
        from .models import AprendizajeAgente

        self.entrar(MAURICIO)
        frase = 'quiero cambiar el estado del trámite'
        with mock.patch('agente.chat.ollama', return_value=llamada('preparar_estado_actividad', actividad=6,
                                                                   estado='en_proceso')), \
                mock.patch('agente.chat.palabras_clave.interpretar', return_value=None):
            c = self.chat(frase)
        self.assertIn('accion', c)
        r = self.calificar(c['pregunta'], 'like')
        self.assertEqual(r['aprendido']['tipo'], 'intencion')
        self.assertIsNone(AprendizajeAgente.objects.get().argumentos)

        with mock.patch('agente.chat.ollama') as ia, \
                mock.patch('agente.chat.palabras_clave.interpretar', return_value=None):
            c = self.chat(frase)
        ia.assert_not_called()
        self.assertEqual(c['codigo'], 'datos_faltantes')
        self.assertEqual(c['contexto']['pendiente']['tool'], 'preparar_estado_actividad')
        with mock.patch('agente.chat.ollama', return_value=llamada('preparar_estado_actividad', actividad=6,
                                                                   estado='en_proceso')), \
                mock.patch('agente.chat.palabras_clave.interpretar', return_value=None):
            c = self.chat('las plantillas de minuta, en proceso', c['contexto'])
        self.assertIn('accion', c)
        self.assertEqual(Actividad.objects.get(pk=6).estado, 'pendiente')  # nada cambia sin el «sí»

    def test_like_sin_tool_no_aprende(self):
        from .models import AprendizajeAgente

        self.entrar(MAURICIO)
        with mock.patch('agente.chat.ollama', return_value=({'role': 'assistant', 'content': 'París.'}, 50, 5)):
            c = self.chat('¿Cuál es la capital de Francia?')
        r = self.calificar(c['pregunta'], 'like')
        self.assertIsNone(r['aprendido'])
        self.assertIn('no hay nada que aprender', r['mensaje'])
        self.assertFalse(AprendizajeAgente.objects.exists())
        self.disparar.assert_not_called()

    def test_confirmar_una_accion_no_se_aprende(self):
        from .models import AprendizajeAgente

        self.entrar(MAURICIO)
        with mock.patch('agente.chat.ollama', return_value=llamada('preparar_estado_actividad', actividad=6,
                                                                   estado='en_proceso')):
            c = self.chat('quiero cambiar el estado del trámite')
        si = self.chat('sí', c['contexto'])
        self.assertIsNone(self.calificar(si['pregunta'], 'like')['aprendido'])
        self.assertFalse(AprendizajeAgente.objects.exists())

    def test_el_campo_pregunta_va_en_la_respuesta_y_en_los_turnos_guardados(self):
        Usuario.objects.filter(pk=ELIAS).update(admin_agente=False)
        self.entrar(ELIAS)
        self.assertIsNone(self.chat('')['pregunta'])  # el resumen al abrir no se registra
        r = self.client.post('/api/agente/chat/', {'mensaje': '¿Cuáles son mis proyectos?', 'conversacion': None},
                             format='json').json()
        self.assertIsInstance(r['pregunta'], int)
        detalle = self.client.get(f'/api/agente/conversaciones/{r["conversacion"]["id"]}/').json()
        self.assertEqual(detalle['turnos'][0]['resultado']['pregunta'], r['pregunta'])
        consola = self.client.post('/api/agente/consola/chat/', {'mensaje': '¿Cuáles son mis proyectos?'}, format='json')
        self.assertEqual(consola.status_code, 403)
        Usuario.objects.filter(pk=ELIAS).update(admin_agente=True)
        self.entrar(ELIAS)
        consola = self.client.post('/api/agente/consola/chat/', {'mensaje': '¿Cuáles son mis proyectos?'}, format='json')
        self.assertIsInstance(consola.json()['pregunta'], int)


class AprenderConDislike(AprendizajeTestCase):
    def test_dislike_pide_aclarar(self):
        self.entrar(MAURICIO)
        with mock.patch('agente.chat.ollama', return_value=({'role': 'assistant', 'content': ''}, 50, 5)):
            c = self.chat('qué onda con lo mío')
        r = self.calificar(c['pregunta'], 'dislike')
        self.assertEqual(r['calificacion'], 'dislike')
        self.assertIsNone(r['aprendido'])
        self.assertEqual(r['aclarar'], '¿Qué querías decir con «qué onda con lo mío»? Escríbelo de otra forma y lo aprenderé.')

    def test_aclaracion_que_se_resuelve_aprende_la_frase_original(self):
        from .models import AprendizajeAgente, PreguntaAgente

        self.entrar(MAURICIO)
        with mock.patch('agente.chat.ollama', return_value=({'role': 'assistant', 'content': ''}, 50, 5)):
            original = self.chat('qué onda con lo mío')
        self.calificar(original['pregunta'], 'dislike')
        with mock.patch('agente.chat.ollama', return_value=llamada('consultar_vencimientos', dias=7)):
            c = self.chat('¿Qué vence esta semana para Luis y para mí?', aclara=original['pregunta'])
        self.assertEqual(c['tool'], 'consultar_vencimientos')
        self.assertEqual(c['aprendido']['frase'], 'qué onda con lo mío')
        aprendida = AprendizajeAgente.objects.get()
        self.assertEqual((aprendida.origen, aprendida.tool, aprendida.argumentos),
                         ('aclaracion', 'consultar_vencimientos', {'dias': 7}))
        self.assertEqual(PreguntaAgente.objects.get(pk=c['pregunta']).aclara_id, original['pregunta'])
        with mock.patch('agente.chat.ollama') as ia:
            otra = self.chat('Que onda con lo mio')
        ia.assert_not_called()
        self.assertEqual(otra['tool'], 'consultar_vencimientos')
        self.assertEqual(PreguntaAgente.objects.get(pk=otra['pregunta']).via, 'aprendida')

    def test_aclara_de_otra_cuenta_se_ignora(self):
        from .models import AprendizajeAgente

        self.entrar(MAURICIO)
        with mock.patch('agente.chat.ollama', return_value=({'role': 'assistant', 'content': ''}, 50, 5)):
            original = self.chat('qué onda con lo mío')
        self.calificar(original['pregunta'], 'dislike')
        self.entrar(LUIS)
        with mock.patch('agente.chat.ollama', return_value=llamada('consultar_vencimientos', dias=7)):
            c = self.chat('¿Qué vence esta semana para Alexa y para mí?', aclara=original['pregunta'])
        self.assertNotIn('aprendido', c)
        self.assertFalse(AprendizajeAgente.objects.exists())

    def test_dislike_a_una_frase_aprendida_la_desactiva(self):
        from .models import AprendizajeAgente

        AprendizajeAgente.objects.create(frase='mi círculo secreto', frase_normal='mi circulo secreto', tool='consultar_reuniones',
                                         argumentos={}, tipo='consulta', origen='like')
        self.entrar(MAURICIO)
        c = self.chat('Mi círculo secreto')
        self.calificar(c['pregunta'], 'dislike')
        self.assertFalse(AprendizajeAgente.objects.get().activa)

    def test_solo_el_duenio_o_quien_administra_el_agente_califica(self):
        self.entrar(MAURICIO)
        c = self.chat('¿Cuáles son mis proyectos?')
        self.entrar(LUIS)
        self.calificar(c['pregunta'], 'like', estado=404)
        self.calificar(999999, 'like', estado=404)
        self.calificar(c['pregunta'], 'meh', estado=400)
        Usuario.objects.filter(pk=ELIAS).update(admin_agente=True)
        self.entrar(ELIAS)
        self.assertEqual(self.calificar(c['pregunta'], 'dislike')['calificacion'], 'dislike')
        # Recalificar sobrescribe
        self.entrar(MAURICIO)
        self.assertEqual(self.calificar(c['pregunta'], 'like')['calificacion'], 'like')
        Usuario.objects.filter(pk=ELIAS).update(admin_agente=True)
        self.entrar(ELIAS)
        registro = self.client.get('/api/agente/consola/registro/').json()['preguntas']
        self.assertEqual(next(p for p in registro if p['id'] == c['pregunta'])['calificacion'], 'like')


class ConsolaAprendizaje(AprendizajeTestCase):
    def setUp(self):
        super().setUp()
        from .models import AprendizajeAgente

        Usuario.objects.filter(pk=ELIAS).update(admin_agente=True)
        self.madre = AprendizajeAgente.objects.create(
            frase='Mis juntas', frase_normal='mis juntas', tool='consultar_reuniones', argumentos={}, tipo='consulta',
            origen='like', creada_por_id=ELIAS, variantes_generadas=True)
        for frase in ('mis reuniones próximas', 'qué juntas tengo'):
            AprendizajeAgente.objects.create(frase=frase, frase_normal=normalizar(frase), tool='consultar_reuniones',
                                             argumentos={}, tipo='consulta', origen='variante', madre=self.madre,
                                             variantes_generadas=True)

    def test_lista_desactiva_y_borra_con_sus_variantes(self):
        from .models import AprendizajeAgente

        ruta = '/api/agente/consola/aprendizaje/'
        self.entrar(LUIS)
        self.assertEqual(self.client.get(ruta).status_code, 403)
        self.entrar(ELIAS)
        lista = self.client.get(ruta).json()
        self.assertEqual(len(lista), 3)
        fila = next(f for f in lista if f['id'] == self.madre.pk)
        self.assertEqual({k: fila[k] for k in ('frase', 'tool', 'tipo', 'origen', 'madre', 'usos', 'activa', 'variantes')},
                         {'frase': 'Mis juntas', 'tool': 'consultar_reuniones', 'tipo': 'consulta', 'origen': 'like',
                          'madre': None, 'usos': 0, 'activa': True, 'variantes': 2})
        self.assertEqual(fila['creada_por_nombre'], Usuario.objects.get(pk=ELIAS).nombre_completo)
        self.assertIn('fecha_registro', fila)
        self.assertEqual(len(self.client.get(ruta + '?origen=variante').json()), 2)
        self.assertEqual(len(self.client.get(ruta + '?q=proximas').json()), 1)

        r = self.client.patch(f'{ruta}{self.madre.pk}/', {'activa': False}, format='json')
        self.assertEqual((r.status_code, r.json()['activa']), (200, False))
        self.assertFalse(AprendizajeAgente.objects.filter(activa=True).exists())
        self.assertEqual(self.client.put(f'{ruta}{self.madre.pk}/', {'activa': True}, format='json').status_code, 405)

        self.assertEqual(self.client.delete(f'{ruta}{self.madre.pk}/').status_code, 204)
        self.assertFalse(AprendizajeAgente.objects.exists())


class VariantesAprendidas(AprendizajeTestCase):
    def setUp(self):
        super().setUp()
        from .models import AprendizajeAgente

        self.aprendida = AprendizajeAgente.objects.create(
            frase='Mis juntas', frase_normal='mis juntas', tool='consultar_reuniones', argumentos={}, tipo='consulta',
            origen='like')
        AprendizajeAgente.objects.create(frase='ya existe', frase_normal='ya existe', tool='leer_avisos',
                                         argumentos={}, tipo='consulta', origen='like', variantes_generadas=True)

    def test_genera_variantes_con_el_puente_y_descarta_las_invalidas(self):
        from . import aprendizaje
        from .models import AprendizajeAgente

        atajo = banco.banco()['atajos'][0]['texto']
        propuestas = ['¿Qué juntas siguen esta quincena?', 'ab', 'x' * 121, 'Ya existe', atajo, 'que juntas siguen esta quincena',
                      'Muéstrame mis juntas', 'Mis juntas']
        respuesta = ({'role': 'assistant', 'content': json.dumps(propuestas)}, 40, 30)
        with mock.patch('agente.aprendizaje.puente.pedir', return_value=respuesta) as pedir:
            hechos = aprendizaje.procesar_pendientes()
        cuerpo = pedir.call_args[0][0]
        self.assertEqual(cuerpo['format'], {'type': 'array', 'items': {'type': 'string'}})
        self.assertEqual(cuerpo['messages'][-1]['content'], 'Mis juntas')
        self.assertEqual(hechos, [(self.aprendida, 2)])
        variantes = AprendizajeAgente.objects.filter(madre=self.aprendida)
        self.assertEqual(set(variantes.values_list('frase', flat=True)), {'¿Qué juntas siguen esta quincena?', 'Muéstrame mis juntas'})
        self.assertTrue(all(v.origen == 'variante' and v.tool == 'consultar_reuniones' for v in variantes))
        self.aprendida.refresh_from_db()
        self.assertTrue(self.aprendida.variantes_generadas)
        # Las variantes nacen por revisar: solo cuentan cuando un administrador las aprueba
        self.assertFalse(variantes.filter(activa=True).exists())
        self.assertIsNone(aprendizaje.buscar('que juntas siguen esta quincena'))
        variantes.update(activa=True)
        self.assertEqual(aprendizaje.buscar('que juntas siguen esta quincena').madre_id, self.aprendida.pk)
        self.entrar(MAURICIO)
        with mock.patch('agente.chat.ollama') as ia, mock.patch('agente.chat.palabras_clave.interpretar', return_value=None):
            self.assertEqual(self.chat('¿Qué juntas siguen esta quincena?')['tool'], 'consultar_reuniones')
        ia.assert_not_called()

    def test_no_corre_si_el_puente_esta_ocupado_inactivo_o_en_pausa(self):
        from . import aprendizaje

        TrabajoPuente.objects.create(cuerpo={}, vence=timezone.now() + timedelta(seconds=60))
        with mock.patch('agente.aprendizaje.puente.pedir') as pedir:
            self.assertEqual(aprendizaje.procesar_pendientes(), [(self.aprendida, None)])
            TrabajoPuente.objects.all().delete()
            with mock.patch('agente.puente.pausada', return_value=True):
                self.assertIsNone(aprendizaje.generar_variantes(self.aprendida))
            self.puente_vivo(False)
            self.assertIsNone(aprendizaje.generar_variantes(self.aprendida))
        pedir.assert_not_called()
        self.aprendida.refresh_from_db()
        self.assertFalse(self.aprendida.variantes_generadas)

    def test_si_la_ia_falla_queda_pendiente(self):
        from . import aprendizaje
        from .puente import IANoDisponible

        with mock.patch('agente.aprendizaje.puente.pedir', side_effect=IANoDisponible('cola llena')):
            self.assertEqual(aprendizaje.procesar_pendientes(), [(self.aprendida, None)])
        self.aprendida.refresh_from_db()
        self.assertFalse(self.aprendida.variantes_generadas)

    def test_comando_generar_variantes(self):
        from io import StringIO

        from django.core.management import call_command

        salida = StringIO()
        respuesta = ({'role': 'assistant', 'content': json.dumps(['¿Qué juntas siguen esta quincena?'])}, 1, 1)
        with mock.patch('agente.aprendizaje.puente.pedir', return_value=respuesta):
            call_command('generar_variantes', stdout=salida)
        self.assertIn('1 variantes nuevas', salida.getvalue())


class EnsenarDesdeConsola(AprendizajeTestCase):
    OPCIONES = '/api/agente/consola/ensenar/opciones/'

    def setUp(self):
        super().setUp()
        Usuario.objects.filter(pk=ELIAS).update(admin_agente=True)
        self.entrar(MAURICIO)
        with mock.patch('agente.chat.ollama', return_value=({'role': 'assistant', 'content': ''}, 50, 5)):
            self.pregunta = self.chat('qué onda con lo mío')['pregunta']
        self.entrar(ELIAS)

    def ensenar(self, tool, _http=200, pregunta=None, **argumentos):
        r = self.client.post(f'/api/agente/consola/registro/{pregunta or self.pregunta}/ensenar/',
                             {'tool': tool, 'argumentos': argumentos}, format='json')
        self.assertEqual(r.status_code, _http, r.content)
        return r.json()

    def test_opciones_agrupadas_por_rama_sin_internas_ni_proyecto(self):
        ramas = self.client.get(self.OPCIONES).json()
        nombres = [r['rama'] for r in ramas]
        self.assertEqual(nombres[:3], ['Actividades', 'Proyectos y equipo', 'Reuniones'])
        todas = [t for r in ramas for t in r['tools']]
        vistas = [t['nombre'] for t in todas]
        self.assertEqual(len(vistas), len(set(vistas)))
        for interna in ('confirmar_accion', 'cancelar_accion', 'consultar_banco_memoria', 'marcar_avisos_leidos'):
            self.assertNotIn(interna, vistas)
        self.assertIn('resumen_inicio', vistas)
        for t in todas:
            self.assertNotIn('proyecto', [a['nombre'] for a in t['argumentos']])
            if t['modifica']:
                self.assertEqual(t['argumentos'], [], t['nombre'])
        actividades = next(t for t in todas if t['nombre'] == 'consultar_actividades')
        estado = next(a for a in actividades['argumentos'] if a['nombre'] == 'estado')
        self.assertEqual((estado['tipo'], estado['opciones']), ('texto', ['pendiente', 'en_proceso', 'terminada']))
        limite = next(a for a in actividades['argumentos'] if a['nombre'] == 'limite')
        self.assertEqual((limite['tipo'], limite['opciones']), ('numero', None))
        self.assertEqual(set(actividades), {'nombre', 'etiqueta', 'descripcion', 'modifica', 'argumentos'})

    def test_ensenar_consulta_con_argumentos_y_el_chat_la_responde_sin_ia(self):
        from .models import AprendizajeAgente, PreguntaAgente

        r = self.ensenar('consultar_actividades', estado='pendiente', alcance='mias', limite='3', proyecto=2,
                         _avisado=True, miembro='')
        self.assertEqual({k: r['aprendido'][k] for k in ('frase', 'tool', 'tipo')},
                         {'frase': 'qué onda con lo mío', 'tool': 'consultar_actividades', 'tipo': 'consulta'})
        self.assertIn('mensaje', r)
        aprendida = AprendizajeAgente.objects.get()
        self.assertEqual((aprendida.argumentos, aprendida.origen, aprendida.creada_por_id, aprendida.activa),
                         ({'estado': 'pendiente', 'alcance': 'mias', 'limite': 3}, 'consola', ELIAS, True))
        self.disparar.assert_called_once()

        self.entrar(MAURICIO)
        with mock.patch('agente.chat.ollama') as ia:
            c = self.chat('Que onda con lo mio')
        ia.assert_not_called()
        self.assertEqual(c['tool'], 'consultar_actividades')
        self.assertEqual(PreguntaAgente.objects.get(pk=c['pregunta']).via, 'aprendida')

        # Enseñar otra vez la misma frase la actualiza
        self.entrar(ELIAS)
        self.ensenar('consultar_vencimientos', semana=True)
        aprendida = AprendizajeAgente.objects.get()
        self.assertEqual((aprendida.tool, aprendida.argumentos), ('consultar_vencimientos', {'semana': True}))

    def test_ensenar_accion_guarda_solo_la_intencion(self):
        from .models import AprendizajeAgente

        r = self.ensenar('preparar_estado_actividad')
        self.assertEqual(r['aprendido']['tipo'], 'intencion')
        aprendida = AprendizajeAgente.objects.get()
        self.assertEqual((aprendida.tool, aprendida.argumentos, aprendida.origen),
                         ('preparar_estado_actividad', None, 'consola'))
        self.assertEqual(self.client.get('/api/agente/consola/aprendizaje/?origen=consola').json()[0]['id'],
                         aprendida.pk)

    def test_argumentos_o_tools_invalidos_dan_400(self):
        from .models import AprendizajeAgente

        self.ensenar('consultar_actividades', 400, estado='archivada')
        self.ensenar('consultar_actividades', 400, color='rojo')
        self.ensenar('consultar_actividades', 400, limite='muchos')
        self.ensenar('consultar_vencimientos', 400, semana='quizá')
        self.ensenar('preparar_estado_actividad', 400, estado='terminada')
        self.ensenar('confirmar_accion', 400)
        self.ensenar('consultar_banco_memoria', 400)
        self.ensenar('marcar_avisos_leidos', 400)  # escribe directo: no se enseña sin auditoría
        self.ensenar('no_existe', 400)
        r = self.client.post(f'/api/agente/consola/registro/{self.pregunta}/ensenar/',
                             {'tool': 'consultar_actividades', 'argumentos': ['x']}, format='json')
        self.assertEqual(r.status_code, 400)
        self.ensenar('consultar_actividades', 404, pregunta=999999)
        self.assertFalse(AprendizajeAgente.objects.exists())

    def test_solo_quien_administra_el_agente(self):
        self.entrar(LUIS)
        self.assertEqual(self.client.get(self.OPCIONES).status_code, 403)
        self.ensenar('consultar_actividades', 403)


class BancoModismos(ToolsTestCase):
    """Formas coloquiales del banco ampliado: se atienden sin IA."""

    def preguntar(self, mensaje, **extra):
        with mock.patch('agente.chat.ollama') as ia:
            r = self.client.post('/api/agente/chat/', {'mensaje': mensaje, **extra}, format='json')
        ia.assert_not_called()
        return r.json()

    def test_tengo_pendientes_responde_mis_actividades_sin_ia(self):
        self.entrar(ELIAS)
        for mensaje in ('Tengo pendientes.', '¿Qué chamba tengo?', 'Tengo pendientes'):
            with self.subTest(mensaje=mensaje):
                self.assertEqual(self.preguntar(mensaje)['tool'], 'consultar_actividades')
        self.assertEqual(self.preguntar('Tengo pendientes.', conversacion=None)['tool'], 'consultar_actividades')

    def test_atajos_nuevos_del_banco_ampliado(self):
        self.entrar(ELIAS)
        self.assertEqual(self.preguntar('¿Quién jala en el proyecto?')['tool'], 'listar_integrantes')
        self.assertEqual(self.preguntar('¿Ando atrasado?')['tool'], 'consultar_vencimientos')

    def test_modismos_de_confirmar_y_negar(self):
        from agente import chat

        for palabra in ('simon', 'orale', 'sale'):
            self.assertTrue(chat.SI.match(palabra), palabra)
        for palabra in ('nel', 'ahorita no'):
            self.assertTrue(chat.NO.match(palabra), palabra)
        self.assertFalse(chat.SI.match('saludos a todos'))
