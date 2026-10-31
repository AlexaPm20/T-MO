from drf_spectacular.utils import extend_schema
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from basedatos import procedimientos
from comun.api import FiltroProyectoMixin, proyectos_visibles

from .models import Incidente
from .serializers import EstadoIncidenteSerializer, IncidenteSerializer


class IncidenteViewSet(FiltroProyectoMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin,
                       mixins.CreateModelMixin, viewsets.GenericViewSet):
    """API de incidentes y cambio de estado."""
    serializer_class = IncidenteSerializer
    campo_proyecto = 'equipo__proyecto'
    queryset = Incidente.objects.order_by('-fecha_registro')

    def get_queryset(self):
        qs = super().get_queryset()
        estado = self.request.query_params.get('estado')
        return qs.filter(estado=estado) if estado else qs

    def perform_create(self, serializer):
        if serializer.validated_data['equipo'].proyecto not in proyectos_visibles(self.request.user):
            raise ValidationError({'equipo': 'No tienes acceso a ese equipo.'})
        serializer.save(reportado_por=self.request.user)

    @extend_schema(request=EstadoIncidenteSerializer, responses=IncidenteSerializer)
    @action(detail=True, methods=['post'])
    def estado(self, request, pk=None):
        datos = EstadoIncidenteSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        procedimientos.cambiar_estado_incidente(self.get_object(), request.user, datos.validated_data['estado'])
        return Response(self.get_serializer(self.get_object()).data)
