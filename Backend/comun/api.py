from django.db import DatabaseError, connection, transaction
from django.http import Http404
from rest_framework import permissions, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import exception_handler

from basedatos.excepciones import NoEncontradoError, PermisoDenegadoError, ReglaNegocioError, convertir
from proyectos.models import Proyecto


# ===================== Permisos =====================
# El rol es por proyecto: una cuenta puede liderar unos proyectos y ser miembro de otros.
# Cada vista indica en campo_proyecto cómo llegar del registro a su proyecto ('' si el registro es el proyecto;
# None si no pertenece a un proyecto, y entonces basta con liderar alguno).

MENSAJE_LIDER = 'Solo un líder del proyecto puede realizar esta acción.'


def proyecto_de(objeto, campo):
    """Proyecto de un registro siguiendo campo_proyecto (p. ej. 'equipo__proyecto')."""
    for parte in filter(None, campo.split('__')):
        objeto = getattr(objeto, parte, None)
        if objeto is None:
            return None
    return objeto


def exigir_lider(usuario, proyecto):
    if proyecto is None and not usuario.es_lider or proyecto is not None and not usuario.es_lider_de(proyecto):
        raise PermissionDenied(MENSAJE_LIDER)


def _lider_del_registro(usuario, view, obj):
    campo = getattr(view, 'campo_proyecto', None)
    proyecto = None if campo is None else proyecto_de(obj, campo)
    return usuario.es_lider_de(proyecto) if proyecto is not None else usuario.es_lider


class EsLider(permissions.BasePermission):
    """Permite el acceso a quien lidera al menos un proyecto."""
    message = 'Solo un líder puede realizar esta acción.'

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.es_lider)


class EsLiderDelProyecto(permissions.BasePermission):
    """Solo un líder del proyecto (el de ?proyecto= en las listas o el del registro) puede entrar."""
    message = MENSAJE_LIDER

    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return False
        valor = request.query_params.get('proyecto')
        return not valor or not valor.isdigit() or request.user.es_lider_de(int(valor))

    def has_object_permission(self, request, view, obj):
        return _lider_del_registro(request.user, view, obj)


class LiderEscribe(permissions.BasePermission):
    """Los miembros leen; solo un líder del proyecto del registro lo modifica (las altas se validan en la vista)."""
    message = MENSAJE_LIDER

    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return False
        if request.method in permissions.SAFE_METHODS or getattr(view, 'campo_proyecto', None) is not None:
            return True
        return request.user.es_lider

    def has_object_permission(self, request, view, obj):
        return request.method in permissions.SAFE_METHODS or _lider_del_registro(request.user, view, obj)


# ===================== Acceso a proyectos =====================

def proyectos_visibles(usuario):
    return Proyecto.objects.filter(miembros__usuario=usuario)


def proyectos_liderados(usuario):
    return Proyecto.objects.filter(miembros__usuario=usuario, miembros__rol='lider')


def proyecto_param(request, obligatorio=True):
    valor = request.query_params.get('proyecto')
    if not valor:
        if obligatorio:
            raise ValidationError({'proyecto': 'Indica el proyecto (?proyecto=<id>).'})
        return None
    try:
        return proyectos_visibles(request.user).get(pk=int(valor))
    except (ValueError, Proyecto.DoesNotExist):
        raise Http404('No tienes acceso a ese proyecto.')


class FiltroProyectoMixin:
    """Limita los registros a los proyectos visibles y filtra por ?proyecto=."""

    campo_proyecto = 'proyecto'

    def filtrar_por_acceso(self, qs):
        return qs.filter(**{f'{self.campo_proyecto}__in': proyectos_visibles(self.request.user)})

    def get_queryset(self):
        qs = self.filtrar_por_acceso(super().get_queryset())
        if self.action == 'list':
            qs = qs.filter(**{self.campo_proyecto: proyecto_param(self.request)})
        return qs


class BorradoRestringidoMixin:
    """Borra validando de inmediato las restricciones de la BD."""

    def perform_destroy(self, instance):
        with transaction.atomic():
            with connection.cursor() as cursor:
                cursor.execute('SET CONSTRAINTS ALL IMMEDIATE')
            instance.delete()


# ===================== Errores =====================

MENSAJES_RESTRICCION = {
    'ck_agente_volumen': 'El volumen debe estar entre 0 y 100.',
    'ck_agente_carita': 'Esa carita no existe.',
    'ck_agente_colores': 'Los colores deben tener el formato #RRGGBB.',
    'ck_agente_zona': 'La zona horaria debe estar entre UTC-12 y UTC+14.',
    'ck_actividad_fechas': 'La fecha límite no puede ser anterior a la de inicio.',
    'ck_proyecto_fechas': 'La fecha de fin no puede ser anterior a la de inicio.',
    'ck_proyecto_dias_alerta': 'Los días de aviso deben estar entre 1 y 365.',
    'ck_proyecto_presupuesto': 'El presupuesto no puede ser negativo.',
    'ck_gasto_monto': 'El monto debe ser mayor a cero.',
    'ck_gasto_evidencia': 'La evidencia debe ser una URL válida.',
    'ck_funcion_color': 'El color debe tener el formato #RRGGBB.',
    'ck_comentario_contenido': 'El comentario no puede estar vacío.',
    'ck_comentario_destino': 'El comentario debe pertenecer a un solo documento.',
    'ck_usuario_correo': 'Escribe un correo válido.',
    'uq_dia_libre': 'Este proyecto ya tiene día libre hoy.',
    'ck_entregable_url': 'La URL debe empezar con http:// o https://.',
    'ck_plantilla_documento_campos': 'La plantilla necesita al menos un campo.',
    'uq_funcion_nombre': 'Esa función ya existe.',
    'uq_equipo_nombre': 'Ya hay un equipo con ese nombre en el proyecto.',
    'uq_vista': 'La vista ya estaba registrada.',
    'USUARIO_correo_key': 'Ya existe un usuario con ese correo.',
    'AGENTE_identificadorDispositivo_key': 'Ese dispositivo ya está vinculado a otro usuario.',
    'AGENTE_usuarioId_key': 'Ya tienes un dispositivo vinculado.',
    'USUARIO_EQUIPO_pkey': 'El usuario ya pertenece a ese equipo.',
    'USUARIO_REUNION_pkey': 'El usuario ya participa en la reunión.',
    'PROYECTO_MIEMBRO_pkey': 'Esa persona ya es parte del proyecto.',
    'uq_invitacion_pendiente': 'Ya hay una invitación pendiente para ese correo.',
    'ck_invitacion_correo': 'Escribe un correo válido.',
    'uq_plantilla_predeterminada': 'Ya hay una plantilla por defecto de ese tipo.',
}

POR_SQLSTATE = {
    '23505': (status.HTTP_400_BAD_REQUEST, 'Ya existe un registro con esos datos.'),
    '23503': (status.HTTP_409_CONFLICT, 'No se puede eliminar: hay registros que dependen de este.'),
    '23502': (status.HTTP_400_BAD_REQUEST, 'Falta un dato obligatorio.'),
}


def manejar_errores(exc, context):
    if isinstance(exc, DatabaseError):
        negocio = convertir(exc)
        if negocio is not None:
            exc = negocio
        else:
            diag = getattr(exc.__cause__, 'diag', None)
            sqlstate = getattr(exc.__cause__, 'sqlstate', None)
            restriccion = getattr(diag, 'constraint_name', None)
            if sqlstate not in POR_SQLSTATE:
                return None
            codigo, mensaje = POR_SQLSTATE[sqlstate]
            return Response({'detail': MENSAJES_RESTRICCION.get(restriccion, mensaje)}, status=codigo)

    if isinstance(exc, (ReglaNegocioError, PermisoDenegadoError, NoEncontradoError)):
        codigo = {ReglaNegocioError: 400, PermisoDenegadoError: 403, NoEncontradoError: 404}[type(exc)]
        return Response({'detail': MENSAJES_RESTRICCION.get(exc.restriccion, exc.mensaje)}, status=codigo)

    return exception_handler(exc, context)
