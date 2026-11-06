from django.db.models import Count, Q
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import mixins, viewsets
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated

from basedatos import procedimientos
from comun.api import (BorradoRestringidoMixin, FiltroProyectoMixin, LiderEscribe, exigir_lider, proyecto_param,
                        proyectos_visibles)

from .models import Comentario, Minuta, PlantillaDocumento, Reporte
from .serializers import ComentarioSerializer, MinutaSerializer, PlantillaSerializer, ReporteSerializer


@extend_schema(parameters=[OpenApiParameter('tipo', str, enum=['reporte', 'minuta']),
                           OpenApiParameter('proyecto', int)])
class PlantillaViewSet(BorradoRestringidoMixin, viewsets.ModelViewSet):
    """API de plantillas de documentos."""
    serializer_class = PlantillaSerializer
    permission_classes = [LiderEscribe]
    campo_proyecto = 'equipo__proyecto'

    # Plantillas generales (sin equipo) y las de los equipos de mis proyectos
    def get_queryset(self):
        qs = PlantillaDocumento.objects.filter(
            Q(equipo__isnull=True) | Q(equipo__proyecto__in=proyectos_visibles(self.request.user))).order_by('id')
        tipo = self.request.query_params.get('tipo')
        if tipo:
            qs = qs.filter(tipo=tipo)
        proyecto = proyecto_param(self.request, obligatorio=False)
        if proyecto:
            qs = qs.filter(Q(equipo__isnull=True) | Q(equipo__proyecto=proyecto))
        return qs

    def perform_create(self, serializer):
        equipo = serializer.validated_data.get('equipo')
        exigir_lider(self.request.user, equipo.proyecto if equipo else None)
        serializer.save(creado_por=self.request.user)


class DocumentoViewSet(FiltroProyectoMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin,
                       mixins.CreateModelMixin, mixins.UpdateModelMixin, viewsets.GenericViewSet):
    """Base de la API de reportes y minutas."""
    campo_proyecto = 'equipo__proyecto'
    permission_classes = [IsAuthenticated]
    modelo = None
    campo_vista = None

    def get_queryset(self):
        self.queryset = (self.modelo.objects.prefetch_related('vistas')
                         .annotate(num_comentarios=Count('comentarios', distinct=True))
                         .order_by('-fecha_registro'))
        qs = super().get_queryset()
        if self.request.query_params.get('mios') == '1':
            qs = qs.filter(creado_por=self.request.user)
        return qs

    def retrieve(self, request, *args, **kwargs):
        procedimientos.registrar_vista(request.user, **{self.campo_vista: self.get_object()})
        return super().retrieve(request, *args, **kwargs)

    def perform_create(self, serializer):
        if serializer.validated_data['equipo'].proyecto not in proyectos_visibles(self.request.user):
            raise ValidationError({'equipo': 'No tienes acceso a ese equipo.'})
        serializer.save(creado_por=self.request.user)

    def perform_update(self, serializer):
        if (serializer.instance.creado_por_id != self.request.user.pk
                and not self.request.user.es_lider_de(serializer.instance.equipo.proyecto)):
            raise ValidationError({'detail': 'Solo su autor o un líder del proyecto puede editarlo.'})
        serializer.save(fecha_actualizacion=timezone.now())


class ReporteViewSet(DocumentoViewSet):
    """API de reportes."""
    serializer_class = ReporteSerializer
    modelo = Reporte
    queryset = Reporte.objects.none()
    campo_vista = 'reporte'


class MinutaViewSet(DocumentoViewSet):
    """API de minutas."""
    serializer_class = MinutaSerializer
    modelo = Minuta
    queryset = Minuta.objects.none()
    campo_vista = 'minuta'


@extend_schema(parameters=[OpenApiParameter('actividad', int), OpenApiParameter('reporte', int),
                           OpenApiParameter('minuta', int)])
class ComentarioViewSet(mixins.ListModelMixin, mixins.CreateModelMixin, mixins.DestroyModelMixin,
                        viewsets.GenericViewSet):
    """API de comentarios."""
    serializer_class = ComentarioSerializer
    queryset = Comentario.objects.none()

    def get_queryset(self):
        visibles = proyectos_visibles(self.request.user)
        qs = Comentario.objects.filter(
            Q(actividad__proyecto__in=visibles) | Q(reporte__equipo__proyecto__in=visibles)
            | Q(minuta__equipo__proyecto__in=visibles)).order_by('fecha_registro', 'id')
        if self.action == 'list':
            filtros = {k: v for k in ('actividad', 'reporte', 'minuta') if (v := self.request.query_params.get(k))}
            if len(filtros) != 1:
                raise ValidationError({'detail': 'Indica ?actividad=, ?reporte= o ?minuta=.'})
            qs = qs.filter(**filtros)
        return qs

    def perform_create(self, serializer):
        datos = serializer.validated_data
        destino = datos.get('actividad') or datos.get('reporte') or datos.get('minuta')
        proyecto_id = destino.proyecto_id if datos.get('actividad') else destino.equipo.proyecto_id
        if not proyectos_visibles(self.request.user).filter(pk=proyecto_id).exists():
            raise PermissionDenied('No tienes acceso a esa publicación.')
        serializer.save(usuario=self.request.user)

    def perform_destroy(self, instance):
        usuario = self.request.user
        publicacion = instance.actividad or instance.reporte or instance.minuta
        if not (usuario.es_lider or instance.usuario_id == usuario.pk
                or publicacion.creado_por_id == usuario.pk):
            raise PermissionDenied('Solo el autor del comentario, el autor de la publicación o el líder pueden eliminarlo.')
        instance.delete()
