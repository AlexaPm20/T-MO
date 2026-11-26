from django.http import Http404, HttpResponse
from django.shortcuts import get_object_or_404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from agente.consola import EsAdminAgente

from . import servicio
from .models import ConjuntoDatos, Extraccion, ModeloAnalisis
from .serializers import (AlgoritmoSerializer, AnalizarSerializer, ConjuntoDatosSerializer, DatoOrigenSerializer,
                          EntrenarSerializer, ExtraccionSerializer, ModeloAnalisisSerializer, NuevaExtraccionSerializer,
                          ResumenSerializer)


class ExtraccionViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin,
                        viewsets.GenericViewSet):
    """Extracciones de preguntas al agente; solo las prepara la consola."""

    serializer_class = ExtraccionSerializer
    permission_classes = [IsAuthenticated, EsAdminAgente]
    queryset = Extraccion.objects.none()

    def get_queryset(self):
        return (Extraccion.objects.filter(fuente=servicio.FUENTE).prefetch_related('conjuntos__modelos')
                .order_by('-fecha_extraccion', '-id'))

    @extend_schema(request=NuevaExtraccionSerializer, responses={201: ExtraccionSerializer})
    def create(self, request, *args, **kwargs):
        datos = NuevaExtraccionSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        extraccion = servicio.extraer(request.user, **datos.validated_data)
        return Response(ExtraccionSerializer(extraccion).data, status=201)

    @extend_schema(responses={(200, 'text/csv'): OpenApiTypes.BINARY})
    @action(detail=True, methods=['get'], url_path='csv')
    def csv(self, request, pk=None):
        """Preguntas preparadas de la extracción, como archivo CSV."""
        extraccion = self.get_object()
        respuesta = HttpResponse(servicio.csv_extraccion(extraccion), content_type='text/csv')
        respuesta['Content-Disposition'] = f'attachment; filename="conocimiento{extraccion.pk}.csv"'
        return respuesta


class ConjuntoDatosViewSet(viewsets.ReadOnlyModelViewSet):
    """Conjuntos de datos generados por las extracciones de conocimiento."""

    serializer_class = ConjuntoDatosSerializer
    permission_classes = [IsAuthenticated, EsAdminAgente]
    queryset = ConjuntoDatos.objects.none()

    def get_queryset(self):
        return (ConjuntoDatos.objects.filter(extraccion__fuente=servicio.FUENTE)
                .order_by('-fecha_registro'))


@extend_schema(parameters=[OpenApiParameter('tipo', str, enum=['supervisado', 'no_supervisado']),
                           OpenApiParameter('extraccion', int)])
class ModeloAnalisisViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin,
                            viewsets.GenericViewSet):
    """Modelos de conocimiento entrenados por la consola."""

    serializer_class = ModeloAnalisisSerializer
    permission_classes = [IsAuthenticated, EsAdminAgente]

    def get_queryset(self):
        qs = (ModeloAnalisis.objects.filter(conjunto_datos__extraccion__fuente=servicio.FUENTE)
              .select_related('conjunto_datos').order_by('-fecha_entrenamiento', '-id'))
        filtros = {k: v for k in ('tipo',) if (v := self.request.query_params.get(k))}
        if extraccion := self.request.query_params.get('extraccion'):
            filtros['conjunto_datos__extraccion'] = extraccion
        return qs.filter(**filtros)

    @extend_schema(request=EntrenarSerializer, responses={201: ModeloAnalisisSerializer})
    def create(self, request, *args, **kwargs):
        datos = EntrenarSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        modelo = servicio.entrenar(**datos.validated_data)
        return Response(ModeloAnalisisSerializer(modelo).data, status=201)


class AlgoritmosView(APIView):
    """Lista los dos algoritmos disponibles y sus ajustes."""

    permission_classes = [IsAuthenticated, EsAdminAgente]

    @extend_schema(responses=AlgoritmoSerializer(many=True))
    def get(self, request):
        return Response([
            {'clave': clave, 'tipo': tipo, 'nombre': nombre,
             'parametros': {p: {'tipo': t.__name__, 'minimo': mn, 'maximo': mx, 'defecto': d}
                            for p, (t, mn, mx, d) in params.items()}}
            for clave, (tipo, nombre, params) in servicio.ALGORITMOS.items()
        ])


class ResumenView(APIView):
    """Resumen del conocimiento: extracción y modelos más recientes o los de una extracción."""

    permission_classes = [IsAuthenticated, EsAdminAgente]

    @extend_schema(parameters=[OpenApiParameter('extraccion', int)], responses=ResumenSerializer)
    def get(self, request):
        extraccion = None
        if valor := request.query_params.get('extraccion'):
            try:
                extraccion_id = int(valor)
            except (TypeError, ValueError):
                raise Http404
            extraccion = get_object_or_404(Extraccion, pk=extraccion_id, fuente=servicio.FUENTE)
        return Response(ResumenSerializer(servicio.resumen(extraccion)).data)


class AnalizarView(APIView):
    """Extrae las preguntas del periodo y entrena los dos modelos en un paso."""

    permission_classes = [IsAuthenticated, EsAdminAgente]

    @extend_schema(request=AnalizarSerializer, responses=ResumenSerializer)
    def post(self, request):
        datos = AnalizarSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        return Response(ResumenSerializer(servicio.analizar(request.user, **datos.validated_data)).data)


class DatosOrigenView(APIView):
    """Últimas preguntas al agente ya preparadas (origen de las extracciones)."""

    permission_classes = [IsAuthenticated, EsAdminAgente]

    @extend_schema(responses=DatoOrigenSerializer(many=True))
    def get(self, request):
        return Response(DatoOrigenSerializer(servicio.datos_origen(), many=True).data)
