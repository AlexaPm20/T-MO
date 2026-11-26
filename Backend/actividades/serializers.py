from django.utils import timezone
from rest_framework import serializers

from .models import Actividad, Entregable


class EntregableSerializer(serializers.ModelSerializer):
    """Serializa los entregables de una actividad."""
    class Meta:
        model = Entregable
        fields = ['id', 'nombre', 'tipo', 'url', 'fecha_registro', 'actividad', 'usuario']
        read_only_fields = ['fecha_registro', 'actividad', 'usuario']


class EntregableListaSerializer(serializers.ModelSerializer):
    """Entregable con la actividad y la persona que lo subió, para el módulo Archivos."""
    actividad = serializers.SerializerMethodField()
    usuario = serializers.SerializerMethodField()

    class Meta:
        model = Entregable
        fields = ['id', 'nombre', 'url', 'tipo', 'fecha_registro', 'actividad', 'usuario']

    def get_actividad(self, entregable):
        return {'id': entregable.actividad_id, 'titulo': entregable.actividad.titulo}

    def get_usuario(self, entregable):
        return {'id': entregable.usuario_id, 'nombre': entregable.usuario.nombre_completo,
                'foto': entregable.usuario.foto}


class EntregaSerializer(serializers.Serializer):
    """Archivos y enlaces que se entregan al marcar la actividad como terminada."""
    entregables = EntregableSerializer(many=True, required=False, default=list)

    def validate_entregables(self, valor):
        if len(valor) > 20:
            raise serializers.ValidationError('Entrega máximo 20 archivos o enlaces a la vez.')
        return [{'nombre': e['nombre'], 'tipo': e['tipo'], 'url': e['url']} for e in valor]


class ActividadSerializer(serializers.ModelSerializer):
    """Serializa y valida las actividades."""
    entregables = EntregableSerializer(many=True, read_only=True)
    comentarios = serializers.IntegerField(source='num_comentarios', read_only=True)
    vistas = serializers.IntegerField(source='num_vistas', read_only=True)

    class Meta:
        model = Actividad
        fields = ['id', 'titulo', 'descripcion', 'fecha_inicio', 'fecha_limite', 'fecha_registro', 'fecha_terminada', 'estado',
                  'prioridad', 'responsable', 'creado_por', 'proyecto', 'funcion', 'entregables', 'comentarios', 'vistas']
        read_only_fields = ['fecha_registro', 'fecha_terminada', 'estado', 'creado_por']

    def validate(self, attrs):
        # No se asignan actividades en fechas pasadas; al editar, una fecha pasada que no cambió se respeta
        hoy = timezone.localdate()
        pasadas = {campo: 'La fecha no puede ser anterior a hoy.' for campo in ('fecha_inicio', 'fecha_limite')
                   if campo in attrs and attrs[campo] < hoy
                   and (self.instance is None or attrs[campo] != getattr(self.instance, campo))}
        if pasadas:
            raise serializers.ValidationError(pasadas)
        inicio = attrs.get('fecha_inicio', getattr(self.instance, 'fecha_inicio', None))
        limite = attrs.get('fecha_limite', getattr(self.instance, 'fecha_limite', None))
        if inicio and limite and limite < inicio:
            raise serializers.ValidationError({'fecha_limite': 'La fecha límite no puede ser anterior a la de inicio.'})
        proyecto = attrs.get('proyecto', getattr(self.instance, 'proyecto', None))
        funcion = attrs.get('funcion', getattr(self.instance, 'funcion', None))
        if proyecto and funcion and funcion.proyecto_id != proyecto.pk:
            raise serializers.ValidationError({'funcion': 'Elige un área de trabajo de este proyecto.'})
        return attrs


class EstadoSerializer(serializers.Serializer):
    """Datos para cambiar el estado de una actividad."""
    estado = serializers.ChoiceField(Actividad.Estado.choices)
