"""Pruebas de las consultas de solo lectura de módulos y de detalle.

Datos de prueba: Elías (1) lidera los proyectos 1, 2 y 3; Luis (2), Alexa (3) y Mauricio (4) son miembros.
Mauricio solo pertenece al proyecto 1, así que el proyecto 2 sirve para comprobar que no se filtra nada ajeno.
"""
from datetime import timedelta
from unittest import mock

from django.utils import timezone

from actividades.models import Actividad, Entregable
from agente.models import AccionAgente, Agente, PeticionAgente
from comun.tests import ApiTestCase
from documentos.models import Minuta, PlantillaDocumento, Reporte
from notificaciones.models import Notificacion
from proyectos.models import ArchivoProyecto, Equipo, Gasto, Proyecto, ProyectoMiembro, UsuarioEquipo
from reuniones.models import Reunion, UsuarioReunion
from usuarios.models import Usuario

from . import banco
from .tools import TOOLS

ELIAS, LUIS, ALEXA, MAURICIO = 1, 2, 3, 4


class ConsultasLecturaTestCase(ApiTestCase):
    def setUp(self):
        super().setUp()
        self.enterContext(mock.patch.dict('os.environ', {'IA_OLLAMA_URL': '', 'IA_PROVEEDOR_WEB': ''}))
        Agente.objects.filter(pk=1).update(ultima_consulta_puente=timezone.now())

    def tool(self, nombre, **argumentos):
        r = self.client.post(f'/api/agente/tools/{nombre}/', argumentos, format='json')
        return r.status_code, r.json()

    def reuniones_futuras(self):
        """Una reunión de cada estado en fechas lejanas a los datos de prueba."""
        hoy = timezone.localdate()
        creadas = []
        for indice, titulo in enumerate(('Propuesta de calendario', 'Aprobada de calendario', 'Rechazada de calendario',
                                         'Terminada de calendario')):
            reunion = Reunion.objects.create(
                titulo=titulo, fecha=hoy + timedelta(days=30 + indice), hora=f'{9 + indice}:00',
                modalidad='virtual' if indice % 2 else 'presencial', proyecto_id=1,
                creado_por_id=MAURICIO if indice in (0, 2) else ELIAS,
                notas='Notas de la reunión' if indice == 1 else None,
                enlace='https://meet.google.com/abc-defg-hij' if indice == 1 else None)
            UsuarioReunion.objects.create(reunion=reunion, usuario_id=ELIAS)
            UsuarioReunion.objects.create(reunion=reunion, usuario_id=MAURICIO)
            creadas.append(reunion)
        Reunion.objects.filter(pk=creadas[2].pk).update(estado=Reunion.Estado.RECHAZADA)
        Reunion.objects.filter(pk=creadas[3].pk).update(terminada_en=timezone.now())
        for reunion in creadas:
            reunion.refresh_from_db()
        return creadas


class CalendarioYReuniones(ConsultasLecturaTestCase):
    def test_calendario_incluye_todos_los_estados_y_participantes(self):
        propuesta, aprobada, rechazada, terminada = self.reuniones_futuras()
        self.entrar(MAURICIO)
        hoy = timezone.localdate()
        c = self.tool('consultar_calendario', proyecto=1, desde=hoy.isoformat(),
                      hasta=(hoy + timedelta(days=40)).isoformat())[1]
        self.assertTrue(c['ok'], c)
        estados = {r['titulo']: r['estado'] for r in c['datos']['reuniones']}
        self.assertEqual(estados[propuesta.titulo], 'propuesta')
        self.assertEqual(estados[aprobada.titulo], 'aprobada')
        self.assertEqual(estados[rechazada.titulo], 'rechazada')
        self.assertEqual(estados[terminada.titulo], 'terminada')
        fila = next(r for r in c['datos']['reuniones'] if r['id'] == aprobada.pk)
        self.assertEqual(fila['participantes'], ['Elías Gómez', 'Mauricio Romero'])
        self.assertEqual(fila['enlace'], 'https://meet.google.com/abc-defg-hij')
        self.assertIn('terminada', c['mensaje'])

    def test_filtros_de_estado_y_proyecto(self):
        self.reuniones_futuras()
        self.entrar(MAURICIO)
        hoy = timezone.localdate()
        c = self.tool('consultar_calendario', proyecto=1, desde=hoy.isoformat(),
                      hasta=(hoy + timedelta(days=40)).isoformat(), estado='terminada')[1]
        self.assertEqual(c['datos']['total'], 1)
        self.assertEqual([r['estado'] for r in c['datos']['reuniones']], ['terminada'])
        # El proyecto 2 no es visible para Mauricio: no se filtra su calendario.
        estado, c = self.tool('consultar_calendario', proyecto=2, desde=hoy.isoformat(),
                              hasta=(hoy + timedelta(days=40)).isoformat())
        self.assertEqual((estado, c['codigo']), (404, 'no_encontrado'))
        # Sin resultados: un rango sin reuniones.
        c = self.tool('consultar_calendario', proyecto=1, desde=(hoy + timedelta(days=60)).isoformat(),
                      hasta=(hoy + timedelta(days=70)).isoformat())[1]
        self.assertEqual(c['datos']['total'], 0)
        self.assertIn('no hay reuniones', c['mensaje'])

    def test_detalle_de_reunion_por_id_y_titulo(self):
        _, aprobada, _, _ = self.reuniones_futuras()
        self.entrar(MAURICIO)
        por_id = self.tool('consultar_reunion', reunion=aprobada.pk)[1]
        por_titulo = self.tool('consultar_reunion', reunion='Aprobada de calendario', proyecto=1)[1]
        for c in (por_id, por_titulo):
            self.assertTrue(c['ok'], c)
            self.assertEqual(c['datos']['id'], aprobada.pk)
            self.assertEqual(c['datos']['creador'], 'Elías Gómez')
            self.assertEqual(c['datos']['participantes'], ['Elías Gómez', 'Mauricio Romero'])
            self.assertIn('Notas de la reunión', c['mensaje'])
            self.assertEqual(c['datos']['estado'], 'aprobada')
            self.assertFalse(c['datos']['terminada'])
        Reunion.objects.filter(pk=aprobada.pk).update(terminada_en=timezone.now())
        terminada = self.tool('consultar_reunion', reunion=aprobada.pk)[1]
        self.assertEqual((terminada['datos']['estado'], terminada['datos']['terminada']), ('aprobada', True))
        self.assertIn('terminada', terminada['mensaje'])
        # Una reunión de otro proyecto no se encuentra por id.
        otra = Reunion.objects.create(titulo='Solo del proyecto 2', fecha=timezone.localdate(),
                                      hora='10:00', modalidad='presencial', proyecto_id=2, creado_por_id=ELIAS)
        estado, c = self.tool('consultar_reunion', reunion=otra.pk)
        self.assertEqual((estado, c['codigo']), (404, 'no_encontrado'))


class ActividadesYEntregables(ConsultasLecturaTestCase):
    def test_detalle_con_comentarios_entregables_y_vistas(self):
        self.entrar(MAURICIO)
        c = self.tool('consultar_actividad', actividad=4)[1]
        self.assertTrue(c['ok'], c)
        self.assertEqual(c['datos']['area'], 'Frontend')
        self.assertEqual(c['datos']['responsable'], 'Mauricio Romero')
        self.assertEqual(c['datos']['creador'], 'Elías Gómez')
        self.assertIn('Kanban', c['datos']['descripcion'])
        self.assertIn('¿Agregamos la vista de lista?', [x['contenido'] for x in c['datos']['comentarios']])
        self.assertIn('Captura del tablero', [x['nombre'] for x in c['datos']['entregables']])
        self.assertEqual(c['datos']['vistas'], 0)
        # La actividad 2 sí tiene vistas registradas en los datos de prueba.
        con_vistas = self.tool('consultar_actividad', actividad=2)[1]
        self.assertEqual(con_vistas['datos']['vistas'], 2)
        self.assertEqual({v['usuario'] for v in con_vistas['datos']['vistos_por']}, {'Elías Gómez', 'Mauricio Romero'})
        # Una actividad de un proyecto ajeno no se expone.
        estado, c = self.tool('consultar_actividad', actividad=9)
        self.assertEqual((estado, c['codigo']), (404, 'no_encontrado'))

    def test_entregables_por_persona_tipo_texto_y_sin_resultados(self):
        self.entrar(MAURICIO)
        propios = self.tool('consultar_entregables', persona='Mauricio')[1]
        self.assertIn('Captura del tablero', [e['nombre'] for e in propios['datos']['entregables']])
        self.assertTrue(all(e['persona'] == 'Mauricio Romero' for e in propios['datos']['entregables']))
        enlaces = self.tool('consultar_entregables', proyecto=1, tipo='enlace')[1]
        self.assertEqual([e['nombre'] for e in enlaces['datos']['entregables']], ['Colección de Postman'])
        texto = self.tool('consultar_entregables', proyecto=1, texto='tablero')[1]
        self.assertEqual([e['nombre'] for e in texto['datos']['entregables']], ['Captura del tablero'])
        vacio = self.tool('consultar_entregables', proyecto=1, texto='zapato')[1]
        self.assertEqual(vacio['datos']['total'], 0)
        self.assertIn('no hay entregables', vacio['mensaje'])
        # El proyecto 2 no es visible para Mauricio.
        estado, c = self.tool('consultar_entregables', proyecto=2)
        self.assertEqual((estado, c['codigo']), (404, 'no_encontrado'))

    def test_archivos_y_enlaces_del_proyecto(self):
        ArchivoProyecto.objects.create(nombre='Manual del proyecto.pdf', tipo='archivo',
                                       url='https://res.cloudinary.com/demo/raw/upload/manual.pdf',
                                       proyecto_id=1, usuario_id=ALEXA)
        self.entrar(MAURICIO)
        c = self.tool('consultar_archivos_proyecto', proyecto=1)[1]
        self.assertTrue(c['ok'], c)
        archivo = next(a for a in c['datos']['archivos'] if a['nombre'] == 'Manual del proyecto.pdf')
        self.assertEqual(archivo['persona'], 'Alexa Pérez')
        self.assertEqual(archivo['tipo'], 'archivo')
        self.assertIn('/descargar/', archivo['descarga'])
        enlace = next(a for a in c['datos']['archivos'] if a['nombre'] == 'Contrato con el cliente.pdf')
        self.assertEqual(enlace['tipo'], 'enlace')
        self.assertEqual(enlace['descarga'], enlace['url'])
        self.assertEqual(enlace['persona'], 'Elías Gómez')
        # Sin resultados y sin acceso a proyectos ajenos.
        vacio = self.tool('consultar_archivos_proyecto', proyecto=1, texto='no existe')[1]
        self.assertEqual(vacio['datos']['total'], 0)
        estado, c = self.tool('consultar_archivos_proyecto', proyecto=2)
        self.assertEqual((estado, c['codigo']), (404, 'no_encontrado'))


class PersonasYOrganizacion(ConsultasLecturaTestCase):
    def test_personas_del_proyecto_con_area_equipos_y_correo(self):
        self.entrar(MAURICIO)
        c = self.tool('consultar_personas', proyecto=1)[1]
        self.assertTrue(c['ok'], c)
        self.assertEqual(c['datos']['total'], 4)
        mauricio = next(p for p in c['datos']['integrantes'] if p['id'] == MAURICIO)
        self.assertEqual(mauricio['rol'], 'Miembro')
        self.assertEqual(mauricio['area'], 'Backend')
        self.assertEqual(mauricio['equipos'], ['Equipo de desarrollo'])
        self.assertEqual(mauricio['correo'], 'mauricio@ut-tijuana.edu.mx')
        self.assertEqual(mauricio['estado'], 'activo')
        lideres = self.tool('consultar_personas', proyecto=1, rol='lider')[1]
        self.assertEqual([p['id'] for p in lideres['datos']['integrantes']], [ELIAS])
        # No se consultan cuentas de proyectos ajenos.
        estado, c = self.tool('consultar_personas', proyecto=2)
        self.assertEqual((estado, c['codigo']), (404, 'no_encontrado'))

    def test_organizacion_y_ficha_del_proyecto(self):
        self.entrar(MAURICIO)
        organizacion = self.tool('consultar_organizacion', proyecto=1)[1]
        self.assertEqual((organizacion['datos']['total_areas'], organizacion['datos']['total_equipos']), (3, 1))
        backend = next(a for a in organizacion['datos']['areas'] if a['nombre'] == 'Backend')
        self.assertEqual(backend['total_integrantes'], 2)
        self.assertEqual(backend['actividades'], 3)
        equipo = organizacion['datos']['equipos'][0]
        self.assertEqual((equipo['nombre'], equipo['total_integrantes']), ('Equipo de desarrollo', 4))
        ficha = self.tool('consultar_ficha_proyecto', proyecto=1)[1]
        self.assertEqual(ficha['datos']['rol'], 'miembro')
        self.assertEqual(ficha['datos']['integrantes'], 4)
        self.assertEqual(ficha['datos']['equipos'], 1)
        self.assertEqual(ficha['datos']['presupuesto'], 60000.0)
        self.entrar(ELIAS)
        ficha_lider = self.tool('consultar_ficha_proyecto', proyecto=1)[1]
        self.assertEqual(ficha_lider['datos']['rol'], 'lider')


class GastosYReportes(ConsultasLecturaTestCase):
    def test_gastos_solo_para_lider_y_con_archivados_opcionales(self):
        self.entrar(ELIAS)
        c = self.tool('consultar_gastos', proyecto=1)[1]
        self.assertTrue(c['ok'], c)
        self.assertEqual(c['datos']['total'], 4)
        self.assertIn('Hosting en Render', [g['concepto'] for g in c['datos']['gastos']])
        self.assertTrue(all(g['estado'] == 'activo' for g in c['datos']['gastos']))
        gasto = Gasto.objects.filter(proyecto_id=1).first()
        Gasto.objects.filter(pk=gasto.pk).update(archivado=True)
        self.assertEqual(self.tool('consultar_gastos', proyecto=1)[1]['datos']['total'], 3)
        con_archivados = self.tool('consultar_gastos', proyecto=1, incluir_archivados=True)[1]
        self.assertEqual(con_archivados['datos']['total'], 4)
        self.assertIn('archivado', [g['estado'] for g in con_archivados['datos']['gastos']])
        vacio = self.tool('consultar_gastos', proyecto=1, categoria='No existe')[1]
        self.assertEqual(vacio['datos']['total'], 0)
        # Un miembro no puede ver los gastos, ni siquiera los de su propio proyecto.
        self.entrar(MAURICIO)
        estado, c = self.tool('consultar_gastos', proyecto=1)
        self.assertEqual((estado, c['codigo']), (403, 'sin_permiso'))
        self.assertIn('eres miembro', c['mensaje'])

    def test_reportes_recientes_y_sin_resultados(self):
        reporte = Reporte.objects.create(nombre='Reporte reciente de prueba', equipo_id=1,
                                         plantilla_documento_id=3, creado_por_id=ELIAS, contenido={})
        self.entrar(MAURICIO)
        c = self.tool('consultar_reportes_recientes', proyecto=1, dias=1)[1]
        self.assertTrue(c['ok'], c)
        self.assertIn(reporte.nombre, [r['nombre'] for r in c['datos']['reportes']])
        # El proyecto 2 no es visible para Mauricio.
        estado, c = self.tool('consultar_reportes_recientes', proyecto=2, dias=1)
        self.assertEqual((estado, c['codigo']), (404, 'no_encontrado'))
        # Sin reportes en el periodo.
        self.entrar(ELIAS)
        vacio = self.tool('consultar_reportes_recientes', proyecto=2, dias=1)[1]
        self.assertEqual(vacio['datos']['total'], 0)
        self.assertIn('no hay reportes', vacio['mensaje'])


class AvisosYAprobaciones(ConsultasLecturaTestCase):
    def test_avisos_propios_con_filtros_y_sin_marcarlos(self):
        sin_leer = Notificacion.objects.create(usuario_id=MAURICIO, tipo='aviso', mensaje='Aviso propio sin leer')
        leer = Notificacion.objects.create(usuario_id=MAURICIO, tipo='reunion', mensaje='Aviso propio leído', leida=True)
        ajeno = Notificacion.objects.create(usuario_id=ALEXA, tipo='aviso', mensaje='Aviso ajeno')
        self.entrar(MAURICIO)
        no_leidos = self.tool('consultar_avisos', leida=False, limite=20)[1]
        ids = [a['id'] for a in no_leidos['datos']['avisos']]
        self.assertIn(sin_leer.pk, ids)
        self.assertNotIn(leer.pk, ids)
        self.assertNotIn(ajeno.pk, ids)
        reunion = self.tool('consultar_avisos', tipo='reunion', limite=20)[1]
        self.assertIn(leer.pk, [a['id'] for a in reunion['datos']['avisos']])
        sin_leer.refresh_from_db()
        leer.refresh_from_db()
        ajeno.refresh_from_db()
        self.assertFalse(sin_leer.leida)
        self.assertTrue(leer.leida)
        self.assertFalse(ajeno.leida)
        # Sin avisos: una cuenta nueva no ve los de nadie más.
        nueva = Usuario.objects.create(nombre_pila='Nadia', pri_ape='Ruiz', correo='nadia@ut-tijuana.edu.mx')
        self.client.force_authenticate(nueva)
        vacio = self.tool('consultar_avisos')[1]
        self.assertEqual(vacio['datos']['total'], 0)
        self.assertIn('No tienes avisos', vacio['mensaje'])

    def test_aprobaciones_solo_para_lider_y_sin_modificar(self):
        peticion = PeticionAgente.objects.get(pk=2)
        reunion = Reunion.objects.get(pk=4)
        self.entrar(ELIAS)
        c = self.tool('consultar_aprobaciones', proyecto=1)[1]
        self.assertTrue(c['ok'], c)
        self.assertIn('Mauricio Romero', [p['quien'] for p in c['datos']['peticiones']])
        self.assertIn(reunion.pk, [r['id'] for r in c['datos']['reuniones']])
        self.assertIn('Alexa Pérez', [r['quien'] for r in c['datos']['reuniones']])
        # No aprueba ni rechaza nada.
        peticion.refresh_from_db()
        reunion.refresh_from_db()
        self.assertEqual(peticion.estado, PeticionAgente.Estado.PENDIENTE)
        self.assertEqual(reunion.estado, Reunion.Estado.PROPUESTA)
        # Un miembro no puede consultar las aprobaciones.
        self.entrar(MAURICIO)
        estado, c = self.tool('consultar_aprobaciones')
        self.assertEqual((estado, c['codigo']), (403, 'sin_permiso'))
        # Un líder de otro proyecto no ve las aprobaciones del proyecto 1.
        ProyectoMiembro.objects.filter(proyecto_id=3, usuario_id=LUIS).update(rol='lider')
        self.entrar(LUIS)
        estado, c = self.tool('consultar_aprobaciones', proyecto=1)
        self.assertEqual((estado, c['codigo']), (403, 'sin_permiso'))
        propio = self.tool('consultar_aprobaciones')[1]
        self.assertEqual(propio['datos']['total'], 0)


class SinEfectosSecundarios(ConsultasLecturaTestCase):
    def test_las_tools_de_lectura_no_crean_ni_modifican_datos(self):
        self.entrar(ELIAS)
        modelos = (Proyecto, ProyectoMiembro, Equipo, UsuarioEquipo, ArchivoProyecto, Gasto, Actividad, Entregable,
                   PlantillaDocumento, Reporte, Minuta, Notificacion, Reunion, UsuarioReunion, PeticionAgente,
                   AccionAgente)
        antes = {modelo: modelo.objects.count() for modelo in modelos}
        avisos_antes = list(Notificacion.objects.order_by('pk').values_list('pk', 'leida'))
        reunion_antes = list(Reunion.objects.order_by('pk').values_list('pk', 'estado', 'terminada_en'))
        hoy = timezone.localdate()
        llamadas = [
            ('consultar_calendario', {'proyecto': 1, 'desde': hoy.isoformat(),
                                      'hasta': (hoy + timedelta(days=40)).isoformat()}),
            ('consultar_reunion', {'reunion': 1}),
            ('consultar_actividad', {'actividad': 1}),
            ('consultar_entregables', {'proyecto': 1}),
            ('consultar_archivos_proyecto', {'proyecto': 1}),
            ('consultar_personas', {'proyecto': 1}),
            ('consultar_organizacion', {'proyecto': 1}),
            ('consultar_ficha_proyecto', {'proyecto': 1}),
            ('consultar_gastos', {'proyecto': 1, 'incluir_archivados': True}),
            ('consultar_reportes_recientes', {'proyecto': 1, 'dias': 90}),
            ('consultar_avisos', {'limite': 5}),
            ('consultar_aprobaciones', {'proyecto': 1}),
        ]
        for nombre, argumentos in llamadas:
            with self.subTest(tool=nombre):
                estado, c = self.tool(nombre, **argumentos)
                self.assertEqual(estado, 200, c)
                self.assertTrue(c['ok'], c)
        self.assertEqual({modelo: modelo.objects.count() for modelo in modelos}, antes)
        self.assertEqual(list(Notificacion.objects.order_by('pk').values_list('pk', 'leida')), avisos_antes)
        self.assertEqual(list(Reunion.objects.order_by('pk').values_list('pk', 'estado', 'terminada_en')), reunion_antes)


class BancoDeConsultas(ConsultasLecturaTestCase):
    def test_las_doce_consultas_tienen_intencion_y_roles(self):
        datos = banco.banco()
        nombres = ('consultar_calendario', 'consultar_reunion', 'consultar_actividad', 'consultar_entregables',
                   'consultar_archivos_proyecto', 'consultar_personas', 'consultar_organizacion',
                   'consultar_ficha_proyecto', 'consultar_gastos', 'consultar_reportes_recientes', 'consultar_avisos',
                   'consultar_aprobaciones')
        for nombre in nombres:
            self.assertIn(nombre, TOOLS)
            self.assertFalse(TOOLS[nombre].modifica, nombre)
            self.assertIn(nombre, datos['intenciones'], nombre)
            self.assertTrue(datos['intenciones'][nombre]['frases'], nombre)
        self.assertEqual(datos['intenciones']['consultar_gastos']['roles'], ['lider'])
        self.assertEqual(datos['intenciones']['consultar_aprobaciones']['roles'], ['lider'])
        self.assertEqual(datos['permisos']['consultar_gastos']['miembro'], 'no')
        self.assertEqual(datos['permisos']['consultar_aprobaciones']['miembro'], 'no')
