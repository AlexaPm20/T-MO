from rest_framework import serializers

from .models import Incidente


class IncidenteSerializer(serializers.ModelSerializer):
    """Serializa los incidentes; reportado_por_nombre sirve aunque esa persona ya no esté en el proyecto."""
    reportado_por_nombre = serializers.CharField(source='reportado_por.nombre_completo', read_only=True)
    descripcion = serializers.CharField(max_length=100, trim_whitespace=True)
    contenido = serializers.CharField(max_length=200, allow_blank=True, allow_null=True, required=False,
                                      trim_whitespace=True)

    class Meta:
        model = Incidente
        fields = ['id', 'nombre', 'descripcion', 'contenido', 'estado', 'fecha_registro', 'evidencia', 'prioridad',
                  'reportado_por', 'reportado_por_nombre', 'equipo', 'actividad', 'archivado']
        read_only_fields = ['estado', 'fecha_registro', 'reportado_por', 'archivado']

    def validate_evidencia(self, valor):
        if valor is not None and not str(valor).strip():
            raise serializers.ValidationError('La evidencia no puede ir vacía.')
        return valor


class EvidenciaIncidenteSerializer(serializers.Serializer):
    """Adjunta la evidencia de un incidente que se reportó sin ella."""
    evidencia = serializers.URLField()


class ArchivarSerializer(serializers.Serializer):
    """Archiva (true) o desarchiva (false) un registro."""
    archivado = serializers.BooleanField(default=True)


class EstadoIncidenteSerializer(serializers.Serializer):
    """Datos para cambiar el estado de un incidente."""
    estado = serializers.ChoiceField(Incidente.Estado.choices)
