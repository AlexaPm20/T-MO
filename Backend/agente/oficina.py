"""Datos de la oficina virtual: quién integra cada proyecto y qué está pasando en él.

Es una lectura sin IA. Cada persona ve la oficina de los proyectos a los que pertenece y la consulta cada 10 segundos
mientras está abierta; como la respuesta no lleva la hora, casi siempre es igual a la anterior y se contesta con 304.
"""
from datetime import datetime, timedelta

from django.db.models import Count, Q
from django.utils import timezone

from actividades.models import Actividad
from incidentes.models import Incidente
from proyectos.models import Proyecto, ProyectoMiembro
from reuniones.models import Reunion

from .models import Agente, DiaLibre, PeticionAgente
from .servicio import SIN_SENAL

EN_LINEA = timedelta(minutes=5)
DURACION_REUNION = timedelta(hours=1)
VENTANA_PETICIONES = timedelta(minutes=10)


def proyectos(usuario):
    """Proyectos de los que la persona es líder o miembro, los activos primero."""
    suyos = ProyectoMiembro.objects.filter(usuario=usuario).values('proyecto')
    consulta = (Proyecto.objects.filter(pk__in=suyos).annotate(integrantes=Count('miembros'))
                .order_by('archivado', 'nombre')
                .values('id', 'nombre', 'estado', 'archivado', 'integrantes'))
    return list(consulta)


def oficina(proyecto):
    ahora = timezone.now()
    hoy = timezone.localdate()
    miembros = list(ProyectoMiembro.objects.filter(proyecto=proyecto, usuario__estado='activo')
                    .select_related('usuario').order_by('usuario__nombre_pila', 'usuario__pri_ape'))
    ids = [m.usuario_id for m in miembros]

    actividades = {
        fila['responsable']: fila for fila in
        Actividad.objects.filter(proyecto=proyecto, responsable__in=ids).exclude(estado=Actividad.Estado.TERMINADA)
        .values('responsable')
        .annotate(abiertas=Count('id'), en_curso=Count('id', filter=Q(estado=Actividad.Estado.EN_PROCESO)),
                  vencidas=Count('id', filter=Q(fecha_limite__lt=hoy)))
    }
    incidentes = {
        fila['reportado_por']: fila['abiertos'] for fila in
        Incidente.objects.filter(equipo__proyecto=proyecto, reportado_por__in=ids)
        .exclude(estado=Incidente.Estado.RESUELTO)
        .values('reportado_por').annotate(abiertos=Count('id'))
    }

    # Con el Stick encendido (dio señal hace poco), su agente trabaja en el escritorio aunque no use la web
    con_stick = set(Agente.objects.filter(usuario__in=ids, ultima_conexion__gte=ahora - SIN_SENAL)
                    .values_list('usuario_id', flat=True))

    integrantes = []
    for m in miembros:
        u = m.usuario
        conteo = actividades.get(u.pk, {})
        integrantes.append({
            'id': u.pk, 'nombre': u.nombre_pila, 'nombre_completo': u.nombre_completo, 'foto': u.foto, 'rol': m.rol,
            'apariencia': u.apariencia,
            'en_linea': bool(u.ultima_actividad and ahora - u.ultima_actividad <= EN_LINEA),
            'stick_encendido': u.pk in con_stick,
            'actividades_abiertas': conteo.get('abiertas', 0), 'actividades_en_curso': conteo.get('en_curso', 0),
            'actividades_vencidas': conteo.get('vencidas', 0),
            'incidentes_abiertos': incidentes.get(u.pk, 0),
        })

    return {
        'proyecto': {'id': proyecto.pk, 'nombre': proyecto.nombre},
        'integrantes': integrantes,
        'reuniones': _reuniones(proyecto, hoy, ids),
        'peticiones': _peticiones(proyecto, ahora, ids),
        'dia_libre': DiaLibre.objects.filter(proyecto=proyecto, fecha=hoy).exists(),
    }


def _reuniones(proyecto, hoy, ids):
    """Reuniones de hoy que no fueron rechazadas; duran una hora para la oficina, salvo que el líder las termine antes."""
    zona = timezone.get_current_timezone()
    reuniones = (Reunion.objects.filter(proyecto=proyecto, fecha=hoy).exclude(estado=Reunion.Estado.RECHAZADA)
                 .prefetch_related('participantes').order_by('hora'))
    resultado = []
    for r in reuniones:
        inicio = timezone.make_aware(datetime.combine(r.fecha, r.hora), zona)
        resultado.append({
            'id': r.pk, 'titulo': r.titulo, 'modalidad': r.modalidad, 'estado': r.estado,
            'inicio': inicio, 'fin': r.terminada_en or inicio + DURACION_REUNION, 'terminada': r.terminada_en is not None,
            'participantes': [p.usuario_id for p in r.participantes.all() if p.usuario_id in ids],
        })
    return resultado


def _peticiones(proyecto, ahora, ids):
    """Peticiones recientes de los integrantes; se descartan las que tocan otro proyecto.

    Las pendientes de aprobación de hoy se incluyen aunque sean más viejas, para mostrar que esperan al líder.
    """
    recientes = Q(fecha_registro__gte=ahora - VENTANA_PETICIONES)
    pendientes = Q(estado=PeticionAgente.Estado.PENDIENTE, fecha_registro__date=timezone.localdate())
    consulta = (PeticionAgente.objects.filter(usuario__in=ids).filter(recientes | pendientes)
                .filter(Q(actividad__isnull=True) | Q(actividad__proyecto=proyecto))
                .filter(Q(reunion__isnull=True) | Q(reunion__proyecto=proyecto))
                .order_by('-fecha_registro')[:50])
    return [{'id': p.pk, 'usuario': p.usuario_id, 'tipo': p.tipo, 'estado': p.estado, 'fecha': p.fecha_registro}
            for p in consulta]
