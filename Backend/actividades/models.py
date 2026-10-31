from django.conf import settings
from django.db import models
from django.db.models import F, Q
from django.db.models.functions import Now

from comun.modelos import DB_RESTRICT, URL_HTTP, Prioridad, check_choices


class EstadoActividad(models.TextChoices):
    """Estados posibles de una actividad."""
    PENDIENTE = 'pendiente', 'Pendiente'
    EN_PROCESO = 'en_proceso', 'En proceso'
    TERMINADA = 'terminada', 'Terminada'


class Actividad(models.Model):
    """Tarea de un proyecto asignada a un responsable."""

    Estado = EstadoActividad
    titulo = models.CharField(max_length=200)
    descripcion = models.TextField(null=True, blank=True)
    fecha_limite = models.DateField(db_column='fechaLimite')
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    estado = models.CharField(max_length=20, choices=Estado, default=Estado.PENDIENTE, db_default=Estado.PENDIENTE)
    prioridad = models.CharField(max_length=20, choices=Prioridad, default=Prioridad.MEDIA, db_default=Prioridad.MEDIA)
    fecha_inicio = models.DateField(db_column='fechaInicio')
    fecha_terminada = models.DateField(null=True, blank=True, db_column='fechaTerminada')
    responsable = models.ForeignKey(settings.AUTH_USER_MODEL, DB_RESTRICT, db_column='responsableId',
                                    related_name='actividades_asignadas')
    creado_por = models.ForeignKey(settings.AUTH_USER_MODEL, DB_RESTRICT, db_column='creadoPor',
                                   related_name='actividades_creadas')
    proyecto = models.ForeignKey('proyectos.Proyecto', DB_RESTRICT, db_column='proyectoId',
                                 related_name='actividades')
    funcion = models.ForeignKey('proyectos.Funcion', DB_RESTRICT, db_column='funcionId',
                                related_name='actividades')

    class Meta:
        db_table = 'ACTIVIDAD'
        constraints = [
            check_choices('estado', EstadoActividad, 'ck_actividad_estado'),
            check_choices('prioridad', Prioridad, 'ck_actividad_prioridad'),
            models.CheckConstraint(condition=Q(fecha_limite__gte=F('fecha_inicio')), name='ck_actividad_fechas'),
        ]
        indexes = [
            models.Index(fields=['proyecto', 'estado'], name='ix_actividad_proyecto_estado'),
            models.Index(fields=['responsable', 'estado'], name='ix_actividad_responsable'),
            models.Index(fields=['fecha_limite'], name='ix_actividad_fecha_limite',
                         condition=~Q(estado='terminada')),
        ]

    def __str__(self):
        return self.titulo


class TipoEntregable(models.TextChoices):
    """Tipos de entregable: archivo o enlace."""
    ARCHIVO = 'archivo', 'Archivo'
    ENLACE = 'enlace', 'Enlace'


class Entregable(models.Model):
    """Archivo o enlace que el responsable entrega para una actividad."""

    Tipo = TipoEntregable
    url = models.URLField(max_length=500)
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    nombre = models.CharField(max_length=200)
    tipo = models.CharField(max_length=10, choices=Tipo)
    actividad = models.ForeignKey(Actividad, models.DB_CASCADE, db_column='actividadId', related_name='entregables')
    usuario = models.ForeignKey(settings.AUTH_USER_MODEL, DB_RESTRICT, db_column='usuarioId',
                                related_name='entregables')

    class Meta:
        db_table = 'ENTREGABLE'
        constraints = [
            check_choices('tipo', TipoEntregable, 'ck_entregable_tipo'),
            models.CheckConstraint(condition=Q(url__regex=URL_HTTP), name='ck_entregable_url'),
        ]

    def __str__(self):
        return self.nombre
