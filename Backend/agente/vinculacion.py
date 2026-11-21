"""Vinculación del StickS3 desde la web y sus ajustes (volumen y carita), sin terminales ni claves pegadas a mano.

1. El Stick sin clave pide un código con su identificador (dispositivo/vincular/iniciar/) y lo muestra en pantalla.
2. La persona escribe el código en la web (agente/vincular/): el dispositivo queda ligado a su agente.
3. El Stick consulta (dispositivo/vincular/estado/) hasta recibir su clave, que se genera y entrega una sola vez.
"""
import secrets
from datetime import timedelta

from django.db import IntegrityError, transaction
from django.utils import timezone
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from .models import Agente, VinculacionDispositivo
from .serializers import AgenteSerializer
from .views import _agente_de


class IniciarThrottle(AnonRateThrottle):
    scope = 'vincular_iniciar'
    rate = '10/min'


class EstadoThrottle(AnonRateThrottle):
    scope = 'vincular_estado'
    rate = '40/min'


class IdentificadorSerializer(serializers.Serializer):
    identificador = serializers.CharField(max_length=64)

    def validate_identificador(self, valor):
        valor = valor.strip().upper()
        if not valor:
            raise serializers.ValidationError('Falta el identificador del dispositivo.')
        return valor


class EstadoSerializer(IdentificadorSerializer):
    codigo = serializers.RegexField(r'^\d{6}$', error_messages={'invalid': 'El código tiene 6 dígitos.'})


class CodigoSerializer(serializers.Serializer):
    codigo = serializers.CharField()

    def validate_codigo(self, valor):
        valor = ''.join(valor.split())
        if not (len(valor) == 6 and valor.isdigit()):
            raise serializers.ValidationError('Escribe los 6 dígitos que muestra el dispositivo.')
        return valor


class AjustesSerializer(serializers.ModelSerializer):
    class Meta:
        model = Agente
        fields = ['volumen', 'carita']
        extra_kwargs = {'volumen': {'min_value': 0, 'max_value': 100}}


def ajustes_de(agente):
    return {'volumen': agente.volumen, 'carita': agente.carita}


def _codigo_libre():
    while True:
        codigo = f'{secrets.randbelow(10 ** 6):06d}'
        if not VinculacionDispositivo.objects.filter(codigo=codigo).exists():
            return codigo


class IniciarVinculacionView(APIView):
    """El dispositivo sin clave pide un código de 6 dígitos para mostrarlo en pantalla (vale 10 minutos)."""
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [IniciarThrottle]

    @extend_schema(tags=['dispositivo'], request=IdentificadorSerializer,
                   responses=inline_serializer('CodigoVinculacion', {
                       'codigo': serializers.CharField(), 'expira_en': serializers.IntegerField()}))
    def post(self, request):
        datos = IdentificadorSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        identificador = datos.validated_data['identificador']
        ahora = timezone.now()
        VinculacionDispositivo.objects.filter(expira__lt=ahora).delete()
        for _ in range(5):  # dos dispositivos pueden sacar el mismo código al mismo tiempo: se reintenta
            try:
                with transaction.atomic():
                    VinculacionDispositivo.objects.filter(identificador=identificador).delete()
                    vinculacion = VinculacionDispositivo.objects.create(
                        identificador=identificador, codigo=_codigo_libre(),
                        expira=ahora + timedelta(seconds=VinculacionDispositivo.VIGENCIA_SEGUNDOS))
                break
            except IntegrityError:
                continue
        else:
            raise ValidationError({'detail': 'No se pudo generar el código. Intenta de nuevo.'})
        return Response({'codigo': vinculacion.codigo, 'expira_en': VinculacionDispositivo.VIGENCIA_SEGUNDOS})


class EstadoVinculacionView(APIView):
    """El dispositivo consulta si ya escribieron su código en la web. Al vincularse recibe su clave esa única vez."""
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [EstadoThrottle]

    @extend_schema(tags=['dispositivo'], request=EstadoSerializer,
                   responses=inline_serializer('EstadoVinculacion', {
                       'estado': serializers.ChoiceField(['pendiente', 'vinculado', 'expirado']),
                       'clave': serializers.CharField(required=False)}))
    def post(self, request):
        datos = EstadoSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        with transaction.atomic():
            vinculacion = (VinculacionDispositivo.objects.select_for_update(of=('self',)).select_related('agente')
                           .filter(**datos.validated_data).first())
            if not vinculacion or vinculacion.expira < timezone.now():
                return Response({'estado': 'expirado'})
            if not vinculacion.agente:
                return Response({'estado': 'pendiente'})
            agente = vinculacion.agente
            clave = agente.generar_clave()
            agente.save(update_fields=['clave_hash'])
            vinculacion.delete()
        return Response({'estado': 'vinculado', 'clave': clave, 'ajustes': ajustes_de(agente)})


class VincularView(APIView):
    """La persona escribe en la web el código que muestra su dispositivo y lo vincula a su cuenta."""

    @extend_schema(request=CodigoSerializer, responses=AgenteSerializer)
    def post(self, request):
        datos = CodigoSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        with transaction.atomic():
            vinculacion = (VinculacionDispositivo.objects.select_for_update()
                           .filter(codigo=datos.validated_data['codigo'], expira__gte=timezone.now()).first())
            if not vinculacion:
                raise ValidationError({'codigo': ['El código no existe o ya venció. Reinicia el dispositivo para '
                                                  'ver uno nuevo.']})
            if vinculacion.agente_id:
                raise ValidationError({'codigo': ['Ese código ya se usó.']})
            identificador = vinculacion.identificador
            propio = Agente.objects.filter(usuario=request.user).first()
            ajeno = Agente.objects.filter(identificador_dispositivo=identificador).exclude(usuario=request.user)
            if ajeno.exists():
                raise ValidationError({'codigo': ['Ese dispositivo está vinculado a otra cuenta. Pide que lo '
                                                  'desvinculen primero.']})
            if propio and propio.identificador_dispositivo != identificador:
                raise ValidationError({'codigo': ['Ya tienes otro dispositivo vinculado. Desvincúlalo primero.']})
            # Si es el mismo dispositivo (por ejemplo, tras reinstalarlo) se conserva el agente y se le dará otra clave
            agente = propio or Agente.objects.create(usuario=request.user, identificador_dispositivo=identificador,
                                                     nombre='StickS3')
            vinculacion.agente = agente
            vinculacion.save(update_fields=['agente'])
        return Response(AgenteSerializer(agente).data)


class AjustesAgenteView(APIView):
    """Volumen y carita del dispositivo del usuario; el dispositivo los recibe en su siguiente señal de conexión."""

    @extend_schema(responses=AjustesSerializer)
    def get(self, request):
        return Response(AjustesSerializer(_agente_de(request.user)).data)

    @extend_schema(request=AjustesSerializer, responses=AjustesSerializer)
    def patch(self, request):
        agente = _agente_de(request.user)
        datos = AjustesSerializer(agente, data=request.data, partial=True)
        datos.is_valid(raise_exception=True)
        datos.save()
        return Response(datos.data)
