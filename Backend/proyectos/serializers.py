from rest_framework import serializers
from django.utils import timezone
from django.utils.html import strip_tags
from .html import limpiar_html_proyecto

from basedatos.models import (VistaActividadPorVencer, VistaCalendario, VistaCargaTrabajo, VistaDashboardProyecto,
                              VistaGastosPorCategoria, VistaMiembrosProyecto, VistaPresupuestoProyecto)

from .models import ArchivoProyecto, Equipo, Funcion, Gasto, Proyecto, UsuarioEquipo


class FuncionSerializer(serializers.ModelSerializer):
    """Serializa las funciones."""
    integrantes = serializers.IntegerField(source='num_integrantes', read_only=True)
    actividades = serializers.IntegerField(source='num_actividades', read_only=True)

    class Meta:
        model = Funcion
        fields = ['id', 'nombre', 'color', 'fecha_registro', 'integrantes', 'actividades']
        read_only_fields = ['fecha_registro']

    def validate_nombre(self, valor):
        valor = valor.strip()
        if Funcion.objects.filter(nombre__iexact=valor).exclude(pk=getattr(self.instance, 'pk', None)).exists():
            raise serializers.ValidationError('Esa función ya existe.')
        return valor


class ProyectoSerializer(serializers.ModelSerializer):
    """Serializa y valida los proyectos."""
    avance = serializers.DecimalField(max_digits=5, decimal_places=2, read_only=True)
    presupuesto = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=0, required=False)
    dias_alerta = serializers.IntegerField(min_value=1, max_value=365, required=False)

    class Meta:
        model = Proyecto
        fields = ['id', 'nombre', 'archivado', 'prioridad', 'objetivos', 'estado', 'presupuesto', 'fecha_inicio', 'fecha_fin',
                  'descripcion', 'dias_alerta', 'creado_por', 'avance']
        read_only_fields = ['creado_por', 'fecha_inicio']

    def validate_objetivos(self, valor):
        try:
            limpio = limpiar_html_proyecto(valor)
        except ValueError as error:
            raise serializers.ValidationError(str(error))
        if not strip_tags(limpio).replace('\xa0', ' ').strip():
            raise serializers.ValidationError('Agrega al menos un objetivo.')
        return limpio

    def validate_descripcion(self, valor):
        try:
            return limpiar_html_proyecto(valor)
        except ValueError as error:
            raise serializers.ValidationError(str(error))

    def validate(self, attrs):
        if self.instance is None:
            attrs['fecha_inicio'] = timezone.localdate()
            attrs['estado'] = Proyecto.Estado.PENDIENTE
        inicio = attrs.get('fecha_inicio', getattr(self.instance, 'fecha_inicio', None))
        fin = attrs.get('fecha_fin', getattr(self.instance, 'fecha_fin', None))
        if inicio and fin and fin < inicio:
            raise serializers.ValidationError({'fecha_fin': 'La fecha de fin no puede ser anterior a la de inicio.'})
        return attrs


class IntegranteSerializer(serializers.ModelSerializer):
    """Serializa un integrante de equipo."""
    class Meta:
        model = UsuarioEquipo
        fields = ['usuario', 'funcion']


class EquipoSerializer(serializers.ModelSerializer):
    """Serializa los equipos con sus integrantes."""
    integrantes = IntegranteSerializer(many=True, read_only=True)
    usuarios = serializers.ListField(child=serializers.IntegerField(), write_only=True, required=False)
    funcion = serializers.IntegerField(write_only=True, required=False)

    class Meta:
        model = Equipo
        fields = ['id', 'nombre', 'proyecto', 'fecha_registro', 'integrantes', 'usuarios', 'funcion']
        read_only_fields = ['fecha_registro']

    def validate(self, attrs):
        if attrs.get('usuarios') and not attrs.get('funcion'):
            raise serializers.ValidationError({'funcion': 'Elige la función inicial de los integrantes.'})
        return attrs

    def create(self, datos):
        usuarios, funcion = datos.pop('usuarios', []), datos.pop('funcion', None)
        equipo = super().create(datos)
        UsuarioEquipo.objects.bulk_create(
            [UsuarioEquipo(equipo=equipo, usuario_id=u, funcion_id=funcion) for u in dict.fromkeys(usuarios)])
        return equipo


class AgregarIntegranteSerializer(serializers.Serializer):
    """Datos para agregar un integrante a un equipo."""
    usuario = serializers.IntegerField()
    funcion = serializers.IntegerField()


class FuncionIntegranteSerializer(serializers.Serializer):
    """Datos para cambiar la función de un integrante."""
    funcion = serializers.IntegerField()


class GastoSerializer(serializers.ModelSerializer):
    """Serializa los gastos."""
    class Meta:
        model = Gasto
        fields = ['id', 'monto', 'concepto', 'detalles', 'fecha_registro', 'evidencia', 'categoria', 'fecha_gasto',
                  'proyecto', 'usuario']
        read_only_fields = ['fecha_registro', 'usuario']


class ArchivoProyectoSerializer(serializers.ModelSerializer):
    """Serializa los archivos del proyecto."""
    class Meta:
        model = ArchivoProyecto
        fields = ['id', 'nombre', 'tipo', 'url', 'fecha_registro', 'proyecto', 'usuario']
        read_only_fields = ['fecha_registro', 'usuario']


# ===================== Lecturas de las vistas SQL =====================

def de_vista(modelo):
    campos = [f.name for f in modelo._meta.concrete_fields]
    meta = type('Meta', (), {'model': modelo, 'fields': campos, 'read_only_fields': campos})
    return type(f'{modelo.__name__}Serializer', (serializers.ModelSerializer,), {'Meta': meta})


DashboardSerializer = de_vista(VistaDashboardProyecto)
CargaTrabajoSerializer = de_vista(VistaCargaTrabajo)
PorVencerSerializer = de_vista(VistaActividadPorVencer)
PresupuestoSerializer = de_vista(VistaPresupuestoProyecto)
GastosCategoriaSerializer = de_vista(VistaGastosPorCategoria)
CalendarioSerializer = de_vista(VistaCalendario)
MiembroProyectoSerializer = de_vista(VistaMiembrosProyecto)
