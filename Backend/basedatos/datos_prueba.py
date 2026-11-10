from datetime import date, datetime, time
from decimal import Decimal
from zoneinfo import ZoneInfo

from django.apps import apps
from django.contrib.auth.hashers import make_password
from django.core.management.color import no_style
from django.db import connection, transaction

from actividades.models import Actividad, Entregable
from agente.models import Agente, PeticionAgente
from analitica.models import ConjuntoDatos, Extraccion
from documentos.models import Comentario, Minuta, PlantillaDocumento, Reporte, Vista
from incidentes.models import Incidente
from notificaciones.models import Notificacion
from proyectos.models import ArchivoProyecto, Equipo, Funcion, Gasto, Proyecto, ProyectoMiembro, UsuarioEquipo
from reuniones.models import Reunion, UsuarioReunion
from usuarios.models import Usuario

from . import procedimientos

PASSWORD_DEMO = 'Demo1234'
TZ = ZoneInfo('America/Tijuana')
CDN = 'https://res.cloudinary.com/demo'


def dt(texto):
    return datetime.fromisoformat(texto).replace(tzinfo=TZ)


def d(texto):
    return date.fromisoformat(texto)


@transaction.atomic
def cargar():
    password = make_password(PASSWORD_DEMO)

    # ===================== Usuarios y catálogo =====================
    Usuario.objects.bulk_create([
        Usuario(id=i, nombre_pila=n, pri_ape=a, correo=c, password=password, debe_cambiar_password=t,
                correo_verificado=True)
        for i, n, a, c, t in [
            (1, 'Elías', 'Gómez', 'elias@ut-tijuana.edu.mx', False),
            (2, 'Luis', 'Morales', 'luis@ut-tijuana.edu.mx', False),
            (3, 'Alexa', 'Pérez', 'alexa@ut-tijuana.edu.mx', True),
            (4, 'Mauricio', 'Romero', 'mauricio@ut-tijuana.edu.mx', False),
        ]
    ])

    # ===================== Proyectos y equipos =====================
    Proyecto.objects.bulk_create([
        Proyecto(id=i, nombre=n, prioridad=p, objetivos=o, estado=e, presupuesto=Decimal(m),
                 fecha_inicio=d(fi), fecha_fin=d(ff), descripcion=desc, dias_alerta=da, creado_por_id=1)
        for i, n, p, o, e, m, fi, ff, desc, da in [
            (1, 'App de inventario', 'alta', 'Controlar entradas y salidas del almacén en tiempo real.',
             'en_proceso', 60000, '2026-09-01', '2026-12-15', 'Sistema web para el inventario del almacén.', 5),
            (2, 'Sitio web del cliente', 'media', 'Publicar el sitio institucional del cliente.',
             'pendiente', 25000, '2026-11-10', '2027-01-20', 'Sitio informativo con formulario de contacto.', 3),
            (3, 'Manual de usuario', 'baja', 'Documentar la operación de la app de inventario.',
             'en_pausa', 8000, '2026-09-15', '2026-10-30', 'Manual en PDF para el personal del almacén.', 5),
            (4, 'Prototipo móvil', 'media', 'Validar el flujo de captura desde el celular.',
             'completado', 15000, '2026-08-01', '2026-09-30', 'Prototipo navegable para pruebas con usuarios.', 5),
            (5, 'Kiosco de consulta', 'baja', 'Consulta de existencias en tienda.',
             'cancelado', 12000, '2026-07-01', '2026-08-15', 'Cancelado por cambio de alcance del cliente.', 5),
        ]
    ])
    # Áreas de trabajo de cada proyecto
    Funcion.objects.bulk_create([
        Funcion(id=1, nombre='Backend', color='#244CA5', proyecto_id=1),
        Funcion(id=2, nombre='Frontend', color='#5A2D7C', proyecto_id=1),
        Funcion(id=3, nombre='Contabilidad', color='#21306D', proyecto_id=1),
        Funcion(id=4, nombre='Diseño', color='#B97612', proyecto_id=3),
        Funcion(id=5, nombre='Redacción', color='#2A8A68', proyecto_id=3),
    ])
    # Elías creó los proyectos y queda como líder de todos (trigger); los demás entran como miembros de un área
    ProyectoMiembro.objects.bulk_create([
        ProyectoMiembro(proyecto_id=p, usuario_id=u, rol='miembro', funcion_id=f)
        for p, u, f in [(1, 2, 3), (1, 3, 2), (1, 4, 1), (3, 2, 5), (3, 3, 4)]
    ])
    ProyectoMiembro.objects.filter(proyecto_id=1, usuario_id=1).update(funcion_id=1)
    ProyectoMiembro.objects.filter(proyecto_id=3, usuario_id=1).update(funcion_id=5)
    Equipo.objects.bulk_create([
        Equipo(id=1, nombre='Equipo de desarrollo', proyecto_id=1, fecha_registro=dt('2026-09-01 09:00')),
        Equipo(id=2, nombre='Equipo de documentación', proyecto_id=3, fecha_registro=dt('2026-09-15 09:00')),
    ])
    UsuarioEquipo.objects.bulk_create([
        UsuarioEquipo(equipo_id=e, usuario_id=u) for e, u in [(1, 1), (1, 2), (1, 3), (1, 4), (2, 3), (2, 2)]
    ])

    # ===================== Actividades =====================
    Actividad.objects.bulk_create([
        Actividad(id=i, titulo=t, descripcion=desc, fecha_inicio=d(fi), fecha_limite=d(fl),
                  fecha_registro=dt(f'{fr} 10:00'), estado=e, prioridad=p, responsable_id=r, creado_por_id=1,
                  proyecto_id=pr, funcion_id=f)
        for i, t, desc, fi, fl, fr, e, p, r, pr, f in [
            (1, 'Diseñar modelo de datos', 'MR V4 y diccionario de datos.',
             '2026-10-05', '2026-10-15', '2026-10-04', 'terminada', 'alta', 1, 1, 1),
            (2, 'Endpoints de autenticación JWT', 'Login, refresh y cambio de contraseña.',
             '2026-10-16', '2026-10-24', '2026-10-15', 'en_proceso', 'urgente', 1, 1, 1),
            (3, 'Pantalla de inicio de sesión', None,
             '2026-10-18', '2026-10-26', '2026-10-17', 'en_proceso', 'alta', 3, 1, 2),
            (4, 'Tablero de actividades', 'Kanban con vista de lista y filtros.',
             '2026-10-17', '2026-10-29', '2026-10-16', 'en_proceso', 'media', 4, 1, 2),
            (5, 'Registrar presupuesto inicial', None,
             '2026-10-22', '2026-10-28', '2026-10-21', 'pendiente', 'media', 2, 1, 3),
            (6, 'Plantillas de minuta', None,
             '2026-10-23', '2026-10-30', '2026-10-21', 'pendiente', 'baja', 4, 1, 2),
            (7, 'Conectar correo con el agente', 'Envío de notificaciones por SMTP.',
             '2026-10-21', '2026-10-27', '2026-10-20', 'pendiente', 'alta', 1, 1, 1),
            (8, 'Reporte de gastos de septiembre', None,
             '2026-10-01', '2026-10-12', '2026-09-30', 'terminada', 'baja', 2, 1, 3),
            (9, 'Redactar capítulo de instalación', None,
             '2026-10-10', '2026-10-25', '2026-10-09', 'en_proceso', 'media', 3, 3, 4),
        ]
    ])
    Entregable.objects.bulk_create([
        Entregable(id=i, nombre=n, tipo=t, url=u, actividad_id=a, usuario_id=us, fecha_registro=dt(f))
        for i, (n, t, u, a, us, f) in enumerate([
            ('MR PROYECTO V4', 'archivo', f'{CDN}/raw/upload/mr-proyecto-v4.png', 1, 1, '2026-10-14 18:00'),
            ('Diccionario de datos', 'archivo', f'{CDN}/raw/upload/diccionario-datos.pdf', 1, 1, '2026-10-15 12:00'),
            ('Colección de Postman', 'enlace', 'https://www.postman.com/', 2, 1, '2026-10-20 13:00'),
            ('Captura del tablero', 'archivo', f'{CDN}/image/upload/tablero.png', 4, 4, '2026-10-21 16:00'),
            ('gastos-septiembre.pdf', 'archivo', f'{CDN}/raw/upload/gastos-septiembre.pdf', 8, 2, '2026-10-12 11:00'),
        ], start=1)
    ])
    ArchivoProyecto.objects.create(nombre='Contrato con el cliente.pdf', url=f'{CDN}/raw/upload/contrato.pdf',
                                   proyecto_id=1, usuario_id=1)

    # ===================== Plantillas, reportes y minutas =====================
    def campos(*pares):
        return [{'clave': c, 'etiqueta': e} for c, e in pares]

    PlantillaDocumento.objects.bulk_create([
        PlantillaDocumento(id=1, nombre='Minuta estándar', tipo='minuta', campos=campos(
            ('asist', 'Asistentes'), ('temas', 'Temas tratados'), ('acu', 'Acuerdos'), ('prox', 'Próxima reunión'))),
        PlantillaDocumento(id=2, nombre='Retrospectiva', tipo='minuta', campos=campos(
            ('bien', 'Qué salió bien'), ('mej', 'Qué mejorar'), ('acc', 'Acciones'))),
        PlantillaDocumento(id=3, nombre='Avance semanal', tipo='reporte', campos=campos(
            ('res', 'Resumen'), ('log', 'Logros'), ('pend', 'Pendientes'))),
        PlantillaDocumento(id=4, nombre='Presupuesto', tipo='reporte', creado_por_id=1, equipo_id=1, campos=campos(
            ('res', 'Resumen'), ('gas', 'Gastos relevantes'), ('obs', 'Observaciones'))),
    ])
    Minuta.objects.bulk_create([
        Minuta(id=1, nombre='Reunión de arranque', descripcion='Alcance y reparto de módulos', contenido={
            'asist': 'Elías, Luis, Alexa, Mauricio',
            'temas': '<p>Alcance del proyecto y reparto de módulos.</p>',
            'acu': '<ul><li>Cada responsable entrega su diseño el <b>20 de octubre</b>.</li>'
                   '<li>Luis registra el presupuesto inicial.</li></ul>',
            'prox': '26 de octubre',
        }, fecha_registro=dt('2026-10-12 12:00'), fecha_actualizacion=dt('2026-10-12 12:00'), fecha_inicio=dt('2026-10-12 10:00'),
            creado_por_id=1, equipo_id=1, plantilla_documento_id=1),
        Minuta(id=2, nombre='Revisión de sprint 1', descripcion='Balance del primer sprint', contenido={
            'bien': '<p>El tablero de actividades quedó listo.</p>',
            'mej': '<p>Comunicar antes los bloqueos.</p>',
            'acc': '<p>Mauricio documenta la API.</p>',
        }, fecha_registro=dt('2026-10-19 13:00'), fecha_actualizacion=dt('2026-10-19 13:00'), fecha_inicio=dt('2026-10-19 11:00'),
            creado_por_id=3, equipo_id=1, plantilla_documento_id=2),
    ])
    Reporte.objects.bulk_create([
        Reporte(id=1, nombre='Avance semanal · semana 6', descripcion='Estado del proyecto al 16 de octubre', contenido={
            'res': '<p>Avance general del <b>62%</b>.</p>',
            'log': '<p>Modelo de datos y login terminados.</p>',
            'pend': '<p>Conexión con correo.</p>',
        }, fecha_registro=dt('2026-10-16 17:00'), fecha_actualizacion=dt('2026-10-16 17:00'), creado_por_id=4, plantilla_documento_id=3, equipo_id=1),
        Reporte(id=2, nombre='Gastos de septiembre', descripcion='Resumen de gastos del mes', contenido={
            'res': '<p>Se usó el 36% del presupuesto.</p>',
            'gas': '<p>Kit M5Stack y licencias.</p>',
            'obs': '<p>Sin desviaciones.</p>',
        }, fecha_registro=dt('2026-10-05 10:00'), fecha_actualizacion=dt('2026-10-05 10:00'), creado_por_id=2, plantilla_documento_id=4, equipo_id=1),
    ])
    Comentario.objects.bulk_create([
        Comentario(id=i, contenido=c, usuario_id=u, actividad_id=a, reporte_id=r, minuta_id=m, fecha_registro=dt(f))
        for i, (c, u, a, r, m, f) in enumerate([
            ('Queda aprobado el MR V4.', 1, 1, None, None, '2026-10-15 13:00'),
            ('Revisa el avance antes del viernes.', 1, 2, None, None, '2026-10-21 09:00'),
            ('Ya quedó el refresh token.', 4, 2, None, None, '2026-10-22 16:00'),
            ('¿Agregamos la vista de lista?', 3, 4, None, None, '2026-10-20 12:00'),
            ('Anoto los acuerdos en el calendario.', 2, None, None, 1, '2026-10-12 13:00'),
            ('Buen avance, sigan así.', 1, None, 1, None, '2026-10-17 09:00'),
        ], start=1)
    ])
    Vista.objects.bulk_create([
        Vista(id=i, usuario_id=u, minuta_id=m, actividad_id=a, reporte_id=r)
        for i, (u, m, a, r) in enumerate([
            (1, 1, None, None), (2, 1, None, None), (3, 2, None, None), (4, 2, None, None),
            (4, None, None, 1), (1, None, None, 1), (2, None, None, 2), (3, None, None, 2),
            (1, None, 2, None), (4, None, 2, None),
        ], start=1)
    ])

    # ===================== Presupuesto e incidentes =====================
    Gasto.objects.bulk_create([
        Gasto(id=i, concepto=c, categoria=cat, monto=Decimal(m), fecha_gasto=d(f), detalles=det,
              evidencia=f'{CDN}/image/upload/{ev}', proyecto_id=1, usuario_id=u)
        for i, (c, cat, m, f, det, ev, u) in enumerate([
            ('Hosting en Render', 'Hosting', '1200.00', '2026-10-12', None, 'ticket-render.jpg', 2),
            ('Dominio web', 'Servicios', '350.00', '2026-10-08', 'Registro por un año.', 'ticket-dominio.jpg', 2),
            ('Kit M5Stack S3', 'Equipo', '4500.00', '2026-10-05', 'Dos dispositivos.', 'ticket-m5stack.jpg', 1),
            ('Licencias de diseño', 'Software', '15550.00', '2026-10-02', None, 'factura-licencias.jpg', 2),
        ], start=1)
    ])
    Incidente.objects.bulk_create([
        Incidente(id=i, nombre=n, descripcion=desc, estado=e, prioridad=p, reportado_por_id=r, equipo_id=1,
                  actividad_id=a, fecha_registro=dt(f))
        for i, n, desc, e, p, r, a, f in [
            (1, 'Error al subir archivos grandes', 'Falla al adjuntar archivos de más de 10 MB.',
             'abierto', 'alta', 3, 4, '2026-10-20 11:00'),
            (2, 'No llega el correo de aviso', 'Las notificaciones no salen por SMTP.',
             'en_atencion', 'urgente', 1, 7, '2026-10-21 09:30'),
            (3, 'Texto cortado en minutas', 'La vista previa corta párrafos largos.',
             'resuelto', 'baja', 4, 6, '2026-10-18 15:00'),
        ]
    ])

    # ===================== Reuniones =====================
    Reunion.objects.bulk_create([
        Reunion(id=i, titulo=t, fecha=d(f), hora=time.fromisoformat(h), modalidad=m, notas=n, proyecto_id=1,
                creado_por_id=c)
        for i, t, f, h, m, n, c in [
            (1, 'Reunión de seguimiento', '2026-10-23', '10:00', 'presencial', None, 1),
            (2, 'Entrega parcial al cliente', '2026-10-30', '12:00', 'virtual', 'Demo del tablero y login.', 1),
            (3, 'Revisión de sprint', '2026-11-05', '09:00', 'presencial', None, 1),
            (4, 'Revisión de diseño de pantallas', '2026-10-28', '16:00', 'virtual', 'Revisar el prototipo.', 3),
            (5, 'Reunión de arranque', '2026-10-12', '10:00', 'presencial', 'Alcance y reparto de módulos.', 1),
            (6, 'Revisión de sprint 1', '2026-10-19', '11:00', 'presencial', None, 1),
        ]
    ])
    UsuarioReunion.objects.bulk_create([
        UsuarioReunion(reunion_id=r, usuario_id=u)
        for r, u in [(1, 1), (1, 2), (1, 3), (1, 4), (2, 1), (2, 3), (3, 1), (3, 2), (3, 3), (3, 4),
                     (4, 1), (4, 3), (4, 4), (5, 1), (5, 2), (5, 3), (5, 4), (6, 1), (6, 2), (6, 3), (6, 4)]
    ])

    # ===================== Agente =====================
    Agente.objects.bulk_create([
        Agente(id=1, nombre='M5Stack de Elías', identificador_dispositivo='M5S3-A4CF129B', estado_conexion='conectado',
               ultima_conexion=dt('2026-10-23 09:12'), usuario_id=1),
        Agente(id=2, nombre='M5Stack de Mauricio', identificador_dispositivo='M5S3-7E01D2C4',
               ultima_conexion=dt('2026-10-22 11:05'), usuario_id=4),
        Agente(id=3, nombre='M5Stack de Luis', identificador_dispositivo='M5S3-55B0E91A',
               ultima_conexion=dt('2026-10-21 13:20'), usuario_id=2),
    ])
    PeticionAgente.objects.bulk_create([
        PeticionAgente(id=1, tipo='asignar_actividad', comando='Asigna conectar correo con el agente a Mauricio',
                       riesgo='alto', accion='reasignar_actividad', usuario_id=1, agente_id=1, actividad_id=7,
                       fecha_registro=dt('2026-10-23 09:12')),
        PeticionAgente(id=2, tipo='agendar_reunion', comando='Agenda reunión de seguimiento el viernes a las diez',
                       riesgo='alto', accion='crear_reunion', usuario_id=4, agente_id=2, fecha_registro=dt('2026-10-22 17:40')),
        PeticionAgente(id=3, tipo='consultar', comando='¿Qué actividades tengo para esta semana?',
                       accion='listar_actividades', estado='respondida',
                       respuesta='Tienes dos: Tablero de actividades (29 oct) y Plantillas de minuta (30 oct).',
                       usuario_id=4, agente_id=2, fecha_registro=dt('2026-10-22 11:05')),
        PeticionAgente(id=4, tipo='asignar_actividad', comando='Asigna el reporte de gastos a Alexa',
                       riesgo='alto', accion='reasignar_actividad', usuario_id=2, agente_id=3, actividad_id=8,
                       fecha_registro=dt('2026-10-21 13:20')),
    ])
    procedimientos.resolver_peticion(4, 1, False, 'No tienes permiso para asignar actividades.')

    # ===================== Módulo analítico =====================
    Extraccion.objects.create(
        id=1, fuente='vw_dataset_actividades', fecha_extraccion=dt('2026-10-22 20:00'),
        tipos_datos={'prioridad': 'categórico', 'estado': 'categórico', 'funcion': 'categórico',
                     'duracionPlaneadaDias': 'entero', 'comentarios': 'entero', 'entregables': 'entero',
                     'incidentes': 'entero', 'cargaResponsable': 'entero', 'vencida': 'booleano'},
        estructura={'formato': 'csv', 'filas': 'una por actividad', 'objetivo': 'vencida'},
        periodo_inicio=d('2026-09-01'), periodo_fin=d('2026-10-22'), cantidad_registros=9, usuario_id=1)
    ConjuntoDatos.objects.bulk_create([
        ConjuntoDatos(nombre='actividades_entrenamiento', tipo='entrenamiento', cantidad_registros=7, extraccion_id=1,
                      url=f'{CDN}/raw/upload/actividades_entrenamiento.csv'),
        ConjuntoDatos(nombre='actividades_prueba', tipo='prueba', cantidad_registros=2, extraccion_id=1,
                      url=f'{CDN}/raw/upload/actividades_prueba.csv'),
    ])

    Notificacion.objects.filter(tipo='asignacion', usuario_id__in=[1, 2]).update(leida=True)

    reiniciar_secuencias()


def modelos_con_tabla():
    return [m for m in apps.get_models() if m._meta.managed and m._meta.db_table.isupper()]


def reiniciar_secuencias():
    sentencias = connection.ops.sequence_reset_sql(no_style(), modelos_con_tabla())
    with connection.cursor() as cursor:
        for sql in sentencias:
            cursor.execute(sql)


@transaction.atomic
def limpiar():
    tablas = ', '.join(connection.ops.quote_name(m._meta.db_table) for m in modelos_con_tabla())
    with connection.cursor() as cursor:
        cursor.execute(f'TRUNCATE {tablas} RESTART IDENTITY CASCADE')
