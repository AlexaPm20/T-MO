from datetime import date, datetime, time
from decimal import Decimal
from zoneinfo import ZoneInfo

from django.apps import apps
from django.contrib.auth.hashers import make_password
from django.core.management.color import no_style
from django.db import connection, transaction

from actividades.models import Actividad, Entregable
from agente.models import Agente, PeticionAgente, PreguntaAgente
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

    Usuario.objects.filter(pk=1).update(admin_agente=True)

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
              evidencia=f'{CDN}/image/upload/{ev}', proyecto_id=1, usuario_id=u, estado='aprobado')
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

    # ===================== Preguntas al agente (conocimiento) =====================
    mensajes = [
        ('¿Qué actividades tengo hoy?', 'herramienta', 'web', 'Tienes tres actividades para hoy.'),
        ('¿Qué tengo pendiente?', 'herramienta', 'voz', 'Tienes dos actividades pendientes.'),
        ('¿Cuáles son mis proyectos?', 'herramienta', 'web', 'Tus proyectos son App de inventario y Manual de usuario.'),
        ('¿Qué reuniones tengo esta semana?', 'atajo', 'voz', 'Tienes una reunión el jueves.'),
        ('¿Cuánto presupuesto queda?', 'herramienta', 'web', 'Quedan 24,500 pesos disponibles.'),
        ('¿Qué actividades tiene Alexa?', 'herramienta', 'consola', 'Alexa tiene dos actividades abiertas.'),
        ('¿Hay algo retrasado?', 'atajo', 'voz', 'No hay actividades retrasadas.'),
        ('Léeme mis avisos', 'herramienta', 'voz', 'Tienes un aviso nuevo.'),
        ('¿Cómo va el proyecto?', 'herramienta', 'web', 'El proyecto va en 62 por ciento.'),
        ('¿Qué vence esta semana?', 'atajo', 'web', 'Vencen dos actividades esta semana.'),
        ('¿Qué minutas me faltan?', 'herramienta', 'voz', 'Falta la minuta de la reunión del lunes.'),
        ('¿Qué reportes hay este mes?', 'herramienta', 'web', 'Hay dos reportes este mes.'),
        ('Muestra los incidentes abiertos', 'herramienta', 'consola', 'Hay un incidente abierto.'),
        ('¿Cuántas actividades hay por estado?', 'herramienta', 'web', 'Hay 5 pendientes y 3 en proceso.'),
        ('¿Qué integrantes tiene el equipo?', 'herramienta', 'voz', 'El equipo tiene cuatro integrantes.'),
        ('Agenda una reunión de planeación el viernes a las 10', 'accion', 'voz', 'Preparé la reunión; falta confirmar.'),
        ('Crea una actividad para revisar el login', 'accion', 'web', 'Preparé la actividad; falta confirmar.'),
        ('Asigna el tablero a Mauricio', 'accion', 'consola', 'Preparé la asignación; falta confirmar.'),
        ('Marca la actividad de pruebas como terminada', 'accion', 'voz', 'Preparé el cambio; falta confirmar.'),
        ('Registra un incidente en la actividad de pagos', 'accion', 'web', 'Preparé el incidente; falta confirmar.'),
        ('Avísale a Luis que la entrega es hoy', 'accion', 'voz', 'Preparé el aviso; falta confirmar.'),
        ('¿Cómo creo un proyecto?', 'banco', 'web', 'Puedes crear un proyecto desde Proyectos.'),
        ('¿Qué es un incidente?', 'banco', 'voz', 'Un incidente es un problema registrado en una actividad.'),
        ('¿Qué es una propuesta?', 'banco', 'consola', 'Una propuesta espera la aprobación de un líder.'),
        ('¿Cómo apruebo una propuesta?', 'banco', 'web', 'El líder la aprueba desde Por aprobar.'),
        ('¿Qué prioridades hay?', 'banco', 'voz', 'Las prioridades son baja, media, alta y urgente.'),
        ('Explícame por qué el proyecto va atrasado y qué recomiendas', 'ia', 'web', 'El retraso viene de las dependencias entre actividades.'),
        ('Hazme un resumen de cómo va el equipo esta semana', 'ia', 'voz', 'El equipo avanzó en las tareas de backend.'),
        ('Necesito un plan para recuperar la entrega del cliente', 'ia', 'consola', 'Te propongo priorizar las actividades críticas.'),
        ('¿Qué debería revisar antes de la reunión con el cliente?', 'ia', 'web', 'Revisa los entregables y los incidentes abiertos.'),
        ('Dame ideas para mejorar la organización del equipo', 'ia', 'voz', 'Puedes dividir el trabajo por entregables.'),
        ('Redacta un mensaje para explicar el retraso al cliente', 'ia', 'web', 'Preparé un mensaje breve para el cliente.'),
        ('Analiza las actividades con más riesgo esta semana', 'ia', 'consola', 'Las actividades con más riesgo son las de pruebas.'),
        ('Recomiéndame qué hacer con el presupuesto restante', 'ia', 'voz', 'Reserva el presupuesto para las pruebas finales.'),
        ('¿Qué pasó con el proyecto la semana pasada?', 'ia', 'web', 'La semana pasada se cerraron tres actividades.'),
        ('Ayúdame a preparar la junta de seguimiento', 'ia', 'voz', 'Prepara los avances, riesgos y pendientes.'),
        ('Quiero entender el estado general del equipo', 'ia', 'consola', 'El equipo está en una etapa estable.'),
        ('Hazme una lista de riesgos del proyecto', 'ia', 'web', 'Los principales riesgos son tiempos y dependencias.'),
        ('No entiendo lo que me pediste', 'fuera', 'voz', 'No entendí la petición.'),
        ('Haz algo con el proyecto', 'fuera', 'web', 'No entendí qué acción querías hacer.'),
        ('Necesito eso que hablamos ayer', 'fuera', 'consola', 'No encontré a qué te referías.'),
        ('¿Puedes resolverlo tú solo?', 'fuera', 'voz', 'No puedo hacer esa acción sin más datos.'),
        ('Quiero que lo hagas ahora', 'sin_ia', 'web', 'La IA no está disponible en este momento.'),
        ('Dame una recomendación personalizada', 'sin_ia', 'voz', 'La IA no está disponible en este momento.'),
        ('Mensaje con el agente apagado', 'inactivo', 'web', 'El agente estaba inactivo.'),
        ('Otra pregunta con el agente apagado', 'inactivo', 'consola', 'El agente estaba inactivo.'),
    ]
    preguntas = []
    for i, (mensaje, via, canal, respuesta) in enumerate(mensajes):
        mes = 10 if i < 31 else 11
        dia = (i % 31) + 1
        hora = 8 + (i % 10)
        preguntas.append(PreguntaAgente(
            mensaje=mensaje, respuesta=respuesta, via=via, canal=canal,
            usuario_id=1 + (i % 4), fecha_registro=dt(f'2026-{mes:02d}-{dia:02d} {hora:02d}:00'),
            pendiente_tool='preparar_reunion' if 'reunión' in mensaje.lower() and via == 'accion' else None,
            aclara_id=None,
        ))
    PreguntaAgente.objects.bulk_create(preguntas)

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
