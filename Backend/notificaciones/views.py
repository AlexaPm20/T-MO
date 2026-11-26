from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import mixins, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.generics import get_object_or_404
from rest_framework.response import Response

from basedatos import procedimientos

from .models import Notificacion
from .serializers import NotificacionSerializer


# Las filas de correo solo registran el envío del mismo aviso; en la app se muestra una vez
def visibles(usuario):
    return Notificacion.objects.filter(usuario=usuario).select_related('proyecto').exclude(canal=Notificacion.Canal.CORREO)


@extend_schema(parameters=[OpenApiParameter('no_leidas', int), OpenApiParameter('orden', str, enum=['recientes', 'antiguas']),
                           OpenApiParameter('limite', int)])
class NotificacionViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    """API de notificaciones del usuario."""
    serializer_class = NotificacionSerializer

    def get_queryset(self):
        parametros = self.request.query_params
        qs = visibles(self.request.user)
        if parametros.get('no_leidas') == '1':
            qs = qs.filter(leida=False)
        orden = 'fecha_registro' if parametros.get('orden') == 'antiguas' else '-fecha_registro'
        qs = qs.order_by(orden, 'id' if orden == 'fecha_registro' else '-id')
        limite = parametros.get('limite', '')
        return qs[:int(limite)] if limite.isdigit() and int(limite) > 0 else qs

    @extend_schema(request=None, responses=NotificacionSerializer)
    @action(detail=True, methods=['post'])
    def leer(self, request, pk=None):
        notificacion = get_object_or_404(Notificacion, pk=pk, usuario=request.user)
        if not notificacion.leida:
            notificacion.leida = True
            notificacion.save(update_fields=['leida'])
        return Response(NotificacionSerializer(notificacion).data)

    @extend_schema(responses=inline_serializer('NoLeidas', {'no_leidas': serializers.IntegerField()}))
    @action(detail=False)
    def resumen(self, request):
        return Response({'no_leidas': visibles(request.user).filter(leida=False).count()})

    @extend_schema(request=None, responses={204: None})
    @action(detail=False, methods=['post'], url_path='leer-todas')
    def leer_todas(self, request):
        procedimientos.marcar_notificaciones_leidas(request.user)
        return Response(status=204)
