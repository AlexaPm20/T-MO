from django.conf import settings
from django.db import models
from django.db.models import Q
from django.db.models.functions import Now

from comun.modelos import DB_RESTRICT, URL_HTTP, check_choices, exactamente_uno, jsonb_no_vacio, jsonb_tipo


class TipoPlantillaDocumento(models.TextChoices):
    """Tipos de plantilla: reporte o minuta."""
    REPORTE = 'reporte', 'Reporte'
    MINUTA = 'minuta', 'Minuta'


class PlantillaDocumento(models.Model):
    """Plantilla de campos o Word para crear reportes y minutas."""

    Tipo = TipoPlantillaDocumento
    nombre = models.CharField(max_length=120)
    campos = models.JSONField()
    archivo = models.URLField(max_length=500, null=True, blank=True)
    tipo = models.CharField(max_length=10, choices=Tipo)
    creado_por = models.ForeignKey(settings.AUTH_USER_MODEL, DB_RESTRICT, null=True, blank=True,
                                   db_column='creadoPor', related_name='plantillas')
    equipo = models.ForeignKey('proyectos.Equipo', models.DB_CASCADE, null=True, blank=True,
                               db_column='equipoId', related_name='plantillas')
    # La que usa el agente cuando piden «la plantilla por defecto»: una por tipo en general y una por tipo en cada equipo
    predeterminada = models.BooleanField(default=False, db_default=False)

    class Meta:
        db_table = 'PLANTILLA_DOCUMENTO'
        constraints = [
            check_choices('tipo', TipoPlantillaDocumento, 'ck_plantilla_documento_tipo'),
            models.CheckConstraint(
                condition=Q(jsonb_tipo('campos', 'array'))
                & (Q(jsonb_no_vacio('campos'), archivo__isnull=True) | Q(archivo__isnull=False, campos=[])),
                name='ck_plantilla_documento_campos'),
            models.CheckConstraint(condition=Q(archivo__regex=URL_HTTP), name='ck_plantilla_documento_archivo'),
            models.UniqueConstraint(fields=['tipo', 'equipo'], condition=Q(predeterminada=True), nulls_distinct=False,
                                    name='uq_plantilla_predeterminada'),
        ]
        indexes = [models.Index(fields=['tipo', 'equipo'], name='ix_plantilla_documento_tipo')]

    def __str__(self):
        return self.nombre


class Reporte(models.Model):
    """Reporte de un equipo creado desde una plantilla."""

    nombre = models.CharField(max_length=200)
    descripcion = models.CharField(max_length=300, null=True, blank=True)
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    fecha_actualizacion = models.DateTimeField(db_default=Now(), db_column='fechaActualizacion')
    contenido = models.JSONField()
    archivo = models.URLField(max_length=500, null=True, blank=True)
    creado_por = models.ForeignKey(settings.AUTH_USER_MODEL, DB_RESTRICT, db_column='creadoPor',
                                   related_name='reportes')
    plantilla_documento = models.ForeignKey(PlantillaDocumento, DB_RESTRICT, db_column='plantillaDocumentoId',
                                            related_name='reportes')
    equipo = models.ForeignKey('proyectos.Equipo', DB_RESTRICT, db_column='equipoId', related_name='reportes')

    class Meta:
        db_table = 'REPORTE'
        constraints = [models.CheckConstraint(condition=jsonb_tipo('contenido', 'object'), name='ck_reporte_contenido'),
                       models.CheckConstraint(condition=Q(archivo__regex=URL_HTTP), name='ck_reporte_archivo')]
        indexes = [models.Index(fields=['equipo', '-fecha_registro'], name='ix_reporte_equipo')]

    def __str__(self):
        return self.nombre


class Minuta(models.Model):
    """Minuta de una reunión creada desde una plantilla."""

    nombre = models.CharField(max_length=200)
    descripcion = models.CharField(max_length=300, null=True, blank=True)
    contenido = models.JSONField()
    archivo = models.URLField(max_length=500, null=True, blank=True)
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    fecha_actualizacion = models.DateTimeField(db_default=Now(), db_column='fechaActualizacion')
    fecha_inicio = models.DateTimeField(null=True, blank=True, db_column='fechaInicio')
    creado_por = models.ForeignKey(settings.AUTH_USER_MODEL, DB_RESTRICT, db_column='creadoPor',
                                   related_name='minutas')
    equipo = models.ForeignKey('proyectos.Equipo', DB_RESTRICT, db_column='equipoId', related_name='minutas')
    plantilla_documento = models.ForeignKey(PlantillaDocumento, DB_RESTRICT, db_column='plantillaDocumentoId',
                                            related_name='minutas')

    class Meta:
        db_table = 'MINUTA'
        constraints = [models.CheckConstraint(condition=jsonb_tipo('contenido', 'object'), name='ck_minuta_contenido'),
                       models.CheckConstraint(condition=Q(archivo__regex=URL_HTTP), name='ck_minuta_archivo')]
        indexes = [models.Index(fields=['equipo', '-fecha_registro'], name='ix_minuta_equipo')]

    def __str__(self):
        return self.nombre


class Comentario(models.Model):
    """Comentario sobre una actividad, reporte o minuta."""

    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    contenido = models.TextField()
    reporte = models.ForeignKey(Reporte, models.DB_CASCADE, null=True, blank=True, db_column='reporteId',
                                related_name='comentarios')
    usuario = models.ForeignKey(settings.AUTH_USER_MODEL, DB_RESTRICT, db_column='usuarioId',
                                related_name='comentarios')
    actividad = models.ForeignKey('actividades.Actividad', models.DB_CASCADE, null=True, blank=True,
                                  db_column='actividadId', related_name='comentarios')
    minuta = models.ForeignKey(Minuta, models.DB_CASCADE, null=True, blank=True, db_column='minutaId',
                               related_name='comentarios')

    class Meta:
        db_table = 'COMENTARIO'
        constraints = [
            models.CheckConstraint(condition=exactamente_uno('reporte', 'actividad', 'minuta'),
                                   name='ck_comentario_destino'),
            models.CheckConstraint(condition=~Q(contenido__regex=r'^\s*$'), name='ck_comentario_contenido'),
        ]


class Vista(models.Model):
    """Registro de qué usuario vio una actividad, reporte o minuta."""

    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    minuta = models.ForeignKey(Minuta, models.DB_CASCADE, null=True, blank=True, db_column='minutaId',
                               related_name='vistas')
    actividad = models.ForeignKey('actividades.Actividad', models.DB_CASCADE, null=True, blank=True,
                                  db_column='actividadId', related_name='vistas')
    reporte = models.ForeignKey(Reporte, models.DB_CASCADE, null=True, blank=True, db_column='reporteId',
                                related_name='vistas')
    usuario = models.ForeignKey(settings.AUTH_USER_MODEL, models.DB_CASCADE, db_column='usuarioId',
                                related_name='vistas')

    class Meta:
        db_table = 'VISTA'
        constraints = [
            models.CheckConstraint(condition=exactamente_uno('minuta', 'actividad', 'reporte'),
                                   name='ck_vista_destino'),
            models.UniqueConstraint(fields=['usuario', 'minuta', 'actividad', 'reporte'], nulls_distinct=False,
                                    name='uq_vista'),
        ]
