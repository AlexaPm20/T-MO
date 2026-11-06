"""Credenciales independientes del JWT web, aceptadas solo por las rutas del dispositivo."""
import hashlib
import secrets

from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema, inline_serializer
from drf_spectacular.extensions import OpenApiAuthenticationExtension
from rest_framework import authentication, serializers
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.response import Response
from rest_framework.views import APIView

from actividades.models import Actividad
from comun.api import proyectos_visibles
from .models import Agente


def huella(credencial):
    return hashlib.sha256(credencial.encode('utf-8')).hexdigest()


class AutenticacionDispositivo(authentication.BaseAuthentication):
    def authenticate_header(self, request):
        return 'Device'

    def authenticate(self, request):
        partes = authentication.get_authorization_header(request).split()
        if not partes or partes[0].lower() != b'device':
            return None
        if len(partes) != 2:
            raise AuthenticationFailed('Credencial de dispositivo inválida.')
        try:
            token = partes[1].decode('ascii')
        except UnicodeDecodeError:
            raise AuthenticationFailed('Credencial de dispositivo inválida.')
        if len(token) != 64:
            raise AuthenticationFailed('Credencial de dispositivo inválida.')
        agente = Agente.objects.select_related('usuario').filter(credencial_hash=huella(token)).first()
        if not agente or not agente.usuario.is_active:
            raise AuthenticationFailed('Dispositivo no autorizado.')
        return agente.usuario, agente


class EsquemaAutenticacionDispositivo(OpenApiAuthenticationExtension):
    target_class = AutenticacionDispositivo
    name = 'CredencialDispositivo'

    def get_security_definition(self, auto_schema):
        return {'type': 'apiKey', 'in': 'header', 'name': 'Authorization',
                'description': 'Device <credencial de 64 caracteres>; solo rutas /api/dispositivo/.'}


class CredencialDispositivoView(APIView):
    """El usuario web genera, rota o revoca la credencial de su propio dispositivo."""
    @extend_schema(request=None, responses=inline_serializer('CredencialDispositivo', {
        'credencial': serializers.CharField(), 'agente': serializers.IntegerField(),
    }))
    def post(self, request):
        agente = get_object_or_404(Agente, usuario=request.user)
        token = secrets.token_hex(32)
        agente.credencial_hash = huella(token)
        agente.save(update_fields=['credencial_hash'])
        respuesta = Response({'credencial': token, 'agente': agente.pk}, status=201)
        respuesta['Cache-Control'] = 'no-store'
        return respuesta

    @extend_schema(responses={204: None})
    def delete(self, request):
        Agente.objects.filter(usuario=request.user).update(credencial_hash=None, estado_conexion='desconectado')
        return Response(status=204)


class DispositivoView(APIView):
    authentication_classes = [AutenticacionDispositivo]


class LatidoView(DispositivoView):
    @extend_schema(request=None, responses=inline_serializer('LatidoDispositivo', {'ok': serializers.BooleanField()}))
    def post(self, request):
        Agente.objects.filter(pk=request.auth.pk).update(ultima_conexion=timezone.now(), estado_conexion='conectado')
        return Response({'ok': True})


class PendientesDispositivoView(DispositivoView):
    """Primera herramienta de consulta, sin interpretación de lenguaje natural."""
    @extend_schema(responses=inline_serializer('PendienteDispositivo', {
        'id': serializers.IntegerField(), 'titulo': serializers.CharField(),
        'proyecto_id': serializers.IntegerField(), 'fecha_limite': serializers.DateField(),
        'estado': serializers.CharField(),
    }, many=True))
    def get(self, request):
        actividades = Actividad.objects.filter(
            proyecto__in=proyectos_visibles(request.user), responsable=request.user,
        ).exclude(estado='terminada').order_by('fecha_limite', 'id')
        return Response(list(actividades.values('id', 'titulo', 'proyecto_id', 'fecha_limite', 'estado')[:100]))
