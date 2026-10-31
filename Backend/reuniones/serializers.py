from django.db import transaction
from rest_framework import serializers

from .models import Reunion, UsuarioReunion


class ReunionSerializer(serializers.ModelSerializer):
    """Serializa y valida las reuniones."""
    participantes = serializers.ListField(child=serializers.IntegerField(), required=False, write_only=True)

    class Meta:
        model = Reunion
        fields = ['id', 'titulo', 'fecha', 'hora', 'modalidad', 'notas', 'fecha_registro', 'estado', 'proyecto',
                  'creado_por', 'participantes']
        read_only_fields = ['fecha_registro', 'estado', 'creado_por']

    def to_representation(self, reunion):
        datos = super().to_representation(reunion)
        datos['participantes'] = [p.usuario_id for p in reunion.participantes.all()]
        return datos

    @transaction.atomic
    def create(self, datos):
        participantes = datos.pop('participantes', [])
        reunion = super().create(datos)
        reunion.refresh_from_db(fields=['estado'])
        UsuarioReunion.objects.bulk_create(
            [UsuarioReunion(reunion=reunion, usuario_id=u) for u in dict.fromkeys([reunion.creado_por_id, *participantes])])
        return reunion


class DecisionSerializer(serializers.Serializer):
    """Datos para aprobar o rechazar una reunión."""
    aprobar = serializers.BooleanField()
