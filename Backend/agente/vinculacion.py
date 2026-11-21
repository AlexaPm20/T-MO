"""Vinculación del StickS3 desde la web y sus ajustes (volumen y carita), sin terminales ni claves pegadas a mano.

1. El Stick sin clave pide un código con su identificador (dispositivo/vincular/iniciar/) y lo muestra en pantalla.
2. La persona escribe el código en la web (agente/vincular/): el dispositivo queda ligado a su agente.
3. El Stick consulta (dispositivo/vincular/estado/) hasta recibir su clave, que se genera y entrega una sola vez.
"""
import base64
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

from . import firmware
from .models import Agente, VinculacionDispositivo
from .serializers import AgenteSerializer
from .servicio import SIN_SENAL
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


AJUSTES = ['volumen', 'carita', 'fondo', 'color', 'animaciones', 'hora', 'zona_minutos']
COLOR = r'^#[0-9A-Fa-f]{6}$'


class AjustesSerializer(serializers.ModelSerializer):
    fondo = serializers.RegexField(COLOR, required=False, error_messages={'invalid': 'Usa un color #RRGGBB.'})
    color = serializers.RegexField(COLOR, required=False, error_messages={'invalid': 'Usa un color #RRGGBB.'})

    class Meta:
        model = Agente
        fields = AJUSTES
        extra_kwargs = {'volumen': {'min_value': 0, 'max_value': 100},
                        'zona_minutos': {'min_value': -720, 'max_value': 840}}

    def validate_fondo(self, valor):
        return valor.upper()

    def validate_color(self, valor):
        return valor.upper()


def ajustes_de(agente):
    return {campo: getattr(agente, campo) for campo in AJUSTES}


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


def ligar(usuario, identificador, campo):
    """Liga el dispositivo a la cuenta (dentro de una transacción). Uno por cuenta; si es el mismo dispositivo (por
    ejemplo, tras reinstalarlo) se conserva el agente y sus ajustes."""
    propio = Agente.objects.select_for_update().filter(usuario=usuario).first()
    if Agente.objects.filter(identificador_dispositivo=identificador).exclude(usuario=usuario).exists():
        raise ValidationError({campo: ['Ese dispositivo está vinculado a otra cuenta. Pide que lo desvinculen primero.']})
    if propio and propio.identificador_dispositivo != identificador:
        raise ValidationError({campo: ['Ya tienes otro dispositivo vinculado. Desvincúlalo primero.']})
    return propio or Agente.objects.create(usuario=usuario, identificador_dispositivo=identificador, nombre='StickS3')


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
                raise ValidationError({'codigo': ['El código no existe o ya venció. Espera unos segundos: el '
                                                  'dispositivo mostrará uno nuevo.']})
            if vinculacion.agente_id:
                raise ValidationError({'codigo': ['Ese código ya se usó.']})
            agente = ligar(request.user, vinculacion.identificador, 'codigo')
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
        datos.save(ajustes_pendientes=True)
        return Response(datos.data)


MAX_REDES = 10  # las que el Stick guarda (IoT/micropython/tmo/interfaz.py)


class RedSerializer(serializers.Serializer):
    accion = serializers.ChoiceField(choices=['agregar', 'quitar', 'conectar', 'automatica'])
    ssid = serializers.CharField(max_length=32, trim_whitespace=False, required=False)
    clave = serializers.CharField(max_length=63, required=False, allow_blank=True, trim_whitespace=False)

    def validate_ssid(self, valor):
        if not valor.strip():
            raise serializers.ValidationError('Escribe el nombre de la red.')
        return valor

    def validate(self, datos):
        if datos['accion'] == 'automatica':
            return {'accion': 'automatica'}
        if not datos.get('ssid'):
            raise serializers.ValidationError({'ssid': 'Escribe el nombre de la red.'})
        if datos['accion'] == 'conectar':
            return {'accion': 'conectar', 'ssid': datos['ssid']}
        clave = datos.get('clave') or ''
        if datos['accion'] == 'agregar' and clave and len(clave) < 8:
            raise serializers.ValidationError({'clave': 'La contraseña de una red Wi-Fi tiene al menos 8 caracteres.'})
        if datos['accion'] == 'quitar':
            datos.pop('clave', None)
        return datos


def redes_de(agente):
    """Lo que la web muestra de la red del dispositivo. Nunca incluye contraseñas ni la IP."""
    return {
        'actual': agente.red_actual,
        'senal': agente.red_senal,
        'guardadas': agente.redes_guardadas or [],
        'pendientes': [{'accion': c['accion'], 'ssid': c['ssid']} for c in agente.redes_pendientes or []],
        'preferida': agente.red_preferida,
        'error': agente.red_error,
        'ultima_conexion': agente.ultima_conexion,
        'en_linea': bool(agente.ultima_conexion and timezone.now() - agente.ultima_conexion < SIN_SENAL),
    }


class RedesAgenteView(APIView):
    """Red Wi-Fi del dispositivo del usuario: a cuál está conectado, cuáles tiene guardadas, y agregar o quitar redes.
    Los cambios se entregan al dispositivo en segundos y la contraseña se borra del servidor al entregarla."""

    @extend_schema(responses=inline_serializer('RedesDispositivo', {
        'actual': serializers.CharField(allow_null=True), 'senal': serializers.IntegerField(allow_null=True),
        'guardadas': serializers.ListField(child=serializers.CharField()),
        'pendientes': serializers.ListField(child=serializers.DictField()),
        'preferida': serializers.CharField(allow_null=True), 'error': serializers.CharField(allow_null=True),
        'ultima_conexion': serializers.DateTimeField(allow_null=True), 'en_linea': serializers.BooleanField()}))
    def get(self, request):
        return Response(redes_de(_agente_de(request.user)))

    @extend_schema(request=RedSerializer)
    def post(self, request):
        datos = RedSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        cambio = datos.validated_data
        with transaction.atomic():
            agente = Agente.objects.select_for_update().get(pk=_agente_de(request.user).pk)
            guardadas = agente.redes_guardadas or []
            if cambio['accion'] in ('conectar', 'automatica'):
                por_agregar = {c['ssid'] for c in agente.redes_pendientes or [] if c['accion'] == 'agregar'}
                if cambio['accion'] == 'conectar' and cambio['ssid'] not in set(guardadas) | por_agregar:
                    raise ValidationError({'ssid': 'El dispositivo no tiene guardada esa red.'})
                agente.red_preferida = cambio.get('ssid')
                agente.red_error = None
                agente.ajustes_pendientes = True
                agente.save(update_fields=['red_preferida', 'red_error', 'ajustes_pendientes'])
                return Response(redes_de(agente))
            pendientes = [c for c in agente.redes_pendientes or [] if c['ssid'] != cambio['ssid']]
            if cambio['accion'] == 'agregar':
                nuevas = {c['ssid'] for c in pendientes if c['accion'] == 'agregar'}
                if cambio['ssid'] not in guardadas and len(set(guardadas) | nuevas) >= MAX_REDES:
                    raise ValidationError({'ssid': f'El dispositivo guarda hasta {MAX_REDES} redes. Quita una antes.'})
            elif cambio['ssid'] not in guardadas and not any(c['ssid'] == cambio['ssid'] for c in agente.redes_pendientes or []):
                raise ValidationError({'ssid': 'El dispositivo no tiene guardada esa red.'})
            agente.redes_pendientes = pendientes + [cambio]
            agente.ajustes_pendientes = True
            campos = ['redes_pendientes', 'ajustes_pendientes']
            if cambio['accion'] == 'quitar' and agente.red_preferida == cambio['ssid']:
                agente.red_preferida = agente.red_error = None  # sin esa red vuelve a la conexión automática
                campos += ['red_preferida', 'red_error']
            agente.save(update_fields=campos)
        return Response(redes_de(agente))


def senal_de_dispositivo(agente, cuerpo):
    """Señal periódica: guarda la red que reporta el dispositivo (y si no pudo conectarse a la preferida) y le entrega
    sus ajustes, los cambios de red pendientes (se borran del servidor en ese momento), la red preferida y, si la web
    pidió actualizarlo y su versión no es la vigente, «actualizar». También guarda la versión de firmware que reporta.
    Los campos con dos guiones bajos los agrega este módulo; el resto los manda el Stick."""
    cuerpo = cuerpo if isinstance(cuerpo, dict) else {}
    red = cuerpo.get('red') if isinstance(cuerpo.get('red'), dict) else None
    redes = cuerpo.get('redes')
    with transaction.atomic():
        agente = Agente.objects.select_for_update().get(pk=agente.pk)
        campos = ['ajustes_pendientes', 'redes_pendientes']
        if red is not None:
            agente.red_actual = str(red.get('ssid') or '')[:32] or None
            senal = red.get('senal')
            agente.red_senal = senal if isinstance(senal, int) and -127 <= senal <= 0 else None
            campos += ['red_actual', 'red_senal']
        if 'red_error' in cuerpo:
            error = cuerpo.get('red_error')
            agente.red_error = str(error)[:32] if error and error == agente.red_preferida else None
            campos.append('red_error')
        actual = firmware.version()
        if 'version' in cuerpo:
            agente.version_firmware = str(cuerpo.get('version') or '')[:12] or None
            campos.append('version_firmware')
            if agente.version_firmware == actual and agente.actualizar_pendiente:
                agente.actualizar_pendiente, agente.error_actualizacion = False, None
                campos += ['actualizar_pendiente', 'error_actualizacion']
        if cuerpo.get('error_actualizacion'):
            agente.error_actualizacion = str(cuerpo['error_actualizacion'])[:200]
            agente.actualizar_pendiente = False  # no se reintenta solo: la persona vuelve a pedirlo
            campos += ['error_actualizacion', 'actualizar_pendiente']
        if isinstance(redes, list):
            agente.redes_guardadas = [str(r)[:32] for r in redes if isinstance(r, str) and r][:MAX_REDES * 2]
            campos.append('redes_guardadas')
        cambios = agente.redes_pendientes or []
        agente.redes_pendientes = None
        agente.ajustes_pendientes = False
        agente.save(update_fields=campos)
    actualizar = ({'version': actual} if agente.actualizar_pendiente and agente.version_firmware != actual else None)
    from .saludo import version as version_saludo

    return {'ajustes': ajustes_de(agente), 'redes': cambios, 'red_preferida': agente.red_preferida,
            'actualizar': actualizar, 'saludo_version': version_saludo(agente)}


# ── Instalación desde la web (Web Serial) ─────────────────────────────────────────────────────────────────────────
class FirmwareView(APIView):
    """Archivos del firmware de T-MO para el instalador de la web: [{ruta, contenido (base64)}] y su versión."""

    @extend_schema(responses=inline_serializer('FirmwareStick', {
        'version': serializers.CharField(),
        'archivos': serializers.ListField(child=serializers.DictField())}))
    def get(self, request):
        lista = firmware.archivos()
        return Response({'version': firmware.version(lista), 'archivos': [
            {'ruta': ruta, 'contenido': base64.b64encode(contenido).decode()} for ruta, contenido in lista]})


class InstalarSerializer(serializers.Serializer):
    identificador = serializers.RegexField(r'^(?i:M5S3)-[0-9A-Fa-f]{8}$', error_messages={
        'invalid': 'Identificador de dispositivo inválido.'})


class InstalarView(APIView):
    """El instalador de la web leyó el identificador del chip: liga el Stick a la cuenta de quien instala y regresa
    la clave para escribirla en el Stick (se entrega solo esta vez; en el servidor queda su huella)."""

    @extend_schema(request=InstalarSerializer, responses=inline_serializer('StickInstalado', {
        'identificador': serializers.CharField(), 'clave': serializers.CharField(),
        'ajustes': serializers.DictField()}))
    def post(self, request):
        datos = InstalarSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        identificador = datos.validated_data['identificador'].upper()
        with transaction.atomic():
            agente = ligar(request.user, identificador, 'identificador')
            clave = agente.generar_clave()
            agente.save(update_fields=['clave_hash'])
            VinculacionDispositivo.objects.filter(identificador=identificador).delete()
        return Response({'identificador': identificador, 'clave': clave, 'ajustes': ajustes_de(agente)})


class ActualizarStickView(APIView):
    """Pide al Stick del usuario que se actualice por Wi-Fi a la versión vigente del firmware: la espera larga del
    Stick termina (205), su señal recibe «actualizar» y descarga los archivos."""

    @extend_schema(request=None, responses=AgenteSerializer)
    def post(self, request):
        with transaction.atomic():
            agente = Agente.objects.select_for_update().get(pk=_agente_de(request.user).pk)
            if not (agente.ultima_conexion and timezone.now() - agente.ultima_conexion < SIN_SENAL):
                raise ValidationError({'detail': 'El Stick no está en línea. Enciéndelo y vuelve a intentar.'})
            if agente.version_firmware == firmware.version():
                raise ValidationError({'detail': 'El Stick ya tiene la versión más reciente.'})
            agente.actualizar_pendiente, agente.error_actualizacion, agente.ajustes_pendientes = True, None, True
            agente.save(update_fields=['actualizar_pendiente', 'error_actualizacion', 'ajustes_pendientes'])
        return Response(AgenteSerializer(agente).data)
