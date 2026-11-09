from django.db.models import Count
from drf_spectacular.utils import extend_schema
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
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
                .annotate(num_comentarios=Count('comentarios', distinct=True), num_vistas=Count('vistas', distinct=True))
                .order_by('fecha_limite', 'id'))

    def get_permissions(self):
        if self.action in ('estado', 'entregables'):
            return [IsAuthenticated()]
        return super().get_permissions()

    def retrieve(self, request, *args, **kwargs):
        # Abrir el detalle cuenta como vista, igual que en reportes y minutas
        procedimientos.registrar_vista(request.user, actividad=self.get_object())
        return super().retrieve(request, *args, **kwargs)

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
        datos = EntregableSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        datos.save(actividad=self.get_object(), usuario=request.user)
        return Response(datos.data, status=201)
