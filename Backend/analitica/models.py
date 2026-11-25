from django.conf import settings
from django.db import models
from django.db.models import F, Q
from django.db.models.functions import Now

from comun.modelos import DB_RESTRICT, check_choices


class Extraccion(models.Model):
    """Extracción de preguntas al agente en un periodo para el análisis de conocimiento."""

    fuente = models.CharField(max_length=150)
    fecha_extraccion = models.DateTimeField(db_default=Now(), db_column='fechaExtraccion')
    tipos_datos = models.JSONField(db_column='tiposDatos')
    estructura = models.JSONField(null=True, blank=True)
    periodo_inicio = models.DateField(db_column='periodoInicio')
    periodo_fin = models.DateField(db_column='periodoFin')
    cantidad_registros = models.IntegerField(db_column='cantidadRegistros')
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    usuario = models.ForeignKey(settings.AUTH_USER_MODEL, DB_RESTRICT, db_column='usuarioId',
                                related_name='extracciones')

    class Meta:
        db_table = 'EXTRACCION'
        constraints = [
            models.CheckConstraint(condition=Q(periodo_fin__gte=F('periodo_inicio')), name='ck_extraccion_periodo'),
            models.CheckConstraint(condition=Q(cantidad_registros__gte=0), name='ck_extraccion_cantidad'),
        ]


class TipoConjuntoDatos(models.TextChoices):
    """Tipos de conjunto: objetivo, entrenamiento y prueba."""
    OBJETIVO = 'objetivo', 'Objetivo'
    ENTRENAMIENTO = 'entrenamiento', 'Entrenamiento'
    PRUEBA = 'prueba', 'Prueba'


class ConjuntoDatos(models.Model):
    """Archivo CSV generado por una extracción de preguntas."""

    Tipo = TipoConjuntoDatos
    nombre = models.CharField(max_length=150)
    tipo = models.CharField(max_length=15, choices=Tipo)
    url = models.CharField(max_length=500)
    cantidad_registros = models.IntegerField(db_column='cantidadRegistros')
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    extraccion = models.ForeignKey(Extraccion, models.DB_CASCADE, db_column='extraccionId', related_name='conjuntos')

    class Meta:
        db_table = 'CONJUNTO_DATOS'
        constraints = [
            check_choices('tipo', TipoConjuntoDatos, 'ck_conjunto_datos_tipo'),
            models.CheckConstraint(condition=Q(cantidad_registros__gte=0), name='ck_conjunto_datos_cantidad'),
        ]

    def __str__(self):
        return self.nombre


class TipoModeloAnalisis(models.TextChoices):
    """Tipos de modelo: supervisado o no supervisado."""
    SUPERVISADO = 'supervisado', 'Supervisado'
    NO_SUPERVISADO = 'no_supervisado', 'No supervisado'


class ModeloAnalisis(models.Model):
    """Modelo de conocimiento entrenado con sus parámetros y métricas."""

    Tipo = TipoModeloAnalisis
    nombre = models.CharField(max_length=150)
    tipo = models.CharField(max_length=20, choices=Tipo)
    algoritmo = models.CharField(max_length=100)
    parametros = models.JSONField(null=True, blank=True)
    metricas = models.JSONField(null=True, blank=True)
    version = models.CharField(max_length=20)
    fecha_entrenamiento = models.DateTimeField(db_default=Now(), db_column='fechaEntrenamiento')
    conjunto_datos = models.ForeignKey(ConjuntoDatos, DB_RESTRICT, db_column='conjuntoDatosId',
                                       related_name='modelos')

    class Meta:
        db_table = 'MODELO_ANALISIS'
        constraints = [
            check_choices('tipo', TipoModeloAnalisis, 'ck_modelo_analisis_tipo'),
            models.UniqueConstraint(fields=['nombre', 'version'], name='uq_modelo_analisis_version'),
        ]

    def __str__(self):
        return f'{self.nombre} v{self.version}'
