from rest_framework import serializers

from .models import Incidente


class IncidenteSerializer(serializers.ModelSerializer):
    """Serializa los incidentes."""
    class Meta:
        model = Incidente
        fields = ['id', 'nombre', 'descripcion', 'contenido', 'estado', 'fecha_registro', 'evidencia', 'prioridad',
                  'reportado_por', 'equipo', 'actividad']
        read_only_fields = ['estado', 'fecha_registro', 'reportado_por']


class EstadoIncidenteSerializer(serializers.Serializer):
    """Datos para cambiar el estado de un incidente."""
    estado = serializers.ChoiceField(Incidente.Estado.choices)
