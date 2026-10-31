from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import mixins, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from basedatos import procedimientos

from .models import Notificacion
from .serializers import NotificacionSerializer


class NotificacionViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    """API de notificaciones del usuario."""
    serializer_class = NotificacionSerializer

    def get_queryset(self):
        qs = Notificacion.objects.filter(usuario=self.request.user)
        return qs.filter(leida=False) if self.request.query_params.get('no_leidas') == '1' else qs

    @extend_schema(responses=inline_serializer('NoLeidas', {'no_leidas': serializers.IntegerField()}))
    @action(detail=False)
    def resumen(self, request):
        return Response({'no_leidas': Notificacion.objects.filter(usuario=request.user, leida=False).count()})

    @extend_schema(request=None, responses={204: None})
    @action(detail=False, methods=['post'], url_path='leer-todas')
    def leer_todas(self, request):
        procedimientos.marcar_notificaciones_leidas(request.user)
        return Response(status=204)
