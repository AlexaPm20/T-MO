from rest_framework import serializers

from .models import ConjuntoDatos, Extraccion, ModeloAnalisis
from .servicio import ALGORITMOS, OBJETIVO, VARIABLES, confiabilidad_de


class ConjuntoDatosSerializer(serializers.ModelSerializer):
    """Serializa los conjuntos de datos."""

    class Meta:
        model = ConjuntoDatos
        fields = ['id', 'nombre', 'tipo', 'url', 'cantidad_registros', 'fecha_registro', 'extraccion']


class ExtraccionSerializer(serializers.ModelSerializer):
    """Serializa una extracción con sus conjuntos y la confiabilidad de su análisis."""

    conjuntos = ConjuntoDatosSerializer(many=True, read_only=True)
    confiabilidad = serializers.SerializerMethodField()

    class Meta:
        model = Extraccion
        fields = ['id', 'fuente', 'fecha_extraccion', 'tipos_datos', 'estructura', 'periodo_inicio', 'periodo_fin',
                  'cantidad_registros', 'fecha_registro', 'usuario', 'conjuntos', 'confiabilidad']

    def get_confiabilidad(self, extraccion) -> str | None:
        return confiabilidad_de(extraccion)


class NuevaExtraccionSerializer(serializers.Serializer):
    """Datos para crear una extracción."""

    periodo_inicio = serializers.DateField()
    periodo_fin = serializers.DateField()
    porcentaje_prueba = serializers.IntegerField(min_value=10, max_value=50, default=30)


class AnalizarSerializer(serializers.Serializer):
    """Datos para analizar en un paso."""

    periodo_inicio = serializers.DateField()
    periodo_fin = serializers.DateField()
    porcentaje_prueba = serializers.IntegerField(min_value=10, max_value=50, default=30)
    max_depth = serializers.IntegerField(min_value=2, max_value=8, default=4)
    n_clusters = serializers.IntegerField(min_value=2, max_value=8, default=4)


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


class ResumenSerializer(serializers.Serializer):
    """Resumen del dashboard de conocimiento."""

    extracciones = serializers.IntegerField()
    modelos = serializers.IntegerField()
    ultima_extraccion = ExtraccionSerializer(allow_null=True)
    supervisado = ModeloAnalisisSerializer(allow_null=True)
    no_supervisado = ModeloAnalisisSerializer(allow_null=True)
    conclusiones = serializers.ListField(child=serializers.CharField(), required=False)
    confiabilidad = serializers.CharField(allow_null=True, required=False)


class AlgoritmoSerializer(serializers.Serializer):
    """Describe un algoritmo disponible y sus parámetros."""

    clave = serializers.CharField()
    tipo = serializers.CharField()
    nombre = serializers.CharField()
    parametros = serializers.DictField()


class DatoOrigenSerializer(serializers.Serializer):
    """Una pregunta al agente ya preparada para una extracción."""

    preguntaId = serializers.IntegerField()
    mensaje = serializers.CharField()
    via = serializers.CharField()
    longitud = serializers.IntegerField()
    palabras = serializers.IntegerField()
    esPregunta = serializers.IntegerField()
    tieneNumero = serializers.IntegerField()
    mencionaFecha = serializers.IntegerField()
    verboAccion = serializers.IntegerField()
    palabraConsulta = serializers.IntegerField()
    contestaAlAgente = serializers.IntegerField()
    esAclaracion = serializers.IntegerField()
    hora = serializers.IntegerField()
    finDeSemana = serializers.IntegerField()
    canalWeb = serializers.IntegerField()
    canalConsola = serializers.IntegerField()
    canalVoz = serializers.IntegerField()
    requirio_ia = serializers.IntegerField()

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        # Las variables viven en el servicio; se declaran explícitamente para que Swagger las muestre.
        for nombre in VARIABLES:
            if nombre not in self.fields:
                self.fields[nombre] = serializers.IntegerField()
        if OBJETIVO not in self.fields:
            self.fields[OBJETIVO] = serializers.IntegerField()
