from django.conf import settings
from django.db import models
from django.db.models import Q
from django.db.models.functions import Now

from comun.modelos import check_choices


class TipoNotificacion(models.TextChoices):
    """Tipos de evento que generan una notificación."""
    ASIGNACION = 'asignacion', 'Asignación'
    VENCIMIENTO = 'vencimiento', 'Vencimiento'
    REUNION = 'reunion', 'Reunión'
    CAMBIO_ESTADO = 'cambio_estado', 'Cambio de estado'
    INCIDENTE = 'incidente', 'Incidente'
    INVITACION = 'invitacion', 'Invitación'
    AVISO = 'aviso', 'Aviso'
    COMENTARIO = 'comentario', 'Comentario'
    PROYECTO = 'proyecto', 'Proyecto'
    GASTO = 'gasto', 'Gasto'


class CanalNotificacion(models.TextChoices):
    """Canales por los que se envía una notificación."""
    APP = 'app', 'Aplicación'
    CORREO = 'correo', 'Correo'
    DISPOSITIVO = 'dispositivo', 'Dispositivo'


class Notificacion(models.Model):
    """Aviso enviado a un usuario."""

    Tipo = TipoNotificacion
    Canal = CanalNotificacion
    tipo = models.CharField(max_length=25, choices=Tipo)
    mensaje = models.TextField()
    canal = models.CharField(max_length=15, choices=Canal, default=Canal.APP, db_default=Canal.APP)
    leida = models.BooleanField(default=False, db_default=False)
    # Marca del vigilante de correo: las notificaciones que ya existían al activar el envío quedan como enviadas
    correo_enviado = models.BooleanField(default=False, db_default=False, db_column='correoEnviado')
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    # Ruta de la web a la que lleva al abrirla (p. ej. /actividades?actividad=15); sin enlace, la del tipo
    enlace = models.CharField(max_length=200, null=True, blank=True)
    # Proyecto del que trata el aviso; vacío en los avisos generales (invitaciones, avisos entre personas)
    proyecto = models.ForeignKey('proyectos.Proyecto', models.DB_SET_NULL, null=True, blank=True,
                                 db_column='proyectoId', related_name='notificaciones')
    usuario = models.ForeignKey(settings.AUTH_USER_MODEL, models.DB_CASCADE, db_column='usuarioId',
                                related_name='notificaciones')

    class Meta:
        db_table = 'NOTIFICACION'
        ordering = ['-fecha_registro']
        constraints = [
            check_choices('tipo', TipoNotificacion, 'ck_notificacion_tipo'),
            check_choices('canal', CanalNotificacion, 'ck_notificacion_canal'),
        ]
        indexes = [
            models.Index(fields=['usuario', '-fecha_registro'], name='ix_notificacion_usuario'),
            models.Index(fields=['usuario'], name='ix_notificacion_no_leida', condition=Q(leida=False)),
            models.Index(fields=['correo_enviado'], name='ix_notificacion_correo', condition=Q(correo_enviado=False)),
        ]
