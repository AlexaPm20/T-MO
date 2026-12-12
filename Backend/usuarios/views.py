
from django.conf import settings
from django.contrib.auth.hashers import check_password
from django.db import transaction
from django.contrib.auth.tokens import default_token_generator
from django.utils.encoding import force_bytes, force_str
from django.utils import timezone
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import generics, mixins, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from basedatos import procedimientos
from comun.api import proyectos_visibles
from comun.correo import DIAS_INVITACION, DIAS_VERIFICACION, enlace, enviar, firmar, leer_token
from notificaciones.models import Notificacion
from proyectos.consultas import proyectos_con_rol
from proyectos.models import Invitacion
from proyectos.serializers import ProyectoSerializer

from .models import Usuario
from .serializers import (AparienciaSerializer, CambiarPasswordSerializer, EstadoUsuarioSerializer, LoginSerializer,
                          CorreoSesionSerializer, LiberarSesionSerializer, PerfilSerializer, RecuperarSerializer,
                          RefreshConSesionSerializer, RegistroSerializer, RestablecerSerializer, UsuarioSerializer,
                          VerificarSerializer, crear_codigo_sesion, validar_nueva)

SAL_VERIFICAR = 'verificar-correo'


def enviar_verificacion(usuario):
    """Correo con el enlace para verificar la cuenta; devuelve el enlace."""
    destino = enlace('/verificar', token=firmar({'u': usuario.pk, 'c': usuario.correo}, SAL_VERIFICAR))
    enviar(usuario.correo, 'Activa tu cuenta',
           ["Soy Tmo-T AI. Para terminar de crear tu cuenta en T'MO, confirma tu correo."],
           nombre=usuario.nombre_pila, boton=('Activar mi cuenta', destino),
           nota=f'El enlace vence en {DIAS_VERIFICACION} días. Si no creaste esta cuenta, ignora este correo.',
           motivo="Recibes este correo porque se creó una cuenta de T'MO con esta dirección.")
    return destino


class LoginView(TokenObtainPairView):
    """Inicia sesión y devuelve los tokens JWT."""
    serializer_class = LoginSerializer


class RefreshConSesionView(TokenRefreshView):
    """Renueva el acceso solo si la sesión sigue siendo la del navegador actual."""
    serializer_class = RefreshConSesionSerializer


class LogoutView(APIView):
    """Cierra la sesión activa en el servidor; sus tokens dejan de servir."""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        with transaction.atomic():
            usuario = Usuario.objects.select_for_update().get(pk=request.user.pk)
            usuario.sesion_activa = False
            usuario.sesion_version += 1
            usuario.sesion_codigo_hash = None
            usuario.sesion_codigo_expira = None
            usuario.save(update_fields=['sesion_activa', 'sesion_version', 'sesion_codigo_hash', 'sesion_codigo_expira'])
        return Response(status=204)


class CodigoSesionView(APIView):
    """Envía un código al correo para liberar una sesión abierta en otro dispositivo."""
    permission_classes = [AllowAny]
    authentication_classes = []

    @extend_schema(request=CorreoSesionSerializer, responses={204: None})
    def post(self, request):
        datos = CorreoSesionSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        correo = Usuario.objects.normalize_email(datos.validated_data['correo'])
        usuario = Usuario.objects.filter(correo=correo, estado=Usuario.Estado.ACTIVO, sesion_activa=True).first()
        if not usuario:
            return Response({'detail': 'La sesión anterior ya está cerrada. Intenta iniciar sesión de nuevo.',
                             'codigo': 'sesion_cerrada'}, status=409)
        codigo = crear_codigo_sesion(usuario)
        enviado = enviar(usuario.correo, "Libera tu sesión de T'MO",
                         ['Recibimos una solicitud para cerrar la sesión activa de tu cuenta en otro dispositivo.',
                          'Usa este código en la pantalla de inicio de sesión. Vence en 10 minutos.'],
                         nombre=usuario.nombre_pila, datos=[('Código', codigo)],
                         nota='Si no solicitaste esto, ignora el mensaje: la sesión anterior sigue abierta.',
                         motivo='Recibes este correo porque se intentó acceder a tu cuenta desde otro dispositivo.')
        if not enviado:
            return Response({'detail': 'No se pudo enviar el código. Intenta de nuevo en unos minutos.',
                             'codigo': 'correo_fallido'}, status=503)
        return Response(status=204)


MAX_INTENTOS_CODIGO = 5  # fallos seguidos antes de anular el código (evita adivinarlo)


class LiberarSesionView(APIView):
    """Cierra la sesión anterior después de validar el código enviado al correo."""
    permission_classes = [AllowAny]
    authentication_classes = []

    @extend_schema(request=LiberarSesionSerializer, responses={204: None})
    def post(self, request):
        datos = LiberarSesionSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        correo = Usuario.objects.normalize_email(datos.validated_data['correo'])
        with transaction.atomic():
            usuario = Usuario.objects.select_for_update().filter(correo=correo, estado=Usuario.Estado.ACTIVO).first()
            if not usuario or not usuario.sesion_activa:
                error = 'La sesión anterior ya está cerrada. Intenta iniciar sesión de nuevo.'
            elif not usuario.sesion_codigo_hash or not usuario.sesion_codigo_expira or usuario.sesion_codigo_expira < timezone.now():
                error = 'El código ya venció. Pide uno nuevo con «Reenviar».'
            elif not check_password(datos.validated_data['codigo'], usuario.sesion_codigo_hash):
                usuario.sesion_codigo_intentos += 1
                campos = ['sesion_codigo_intentos']
                if usuario.sesion_codigo_intentos >= MAX_INTENTOS_CODIGO:
                    usuario.sesion_codigo_hash = usuario.sesion_codigo_expira = None
                    campos += ['sesion_codigo_hash', 'sesion_codigo_expira']
                    error = 'Demasiados intentos. Pide un código nuevo con «Reenviar».'
                else:
                    error = 'El código no coincide. Revisa el correo más reciente de «Libera tu sesión de T\'MO».'
                usuario.save(update_fields=campos)
            else:
                error = None
                usuario.sesion_activa = False
                usuario.sesion_version += 1
                usuario.sesion_codigo_hash = None
                usuario.sesion_codigo_expira = None
                usuario.sesion_codigo_intentos = 0
                usuario.save(update_fields=['sesion_activa', 'sesion_version', 'sesion_codigo_hash',
                                            'sesion_codigo_expira', 'sesion_codigo_intentos'])
        if error:
            raise ValidationError({'codigo': error})
        return Response(status=204)


class RegistroView(APIView):
    """Crea una cuenta. Si viene de una invitación a ese mismo correo, queda verificada y la invitación aceptada (crear la
    cuenta desde el enlace es aceptarla): entra directo al proyecto. Si no, se envía el enlace de verificación."""
    permission_classes = [AllowAny]
    authentication_classes = []

    @extend_schema(request=RegistroSerializer, responses={201: inline_serializer('Registro', {
        'correo': serializers.EmailField(), 'verificado': serializers.BooleanField(),
        'proyecto': serializers.IntegerField(allow_null=True)})})
    def post(self, request):
        datos = RegistroSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        invitacion = leer_token(datos.validated_data.pop('invitacion', ''), 'invitacion', DIAS_INVITACION)
        password = datos.validated_data.pop('password')
        verificado = bool(invitacion and invitacion.get('c') == datos.validated_data['correo'])
        with transaction.atomic():
            usuario = Usuario.objects.create_user(password=password, debe_cambiar_password=False,
                                                  correo_verificado=verificado, **datos.validated_data)
            proyecto = verificado and self._aceptar_invitacion(invitacion['i'], usuario)
        respuesta = {'correo': usuario.correo, 'verificado': verificado, 'proyecto': proyecto or None}
        if not verificado:
            destino = enviar_verificacion(usuario)
            if settings.DEBUG:
                respuesta['enlace'] = destino
        return Response(respuesta, status=201)

    @staticmethod
    def _aceptar_invitacion(invitacion_id, usuario):
        """Acepta la invitación del enlace si sigue pendiente; regresa el id de su proyecto."""
        invitacion = Invitacion.objects.filter(pk=invitacion_id, correo=usuario.correo,
                                               estado=Invitacion.Estado.PENDIENTE).first()
        if not invitacion:
            return None  # cancelada o ya respondida: la cuenta se crea igual, sin proyecto
        procedimientos.responder_invitacion(invitacion, usuario, True)
        return invitacion.proyecto_id


class VerificarCorreoView(APIView):
    """Marca el correo como verificado con el token del enlace."""
    permission_classes = [AllowAny]
    authentication_classes = []

    @extend_schema(request=VerificarSerializer, responses={204: None})
    def post(self, request):
        datos = VerificarSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        token = leer_token(datos.validated_data['token'], SAL_VERIFICAR, DIAS_VERIFICACION)
        usuario = token and Usuario.objects.filter(pk=token.get('u'), correo=token.get('c')).first()
        if not usuario:
            raise ValidationError({'detail': 'El enlace no es válido o ya venció. Pide uno nuevo desde el inicio de sesión.'})
        if not usuario.correo_verificado:
            usuario.correo_verificado = True
            usuario.save(update_fields=['correo_verificado'])
        return Response(status=204)


class ReenviarVerificacionView(APIView):
    """Vuelve a enviar el enlace de verificación (responde igual exista o no la cuenta)."""
    permission_classes = [AllowAny]
    authentication_classes = []

    @extend_schema(request=RecuperarSerializer, responses={204: None})
    def post(self, request):
        datos = RecuperarSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        usuario = Usuario.objects.filter(correo=Usuario.objects.normalize_email(datos.validated_data['correo']),
                                         correo_verificado=False, estado='activo').first()
        if usuario:
            enviar_verificacion(usuario)
        return Response(status=204)


class PerfilView(generics.RetrieveUpdateAPIView):
    """Consulta y edita el perfil del usuario actual."""
    serializer_class = PerfilSerializer
    http_method_names = ['get', 'patch']

    def get_object(self):
        return self.request.user


class BootstrapView(APIView):
    """Datos mínimos para arrancar la app en una sola petición: usuario, proyectos y avisos sin leer."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        proyectos = ProyectoSerializer(proyectos_con_rol(request.user), many=True, context={'request': request}).data
        no_leidas = Notificacion.objects.filter(
            usuario=request.user, canal=Notificacion.Canal.APP, leida=False).count()
        respuesta = Response({'usuario': PerfilSerializer(request.user).data,
                              'proyectos': proyectos,
                              'no_leidas': no_leidas})
        respuesta['Cache-Control'] = 'private, no-store'
        return respuesta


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


class AparienciaView(APIView):
    """Guarda la apariencia del monito de la persona autenticada; {"apariencia": null} vuelve a la automática."""

    permission_classes = [IsAuthenticated]

    @extend_schema(request=AparienciaSerializer, responses={200: inline_serializer('AparienciaRespuesta', {
        'apariencia': AparienciaSerializer(allow_null=True),
    })})
    def patch(self, request):
        datos = request.data.get('apariencia', request.data) if 'apariencia' in request.data else request.data
        if datos is None:
            request.user.apariencia = None
            request.user.save(update_fields=['apariencia'])
            return Response({'apariencia': None})
        # Se combina antes de validar para que un PATCH parcial conserve lo guardado y para que los valores por
        # defecto de los campos nuevos solo se apliquen cuando todavía no hay uno elegido.
        anterior = request.user.apariencia if isinstance(request.user.apariencia, dict) else {}
        combinados = {**anterior, **datos} if isinstance(datos, dict) else datos
        apariencia = AparienciaSerializer(data=combinados)
        apariencia.is_valid(raise_exception=True)
        request.user.apariencia = apariencia.validated_data
        request.user.save(update_fields=['apariencia'])
        return Response({'apariencia': request.user.apariencia})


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
            enviar(usuario.correo, 'Crea una contraseña nueva',
                   ['Recibí una solicitud para cambiar tu contraseña de T\'MO.'],
                   nombre=usuario.nombre_pila, boton=('Crear contraseña nueva', enlace),
                   nota='Si no fuiste tú, ignora este correo: tu contraseña no cambia.',
                   motivo='Recibes este correo porque alguien pidió recuperar la contraseña de esta cuenta.')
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


class UsuarioViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    """Personas con las que comparto algún proyecto. Las cuentas se crean con el registro y se suman por invitación."""
    serializer_class = UsuarioSerializer
    permission_classes = [IsAuthenticated]
    queryset = Usuario.objects.none()

    def get_queryset(self):
        return (Usuario.objects.filter(participaciones__proyecto__in=proyectos_visibles(self.request.user))
                .distinct().prefetch_related('membresias__equipo__proyecto').order_by('id'))

    @extend_schema(request=EstadoUsuarioSerializer, responses=UsuarioSerializer)
    @action(detail=True, methods=['post'])
    def estado(self, request, pk=None):
        datos = EstadoUsuarioSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        procedimientos.cambiar_estado_usuario(self.get_object(), request.user, datos.validated_data['activo'])
        return Response(self.get_serializer(self.get_object()).data)
