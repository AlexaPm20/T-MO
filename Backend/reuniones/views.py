from datetime import datetime

from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from basedatos import procedimientos
from comun.api import FiltroProyectoMixin, proyectos_visibles

from .models import Reunion
from .serializers import DecisionSerializer, ReunionSerializer, agendar_google


class ReunionViewSet(FiltroProyectoMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin,
                     mixins.CreateModelMixin, mixins.UpdateModelMixin, viewsets.GenericViewSet):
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

    def perform_update(self, serializer):
        reunion = self.get_object()
        if reunion.creado_por_id != self.request.user.pk \
                and not self.request.user.es_lider_de(reunion.proyecto):
            raise ValidationError({'detalle': 'Solo el creador o un líder del proyecto pueden editar la reunión.'})
        serializer.save()

    @extend_schema(request=DecisionSerializer, responses=ReunionSerializer)
    @action(detail=True, methods=['post'])
    def decision(self, request, pk=None):
        datos = DecisionSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        reunion = self.get_object()
        procedimientos.aprobar_reunion(reunion, request.user, datos.validated_data['aprobar'])
        reunion.refresh_from_db()
        if datos.validated_data['aprobar'] and reunion.modalidad == Reunion.Modalidad.VIRTUAL and not reunion.enlace:
            agendar_google(reunion)  # propuesta aprobada: ahora sí se crea el evento con Meet
        return Response(self.get_serializer(self.get_object()).data)

    @extend_schema(request=None, responses=ReunionSerializer)
    @action(detail=True, methods=['post'])
    def terminar(self, request, pk=None):
        """El líder del proyecto da por terminada una reunión aprobada que ya empezó."""
        reunion = self.get_object()
        if not request.user.es_lider_de(reunion.proyecto):
            raise PermissionDenied('Solo un líder del proyecto puede terminar la reunión.')
        if reunion.estado != Reunion.Estado.APROBADA:
            raise ValidationError({'detalle': 'Solo se puede terminar una reunión aprobada.'})
        if reunion.terminada_en:
            raise ValidationError({'detalle': 'La reunión ya estaba terminada.'})
        ahora = timezone.now()
        if timezone.make_aware(datetime.combine(reunion.fecha, reunion.hora)) > ahora:
            raise ValidationError({'detalle': 'La reunión todavía no empieza.'})
        reunion.terminada_en = ahora
        reunion.save(update_fields=['terminada_en'])
        return Response(self.get_serializer(reunion).data)
