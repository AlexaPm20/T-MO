import secrets

from django.conf import settings
from django.contrib.auth.tokens import default_token_generator
from django.core.mail import send_mail
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from drf_spectacular.utils import extend_schema
from rest_framework import generics, mixins, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenObtainPairView

from basedatos import procedimientos
from comun.api import LiderEscribe

from .models import Usuario
from .serializers import (CambiarPasswordSerializer, EstadoUsuarioSerializer, LoginSerializer, PerfilSerializer,
                          RecuperarSerializer, RestablecerSerializer, UsuarioSerializer, validar_nueva)


class LoginView(TokenObtainPairView):
    """Inicia sesión y devuelve los tokens JWT."""
    serializer_class = LoginSerializer


class PerfilView(generics.RetrieveUpdateAPIView):
    """Consulta y edita el perfil del usuario actual."""
    serializer_class = PerfilSerializer
    http_method_names = ['get', 'patch']

    def get_object(self):
        return self.request.user


class CambiarPasswordView(APIView):
    """Cambia la contraseña del usuario actual."""
    @extend_schema(request=CambiarPasswordSerializer, responses={204: None})
    def post(self, request):
        datos = CambiarPasswordSerializer(data=request.data, context={'request': request})
        datos.is_valid(raise_exception=True)
        request.user.set_password(datos.validated_data['nueva'])
        request.user.debe_cambiar_password = False
        request.user.save(update_fields=['password', 'debe_cambiar_password'])
        return Response(status=204)


class RecuperarPasswordView(APIView):
    """Envía el correo para recuperar la contraseña."""
    permission_classes = [AllowAny]
    authentication_classes = []

    @extend_schema(request=RecuperarSerializer, responses={204: None})
    def post(self, request):
        datos = RecuperarSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        usuario = Usuario.objects.filter(correo=Usuario.objects.normalize_email(datos.validated_data['correo']),
                                         estado='activo').first()
        if usuario:
            uid = urlsafe_base64_encode(force_bytes(usuario.pk))
            token = default_token_generator.make_token(usuario)
            enlace = f'{settings.FRONTEND_URL}/restablecer?uid={uid}&token={token}'
            send_mail('Recupera tu contraseña · Gestión de equipos',
                      f'Hola {usuario.nombre_pila}:\n\nPara crear una contraseña nueva entra a:\n{enlace}\n\n'
                      'Si no la solicitaste, ignora este correo.', None, [usuario.correo])
        return Response(status=204)


class RestablecerPasswordView(APIView):
    """Restablece la contraseña con el token del correo."""
    permission_classes = [AllowAny]
    authentication_classes = []

    @extend_schema(request=RestablecerSerializer, responses={204: None})
    def post(self, request):
        datos = RestablecerSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        try:
            usuario = Usuario.objects.get(pk=force_str(urlsafe_base64_decode(datos.validated_data['uid'])))
        except (ValueError, Usuario.DoesNotExist):
            usuario = None
        if usuario is None or not default_token_generator.check_token(usuario, datos.validated_data['token']):
            raise ValidationError({'detail': 'El enlace no es válido o ya expiró.'})
        validar_nueva(datos.validated_data['nueva'], usuario)
        usuario.set_password(datos.validated_data['nueva'])
        usuario.debe_cambiar_password = False
        usuario.save(update_fields=['password', 'debe_cambiar_password'])
        return Response(status=204)


class UsuarioViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin,
                     mixins.UpdateModelMixin, viewsets.GenericViewSet):
    """API de usuarios para el líder."""
    serializer_class = UsuarioSerializer
    permission_classes = [LiderEscribe]
    queryset = Usuario.objects.prefetch_related('membresias__equipo__proyecto').order_by('id')

    def perform_create(self, serializer):
        temporal = secrets.token_urlsafe(9)
        usuario = serializer.save(debe_cambiar_password=True)
        usuario.set_password(temporal)
        usuario.save(update_fields=['password'])
        send_mail('Tu cuenta en Gestión de equipos',
                  f'Hola {usuario.nombre_pila}:\n\nTu contraseña temporal es: {temporal}\n'
                  f'Inicia sesión en {settings.FRONTEND_URL} y cámbiala.', None, [usuario.correo])
        self.temporal = temporal

    def create(self, request, *args, **kwargs):
        respuesta = super().create(request, *args, **kwargs)
        if settings.DEBUG:
            respuesta.data['password_temporal'] = self.temporal
        return respuesta

    @extend_schema(request=EstadoUsuarioSerializer, responses=UsuarioSerializer)
    @action(detail=True, methods=['post'])
    def estado(self, request, pk=None):
        datos = EstadoUsuarioSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        procedimientos.cambiar_estado_usuario(self.get_object(), request.user, datos.validated_data['activo'])
        return Response(self.get_serializer(self.get_object()).data)
