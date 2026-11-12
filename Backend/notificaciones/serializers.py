from rest_framework import serializers

from .models import Notificacion


class NotificacionSerializer(serializers.ModelSerializer):
    """Serializa las notificaciones."""
    class Meta:
        model = Notificacion
        fields = ['id', 'tipo', 'mensaje', 'canal', 'leida', 'fecha_registro', 'enlace']
        read_only_fields = fields
