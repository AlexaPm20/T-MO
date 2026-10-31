from drf_spectacular.utils import extend_schema
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from basedatos import procedimientos

from .models import Agente, PeticionAgente
from .serializers import AgenteSerializer, PeticionSerializer, ResolverSerializer


class MiAgenteView(APIView):
    """Consulta y registra el agente del usuario actual."""

    @extend_schema(responses={200: AgenteSerializer, 204: None})
    def get(self, request):
        agente = Agente.objects.filter(usuario=request.user).first()
        return Response(AgenteSerializer(agente).data) if agente else Response(status=204)

    @extend_schema(request=AgenteSerializer, responses={201: AgenteSerializer})
    def post(self, request):
        if Agente.objects.filter(usuario=request.user).exists():
            raise ValidationError({'detail': 'Ya tienes un dispositivo vinculado.'})
        datos = AgenteSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        datos.save(usuario=request.user)
        return Response(datos.data, status=201)

    @extend_schema(responses={204: None})
    def delete(self, request):
        Agente.objects.filter(usuario=request.user).delete()
        return Response(status=204)


class PeticionViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    """API de peticiones al agente y su resolución por el líder."""
    serializer_class = PeticionSerializer
    queryset = PeticionAgente.objects.none()

    def get_queryset(self):
        qs = PeticionAgente.objects.order_by('-fecha_registro')
        if not self.request.user.es_lider:
            qs = qs.filter(usuario=self.request.user)
        estado = self.request.query_params.get('estado')
        return qs.filter(estado=estado) if estado else qs

    @extend_schema(request=ResolverSerializer, responses=PeticionSerializer)
    @action(detail=True, methods=['post'])
    def resolver(self, request, pk=None):
        datos = ResolverSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        aprobar = datos.validated_data['aprobar']
        respuesta = datos.validated_data.get('respuesta') or (
            'Acción ejecutada tras la aprobación del líder.' if aprobar else 'El líder rechazó la petición.')
        procedimientos.resolver_peticion(self.get_object(), request.user, aprobar, respuesta)
        return Response(self.get_serializer(self.get_object()).data)
