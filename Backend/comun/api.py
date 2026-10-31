from django.db import DatabaseError, connection, transaction
from django.http import Http404
from rest_framework import permissions, status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import exception_handler

from basedatos.excepciones import NoEncontradoError, PermisoDenegadoError, ReglaNegocioError, convertir
from proyectos.models import Proyecto


# ===================== Permisos =====================

class EsLider(permissions.BasePermission):
    """Permite el acceso solo al líder."""
    message = 'Solo el líder puede realizar esta acción.'

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.es_lider)


class LiderEscribe(permissions.BasePermission):
    """Todos pueden leer; solo el líder puede modificar."""
    message = EsLider.message

    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return False
        return request.method in permissions.SAFE_METHODS or request.user.es_lider


# ===================== Acceso a proyectos =====================

def proyectos_visibles(usuario):
    if usuario.es_lider:
        return Proyecto.objects.all()
    return Proyecto.objects.filter(equipos__integrantes__usuario=usuario).distinct()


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
