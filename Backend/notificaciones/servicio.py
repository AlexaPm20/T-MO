"""Avisos que se crean desde la API (no desde triggers de SQL)."""
from .models import Notificacion


def _extracto(texto, limite=180):
    limpio = ' '.join((texto or '').split())
    return limpio if len(limpio) <= limite else f'{limpio[:limite - 1]}…'


def notificar_comentario(comentario):
    """Avisa a quien hizo la actividad, reporte o minuta; en actividades también al responsable.

    El comentario ya está guardado y su autor nunca recibe el aviso de su propio comentario.
    """
    autor = comentario.usuario
    if comentario.actividad_id:
        actividad = comentario.actividad
        personas = {actividad.creado_por_id: actividad.creado_por,
                    actividad.responsable_id: actividad.responsable}
        titulo, enlace, proyecto_id = actividad.titulo, f'/actividades?actividad={actividad.pk}', actividad.proyecto_id
        nombre_elemento = 'la actividad'
    elif comentario.reporte_id:
        reporte = comentario.reporte
        personas = {reporte.creado_por_id: reporte.creado_por}
        titulo, enlace, proyecto_id = reporte.nombre, '/reportes', reporte.equipo.proyecto_id
        nombre_elemento = 'el reporte'
    else:
        minuta = comentario.minuta
        personas = {minuta.creado_por_id: minuta.creado_por}
        titulo, enlace, proyecto_id = minuta.nombre, '/minutas', minuta.equipo.proyecto_id
        nombre_elemento = 'la minuta'

    mensaje = (f'{autor.nombre_completo} comentó {nombre_elemento} «{titulo}»: '
               f'{_extracto(comentario.contenido)}')
    Notificacion.objects.bulk_create([
        Notificacion(usuario=persona, tipo=Notificacion.Tipo.COMENTARIO, mensaje=mensaje,
                     canal=Notificacion.Canal.APP, enlace=enlace, proyecto_id=proyecto_id)
        for persona in personas.values()
        if persona.pk != autor.pk and persona.estado == persona.Estado.ACTIVO
    ])
