from datetime import timedelta

from django.utils import timezone
from drf_spectacular.contrib.rest_framework_simplejwt import SimpleJWTScheme
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.authentication import JWTAuthentication

from usuarios.models import Usuario

INTERVALO_ACTIVIDAD = timedelta(minutes=1)


class JWTConActividad(JWTAuthentication):
    """JWT que además anota el último uso de la web, como máximo una vez por minuto por usuario.

    Usa un UPDATE directo de una sola columna: no dispara los triggers de USUARIO (son de otras columnas).
    """

    def get_user(self, validated_token):
        usuario = super().get_user(validated_token)
        if not usuario.sesion_activa or validated_token.get('sv') != usuario.sesion_version:
            raise AuthenticationFailed({
                'detail': 'La sesión se abrió en otro navegador. Inicia sesión de nuevo.',
                'codigo': 'sesion_reemplazada',
            })
        return usuario

    def authenticate(self, request):
        resultado = super().authenticate(request)
        if resultado is not None:
            usuario = resultado[0]
            ahora = timezone.now()
            if usuario.ultima_actividad is None or ahora - usuario.ultima_actividad >= INTERVALO_ACTIVIDAD:
                Usuario.objects.filter(pk=usuario.pk).update(ultima_actividad=ahora)
                usuario.ultima_actividad = ahora
        return resultado


class EsquemaJWTConActividad(SimpleJWTScheme):
    """Documenta en Swagger la autenticación como el JWT normal (Bearer)."""
    target_class = 'comun.autenticacion.JWTConActividad'
