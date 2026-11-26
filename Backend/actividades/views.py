from django.db.models import Count, Q
from drf_spectacular.utils import extend_schema
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from basedatos import procedimientos
from comun.api import BorradoRestringidoMixin, FiltroProyectoMixin, LiderEscribe, exigir_lider

from .models import Actividad, Entregable
from .serializers import (ActividadSerializer, EntregableListaSerializer, EntregaSerializer, EntregableSerializer,
                          EstadoSerializer)


class ActividadViewSet(BorradoRestringidoMixin, FiltroProyectoMixin, viewsets.ModelViewSet):
    """API de actividades del proyecto, sus entregables y cambios de estado."""
    serializer_class = ActividadSerializer
    permission_classes = [LiderEscribe]
    queryset = (Actividad.objects.prefetch_related('entregables')
                .annotate(num_comentarios=Count('comentarios', distinct=True), num_vistas=Count('vistas', distinct=True))
                .order_by('fecha_limite', 'id'))

    def get_permissions(self):
        if self.action in ('estado', 'entregables', 'entregar', 'quitar_entregable'):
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

    @extend_schema(request=EntregaSerializer, responses=ActividadSerializer,
                   description='«Marcar como terminada»: guarda los archivos y enlaces que juntó el responsable y termina la '
                               'actividad en una sola transacción. La lista puede ir vacía si ya tenía entregables.')
    @action(detail=True, methods=['post'])
    def entregar(self, request, pk=None):
        datos = EntregaSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        procedimientos.entregar_actividad(self.get_object(), request.user, datos.validated_data['entregables'])
        return Response(self.get_serializer(self.get_object()).data)

    @extend_schema(request=None, responses={204: None},
                   description='Quita un entregable subido por error (quien lo subió o un líder) mientras la actividad no esté terminada.')
    @action(detail=True, methods=['delete'], url_path=r'entregables/(?P<entregable>\d+)')
    def quitar_entregable(self, request, pk=None, entregable=None):
        actividad = self.get_object()
        objeto = Entregable.objects.filter(pk=entregable, actividad=actividad).first()
        if objeto is None:
            raise NotFound('El entregable no existe.')
        procedimientos.quitar_entregable(objeto, request.user)
        return Response(status=204)


class EntregableViewSet(FiltroProyectoMixin, viewsets.ReadOnlyModelViewSet):
    """Entregables de las actividades del proyecto, para consultarlos todos en un solo lugar."""

    serializer_class = EntregableListaSerializer
    permission_classes = [IsAuthenticated]
    campo_proyecto = 'actividad__proyecto'
    queryset = (Entregable.objects.select_related('actividad', 'usuario')
                .order_by('-fecha_registro', '-id'))

    def get_queryset(self):
        qs = super().get_queryset()
        filtros = {}
        if tipo := self.request.query_params.get('tipo'):
            filtros['tipo'] = tipo
        if usuario := self.request.query_params.get('usuario'):
            filtros['usuario_id'] = usuario
        if actividad := self.request.query_params.get('actividad'):
            filtros['actividad_id'] = actividad
        if filtros:
            qs = qs.filter(**filtros)
        if buscar := self.request.query_params.get('buscar'):
            qs = qs.filter(Q(nombre__icontains=buscar) | Q(actividad__titulo__icontains=buscar))
        return qs
