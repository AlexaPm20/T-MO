from datetime import date
from decimal import Decimal

from django.contrib.auth import authenticate
from django.db import IntegrityError, connection, transaction
from django.test import TestCase

from actividades.models import Actividad, Entregable
from agente.models import Agente, PeticionAgente
from documentos.models import Comentario, Minuta, PlantillaDocumento, Vista
from incidentes.models import Incidente
from notificaciones.models import Notificacion
from proyectos.models import Funcion, Gasto, Proyecto, ProyectoMiembro, UsuarioEquipo
from reuniones.models import Reunion, UsuarioReunion
from usuarios.models import Usuario

from . import datos_prueba, procedimientos as sp
from .excepciones import NoEncontradoError, PermisoDenegadoError, ReglaNegocioError, traducir_errores
from .models import (VistaActividad, VistaCalendario, VistaCargaTrabajo, VistaDashboardProyecto,
                     VistaDatasetActividad, VistaDocumento, VistaMiembrosProyecto, VistaNotificacionesPendientes,
                     VistaPeticionPendiente, VistaPresupuestoProyecto)


class ConDatosPrueba(TestCase):
    """Base de pruebas que carga los datos de prueba."""
    @classmethod
    def setUpTestData(cls):
        datos_prueba.cargar()
        cls.externo = Usuario.objects.create_user('externo@ut.mx', 'x', nombre_pila='Externo', pri_ape='Prueba')

    def debe_fallar(self, excepcion, accion):
        with self.assertRaises(excepcion) as ctx, traducir_errores(), transaction.atomic():
            accion()
        return ctx.exception

    def regla(self, accion, mensaje=None):
        error = self.debe_fallar(ReglaNegocioError, accion)
        if mensaje:
            self.assertIn(mensaje, error.mensaje)


class ReglasQueDebenFallar(ConDatosPrueba):
    """Operaciones que la BD debe rechazar."""

    def test_actividad_sin_responsable(self):
        self.debe_fallar(IntegrityError, lambda: Actividad.objects.filter(id=3).update(responsable=None))

    def test_responsable_fuera_del_proyecto(self):
        self.regla(lambda: Actividad.objects.filter(id=9).update(responsable=4))

    def test_miembro_crea_actividad(self):
        self.regla(lambda: Actividad.objects.create(
            titulo='x', fecha_inicio=date(2026, 10, 1), fecha_limite=date(2026, 10, 2),
            responsable_id=3, creado_por_id=3, proyecto_id=1, funcion_id=2))

    def test_fecha_limite_antes_del_inicio(self):
        self.regla(lambda: Actividad.objects.filter(id=3).update(fecha_limite=date(2026, 1, 1)))

    def test_estado_de_actividad_invalido(self):
        self.regla(lambda: Actividad.objects.filter(id=3).update(estado='en revision'), 'ck_actividad_estado')

    def test_cuenta_inactiva_crea_proyecto(self):
        Usuario.objects.filter(id=2).update(estado='inactivo')
        self.regla(lambda: Proyecto.objects.create(nombre='x', objetivos='y', fecha_inicio=date(2026, 10, 1),
                                                   creado_por_id=2))

    def test_correo_duplicado_con_mayusculas(self):
        self.debe_fallar(IntegrityError, lambda: Usuario(nombre_pila='a', pri_ape='b', correo='ELIAS@ut-tijuana.edu.mx',
                                                         password='x').save())

    def test_quitar_al_ultimo_lider_del_proyecto(self):
        self.regla(lambda: ProyectoMiembro.objects.filter(proyecto_id=2, usuario_id=1).delete(), 'al menos un líder')
        self.regla(lambda: ProyectoMiembro.objects.filter(proyecto_id=2, usuario_id=1).update(rol='miembro'))

    def test_integrante_de_equipo_que_no_es_miembro_del_proyecto(self):
        self.regla(lambda: UsuarioEquipo.objects.create(equipo_id=2, usuario_id=4), 'miembro del proyecto')

    def test_area_de_otro_proyecto(self):
        self.regla(lambda: ProyectoMiembro.objects.filter(proyecto_id=1, usuario_id=2).update(funcion_id=4), 'no pertenece')
        self.regla(lambda: Actividad.objects.filter(id=9).update(funcion_id=1), 'no pertenece')

    def test_comentario_sin_destino(self):
        self.regla(lambda: Comentario.objects.create(contenido='hola', usuario_id=1), 'ck_comentario_destino')

    def test_comentario_en_dos_documentos(self):
        self.regla(lambda: Comentario.objects.create(contenido='hola', usuario_id=1, actividad_id=1, minuta_id=1))

    def test_vista_repetida(self):
        self.debe_fallar(IntegrityError, lambda: Vista.objects.create(usuario_id=1, minuta_id=1))

    def test_entregable_de_quien_no_es_responsable(self):
        self.regla(lambda: Entregable.objects.create(nombre='x', tipo='enlace', url='https://a.b', actividad_id=3,
                                                     usuario_id=4))

    def test_gasto_sin_evidencia(self):
        self.debe_fallar(IntegrityError, lambda: Gasto.objects.create(
            concepto='x', categoria='Otros', monto=10, fecha_gasto=date(2026, 10, 1), evidencia=None,
            proyecto_id=1, usuario_id=1))

    def test_gasto_con_monto_cero(self):
        self.regla(lambda: Gasto.objects.create(concepto='x', categoria='Otros', monto=0, fecha_gasto=date(2026, 10, 1),
                                                evidencia='https://a.b', proyecto_id=1, usuario_id=1), 'ck_gasto_monto')

    def test_minuta_con_plantilla_de_reporte(self):
        self.regla(lambda: Minuta.objects.create(nombre='x', contenido={}, creado_por_id=1, equipo_id=1,
                                                 plantilla_documento_id=3))

    def test_contenido_con_campo_inexistente(self):
        self.regla(lambda: Minuta.objects.filter(id=1).update(contenido={'inventado': 'x'}))

    def test_miembro_crea_plantilla(self):
        self.regla(lambda: PlantillaDocumento.objects.create(nombre='x', tipo='minuta', creado_por_id=3,
                                                             campos=[{'clave': 'a', 'etiqueta': 'A'}]))

    def test_incidente_con_actividad_de_otro_proyecto(self):
        self.regla(lambda: Incidente.objects.create(nombre='x', descripcion='y', reportado_por_id=3, equipo_id=1,
                                                    actividad_id=9))

    def test_cambiar_una_reunion_ya_aprobada(self):
        self.regla(lambda: Reunion.objects.filter(id=1).update(estado='rechazada'))

    def test_participante_ajeno_al_proyecto(self):
        self.regla(lambda: UsuarioReunion.objects.create(reunion_id=1, usuario=self.externo))

    def test_usuario_sin_equipo_comenta(self):
        self.regla(lambda: Comentario.objects.create(contenido='hola', usuario=self.externo, actividad_id=1))

    def test_miembro_aprueba_reunion(self):
        self.debe_fallar(PermisoDenegadoError, lambda: sp.aprobar_reunion(4, 3, True))

    def test_miembro_cambia_estado_de_incidente(self):
        self.debe_fallar(PermisoDenegadoError, lambda: sp.cambiar_estado_incidente(1, 3, 'resuelto'))

    def test_miembro_cambia_estado_de_actividad_ajena(self):
        self.debe_fallar(PermisoDenegadoError, lambda: sp.cambiar_estado_actividad(2, 3, 'terminada'))

    def test_miembro_borra_comentario_ajeno(self):
        self.debe_fallar(PermisoDenegadoError, lambda: sp.eliminar_comentario(1, 3))

    def test_segundo_dispositivo_para_el_mismo_usuario(self):
        self.debe_fallar(IntegrityError, lambda: Agente.objects.create(nombre='x', identificador_dispositivo='M5S3-NUEVO',
                                                                       usuario_id=1))

    def test_peticion_con_dispositivo_ajeno(self):
        self.regla(lambda: PeticionAgente.objects.create(tipo='consultar', comando='hola', usuario_id=3, agente_id=1))

    def test_asignacion_por_agente_sin_aprobacion(self):
        self.regla(lambda: PeticionAgente.objects.create(tipo='asignar_actividad', comando='x', estado='aprobada',
                                                         usuario_id=1, agente_id=1))

    def test_resolver_dos_veces_una_peticion(self):
        self.debe_fallar(NoEncontradoError, lambda: sp.resolver_peticion(4, 1, True))

    def test_color_de_funcion_invalido(self):
        self.regla(lambda: Funcion.objects.create(nombre='QA', color='azul', proyecto_id=1), 'ck_funcion_color')


class AccionesOnDelete(ConDatosPrueba):
    """Comportamiento de los borrados en cascada y restringidos."""

    def test_borrar_actividad_borra_entregables_comentarios_y_vistas(self):
        with connection.cursor() as cursor:
            cursor.execute('DELETE FROM "ACTIVIDAD" WHERE "id" = 1')
        self.assertFalse(Entregable.objects.filter(actividad_id=1).exists())
        self.assertFalse(Comentario.objects.filter(actividad_id=1).exists())

    def test_borrar_actividad_deja_la_peticion_sin_actividad(self):
        Incidente.objects.filter(actividad_id=7).delete()
        Actividad.objects.filter(id=7).delete()
        self.assertIsNone(PeticionAgente.objects.get(id=1).actividad_id)

    def test_no_se_borra_un_proyecto_con_actividades(self):
        def borrar():
            Proyecto.objects.filter(id=3).delete()
            connection.cursor().execute('SET CONSTRAINTS ALL IMMEDIATE')
        self.debe_fallar(IntegrityError, borrar)


class Vistas(ConDatosPrueba):
    """Contenido de las vistas SQL."""

    def test_dashboard_del_proyecto(self):
        tablero = VistaDashboardProyecto.objects.get(proyecto_id=1)
        self.assertEqual((tablero.actividades, tablero.pendientes, tablero.en_proceso, tablero.terminadas), (8, 3, 3, 2))
        self.assertEqual(tablero.avance, Decimal('25.00'))
        self.assertEqual(tablero.reuniones_por_aprobar, 1)
        self.assertEqual(tablero.incidentes_abiertos, 2)
        self.assertEqual(tablero.presupuesto_disponible, Decimal('38400.00'))

    def test_presupuesto(self):
        p = VistaPresupuestoProyecto.objects.get(proyecto_id=1)
        self.assertEqual((p.presupuesto, p.utilizado, p.disponible, p.gastos),
                         (Decimal('60000.00'), Decimal('21600.00'), Decimal('38400.00'), 4))
        self.assertEqual(p.porcentaje_utilizado, Decimal('36.00'))

    def test_carga_de_trabajo(self):
        carga = {c.usuario_id: c.activas for c in VistaCargaTrabajo.objects.filter(proyecto_id=1)}
        self.assertEqual(carga, {1: 2, 2: 1, 3: 1, 4: 2})

    def test_acceso_a_proyectos(self):
        with connection.cursor() as cursor:
            cursor.execute('SELECT "id" FROM "PROYECTO" WHERE fn_tiene_acceso_proyecto(3, "id") ORDER BY "id"')
            self.assertEqual([fila[0] for fila in cursor.fetchall()], [1, 3])
        self.assertEqual(VistaMiembrosProyecto.objects.filter(proyecto_id=1).count(), 4)

    def test_calendario(self):
        octubre = VistaCalendario.objects.filter(proyecto_id=1, fecha__month=10)
        self.assertEqual(octubre.filter(tipo='actividad').count(), 8)
        self.assertEqual(set(octubre.filter(tipo='reunion').values_list('id', flat=True)), {1, 2, 4, 5, 6})

    def test_documentos(self):
        minuta = VistaDocumento.objects.get(tipo='minuta', id=1)
        self.assertEqual((minuta.comentarios, minuta.vistas, minuta.plantilla), (1, 2, 'Minuta estándar'))
        self.assertEqual(VistaDocumento.objects.count(), 4)

    def test_peticiones_pendientes(self):
        self.assertEqual(sorted(VistaPeticionPendiente.objects.values_list('id', flat=True)), [1, 2])

    def test_notificaciones_pendientes(self):
        self.assertTrue(VistaNotificacionesPendientes.objects.filter(usuario_id=3, no_leidas__gt=0).exists())

    def test_actividades_y_dataset(self):
        actividad = VistaActividad.objects.get(id=2)
        self.assertEqual((actividad.comentarios, actividad.entregables, actividad.funcion), (2, 1, 'Backend'))
        self.assertEqual(VistaDatasetActividad.objects.count(), 9)

    def test_vistas_son_de_solo_lectura(self):
        with self.assertRaises(NotImplementedError):
            VistaActividad.objects.get(id=1).save()


class Flujos(ConDatosPrueba):
    """Flujos completos que deben funcionar."""

    def test_login_con_correo_sin_importar_mayusculas(self):
        self.assertEqual(authenticate(correo='Elias@UT-Tijuana.edu.mx', password='Demo1234').id, 1)
        self.assertIsNone(authenticate(correo='elias@ut-tijuana.edu.mx', password='otra'))

    def test_usuario_inactivo_no_inicia_sesion(self):
        sp.cambiar_estado_usuario(4, 1, False)
        self.assertIsNone(authenticate(correo='mauricio@ut-tijuana.edu.mx', password='Demo1234'))

    def test_lider_aprueba_reunion_y_se_notifica(self):
        antes = Notificacion.objects.filter(tipo='reunion').count()
        sp.aprobar_reunion(4, 1, True)
        self.assertEqual(Reunion.objects.get(id=4).estado, 'aprobada')
        avisados = set(Notificacion.objects.filter(tipo='reunion', mensaje__contains='diseño de pantallas')
                       .values_list('usuario_id', flat=True))
        self.assertIn(3, avisados)
        self.assertGreater(Notificacion.objects.filter(tipo='reunion').count(), antes)

    def test_miembro_propone_reunion(self):
        reunion = Reunion.objects.create(titulo='x', fecha=date(2026, 11, 2), hora='10:00', modalidad='virtual',
                                         proyecto_id=1, creado_por_id=2)
        reunion.refresh_from_db()
        self.assertEqual(reunion.estado, 'propuesta')

    def test_responsable_termina_su_actividad_y_se_notifica_al_lider(self):
        with self.assertRaisesMessage(Exception, 'al menos un entregable'):
            sp.cambiar_estado_actividad(3, 3, 'terminada')
        Entregable.objects.create(nombre='Login', tipo='enlace', url='https://figma.com/l', actividad_id=3, usuario_id=3)
        sp.cambiar_estado_actividad(3, 3, 'terminada')
        self.assertEqual(Actividad.objects.get(id=3).estado, 'terminada')
        self.assertTrue(Notificacion.objects.filter(tipo='cambio_estado', usuario_id=1,
                                                    mensaje__contains='Pantalla de inicio de sesión').exists())

    def test_alertas_de_vencimiento_no_se_duplican(self):
        sp.generar_alertas_vencimiento()
        primera = Notificacion.objects.filter(tipo='vencimiento').count()
        sp.generar_alertas_vencimiento()
        self.assertEqual(Notificacion.objects.filter(tipo='vencimiento').count(), primera)

    def test_registrar_la_misma_vista_dos_veces(self):
        sp.registrar_vista(2, reporte=1)
        sp.registrar_vista(2, reporte=1)
        self.assertEqual(Vista.objects.filter(reporte_id=1).count(), 3)

    def test_marcar_notificaciones_leidas(self):
        sp.marcar_notificaciones_leidas(3)
        self.assertFalse(Notificacion.objects.filter(usuario_id=3, canal='app', leida=False).exists())

    def test_lider_borra_comentario_ajeno(self):
        sp.eliminar_comentario(3, 1)
        self.assertFalse(Comentario.objects.filter(id=3).exists())

    def test_un_rechazo_no_rompe_la_transaccion(self):
        with transaction.atomic():
            with self.assertRaises(PermisoDenegadoError):
                sp.aprobar_reunion(4, 3, True)
            sp.aprobar_reunion(4, 1, False)
        self.assertEqual(Reunion.objects.get(id=4).estado, 'rechazada')
