from drf_spectacular.utils import inline_serializer
from rest_framework import serializers

from .models import Agente, EscenaAgente, LADO_ESCENA, PeticionAgente


class AgenteSerializer(serializers.ModelSerializer):
    """Serializa el agente del usuario; la clave solo viaja al generarla (campo clave)."""
    tiene_clave = serializers.SerializerMethodField()
    firmware_disponible = serializers.SerializerMethodField()

    class Meta:
        model = Agente
        fields = ['id', 'nombre', 'identificador_dispositivo', 'estado_conexion', 'ultima_conexion', 'fecha_registro',
                  'usuario', 'tiene_clave', 'volumen', 'carita', 'fondo', 'color', 'animaciones', 'hora', 'zona_minutos',
                  'version_firmware', 'firmware_disponible', 'actualizar_pendiente', 'error_actualizacion']
        read_only_fields = ['estado_conexion', 'ultima_conexion', 'fecha_registro', 'usuario', 'volumen', 'carita',
                            'fondo', 'color', 'animaciones', 'hora', 'zona_minutos', 'version_firmware', 'actualizar_pendiente',
                            'error_actualizacion']

    def get_tiene_clave(self, agente) -> bool:
        return bool(agente.clave_hash)

    def get_firmware_disponible(self, agente) -> str:
        from . import firmware

        return firmware.version()

    def validate_identificador_dispositivo(self, valor):
        valor = valor.strip().upper()
        if Agente.objects.filter(identificador_dispositivo=valor).exists():
            raise serializers.ValidationError('Ese dispositivo ya está vinculado a otro usuario.')
        return valor


class EscenaAgenteSerializer(serializers.ModelSerializer):
    """Posición pública de un monito; el usuario siempre se toma de la sesión, no del cuerpo."""

    usuario_nombre = serializers.CharField(source='usuario.nombre_completo', read_only=True)

    class Meta:
        model = EscenaAgente
        fields = ['usuario', 'usuario_nombre', 'x', 'y', 'version_layout', 'pose', 'estado', 'globo', 'modo',
                  'mira', 'asiento', 'zona', 'lleva', 'celular', 'dormido', 'actualizado']
        read_only_fields = ['usuario', 'usuario_nombre', 'version_layout', 'actualizado']

    def validate_x(self, valor):
        if not 0 <= valor <= LADO_ESCENA:
            raise serializers.ValidationError(f'La posición x debe estar entre 0 y {LADO_ESCENA}.')
        return valor

    def validate_y(self, valor):
        if not 0 <= valor <= LADO_ESCENA:
            raise serializers.ValidationError(f'La posición y debe estar entre 0 y {LADO_ESCENA}.')
        return valor


class PeticionSerializer(serializers.ModelSerializer):
    """Serializa las peticiones al agente."""
    usuario_nombre = serializers.CharField(source='usuario.nombre_completo', read_only=True)

    class Meta:
        model = PeticionAgente
        fields = ['id', 'fecha_registro', 'comando', 'accion', 'estado', 'tipo', 'riesgo', 'respuesta', 'usuario',
                  'usuario_nombre', 'actividad', 'agente', 'reunion', 'canal']
        read_only_fields = fields


class ResolverSerializer(serializers.Serializer):
    """Datos para aprobar o rechazar una petición."""
    aprobar = serializers.BooleanField()
    respuesta = serializers.CharField(required=False, allow_blank=True)


class ClaveSerializer(serializers.Serializer):
    """Clave del dispositivo; se muestra una sola vez."""
    clave = serializers.CharField()


class EntradaSerializer(serializers.Serializer):
    """Lo que el usuario le dijo al agente, ya transcrito a texto."""
    texto = serializers.CharField(max_length=500)


class RespuestaAgenteSerializer(serializers.Serializer):
    """Respuesta del agente para leerla en voz alta y la petición que se guardó (null si no se entendió)."""
    respuesta = serializers.CharField()
    peticion = PeticionSerializer(allow_null=True)


class AvisoDispositivoSerializer(serializers.Serializer):
    """Aviso para que el dispositivo lo lea en voz alta."""
    id = serializers.IntegerField()
    tipo = serializers.CharField()
    mensaje = serializers.CharField()
    fecha = serializers.DateTimeField()


class ConexionSerializer(serializers.Serializer):
    """Respuesta a la señal del dispositivo: avisos por leer, ajustes, cambios de red, red preferida y actualización."""
    avisos = AvisoDispositivoSerializer(many=True)
    ajustes = inline_serializer('AjustesDispositivo', {
        'volumen': serializers.IntegerField(), 'carita': serializers.CharField(), 'fondo': serializers.CharField(),
        'color': serializers.CharField(), 'animaciones': serializers.BooleanField(), 'hora': serializers.BooleanField(),
        'zona_minutos': serializers.IntegerField(allow_null=True)})
    redes = serializers.ListField(child=serializers.DictField(), help_text='Cambios de red pendientes: '
                                  '[{accion: agregar, ssid, clave} | {accion: quitar, ssid}]')
    red_preferida = serializers.CharField(allow_null=True, help_text='Red elegida en la web; null: automática')
    actualizar = inline_serializer('ActualizarFirmware', {'version': serializers.CharField()}, allow_null=True,
                                   help_text='Si no es null, el Stick debe actualizar su firmware a esa versión')
    saludo_version = serializers.CharField(help_text='Versión del saludo de encendido; si cambia, el Stick lo descarga '
                                           'de nuevo (GET /api/dispositivo/saludo/)')
