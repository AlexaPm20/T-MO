from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers
from rest_framework.validators import UniqueValidator
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from .models import Usuario


class MembresiaSerializer(serializers.Serializer):
    """Equipo, proyecto y función de un usuario."""
    equipo_id = serializers.IntegerField()
    equipo = serializers.CharField(source='equipo.nombre')
    proyecto_id = serializers.IntegerField(source='equipo.proyecto_id')
    proyecto = serializers.CharField(source='equipo.proyecto.nombre')
    funcion_id = serializers.IntegerField()


class UsuarioSerializer(serializers.ModelSerializer):
    """Serializa y valida los usuarios."""
    nombre_completo = serializers.ReadOnlyField()
    membresias = MembresiaSerializer(many=True, read_only=True)

    class Meta:
        model = Usuario
        fields = ['id', 'nombre_pila', 'pri_ape', 'seg_ape', 'nombre_completo', 'correo', 'foto', 'estado', 'rol',
                  'debe_cambiar_password', 'membresias']
        read_only_fields = ['estado', 'debe_cambiar_password']
        extra_kwargs = {'correo': {'validators': [UniqueValidator(
            Usuario.objects.all(), lookup='iexact', message='Ya existe un usuario con ese correo.')]}}

    def validate_correo(self, valor):
        return Usuario.objects.normalize_email(valor)


class PerfilSerializer(UsuarioSerializer):
    """Serializa el perfil del usuario actual."""

    class Meta(UsuarioSerializer.Meta):
        read_only_fields = [f for f in UsuarioSerializer.Meta.fields if f != 'foto']


class LoginSerializer(TokenObtainPairSerializer):
    """Valida el login con correo y devuelve los tokens JWT."""

    default_error_messages = {'no_active_account': 'Correo o contraseña incorrectos, o la cuenta está inactiva.'}

    def validate(self, attrs):
        datos = super().validate(attrs)
        datos['usuario'] = UsuarioSerializer(self.user).data
        return datos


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
