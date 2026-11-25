from django.conf import settings
from django.db import models
from django.db.models import Q
from django.db.models.functions import Now

from comun.modelos import DB_RESTRICT, URL_HTTP, Prioridad, check_choices


class EstadoIncidente(models.TextChoices):
    """Estados posibles de un incidente."""
    ABIERTO = 'abierto', 'Abierto'
    EN_ATENCION = 'en_atencion', 'En atención'
    RESUELTO = 'resuelto', 'Resuelto'


class Incidente(models.Model):
    """Problema reportado en un proyecto o actividad."""

    Estado = EstadoIncidente
    nombre = models.CharField(max_length=200)
    descripcion = models.TextField()
    contenido = models.TextField(null=True, blank=True)
    estado = models.CharField(max_length=20, choices=Estado, default=Estado.ABIERTO, db_default=Estado.ABIERTO)
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    evidencia = models.URLField(max_length=500, null=True, blank=True)
    # Último aviso de «falta evidencia»: el vigilante diario no repite el recordatorio el mismo día
    ultimo_recordatorio = models.DateTimeField(null=True, blank=True, db_column='ultimoRecordatorio')
    prioridad = models.CharField(max_length=20, choices=Prioridad, default=Prioridad.MEDIA, db_default=Prioridad.MEDIA)
    reportado_por = models.ForeignKey(settings.AUTH_USER_MODEL, DB_RESTRICT, db_column='reportadoPor',
                                      related_name='incidentes_reportados')
    equipo = models.ForeignKey('proyectos.Equipo', DB_RESTRICT, db_column='equipoId', related_name='incidentes')
    actividad = models.ForeignKey('actividades.Actividad', DB_RESTRICT, db_column='actividadId',
                                  related_name='incidentes')
    # Archivado por el líder: deja de verse en la lista (sigue en la base y se puede desarchivar)
    archivado = models.BooleanField(default=False, db_default=False)

    class Meta:
        db_table = 'INCIDENTE'
        constraints = [
            check_choices('estado', EstadoIncidente, 'ck_incidente_estado'),
            check_choices('prioridad', Prioridad, 'ck_incidente_prioridad'),
            models.CheckConstraint(condition=Q(evidencia__isnull=True) | Q(evidencia__regex=URL_HTTP),
                                   name='ck_incidente_evidencia'),
        ]
        indexes = [models.Index(fields=['equipo', 'estado'], name='ix_incidente_equipo')]

    def __str__(self):
        return self.nombre
