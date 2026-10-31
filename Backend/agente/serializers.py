from rest_framework import serializers

from .models import Agente, PeticionAgente


class AgenteSerializer(serializers.ModelSerializer):
    """Serializa el agente del usuario."""
    class Meta:
        model = Agente
        fields = ['id', 'nombre', 'identificador_dispositivo', 'estado_conexion', 'ultima_conexion', 'fecha_registro',
                  'usuario']
        read_only_fields = ['estado_conexion', 'ultima_conexion', 'fecha_registro', 'usuario']

    def validate_identificador_dispositivo(self, valor):
        valor = valor.strip().upper()
        if Agente.objects.filter(identificador_dispositivo=valor).exists():
            raise serializers.ValidationError('Ese dispositivo ya está vinculado a otro usuario.')
        return valor


class PeticionSerializer(serializers.ModelSerializer):
    """Serializa las peticiones al agente."""
    class Meta:
        model = PeticionAgente
        fields = ['id', 'fecha_registro', 'comando', 'accion', 'estado', 'tipo', 'respuesta', 'usuario', 'actividad',
                  'agente', 'reunion']
        read_only_fields = fields


class ResolverSerializer(serializers.Serializer):
    """Datos para aprobar o rechazar una petición."""
    aprobar = serializers.BooleanField()
    respuesta = serializers.CharField(required=False, allow_blank=True)
