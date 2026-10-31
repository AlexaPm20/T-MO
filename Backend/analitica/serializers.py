from rest_framework import serializers

from basedatos.models import VistaDatasetActividad
from proyectos.models import Proyecto

from .models import ConjuntoDatos, Extraccion, ModeloAnalisis
from .servicio import ALGORITMOS


class ConjuntoDatosSerializer(serializers.ModelSerializer):
    """Serializa los conjuntos de datos."""
    class Meta:
        model = ConjuntoDatos
        fields = ['id', 'nombre', 'tipo', 'url', 'cantidad_registros', 'fecha_registro', 'extraccion']


class ExtraccionSerializer(serializers.ModelSerializer):
    """Serializa una extracción con sus conjuntos."""
    conjuntos = ConjuntoDatosSerializer(many=True, read_only=True)

    class Meta:
        model = Extraccion
        fields = ['id', 'fuente', 'fecha_extraccion', 'tipos_datos', 'estructura', 'periodo_inicio', 'periodo_fin',
                  'cantidad_registros', 'fecha_registro', 'usuario', 'conjuntos']


class NuevaExtraccionSerializer(serializers.Serializer):
    """Datos para crear una extracción."""
    periodo_inicio = serializers.DateField()
    periodo_fin = serializers.DateField()
    proyecto = serializers.PrimaryKeyRelatedField(queryset=Proyecto.objects.all(), required=False, allow_null=True)
    porcentaje_prueba = serializers.IntegerField(min_value=10, max_value=50, default=30)


class ModeloAnalisisSerializer(serializers.ModelSerializer):
    """Serializa los modelos entrenados."""
    extraccion = serializers.IntegerField(source='conjunto_datos.extraccion_id', read_only=True)

    class Meta:
        model = ModeloAnalisis
        fields = ['id', 'nombre', 'tipo', 'algoritmo', 'parametros', 'metricas', 'version', 'fecha_entrenamiento',
                  'conjunto_datos', 'extraccion']


class EntrenarSerializer(serializers.Serializer):
    """Datos para entrenar un modelo."""
    extraccion = serializers.PrimaryKeyRelatedField(queryset=Extraccion.objects.all())
    algoritmo = serializers.ChoiceField(list(ALGORITMOS))
    parametros = serializers.DictField(required=False)
    nombre = serializers.CharField(required=False, allow_blank=True, max_length=150)


class ResumenSerializer(serializers.Serializer):
    """Resumen del dashboard analítico."""
    extracciones = serializers.IntegerField()
    modelos = serializers.IntegerField()
    ultima_extraccion = ExtraccionSerializer(allow_null=True)
    supervisado = ModeloAnalisisSerializer(allow_null=True)
    no_supervisado = ModeloAnalisisSerializer(allow_null=True)


class AlgoritmoSerializer(serializers.Serializer):
    """Describe un algoritmo disponible y sus parámetros."""
    clave = serializers.CharField()
    tipo = serializers.CharField()
    nombre = serializers.CharField()
    parametros = serializers.DictField()


class DatasetSerializer(serializers.ModelSerializer):
    """Serializa las filas del dataset de actividades."""
    class Meta:
        model = VistaDatasetActividad
        fields = '__all__'
