from rest_framework import serializers

from .models import Actividad, Entregable


class EntregableSerializer(serializers.ModelSerializer):
    """Serializa los entregables de una actividad."""
    class Meta:
        model = Entregable
        fields = ['id', 'nombre', 'tipo', 'url', 'fecha_registro', 'actividad', 'usuario']
        read_only_fields = ['fecha_registro', 'actividad', 'usuario']


class ActividadSerializer(serializers.ModelSerializer):
    """Serializa y valida las actividades."""
    entregables = EntregableSerializer(many=True, read_only=True)
    comentarios = serializers.IntegerField(source='num_comentarios', read_only=True)

    class Meta:
        model = Actividad
        fields = ['id', 'titulo', 'descripcion', 'fecha_inicio', 'fecha_limite', 'fecha_registro', 'fecha_terminada', 'estado',
                  'prioridad', 'responsable', 'creado_por', 'proyecto', 'funcion', 'entregables', 'comentarios']
        read_only_fields = ['fecha_registro', 'fecha_terminada', 'estado', 'creado_por']

    def validate(self, attrs):
        inicio = attrs.get('fecha_inicio', getattr(self.instance, 'fecha_inicio', None))
        limite = attrs.get('fecha_limite', getattr(self.instance, 'fecha_limite', None))
        if inicio and limite and limite < inicio:
            raise serializers.ValidationError({'fecha_limite': 'La fecha límite no puede ser anterior a la de inicio.'})
        return attrs


class EstadoSerializer(serializers.Serializer):
    """Datos para cambiar el estado de una actividad."""
    estado = serializers.ChoiceField(Actividad.Estado.choices)
