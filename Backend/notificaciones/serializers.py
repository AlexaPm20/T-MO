from rest_framework import serializers

from .models import Notificacion


class NotificacionSerializer(serializers.ModelSerializer):
    """Serializa las notificaciones."""
    proyecto_nombre = serializers.CharField(source='proyecto.nombre', read_only=True, default=None)

    class Meta:
        model = Notificacion
        fields = ['id', 'tipo', 'mensaje', 'canal', 'leida', 'fecha_registro', 'enlace', 'proyecto', 'proyecto_nombre']
        read_only_fields = fields
