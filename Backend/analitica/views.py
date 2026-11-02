from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, mixins, viewsets
from rest_framework.exceptions import NotFound
from rest_framework.response import Response
from rest_framework.views import APIView

from basedatos.models import VistaDatasetActividad
from comun.api import EsLider, exigir_lider, proyectos_liderados

from . import servicio
from .models import ConjuntoDatos, Extraccion, ModeloAnalisis
from .serializers import (AlgoritmoSerializer, ConjuntoDatosSerializer, DatasetSerializer, EntrenarSerializer,
                          ExtraccionSerializer, ModeloAnalisisSerializer, NuevaExtraccionSerializer,
                          ResumenSerializer)


class ExtraccionViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin,
                        viewsets.GenericViewSet):
    """API para crear y consultar extracciones."""
    serializer_class = ExtraccionSerializer
    permission_classes = [EsLider]
    queryset = Extraccion.objects.none()

    # Cada líder trabaja con sus extracciones, sobre los proyectos que lidera
    def get_queryset(self):
        return (Extraccion.objects.filter(usuario=self.request.user).prefetch_related('conjuntos')
                .order_by('-fecha_extraccion', '-id'))

    @extend_schema(request=NuevaExtraccionSerializer, responses={201: ExtraccionSerializer})
    def create(self, request, *args, **kwargs):
        datos = NuevaExtraccionSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        if datos.validated_data.get('proyecto'):
            exigir_lider(request.user, datos.validated_data['proyecto'])
        extraccion = servicio.extraer(request.user, **datos.validated_data)
        return Response(ExtraccionSerializer(extraccion).data, status=201)


class ConjuntoDatosViewSet(viewsets.ReadOnlyModelViewSet):
    """API de solo lectura de los conjuntos de datos."""
    serializer_class = ConjuntoDatosSerializer
    permission_classes = [EsLider]
    queryset = ConjuntoDatos.objects.none()

    def get_queryset(self):
        return ConjuntoDatos.objects.filter(extraccion__usuario=self.request.user).order_by('-fecha_registro')


@extend_schema(parameters=[OpenApiParameter('tipo', str, enum=['supervisado', 'no_supervisado']),
                           OpenApiParameter('extraccion', int)])
class ModeloAnalisisViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin,
                            viewsets.GenericViewSet):
    """API para entrenar y consultar modelos."""
    serializer_class = ModeloAnalisisSerializer
    permission_classes = [EsLider]

    def get_queryset(self):
        qs = (ModeloAnalisis.objects.filter(conjunto_datos__extraccion__usuario=self.request.user)
              .select_related('conjunto_datos').order_by('-fecha_entrenamiento', '-id'))
        filtros = {k: v for k in ('tipo',) if (v := self.request.query_params.get(k))}
        if extraccion := self.request.query_params.get('extraccion'):
            filtros['conjunto_datos__extraccion'] = extraccion
        return qs.filter(**filtros)

    @extend_schema(request=EntrenarSerializer, responses={201: ModeloAnalisisSerializer})
    def create(self, request, *args, **kwargs):
        datos = EntrenarSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        if datos.validated_data['extraccion'].usuario_id != request.user.pk:
            raise NotFound('No existe esa extracción.')
        modelo = servicio.entrenar(**datos.validated_data)
        return Response(ModeloAnalisisSerializer(modelo).data, status=201)


class AlgoritmosView(APIView):
    """Lista los algoritmos disponibles."""
    permission_classes = [EsLider]

    @extend_schema(responses=AlgoritmoSerializer(many=True))
    def get(self, request):
        return Response([
            {'clave': clave, 'tipo': tipo, 'nombre': nombre,
             'parametros': {p: {'tipo': t.__name__, 'minimo': mn, 'maximo': mx, 'defecto': d}
                            for p, (t, mn, mx, d) in params.items()}}
            for clave, (tipo, nombre, params) in servicio.ALGORITMOS.items()
        ])


class ResumenView(APIView):
    """Devuelve el resumen del dashboard analítico."""
    permission_classes = [EsLider]

    @extend_schema(responses=ResumenSerializer)
    def get(self, request):
        return Response(ResumenSerializer(servicio.resumen(request.user)).data)


class DatasetActividadesView(generics.ListAPIView):
    """Lista el dataset de actividades."""
    serializer_class = DatasetSerializer
    permission_classes = [EsLider]
    queryset = VistaDatasetActividad.objects.none()

    def get_queryset(self):
        return VistaDatasetActividad.objects.filter(
            proyecto_id__in=proyectos_liderados(self.request.user).values('id')).order_by('actividad_id')
