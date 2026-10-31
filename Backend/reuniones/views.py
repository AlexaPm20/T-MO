from drf_spectacular.utils import extend_schema
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from basedatos import procedimientos
from comun.api import FiltroProyectoMixin, proyectos_visibles

from .models import Reunion
from .serializers import DecisionSerializer, ReunionSerializer


class ReunionViewSet(FiltroProyectoMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin,
                     mixins.CreateModelMixin, viewsets.GenericViewSet):
    """API de reuniones y su aprobación."""
    serializer_class = ReunionSerializer
    queryset = Reunion.objects.prefetch_related('participantes').order_by('fecha', 'hora')

    def get_queryset(self):
        qs = super().get_queryset()
        estado = self.request.query_params.get('estado')
        return qs.filter(estado=estado) if estado else qs

    def perform_create(self, serializer):
        if serializer.validated_data['proyecto'] not in proyectos_visibles(self.request.user):
            raise ValidationError({'proyecto': 'No tienes acceso a ese proyecto.'})
        serializer.save(creado_por=self.request.user)

    @extend_schema(request=DecisionSerializer, responses=ReunionSerializer)
    @action(detail=True, methods=['post'])
    def decision(self, request, pk=None):
        datos = DecisionSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        procedimientos.aprobar_reunion(self.get_object(), request.user, datos.validated_data['aprobar'])
        return Response(self.get_serializer(self.get_object()).data)
