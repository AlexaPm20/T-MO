from django.conf import settings
from django.db import models
from django.db.models import Q
from django.db.models.functions import Now

from comun.modelos import check_choices


class EstadoConexionAgente(models.TextChoices):
    """Estados de conexión del agente."""
    CONECTADO = 'conectado', 'Conectado'
    DESCONECTADO = 'desconectado', 'Desconectado'


class Agente(models.Model):
    """Agente inteligente vinculado al dispositivo de un usuario."""

    EstadoConexion = EstadoConexionAgente
    nombre = models.CharField(max_length=80)
    credencial_hash = models.CharField(max_length=64, null=True, blank=True, unique=True, editable=False)
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    identificador_dispositivo = models.CharField(max_length=64, unique=True, db_column='identificadorDispositivo')
    estado_conexion = models.CharField(max_length=15, choices=EstadoConexion, default=EstadoConexion.DESCONECTADO,
                                       db_default=EstadoConexion.DESCONECTADO, db_column='estadoConexion')
    ultima_conexion = models.DateTimeField(null=True, blank=True, db_column='ultimaConexion')
    usuario = models.OneToOneField(settings.AUTH_USER_MODEL, models.DB_CASCADE, db_column='usuarioId',
                                   related_name='agente')

    class Meta:
        db_table = 'AGENTE'
        constraints = [check_choices('estado_conexion', EstadoConexionAgente, 'ck_agente_estado_conexion')]

    def __str__(self):
        return self.nombre


class EstadoPeticionAgente(models.TextChoices):
    """Estados de una petición hecha al agente."""
    PENDIENTE = 'pendiente', 'Pendiente'
    APROBADA = 'aprobada', 'Aprobada'
    RECHAZADA = 'rechazada', 'Rechazada'
    RESPONDIDA = 'respondida', 'Respondida'


class TipoPeticionAgente(models.TextChoices):
    """Tipos de acción que se le pueden pedir al agente."""
    ASIGNAR_ACTIVIDAD = 'asignar_actividad', 'Asignar actividad'
    AGENDAR_REUNION = 'agendar_reunion', 'Agendar reunión'
    CONSULTAR = 'consultar', 'Consultar información'


class PeticionAgente(models.Model):
    """Acción solicitada al agente que el líder debe aprobar."""

    Estado = EstadoPeticionAgente
    Tipo = TipoPeticionAgente
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    comando = models.TextField()
    accion = models.CharField(max_length=100, null=True, blank=True)
    estado = models.CharField(max_length=15, choices=Estado, default=Estado.PENDIENTE, db_default=Estado.PENDIENTE)
    tipo = models.CharField(max_length=25, choices=Tipo)
    respuesta = models.TextField(null=True, blank=True)
    usuario = models.ForeignKey(settings.AUTH_USER_MODEL, models.DB_CASCADE, db_column='usuarioId',
                                related_name='peticiones_agente')
    actividad = models.ForeignKey('actividades.Actividad', models.DB_SET_NULL, null=True, blank=True,
                                  db_column='actividadId', related_name='peticiones_agente')
    agente = models.ForeignKey(Agente, models.DB_CASCADE, db_column='agenteId', related_name='peticiones')
    reunion = models.ForeignKey('reuniones.Reunion', models.DB_SET_NULL, null=True, blank=True,
                                db_column='reunionId', related_name='peticiones_agente')

    class Meta:
        db_table = 'PETICION_AGENTE'
        constraints = [
            check_choices('estado', EstadoPeticionAgente, 'ck_peticion_agente_estado'),
            check_choices('tipo', TipoPeticionAgente, 'ck_peticion_agente_tipo'),
        ]
        indexes = [
            models.Index(fields=['fecha_registro'], name='ix_peticion_agente_pendiente',
                         condition=Q(estado='pendiente')),
            models.Index(fields=['usuario', '-fecha_registro'], name='ix_peticion_agente_usuario'),
        ]
