from drf_spectacular.utils import inline_serializer
from rest_framework import serializers

from .models import Agente, PeticionAgente


class AgenteSerializer(serializers.ModelSerializer):
    """Serializa el agente del usuario; la clave solo viaja al generarla (campo clave)."""
    tiene_clave = serializers.SerializerMethodField()

    class Meta:
        model = Agente
        fields = ['id', 'nombre', 'identificador_dispositivo', 'estado_conexion', 'ultima_conexion', 'fecha_registro',
                  'usuario', 'tiene_clave', 'volumen', 'carita']
        read_only_fields = ['estado_conexion', 'ultima_conexion', 'fecha_registro', 'usuario', 'volumen', 'carita']

    def get_tiene_clave(self, agente) -> bool:
        return bool(agente.clave_hash)

    def validate_identificador_dispositivo(self, valor):
        valor = valor.strip().upper()
        if Agente.objects.filter(identificador_dispositivo=valor).exists():
            raise serializers.ValidationError('Ese dispositivo ya está vinculado a otro usuario.')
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
    """Señal del dispositivo con los avisos que tiene por leer y sus ajustes (volumen y carita)."""
    avisos = AvisoDispositivoSerializer(many=True)
    ajustes = inline_serializer('AjustesDispositivo', {
        'volumen': serializers.IntegerField(), 'carita': serializers.CharField()})
    redes = serializers.ListField(child=serializers.DictField(), help_text='Cambios de red pendientes: '
                                  '[{accion: agregar, ssid, clave} | {accion: quitar, ssid}]')
    red_preferida = serializers.CharField(allow_null=True, help_text='Red elegida en la web; null: automática')
