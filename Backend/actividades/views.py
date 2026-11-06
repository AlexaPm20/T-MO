from django.db.models import Count
from drf_spectacular.utils import extend_schema
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from basedatos import procedimientos
from comun.api import BorradoRestringidoMixin, FiltroProyectoMixin, LiderEscribe, exigir_lider

from .models import Actividad
from .serializers import ActividadSerializer, EntregableSerializer, EstadoSerializer


class ActividadViewSet(BorradoRestringidoMixin, FiltroProyectoMixin, viewsets.ModelViewSet):
    """API de actividades del proyecto, sus entregables y cambios de estado."""
    serializer_class = ActividadSerializer
    permission_classes = [LiderEscribe]
    queryset = (Actividad.objects.prefetch_related('entregables')
                .annotate(num_comentarios=Count('comentarios')).order_by('fecha_limite', 'id'))

    def get_permissions(self):
        if self.action in ('estado', 'entregables'):
            return [IsAuthenticated()]
        return super().get_permissions()

    def perform_create(self, serializer):
        exigir_lider(self.request.user, serializer.validated_data['proyecto'])
        serializer.save(creado_por=self.request.user)

    @extend_schema(request=EstadoSerializer, responses=ActividadSerializer)
    @action(detail=True, methods=['post'])
    def estado(self, request, pk=None):
        datos = EstadoSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        procedimientos.cambiar_estado_actividad(self.get_object(), request.user, datos.validated_data['estado'])
        return Response(self.get_serializer(self.get_object()).data)

    @extend_schema(request=EntregableSerializer, responses=EntregableSerializer)
    @action(detail=True, methods=['post'])
    def entregables(self, request, pk=None):
        actividad = self.get_object()
        if not (request.user.es_lider or actividad.responsable_id == request.user.pk):
            raise PermissionDenied('Solo el responsable de la actividad o un líder pueden adjuntar entregables.')
        datos = EntregableSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        datos.save(actividad=actividad, usuario=request.user)
        return Response(datos.data, status=201)
