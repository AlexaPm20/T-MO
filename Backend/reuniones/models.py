from django.conf import settings
from django.db import models
from django.db.models import Q
from django.db.models.functions import Now
from comun.modelos import DB_RESTRICT, check_choices

class ModalidadReunion(models.TextChoices):
    """Modalidades de reunión: presencial o virtual."""
    PRESENCIAL = 'presencial', 'Presencial'
    VIRTUAL = 'virtual', 'Virtual'

class EstadoReunion(models.TextChoices):
    """Estados posibles de una reunión."""
    PROPUESTA = 'propuesta', 'Propuesta'
    APROBADA = 'aprobada', 'Aprobada'
    RECHAZADA = 'rechazada', 'Rechazada'

class Reunion(models.Model):
    """Reunión agendada o propuesta en un proyecto."""

    Modalidad = ModalidadReunion
    Estado = EstadoReunion
    titulo = models.CharField(max_length=200)
    fecha = models.DateField()
    hora = models.TimeField()
    modalidad = models.CharField(max_length=15, choices=Modalidad)
    notas = models.TextField(null=True, blank=True)
    enlace = models.URLField(max_length=300, null=True, blank=True)  # link de Meet (u otro) de la videollamada
    evento_google_id = models.CharField(max_length=100, null=True, blank=True)  # id del evento en Google Calendar
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    estado = models.CharField(max_length=15, choices=Estado, db_default=Estado.PROPUESTA)
    # Cuándo la dio por terminada el líder; vacío mientras no se marque (la oficina cuenta una hora desde el inicio)
    terminada_en = models.DateTimeField(null=True, blank=True, db_column='terminadaEn')
    proyecto = models.ForeignKey('proyectos.Proyecto', DB_RESTRICT, db_column='proyectoId',
                                 related_name='reuniones')
    creado_por = models.ForeignKey(settings.AUTH_USER_MODEL, DB_RESTRICT, db_column='creadoPor',
                                   related_name='reuniones_creadas')

    class Meta:
        db_table = 'REUNION'
        constraints = [
            check_choices('modalidad', ModalidadReunion, 'ck_reunion_modalidad'),
            check_choices('estado', EstadoReunion, 'ck_reunion_estado'),
        ]
        indexes = [
            models.Index(fields=['proyecto', 'fecha'], name='ix_reunion_proyecto'),
            models.Index(fields=['proyecto'], name='ix_reunion_propuestas', condition=Q(estado='propuesta')),
        ]

    def __str__(self):
        return self.titulo


class UsuarioReunion(models.Model):
    """Participante de una reunión."""

    pk = models.CompositePrimaryKey('reunion', 'usuario')
    reunion = models.ForeignKey(Reunion, models.DB_CASCADE, db_column='reunionId', related_name='participantes')
    usuario = models.ForeignKey(settings.AUTH_USER_MODEL, DB_RESTRICT, db_column='usuarioId',
                                related_name='reuniones')

    class Meta:
        db_table = 'USUARIO_REUNION'


class PuntoRecordatorio(models.TextChoices):
    """Momentos en que se avisa una reunión: 1 día antes, 1 hora antes y 15 minutos antes."""
    DIA = '1dia', 'Un día antes'
    HORA = '1hora', 'Una hora antes'
    MINUTOS = '15min', 'Quince minutos antes'


class RecordatorioReunion(models.Model):
    """Marca de que un recordatorio de reunión ya se envió (no debe repetirse).

    No se planifican fechas: el vigilante `enviar_recordatorios` calcula de las reuniones aprobadas el
    próximo punto (1 día, 1 hora y 15 min antes) sin marca y la guarda al enviarlo. Al editar una
    reunión se borran sus marcas para que los recordatorios salgan de nuevo con la nueva fecha.
    """

    Punto = PuntoRecordatorio

    pk = models.CompositePrimaryKey('reunion', 'tipo')
    reunion = models.ForeignKey(Reunion, models.DB_CASCADE, db_column='reunionId', related_name='recordatorios')
    tipo = models.CharField(max_length=10, choices=Punto)
    enviado_en = models.DateTimeField(db_default=Now(), db_column='enviadoEn')

    class Meta:
        db_table = 'RECORDATORIO_REUNION'
        constraints = [check_choices('tipo', PuntoRecordatorio, 'ck_recordatorio_reunion_tipo')]
