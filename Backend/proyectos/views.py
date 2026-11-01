from datetime import date, timedelta

from django.db.models import Count, IntegerField, OuterRef, Subquery, Value
from django.db.models.functions import Coalesce
from django.db.models.expressions import RawSQL
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import mixins, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from actividades.models import Actividad
from agente.models import PeticionAgente
from basedatos.models import (VistaActividadPorVencer, VistaCalendario, VistaCargaTrabajo, VistaDashboardProyecto,
                              VistaGastosPorCategoria, VistaMiembrosProyecto, VistaPresupuestoProyecto)
from comun.api import BorradoRestringidoMixin, EsLider, FiltroProyectoMixin, LiderEscribe, proyectos_visibles

from .models import ArchivoProyecto, Equipo, Funcion, Gasto, Proyecto, UsuarioEquipo
from .descargas import descargar_archivo
from .serializers import (AgregarIntegranteSerializer, ArchivoProyectoSerializer, CalendarioSerializer,
                          CargaTrabajoSerializer, DashboardSerializer, EquipoSerializer, FuncionIntegranteSerializer,
                          FuncionSerializer, GastosCategoriaSerializer, GastoSerializer, MiembroProyectoSerializer,
                          PorVencerSerializer, PresupuestoSerializer, ProyectoSerializer)


def contar(modelo):
    filas = modelo.objects.filter(funcion=OuterRef('pk')).values('funcion').annotate(n=Count('funcion')).values('n')
    return Coalesce(Subquery(filas, output_field=IntegerField()), Value(0))


class FuncionViewSet(BorradoRestringidoMixin, viewsets.ModelViewSet):
    """API del catálogo de funciones."""
    serializer_class = FuncionSerializer
    permission_classes = [LiderEscribe]
    queryset = Funcion.objects.annotate(num_integrantes=contar(UsuarioEquipo), num_actividades=contar(Actividad))


def burndown(proyecto, actividades):
    """Actividades sin terminar al cierre de cada día, del inicio del proyecto a hoy (o a su fin)."""
    fechas = list(actividades.values_list('fecha_terminada', flat=True))
    fin = proyecto.fecha_fin or max(actividades.values_list('fecha_limite', flat=True), default=proyecto.fecha_inicio)
    ultimo = min(date.today(), fin)
    dias = (ultimo - proyecto.fecha_inicio).days + 1
    restantes = [sum(1 for f in fechas if f is None or f > proyecto.fecha_inicio + timedelta(d)) for d in range(max(dias, 0))]
    return {'inicio': proyecto.fecha_inicio, 'fin': fin, 'total': len(fechas), 'restantes': restantes}


class ProyectoViewSet(viewsets.ModelViewSet):
    """API de proyectos con su dashboard, presupuesto y calendario."""
    serializer_class = ProyectoSerializer
    queryset = Proyecto.objects.none()
    permission_classes = [LiderEscribe]
    http_method_names = ['get', 'post', 'patch', 'put', 'head', 'options']

    def get_queryset(self):
        qs = proyectos_visibles(self.request.user).annotate(
            avance=RawSQL('fn_avance_proyecto("PROYECTO"."id")', [])).order_by('id')
        estado = self.request.query_params.get('estado')
        return qs.filter(estado=estado) if estado else qs

    def perform_create(self, serializer):
        serializer.save(creado_por=self.request.user)

    @extend_schema(responses=inline_serializer('Dashboard', {
        'resumen': DashboardSerializer(), 'carga': CargaTrabajoSerializer(many=True),
        'por_vencer': PorVencerSerializer(many=True), 'peticiones_pendientes': serializers.IntegerField(),
        'burndown': inline_serializer('Burndown', {
            'inicio': serializers.DateField(), 'fin': serializers.DateField(), 'total': serializers.IntegerField(),
            'restantes': serializers.ListField(child=serializers.IntegerField())})}))
    @action(detail=True, permission_classes=[EsLider])
    def dashboard(self, request, pk=None):
        proyecto = self.get_object()
        actividades = Actividad.objects.filter(proyecto=proyecto)
        terminadas = dict(actividades.filter(estado=Actividad.Estado.TERMINADA)
                          .values_list('responsable').annotate(n=Count('id')))
        carga = CargaTrabajoSerializer(
            VistaCargaTrabajo.objects.filter(proyecto_id=proyecto.pk).order_by('-activas'), many=True).data
        for c in carga:
            c['terminadas'] = terminadas.get(c['usuario_id'], 0)
        return Response({
            'resumen': DashboardSerializer(VistaDashboardProyecto.objects.get(proyecto_id=proyecto.pk)).data,
            'carga': carga,
            'burndown': burndown(proyecto, actividades),
            'por_vencer': PorVencerSerializer(
                VistaActividadPorVencer.objects.filter(proyecto_id=proyecto.pk).order_by('fecha_limite'), many=True).data,
            'peticiones_pendientes': PeticionAgente.objects.filter(estado='pendiente').count(),
        })

    @extend_schema(responses=inline_serializer('Presupuesto', {
        'resumen': PresupuestoSerializer(), 'categorias': GastosCategoriaSerializer(many=True)}))
    @action(detail=True, permission_classes=[EsLider])
    def presupuesto(self, request, pk=None):
        proyecto = self.get_object()
        return Response({
            'resumen': PresupuestoSerializer(VistaPresupuestoProyecto.objects.get(proyecto_id=proyecto.pk)).data,
            'categorias': GastosCategoriaSerializer(
                VistaGastosPorCategoria.objects.filter(proyecto_id=proyecto.pk).order_by('-total'), many=True).data,
        })

    @extend_schema(parameters=[OpenApiParameter('desde', str), OpenApiParameter('hasta', str)],
                   responses=CalendarioSerializer(many=True))
    @action(detail=True)
    def calendario(self, request, pk=None):
        qs = VistaCalendario.objects.filter(proyecto_id=self.get_object().pk)
        try:
            if request.query_params.get('desde'):
                qs = qs.filter(fecha__gte=request.query_params['desde'])
            if request.query_params.get('hasta'):
                qs = qs.filter(fecha__lte=request.query_params['hasta'])
            return Response(CalendarioSerializer(qs.order_by('fecha', 'hora'), many=True).data)
        except Exception:
            raise ValidationError({'detail': 'Usa fechas con formato AAAA-MM-DD.'})

    @extend_schema(responses=MiembroProyectoSerializer(many=True))
    @action(detail=True)
    def miembros(self, request, pk=None):
        qs = VistaMiembrosProyecto.objects.filter(proyecto_id=self.get_object().pk).order_by('usuario', 'equipo')
        return Response(MiembroProyectoSerializer(qs, many=True).data)


class EquipoViewSet(BorradoRestringidoMixin, FiltroProyectoMixin, viewsets.ModelViewSet):
    """API de equipos y sus integrantes."""
    serializer_class = EquipoSerializer
    permission_classes = [LiderEscribe]
    queryset = Equipo.objects.prefetch_related('integrantes').order_by('id')

    @extend_schema(request=AgregarIntegranteSerializer, responses=EquipoSerializer)
    @action(detail=True, methods=['post'])
    def integrantes(self, request, pk=None):
        equipo = self.get_object()
        datos = AgregarIntegranteSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        UsuarioEquipo.objects.create(equipo=equipo, usuario_id=datos.validated_data['usuario'],
                                     funcion_id=datos.validated_data['funcion'])
        return Response(self.get_serializer(self.get_object()).data, status=201)

    @extend_schema(request=FuncionIntegranteSerializer, responses=EquipoSerializer, methods=['PATCH'])
    @extend_schema(responses=EquipoSerializer, methods=['DELETE'])
    @action(detail=True, methods=['patch', 'delete'], url_path=r'integrantes/(?P<usuario>\d+)')
    def integrante(self, request, pk=None, usuario=None):
        equipo = self.get_object()
        membresia = get_object_or_404(UsuarioEquipo, equipo=equipo, usuario_id=usuario)
        if request.method == 'PATCH':
            datos = FuncionIntegranteSerializer(data=request.data)
            datos.is_valid(raise_exception=True)
            UsuarioEquipo.objects.filter(pk=membresia.pk).update(funcion_id=datos.validated_data['funcion'])
        else:
            activas = equipo.proyecto.actividades.filter(responsable_id=usuario).exclude(estado='terminada')
            if activas.exists():
                raise ValidationError({'detail': 'Reasigna primero sus actividades activas.'})
            membresia.delete()
        return Response(self.get_serializer(self.get_object()).data)


class GastoViewSet(FiltroProyectoMixin, mixins.ListModelMixin, mixins.CreateModelMixin,
                   mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    """API de gastos del proyecto."""
    serializer_class = GastoSerializer
    queryset = Gasto.objects.order_by('-fecha_gasto', '-id')

    def get_permissions(self):
        return [EsLider()] if self.action in ('list', 'retrieve') else super().get_permissions()

    def perform_create(self, serializer):
        if serializer.validated_data['proyecto'] not in proyectos_visibles(self.request.user):
            raise ValidationError({'proyecto': 'No tienes acceso a ese proyecto.'})
        serializer.save(usuario=self.request.user)


class ArchivoProyectoViewSet(FiltroProyectoMixin, mixins.ListModelMixin, mixins.CreateModelMixin,
                             mixins.DestroyModelMixin, viewsets.GenericViewSet):
    """API de archivos del proyecto."""
    serializer_class = ArchivoProyectoSerializer
    queryset = ArchivoProyecto.objects.order_by('-fecha_registro')

    @extend_schema(responses={(200, 'application/octet-stream'): bytes})
    @action(detail=True)
    def descargar(self, request, pk=None):
        return descargar_archivo(self.get_object())

    def perform_create(self, serializer):
        if not proyectos_visibles(self.request.user).filter(pk=serializer.validated_data['proyecto'].pk).exists():
            raise PermissionDenied('No tienes acceso a ese proyecto.')
        serializer.save(usuario=self.request.user)

    def perform_destroy(self, instance):
        if not (self.request.user.es_lider or instance.usuario_id == self.request.user.pk):
            raise ValidationError({'detail': 'Solo quien lo subió o el líder puede eliminarlo.'})
        instance.delete()
