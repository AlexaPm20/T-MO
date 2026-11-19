import os
import secrets
from datetime import timedelta
from ipaddress import ip_address, ip_network

from django.db import IntegrityError, transaction
from django.http import HttpResponse
from django.utils import timezone
from django.utils.crypto import salted_hmac
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed, NotFound, PermissionDenied, ValidationError
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle, UserRateThrottle
from rest_framework.views import APIView

from comun.api import proyectos_visibles

from . import conversaciones, servicio, sintesis, voz
from .autenticacion import AutenticacionDispositivo
from .models import Agente, ConversacionAgente, PreferenciaAgente, TurnoAgente, VinculacionM5
from .serializers import AgenteSerializer

REDES_LAN = tuple(map(ip_network, ('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16')))


def privado(valor):
    try:
        direccion = ip_address(valor)
    except ValueError:
        return False
    return direccion.is_loopback or any(direccion in red for red in REDES_LAN)


def huella_codigo(codigo):
    return salted_hmac('tmo-m5-vinculacion', codigo, algorithm='sha256').hexdigest()


class TransporteM5(APIView):
    def initial(self, request, *args, **kwargs):
        if not request.is_secure():
            host = request.get_host().split(':', 1)[0]
            par = request.META.get('REMOTE_ADDR', '')
            if os.getenv('M5_PERMITIR_HTTP_LOCAL') != '1' or not (privado(host) and privado(par)):
                raise PermissionDenied('Usa HTTPS para conectar el dispositivo.')
        super().initial(request, *args, **kwargs)


class InicioThrottle(AnonRateThrottle):
    rate = '15/min'
    scope = 'm5_inicio'


class EstadoThrottle(AnonRateThrottle):
    rate = '180/min'
    scope = 'm5_estado'


class ReclamarThrottle(UserRateThrottle):
    rate = '10/min'
    scope = 'm5_reclamar'


class Identificador(serializers.Serializer):
    identificador = serializers.RegexField(r'(?i)^M5S3-[0-9a-f]{12}$', max_length=17)


class Reclamo(serializers.Serializer):
    codigo = serializers.RegexField(r'^[0-9]{8}$', max_length=8)
    nombre = serializers.CharField(max_length=80)


class Estado(serializers.Serializer):
    token = serializers.RegexField(r'^[A-Za-z0-9_-]{43}$', max_length=43)


class InicioM5(TransporteM5):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [InicioThrottle]

    def post(self, request):
        d = Identificador(data=request.data)
        d.is_valid(raise_exception=True)
        identificador = d.validated_data['identificador'].upper()
        ahora = timezone.now()
        VinculacionM5.objects.filter(expira__lte=ahora).delete()
        if Agente.objects.filter(identificador_dispositivo=identificador, clave_hash__isnull=False).exists():
            raise ValidationError('Desvincula este dispositivo de su cuenta anterior antes de vincularlo.')
        token = secrets.token_urlsafe(32)
        for _ in range(4):
            codigo = f'{secrets.randbelow(10**8):08d}'
            try:
                with transaction.atomic():
                    VinculacionM5.objects.create(identificador=identificador, codigo_hash=huella_codigo(codigo),
                                                 token_hash=Agente._hash(token), expira=ahora + timedelta(minutes=5))
            except IntegrityError:
                continue
            return Response({'codigo': codigo, 'token': token, 'segundos': 300}, status=201)
        raise ValidationError('No se pudo generar un código. Intenta de nuevo.')


class ReclamarM5(TransporteM5):
    permission_classes = [IsAuthenticated]
    throttle_classes = [ReclamarThrottle]

    @transaction.atomic
    def post(self, request):
        d = Reclamo(data=request.data)
        d.is_valid(raise_exception=True)
        pendiente = VinculacionM5.objects.select_for_update().filter(
            codigo_hash=huella_codigo(d.validated_data['codigo']), expira__gt=timezone.now(), agente__isnull=True,
        ).first()
        if not pendiente:
            raise NotFound('El código venció, es incorrecto o ya se utilizó.')
        try:
            with transaction.atomic():
                agente = Agente.objects.create(usuario=request.user, nombre=d.validated_data['nombre'], portatil=True,
                                               identificador_dispositivo=pendiente.identificador)
        except IntegrityError as error:
            raise ValidationError('La cuenta o el dispositivo ya tiene una vinculación. Desvincúlala primero.') from error
        pendiente.agente = agente
        pendiente.save(update_fields=['agente'])
        return Response(AgenteSerializer(agente).data, status=201)


class EstadoM5(TransporteM5):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [EstadoThrottle]

    @transaction.atomic
    def post(self, request):
        d = Estado(data=request.data)
        d.is_valid(raise_exception=True)
        pendiente = VinculacionM5.objects.select_for_update().filter(
            token_hash=Agente._hash(d.validated_data['token']), expira__gt=timezone.now(),
        ).first()
        if not pendiente:
            raise NotFound('La vinculación venció. Genera otro código.')
        if not pendiente.agente_id:
            return Response(status=204)
        agente = Agente.objects.select_for_update().filter(pk=pendiente.agente_id, clave_hash__isnull=True).first()
        if not agente:
            raise NotFound('La vinculación ya no está disponible.')
        clave = agente.generar_clave()
        agente.save(update_fields=['clave_hash'])
        pendiente.delete()
        servicio.marcar_conectado(agente)
        return Response({'identificador': agente.identificador_dispositivo, 'clave': clave},
                        headers={'Cache-Control': 'no-store'})


class ProyectoM5View(APIView):
    permission_classes = [IsAuthenticated]

    def put(self, request):
        proyecto_id = serializers.IntegerField(min_value=1, allow_null=True).run_validation(request.data.get('proyecto'))
        if proyecto_id is None:
            PreferenciaAgente.objects.filter(usuario=request.user).delete()
        else:
            proyecto = proyectos_visibles(request.user).filter(pk=proyecto_id, archivado=False).first()
            if not proyecto:
                raise NotFound('Selecciona un proyecto al que tengas acceso.')
            PreferenciaAgente.objects.update_or_create(usuario=request.user, defaults={'proyecto': proyecto})
        return Response(status=204)


class DispositivoM5(TransporteM5):
    authentication_classes = [AutenticacionDispositivo]
    permission_classes = [IsAuthenticated]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        if not request.auth.portatil:
            raise PermissionDenied('Vincula tu M5StickS3 con un código temporal.')


class ConexionM5(DispositivoM5):

    def post(self, request):
        Agente.objects.filter(pk=request.auth.pk, clave_hash=request.auth.clave_hash).update(
            estado_conexion=Agente.EstadoConexion.CONECTADO, ultima_conexion=timezone.now(),
        )
        return Response(status=204)


class VozM5(DispositivoM5):
    parser_classes = [MultiPartParser]
    throttle_classes = [voz.VozThrottle]

    def post(self, request):
        texto = voz.transcribir_peticion(request.data)
        with transaction.atomic():
            agente = Agente.objects.select_for_update().filter(pk=request.auth.pk,
                                                                clave_hash=request.auth.clave_hash).first()
            if not agente:
                raise AuthenticationFailed('Dispositivo desvinculado.')
            if not ConversacionAgente.objects.filter(pk=agente.conversacion_m5, usuario=request.user).exists():
                agente.conversacion_m5 = ConversacionAgente.objects.create(usuario=request.user, titulo='M5StickS3').pk
                agente.save(update_fields=['conversacion_m5'])
            conversacion = agente.conversacion_m5
        proyecto = PreferenciaAgente.objects.filter(
            usuario=request.user, proyecto__in=proyectos_visibles(request.user).filter(archivado=False),
        ).values_list('proyecto_id', flat=True).first()
        resultado = conversaciones.responder(request.user, str(conversacion), texto, None, proyecto, desde_m5=True)
        actualizados = Agente.objects.filter(pk=agente.pk, clave_hash=request.auth.clave_hash).update(
            estado_conexion=Agente.EstadoConexion.CONECTADO, ultima_conexion=timezone.now(),
        )
        if not actualizados:
            raise AuthenticationFailed('Dispositivo desvinculado.')
        return Response({'texto': texto, 'respuesta': resultado['respuesta'], 'turno_id': resultado['turno_id']})


class AudioM5Throttle(UserRateThrottle):
    scope = 'm5_audio'
    rate = '12/min'


class AudioM5(DispositivoM5):
    throttle_classes = [AudioM5Throttle]

    def get(self, request, turno_id):
        turno = TurnoAgente.objects.filter(
            pk=turno_id, conversacion_id=request.auth.conversacion_m5, conversacion__usuario=request.user,
        ).first()
        if not turno:
            raise NotFound('La respuesta no está disponible en este dispositivo.')
        wav = sintesis.sintetizar(turno.resultado.get('respuesta', ''))
        if not wav:
            return Response(status=204)
        return HttpResponse(wav, content_type='audio/wav',
                            headers={'Content-Length': str(len(wav)), 'Cache-Control': 'no-store'})

