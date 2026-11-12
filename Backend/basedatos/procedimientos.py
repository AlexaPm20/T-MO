from django.db import connection, transaction
from psycopg.types.json import Jsonb

from .excepciones import traducir_errores


def _call(procedimiento, *args, **nombrados):
    params = ['%s'] * len(args) + [f'{nombre} => %s' for nombre in nombrados]
    sql = f'CALL {procedimiento}({", ".join(params)})'
    with traducir_errores(), transaction.atomic(), connection.cursor() as cursor:
        cursor.execute(sql, [*args, *nombrados.values()])


def _id(objeto):
    return getattr(objeto, 'pk', objeto)


def aprobar_reunion(reunion, lider, aprobar=True):
    _call('sp_aprobar_reunion', _id(reunion), _id(lider), aprobar)


def resolver_peticion(peticion, lider, aprobar, respuesta=None):
    _call('sp_resolver_peticion', _id(peticion), _id(lider), aprobar, respuesta)


def cambiar_estado_actividad(actividad, usuario, estado):
    _call('sp_cambiar_estado_actividad', _id(actividad), _id(usuario), estado)


def entregar_actividad(actividad, usuario, entregables):
    """Guarda los entregables ({nombre, tipo, url}) y marca la actividad como terminada, todo o nada."""
    _call('sp_entregar_actividad', _id(actividad), _id(usuario), Jsonb(list(entregables)))


def quitar_entregable(entregable, usuario):
    _call('sp_quitar_entregable', _id(entregable), _id(usuario))


def reasignar_actividad(actividad, responsable, lider):
    _call('sp_reasignar_actividad', _id(actividad), _id(responsable), _id(lider))


def cambiar_estado_incidente(incidente, lider, estado):
    _call('sp_cambiar_estado_incidente', _id(incidente), _id(lider), estado)


def eliminar_comentario(comentario, usuario):
    _call('sp_eliminar_comentario', _id(comentario), _id(usuario))


def cambiar_estado_usuario(usuario, lider, activo):
    _call('sp_cambiar_estado_usuario', _id(usuario), _id(lider), activo)


def responder_invitacion(invitacion, usuario, aceptar):
    _call('sp_responder_invitacion', _id(invitacion), _id(usuario), aceptar)


def registrar_vista(usuario, actividad=None, reporte=None, minuta=None):
    _call('sp_registrar_vista', _id(usuario), p_actividad=_id(actividad), p_reporte=_id(reporte),
          p_minuta=_id(minuta))


def marcar_notificaciones_leidas(usuario):
    _call('sp_marcar_notificaciones_leidas', _id(usuario))


def generar_alertas_vencimiento():
    _call('sp_generar_alertas_vencimiento')
