from django.db.models import Q
from drf_spectacular.utils import OpenApiExample, OpenApiParameter, extend_schema, extend_schema_view
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from comun.api import proyectos_liderados
from proyectos.models import ProyectoMiembro

from . import servicio
from .autenticacion import AutenticacionDispositivo
from .models import Agente, PeticionAgente
from .serializers import (AgenteSerializer, ClaveSerializer, ConexionSerializer, EntradaSerializer, PeticionSerializer,
                          ResolverSerializer, RespuestaAgenteSerializer)


def _respuesta(resultado):
    return Response(RespuestaAgenteSerializer(resultado).data)


def _agente_de(usuario):
    agente = Agente.objects.filter(usuario=usuario).first()
    if not agente:
        raise NotFound('No tienes un dispositivo vinculado.')
    return agente


class MiAgenteView(APIView):
    """Consulta y registra el agente del usuario actual."""

    @extend_schema(responses={200: AgenteSerializer, 204: None})
    def get(self, request):
        servicio.actualizar_desconectados()
        agente = Agente.objects.filter(usuario=request.user).first()
        return Response(AgenteSerializer(agente).data) if agente else Response(status=204)

    @extend_schema(request=AgenteSerializer, responses={201: AgenteSerializer},
                   description='Vincula el dispositivo y regresa en «clave» la clave que se configura en el ESP '
                               '(solo se muestra esta vez).')
    def post(self, request):
        if Agente.objects.filter(usuario=request.user).exists():
            raise ValidationError({'detail': 'Ya tienes un dispositivo vinculado.'})
        datos = AgenteSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        agente = Agente(usuario=request.user, **datos.validated_data)
        clave = agente.generar_clave()
        agente.save()
        return Response({**AgenteSerializer(agente).data, 'clave': clave}, status=201)

    @extend_schema(responses={204: None})
    def delete(self, request):
        Agente.objects.filter(usuario=request.user).delete()
        return Response(status=204)


class ClaveAgenteView(APIView):
    """Genera una clave nueva para el dispositivo; la anterior deja de servir."""

    @extend_schema(request=None, responses=ClaveSerializer)
    def post(self, request):
        agente = _agente_de(request.user)
        clave = agente.generar_clave()
        agente.save(update_fields=['clave_hash'])
        return Response({'clave': clave})


class ProbarAgenteView(APIView):
    """Prueba el agente desde la web escribiendo lo que se le diría por voz (mismo proceso que el dispositivo)."""

    @extend_schema(request=EntradaSerializer, responses=RespuestaAgenteSerializer)
    def post(self, request):
        datos = EntradaSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        return _respuesta(servicio.procesar(_agente_de(request.user), datos.validated_data['texto']))


class DispositivoView(APIView):
    """Base de las rutas que usa el ESP32: se autentica con «Authorization: Dispositivo <identificador>:<clave>»."""
    authentication_classes = [AutenticacionDispositivo]
    permission_classes = [IsAuthenticated]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        servicio.marcar_conectado(request.auth)


class DispositivoConexionView(DispositivoView):
    """Señal periódica del dispositivo (cada minuto): lo marca conectado y le entrega sus avisos por leer."""

    @extend_schema(request=None, responses=ConexionSerializer, tags=['dispositivo'])
    def post(self, request):
        return Response(ConexionSerializer({'avisos': servicio.avisos_pendientes(request.user)}).data)


class DispositivoEntradaView(DispositivoView):
    """Recibe lo que el usuario dijo (ya transcrito) y regresa la respuesta que el dispositivo leerá en voz alta."""

    @extend_schema(request=EntradaSerializer, responses=RespuestaAgenteSerializer, tags=['dispositivo'],
                   examples=[OpenApiExample('Asignar', value={'texto': 'Asigna plantillas de minuta a Luis'}),
                             OpenApiExample('Consultar', value={'texto': '¿Qué actividades tengo?'})])
    def post(self, request):
        datos = EntradaSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        return _respuesta(servicio.procesar(request.auth, datos.validated_data['texto']))


@extend_schema_view(list=extend_schema(parameters=[
    OpenApiParameter('estado', str), OpenApiParameter('tipo', str), OpenApiParameter('riesgo', str),
    OpenApiParameter('usuario', int), OpenApiParameter('desde', str, description='AAAA-MM-DD'),
    OpenApiParameter('hasta', str, description='AAAA-MM-DD'), OpenApiParameter('q', str),
    OpenApiParameter('limite', int, description='Las N más recientes')]))
class PeticionViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    """API de peticiones al agente y su resolución por el líder."""
    serializer_class = PeticionSerializer
    queryset = PeticionAgente.objects.none()

    def get_queryset(self):
        # Las propias y, como líder, las de las personas de los proyectos que lidera
        personas = ProyectoMiembro.objects.filter(proyecto__in=proyectos_liderados(self.request.user)).values('usuario')
        qs = (PeticionAgente.objects.filter(Q(usuario=self.request.user) | Q(usuario__in=personas))
              .select_related('usuario').order_by('-fecha_registro'))
        # Filtros del historial: estado, tipo, riesgo, persona, rango de fechas y texto del comando o la respuesta
        p = self.request.query_params
        filtros = {campo: p[clave] for clave, campo in (('estado', 'estado'), ('tipo', 'tipo'), ('riesgo', 'riesgo'),
                                                        ('usuario', 'usuario_id'), ('desde', 'fecha_registro__date__gte'),
                                                        ('hasta', 'fecha_registro__date__lte')) if p.get(clave)}
        qs = qs.filter(**filtros)
        if texto := p.get('q', '').strip():
            qs = qs.filter(Q(comando__icontains=texto) | Q(respuesta__icontains=texto))
        if self.action == 'list' and (limite := p.get('limite', '')).isdigit():
            qs = qs[:int(limite)]
        return qs

    @extend_schema(request=ResolverSerializer, responses=PeticionSerializer,
                   description='Acepta o deniega una petición de alto riesgo; al aceptarla se ejecuta la acción.')
    @action(detail=True, methods=['post'])
    def resolver(self, request, pk=None):
        datos = ResolverSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        servicio.resolver(self.get_object(), request.user, datos.validated_data['aprobar'],
                          datos.validated_data.get('respuesta', ''))
        return Response(self.get_serializer(self.get_object()).data)
