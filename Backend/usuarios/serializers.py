from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.hashers import make_password
from django.db import transaction
from django.utils import timezone
from datetime import timedelta
from django.conf import settings
import hashlib
import hmac
from rest_framework import serializers
from rest_framework.exceptions import APIException, AuthenticationFailed
from rest_framework.validators import UniqueValidator
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer, TokenRefreshSerializer
from rest_framework_simplejwt.settings import api_settings
from rest_framework_simplejwt.tokens import RefreshToken

from .apariencia import (ACCESORIOS, ACCESORIOS_CABEZA, CABELLOS, CAMISAS, ESTILOS_LENTES, PANTALONES, PEINADOS,
                         PIELES, PRENDAS, TIPOS_PANTALON)
from .models import Usuario


class AparienciaSerializer(serializers.Serializer):
    """Apariencia del monito: los mismos valores que acepta la oficina en el frontend."""
    peinado = serializers.ChoiceField(choices=PEINADOS)
    piel = serializers.ChoiceField(choices=PIELES)
    cabello = serializers.ChoiceField(choices=CABELLOS)
    camisa = serializers.ChoiceField(choices=CAMISAS)
    pantalon = serializers.ChoiceField(choices=PANTALONES)
    lentes = serializers.BooleanField()
    prenda = serializers.ChoiceField(choices=PRENDAS, required=False, default='camisa')
    tipo_pantalon = serializers.ChoiceField(choices=TIPOS_PANTALON, required=False, default='largo')
    estilo_lentes = serializers.ChoiceField(choices=ESTILOS_LENTES, required=False)
    accesorios = serializers.ListField(child=serializers.ChoiceField(choices=ACCESORIOS), required=False, default=list)

    def validate(self, attrs):
        # Si una apariencia antigua no trae estilo, se deduce del booleano lentes.
        if 'estilo_lentes' not in attrs:
            attrs['estilo_lentes'] = 'cuadrados' if attrs.get('lentes') else 'ninguno'
        cabezas = [a for a in attrs.get('accesorios', []) if a in ACCESORIOS_CABEZA]
        if len(cabezas) > 1:
            raise serializers.ValidationError({'accesorios': 'Solo se puede usar un accesorio de cabeza a la vez.'})
        return attrs


class MembresiaSerializer(serializers.Serializer):
    """Equipo y proyecto de un usuario."""
    equipo_id = serializers.IntegerField()
    equipo = serializers.CharField(source='equipo.nombre')
    proyecto_id = serializers.IntegerField(source='equipo.proyecto_id')
    proyecto = serializers.CharField(source='equipo.proyecto.nombre')


class UsuarioSerializer(serializers.ModelSerializer):
    """Serializa y valida los usuarios."""
    nombre_completo = serializers.ReadOnlyField()
    membresias = MembresiaSerializer(many=True, read_only=True)

    class Meta:
        model = Usuario
        fields = ['id', 'nombre_pila', 'pri_ape', 'seg_ape', 'nombre_completo', 'correo', 'foto', 'estado',
                  'correo_verificado', 'debe_cambiar_password', 'admin_agente', 'apariencia', 'recibir_correos',
                  'membresias']
        read_only_fields = ['estado', 'correo_verificado', 'debe_cambiar_password', 'admin_agente', 'apariencia',
                            'recibir_correos']
        extra_kwargs = {'correo': {'validators': [UniqueValidator(
            Usuario.objects.all(), lookup='iexact', message='Ya existe un usuario con ese correo.')]}}

    def validate_correo(self, valor):
        return Usuario.objects.normalize_email(valor)


class PerfilSerializer(UsuarioSerializer):
    """Serializa el perfil del usuario actual: edita su nombre, apellidos y foto (el correo no cambia)."""

    class Meta(UsuarioSerializer.Meta):
        read_only_fields = [f for f in UsuarioSerializer.Meta.fields
                            if f not in ('nombre_pila', 'pri_ape', 'seg_ape', 'foto', 'recibir_correos')]

    def validate(self, attrs):
        for campo in ('nombre_pila', 'pri_ape'):
            if campo in attrs:
                attrs[campo] = attrs[campo].strip()
                if not attrs[campo]:
                    raise serializers.ValidationError({campo: 'Este campo es obligatorio.'})
        if 'seg_ape' in attrs:
            attrs['seg_ape'] = (attrs['seg_ape'] or '').strip() or None
        return attrs


class SesionActiva(APIException):
    status_code = 409
    default_detail = 'Esta cuenta ya está activa en otro dispositivo. Cierra sesión allí para poder entrar aquí.'


class CorreoNoVerificado(APIException):
    status_code = 403
    default_detail = 'Verifica tu correo antes de iniciar sesión.'


class LoginSerializer(TokenObtainPairSerializer):
    """Valida el login con correo y devuelve los tokens JWT; la cuenta debe tener el correo verificado."""

    default_error_messages = {'no_active_account': 'Correo o contraseña incorrectos, o la cuenta está inactiva.'}

    def validate(self, attrs):
        datos = super().validate(attrs)
        if not self.user.correo_verificado:
            raise CorreoNoVerificado({'detail': 'Verifica tu correo antes de iniciar sesión. Revisa tu bandeja de entrada.',
                                      'codigo': 'correo_no_verificado'})
        # Solo puede haber una sesión activa. Si ya hay otra, este intento se rechaza y la anterior sigue viva.
        with transaction.atomic():
            usuario = Usuario.objects.select_for_update().get(pk=self.user.pk)
            if usuario.sesion_activa:
                raise SesionActiva()
            usuario.sesion_version += 1
            usuario.sesion_activa = True
            usuario.sesion_codigo_hash = None
            usuario.sesion_codigo_expira = None
            usuario.save(update_fields=['sesion_version', 'sesion_activa', 'sesion_codigo_hash', 'sesion_codigo_expira'])
        self.user.sesion_version = usuario.sesion_version
        self.user.sesion_activa = True
        refresh = RefreshToken.for_user(self.user)
        refresh['sv'] = self.user.sesion_version
        access = refresh.access_token
        access['sv'] = self.user.sesion_version
        datos['access'] = str(access)
        datos['refresh'] = str(refresh)
        datos['usuario'] = UsuarioSerializer(self.user).data
        return datos


class RefreshConSesionSerializer(TokenRefreshSerializer):
    """Rechaza los refresh tokens de una sesión que fue reemplazada por otro navegador."""

    def validate(self, attrs):
        datos = super().validate(attrs)
        refresh = self.token_class(attrs['refresh'])
        usuario = Usuario.objects.filter(
            **{api_settings.USER_ID_FIELD: refresh.payload.get(api_settings.USER_ID_CLAIM)}).first()
        if not usuario or not usuario.sesion_activa or refresh.payload.get('sv') != usuario.sesion_version:
            raise AuthenticationFailed({
                'detail': 'La sesión se abrió en otro navegador. Inicia sesión de nuevo.',
                'codigo': 'sesion_reemplazada',
            })
        access = refresh.access_token
        access['sv'] = usuario.sesion_version
        datos['access'] = str(access)
        if 'refresh' in datos:
            nueva = self.token_class(datos['refresh'])
            nueva['sv'] = usuario.sesion_version
            datos['refresh'] = str(nueva)
        return datos


class CorreoSesionSerializer(serializers.Serializer):
    correo = serializers.EmailField()


class LiberarSesionSerializer(serializers.Serializer):
    correo = serializers.EmailField()
    codigo = serializers.CharField(min_length=6, max_length=6, trim_whitespace=True)


def crear_codigo_sesion(usuario):
    """Da el código para cerrar la sesión abierta. Mientras le queden más de 2 minutos, «Reenviar» manda el mismo
    código (sale de la firma del usuario, su sesión y el vencimiento), así cualquier correo recibido sigue sirviendo."""
    with transaction.atomic():
        actual = Usuario.objects.select_for_update().get(pk=usuario.pk)
        ahora = timezone.now()
        vigente = (actual.sesion_codigo_hash and actual.sesion_codigo_expira
                   and actual.sesion_codigo_expira - ahora > timedelta(minutes=2))
        if not vigente:
            actual.sesion_codigo_expira = ahora + timedelta(minutes=10)
            actual.sesion_codigo_intentos = 0
        firma = hmac.new(settings.SECRET_KEY.encode(),
                         f'{actual.pk}:{actual.sesion_version}:{actual.sesion_codigo_expira.isoformat()}'.encode(),
                         hashlib.sha256).digest()
        codigo = f'{int.from_bytes(firma[:8], "big") % 1_000_000:06d}'
        if not vigente:
            actual.sesion_codigo_hash = make_password(codigo)
            actual.save(update_fields=['sesion_codigo_hash', 'sesion_codigo_expira', 'sesion_codigo_intentos'])
    return codigo


class RegistroSerializer(serializers.ModelSerializer):
    """Datos para crear una cuenta; invitacion es el token del correo de invitación, si lo hay."""
    password = serializers.CharField(write_only=True)
    invitacion = serializers.CharField(write_only=True, required=False, allow_blank=True)

    class Meta:
        model = Usuario
        fields = ['nombre_pila', 'pri_ape', 'seg_ape', 'correo', 'password', 'invitacion']
        extra_kwargs = {'correo': {'validators': [UniqueValidator(
            Usuario.objects.all(), lookup='iexact', message='Ya existe una cuenta con ese correo.')]}}

    def validate_correo(self, valor):
        return Usuario.objects.normalize_email(valor)

    def validate(self, attrs):
        for campo in ('nombre_pila', 'pri_ape', 'seg_ape'):
            if isinstance(attrs.get(campo), str):
                attrs[campo] = attrs[campo].strip() or None
        if not attrs.get('nombre_pila'):
            raise serializers.ValidationError({'nombre_pila': 'Escribe tu nombre.'})
        if not attrs.get('pri_ape'):
            raise serializers.ValidationError({'pri_ape': 'Escribe tu primer apellido.'})
        try:
            validate_password(attrs['password'], Usuario(correo=attrs['correo'], nombre_pila=attrs['nombre_pila'],
                                                          pri_ape=attrs['pri_ape']))
        except Exception as error:
            raise serializers.ValidationError({'password': list(getattr(error, 'messages', [str(error)]))})
        return attrs


class VerificarSerializer(serializers.Serializer):
    """Token del enlace de verificación."""
    token = serializers.CharField()


def validar_nueva(password, usuario=None):
    try:
        validate_password(password, usuario)
    except Exception as error:
        raise serializers.ValidationError(list(getattr(error, 'messages', [str(error)])))
    return password


class CambiarPasswordSerializer(serializers.Serializer):
    """Datos para cambiar la contraseña."""
    actual = serializers.CharField(required=False, allow_blank=True)
    nueva = serializers.CharField()

    def validate(self, attrs):
        usuario = self.context['request'].user
        if not usuario.debe_cambiar_password and not usuario.check_password(attrs.get('actual') or ''):
            raise serializers.ValidationError({'actual': 'La contraseña actual no es correcta.'})
        validar_nueva(attrs['nueva'], usuario)
        return attrs


class RecuperarSerializer(serializers.Serializer):
    """Correo para solicitar la recuperación de contraseña."""
    correo = serializers.EmailField()


class RestablecerSerializer(serializers.Serializer):
    """Token y nueva contraseña para restablecerla."""
    uid = serializers.CharField()
    token = serializers.CharField()
    nueva = serializers.CharField()


class EstadoUsuarioSerializer(serializers.Serializer):
    """Datos para activar o desactivar una cuenta."""
    activo = serializers.BooleanField()
