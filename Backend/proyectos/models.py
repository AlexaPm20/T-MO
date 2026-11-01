from django.conf import settings
from django.db import models
from django.db.models import F, Q
from django.db.models.functions import Lower, Now

from comun.modelos import DB_RESTRICT, URL_HTTP, Prioridad, check_choices


class Funcion(models.Model):
    """Función o rol que un integrante cumple en un equipo."""

    nombre = models.CharField(max_length=60)
    color = models.CharField(max_length=7)
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')

    class Meta:
        db_table = 'FUNCION'
        ordering = ['nombre']
        constraints = [
            models.UniqueConstraint(Lower('nombre'), name='uq_funcion_nombre'),
            models.CheckConstraint(condition=Q(color__regex=r'^#[0-9A-Fa-f]{6}$'), name='ck_funcion_color'),
        ]

    def __str__(self):
        return self.nombre


class EstadoProyecto(models.TextChoices):
    """Estados posibles de un proyecto."""
    PENDIENTE = 'pendiente', 'Pendiente'
    EN_PROCESO = 'en_proceso', 'En proceso'
    EN_PAUSA = 'en_pausa', 'En pausa'
    COMPLETADO = 'completado', 'Completado'
    CANCELADO = 'cancelado', 'Cancelado'


class Proyecto(models.Model):
    """Proyecto con fechas, presupuesto y equipos."""

    Estado = EstadoProyecto
    nombre = models.CharField(max_length=150)
    archivado = models.BooleanField(default=False, db_default=False)
    prioridad = models.CharField(max_length=20, choices=Prioridad, default=Prioridad.MEDIA, db_default=Prioridad.MEDIA)
    objetivos = models.TextField()
    estado = models.CharField(max_length=20, choices=Estado, default=Estado.PENDIENTE, db_default=Estado.PENDIENTE)
    presupuesto = models.DecimalField(max_digits=12, decimal_places=2, default=0, db_default=0)
    fecha_inicio = models.DateField(db_column='fechaInicio')
    fecha_fin = models.DateField(null=True, blank=True, db_column='fechaFin')
    descripcion = models.TextField(null=True, blank=True)
    dias_alerta = models.SmallIntegerField(default=5, db_default=5, db_column='diasAlerta')
    creado_por = models.ForeignKey(settings.AUTH_USER_MODEL, DB_RESTRICT, db_column='creadoPor',
                                   related_name='proyectos_creados')

    class Meta:
        db_table = 'PROYECTO'
        constraints = [
            check_choices('prioridad', Prioridad, 'ck_proyecto_prioridad'),
            check_choices('estado', EstadoProyecto, 'ck_proyecto_estado'),
            models.CheckConstraint(condition=Q(presupuesto__gte=0), name='ck_proyecto_presupuesto'),
            models.CheckConstraint(condition=Q(fecha_fin__isnull=True) | Q(fecha_fin__gte=F('fecha_inicio')),
                                   name='ck_proyecto_fechas'),
            models.CheckConstraint(condition=Q(dias_alerta__gte=1, dias_alerta__lte=365), name='ck_proyecto_dias_alerta'),
        ]
        indexes = [models.Index(fields=['estado'], name='ix_proyecto_estado')]

    def __str__(self):
        return self.nombre


class Equipo(models.Model):
    """Equipo de trabajo de un proyecto."""

    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    nombre = models.CharField(max_length=100)
    proyecto = models.ForeignKey(Proyecto, DB_RESTRICT, db_column='proyectoId', related_name='equipos')

    class Meta:
        db_table = 'EQUIPO'
        constraints = [models.UniqueConstraint(fields=['proyecto', 'nombre'], name='uq_equipo_nombre')]

    def __str__(self):
        return self.nombre


class UsuarioEquipo(models.Model):
    """Integrante de un equipo con su función."""

    pk = models.CompositePrimaryKey('equipo', 'usuario')
    equipo = models.ForeignKey(Equipo, models.DB_CASCADE, db_column='equipoId', related_name='integrantes')
    usuario = models.ForeignKey(settings.AUTH_USER_MODEL, DB_RESTRICT, db_column='usuarioId',
                                related_name='membresias')
    funcion = models.ForeignKey(Funcion, DB_RESTRICT, db_column='funcionId', related_name='membresias')

    class Meta:
        db_table = 'USUARIO_EQUIPO'


class TipoArchivoProyecto(models.TextChoices):
    ARCHIVO = 'archivo', 'Archivo'
    ENLACE = 'enlace', 'Enlace'


class ArchivoProyecto(models.Model):
    """Archivo adjunto a un proyecto."""

    nombre = models.CharField(max_length=200)
    Tipo = TipoArchivoProyecto
    tipo = models.CharField(max_length=10, choices=Tipo, default=Tipo.ENLACE, db_default=Tipo.ENLACE)
    url = models.URLField(max_length=500)
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    proyecto = models.ForeignKey(Proyecto, models.DB_CASCADE, db_column='proyectoId', related_name='archivos')
    usuario = models.ForeignKey(settings.AUTH_USER_MODEL, DB_RESTRICT, db_column='usuarioId',
                                related_name='archivos_proyecto')

    class Meta:
        db_table = 'ARCHIVO_PROYECTO'
        constraints = [models.CheckConstraint(condition=Q(url__regex=URL_HTTP), name='ck_archivo_proyecto_url'),
                       check_choices('tipo', TipoArchivoProyecto, 'ck_archivo_proyecto_tipo')]


class Gasto(models.Model):
    """Gasto registrado contra el presupuesto del proyecto."""

    monto = models.DecimalField(max_digits=12, decimal_places=2)
    concepto = models.CharField(max_length=200)
    detalles = models.TextField(null=True, blank=True)
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    evidencia = models.URLField(max_length=500)
    categoria = models.CharField(max_length=50)
    fecha_gasto = models.DateField(db_column='fechaGasto')
    proyecto = models.ForeignKey(Proyecto, DB_RESTRICT, db_column='proyectoId', related_name='gastos')
    usuario = models.ForeignKey(settings.AUTH_USER_MODEL, DB_RESTRICT, db_column='usuarioId',
                                related_name='gastos')

    class Meta:
        db_table = 'GASTO'
        constraints = [
            models.CheckConstraint(condition=Q(monto__gt=0), name='ck_gasto_monto'),
            models.CheckConstraint(condition=Q(evidencia__regex=URL_HTTP), name='ck_gasto_evidencia'),
        ]
        indexes = [models.Index(fields=['proyecto', '-fecha_gasto'], name='ix_gasto_proyecto')]
