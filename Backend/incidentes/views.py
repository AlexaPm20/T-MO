from drf_spectacular.utils import extend_schema
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from basedatos import procedimientos
from comun.api import FiltroProyectoMixin, exigir_lider, proyectos_visibles
from notificaciones.models import Notificacion

from .models import Incidente
from .serializers import ArchivarSerializer, EstadoIncidenteSerializer, EvidenciaIncidenteSerializer, IncidenteSerializer


class IncidenteViewSet(FiltroProyectoMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin,
                       mixins.UpdateModelMixin, mixins.DestroyModelMixin, viewsets.GenericViewSet):
    """API de incidentes: cualquiera del proyecto los reporta; solo un líder del proyecto los edita, los elimina o
    cambia su estado."""
    serializer_class = IncidenteSerializer
    campo_proyecto = 'equipo__proyecto'
    queryset = Incidente.objects.order_by('-fecha_registro')

    def get_queryset(self):
        qs = super().get_queryset()
        estado = self.request.query_params.get('estado')
        if estado:
            qs = qs.filter(estado=estado)
        # Por defecto sin los archivados; ?archivados=1 lista solo los archivados
        if self.action == 'list':
            qs = qs.filter(archivado=self.request.query_params.get('archivados') == '1')
        return qs

    def perform_create(self, serializer):
        if serializer.validated_data['equipo'].proyecto not in proyectos_visibles(self.request.user):
            raise ValidationError({'equipo': 'No tienes acceso a ese equipo.'})
        # Desde la web siempre se adjunta evidencia (captura, foto, documento o enlace); el agente la deja para después
        if not serializer.validated_data.get('evidencia'):
            raise ValidationError({'evidencia': 'Adjunta una evidencia: captura, foto, documento o enlace.'})
        serializer.save(reportado_por=self.request.user)

    def perform_update(self, serializer):
        exigir_lider(self.request.user, serializer.instance.equipo.proyecto)
        equipo = serializer.validated_data.get('equipo')
        if equipo and equipo.proyecto_id != serializer.instance.equipo.proyecto_id:
            raise ValidationError({'equipo': 'Elige un equipo de este proyecto.'})
        serializer.save()

    def perform_destroy(self, instance):
        exigir_lider(self.request.user, instance.equipo.proyecto)
        instance.delete()

    @extend_schema(request=EstadoIncidenteSerializer, responses=IncidenteSerializer)
    @action(detail=True, methods=['post'])
    def estado(self, request, pk=None):
        datos = EstadoIncidenteSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        incidente = self.get_object()
        anterior = incidente.estado
        procedimientos.cambiar_estado_incidente(incidente, request.user, datos.validated_data['estado'])
        incidente.refresh_from_db()
        if incidente.estado != anterior:
            # El trigger ya avisa a quien reportó; aquí se suma el resto de líderes del proyecto.
            lideres = (incidente.equipo.proyecto.miembros
                       .filter(rol='lider', usuario__estado='activo')
                       .exclude(usuario_id__in=[request.user.pk, incidente.reportado_por_id])
                       .select_related('usuario'))
            Notificacion.objects.bulk_create([
                Notificacion(usuario=lider.usuario, tipo=Notificacion.Tipo.INCIDENTE,
                             mensaje=f'El incidente «{incidente.nombre}» cambió a {incidente.estado}.',
                             canal=Notificacion.Canal.APP,
                             enlace=f'/incidentes?incidente={incidente.pk}',
                             proyecto_id=incidente.equipo.proyecto_id)
                for lider in lideres
            ])
        return Response(self.get_serializer(self.get_object()).data)

    @extend_schema(request=EvidenciaIncidenteSerializer, responses=IncidenteSerializer)
    @action(detail=True, methods=['post'])
    def evidencia(self, request, pk=None):
        """Adjunta la evidencia de un incidente que se reportó sin ella (quien lo reportó o un líder del proyecto)."""
        incidente = self.get_object()
        if incidente.reportado_por_id != request.user.pk and not request.user.es_lider_de(incidente.equipo.proyecto):
            raise PermissionDenied('Solo quien reportó el incidente o un líder del proyecto puede adjuntar la evidencia.')
        if incidente.evidencia:
            raise ValidationError({'evidencia': 'Este incidente ya tiene evidencia.'})
        datos = EvidenciaIncidenteSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        incidente.evidencia = datos.validated_data['evidencia']
        incidente.save(update_fields=['evidencia'])
        return Response(self.get_serializer(incidente).data)

    @extend_schema(request=ArchivarSerializer, responses=IncidenteSerializer)
    @action(detail=True, methods=['post'])
    def archivar(self, request, pk=None):
        """Archiva o desarchiva el incidente (solo un líder del proyecto)."""
        incidente = self.get_object()
        exigir_lider(request.user, incidente.equipo.proyecto)
        datos = ArchivarSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        incidente.archivado = datos.validated_data['archivado']
        incidente.save(update_fields=['archivado'])
        return Response(self.get_serializer(incidente).data)
