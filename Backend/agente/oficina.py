"""Datos de la oficina virtual: quién integra cada proyecto y qué está pasando en él.

Es una lectura sin IA. La oficina la ve solo la cuenta de Alexa y la consulta cada 10 segundos mientras está abierta;
como la respuesta no lleva la hora, casi siempre es igual a la anterior y se contesta con 304 (ver views.py).
"""
from datetime import datetime, timedelta

from django.db.models import Count, Q
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from actividades.models import Actividad
from incidentes.models import Incidente
from proyectos.models import Proyecto, ProyectoMiembro
from reuniones.models import Reunion

from .models import PeticionAgente

CORREOS_PERMITIDOS = {'alexa@ut-tijuana.edu.mx', 'alexa@ut-tijuan.edu.mx'}
EN_LINEA = timedelta(minutes=5)
DURACION_REUNION = timedelta(hours=1)
VENTANA_PETICIONES = timedelta(minutes=10)


def exigir_acceso(usuario):
    # Se acepta la forma real de la cuenta demo y la variante sin la «a» final de Tijuana.
    if (usuario.correo or '').lower() not in CORREOS_PERMITIDOS:
        raise PermissionDenied('La oficina virtual está disponible solo para Alexa.')


def proyectos():
    """Todos los proyectos del sistema, los activos primero."""
    consulta = (Proyecto.objects.annotate(integrantes=Count('miembros'))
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
        .annotate(en_curso=Count('id', filter=Q(estado=Actividad.Estado.EN_PROCESO)),
                  vencidas=Count('id', filter=Q(fecha_limite__lt=hoy)))
    }
    incidentes = {
        fila['reportado_por']: fila['abiertos'] for fila in
        Incidente.objects.filter(equipo__proyecto=proyecto, reportado_por__in=ids)
        .exclude(estado=Incidente.Estado.RESUELTO)
        .values('reportado_por').annotate(abiertos=Count('id'))
    }

    integrantes = []
    for m in miembros:
        u = m.usuario
        conteo = actividades.get(u.pk, {})
        integrantes.append({
            'id': u.pk, 'nombre': u.nombre_pila, 'nombre_completo': u.nombre_completo, 'foto': u.foto, 'rol': m.rol,
            'en_linea': bool(u.ultima_actividad and ahora - u.ultima_actividad <= EN_LINEA),
            'actividades_en_curso': conteo.get('en_curso', 0), 'actividades_vencidas': conteo.get('vencidas', 0),
            'incidentes_abiertos': incidentes.get(u.pk, 0),
        })

    return {
        'proyecto': {'id': proyecto.pk, 'nombre': proyecto.nombre},
        'integrantes': integrantes,
        'reuniones': _reuniones(proyecto, hoy, ids),
        'peticiones': _peticiones(proyecto, ahora, ids),
    }


def _reuniones(proyecto, hoy, ids):
    """Reuniones de hoy que no fueron rechazadas; cada una dura una hora para la oficina."""
    zona = timezone.get_current_timezone()
    reuniones = (Reunion.objects.filter(proyecto=proyecto, fecha=hoy).exclude(estado=Reunion.Estado.RECHAZADA)
                 .prefetch_related('participantes').order_by('hora'))
    resultado = []
    for r in reuniones:
        inicio = timezone.make_aware(datetime.combine(r.fecha, r.hora), zona)
        resultado.append({
            'id': r.pk, 'titulo': r.titulo, 'modalidad': r.modalidad, 'estado': r.estado,
            'inicio': inicio, 'fin': inicio + DURACION_REUNION,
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
