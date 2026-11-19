import hashlib
import hmac
import secrets
import uuid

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
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    identificador_dispositivo = models.CharField(max_length=64, unique=True, db_column='identificadorDispositivo')
    estado_conexion = models.CharField(max_length=15, choices=EstadoConexion, default=EstadoConexion.DESCONECTADO,
                                       db_default=EstadoConexion.DESCONECTADO, db_column='estadoConexion')
    ultima_conexion = models.DateTimeField(null=True, blank=True, db_column='ultimaConexion')
    usuario = models.OneToOneField(settings.AUTH_USER_MODEL, models.DB_CASCADE, db_column='usuarioId',
                                   related_name='agente')
    # SHA-256 de la clave con la que el dispositivo se identifica; la clave solo se muestra al generarla
    clave_hash = models.CharField(max_length=64, null=True, blank=True, db_column='claveHash')
    # Última vez que el ESP pidió trabajo como puente de la IA; sin consultas recientes el agente está inactivo
    ultima_consulta_puente = models.DateTimeField(null=True, blank=True, db_column='ultimaConsultaPuente')

    portatil = models.BooleanField(default=False, db_default=False)
    conversacion_m5 = models.UUIDField(null=True, blank=True)

    class Meta:
        db_table = 'AGENTE'
        constraints = [check_choices('estado_conexion', EstadoConexionAgente, 'ck_agente_estado_conexion')]

    def __str__(self):
        return self.nombre

    @staticmethod
    def _hash(clave):
        return hashlib.sha256(clave.encode()).hexdigest()

    def generar_clave(self):
        """Crea una clave nueva para el dispositivo, guarda su hash y la regresa (no se puede volver a consultar)."""
        clave = secrets.token_urlsafe(24)
        self.clave_hash = self._hash(clave)
        return clave

    def verificar_clave(self, clave):
        return bool(self.clave_hash) and hmac.compare_digest(self.clave_hash, self._hash(clave))


class EstadoPeticionAgente(models.TextChoices):
    """Estados de una petición hecha al agente."""
    PENDIENTE = 'pendiente', 'Pendiente'
    APROBADA = 'aprobada', 'Aprobada'
    RECHAZADA = 'rechazada', 'Rechazada'
    RESPONDIDA = 'respondida', 'Respondida'
    EJECUTADA = 'ejecutada', 'Ejecutada'


class RiesgoPeticionAgente(models.TextChoices):
    """Riesgo de la acción pedida: las de riesgo bajo se ejecutan solas; las de alto esperan al líder."""
    BAJO = 'bajo', 'Bajo'
    ALTO = 'alto', 'Alto'


class TipoPeticionAgente(models.TextChoices):
    """Tipos de acción que se le pueden pedir al agente."""
    ASIGNAR_ACTIVIDAD = 'asignar_actividad', 'Asignar actividad'
    AGENDAR_REUNION = 'agendar_reunion', 'Agendar reunión'
    CONSULTAR = 'consultar', 'Consultar información'
    CREAR_ACTIVIDAD = 'crear_actividad', 'Crear actividad'
    ESTADO_ACTIVIDAD = 'estado_actividad', 'Cambiar estado de actividad'
    ENVIAR_AVISO = 'enviar_aviso', 'Enviar aviso o correo'
    CREAR_REPORTE = 'crear_reporte', 'Crear reporte'
    CREAR_MINUTA = 'crear_minuta', 'Crear minuta'
    REGISTRAR_INCIDENTE = 'registrar_incidente', 'Registrar incidente'
    ESTADO_INCIDENTE = 'estado_incidente', 'Cambiar estado de incidente'


class CanalPeticionAgente(models.TextChoices):
    """Por dónde llegó la petición: el dispositivo (voz) o el chat de la web (texto)."""
    DISPOSITIVO = 'dispositivo', 'Dispositivo'
    WEB = 'web', 'Chat web'


class PeticionAgente(models.Model):
    """Acción solicitada al agente. Las de riesgo bajo se ejecutan al momento; las de riesgo alto quedan
    pendientes hasta que un líder las acepte o las deniegue."""

    Estado = EstadoPeticionAgente
    Tipo = TipoPeticionAgente
    Riesgo = RiesgoPeticionAgente
    Canal = CanalPeticionAgente
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    comando = models.TextField()
    accion = models.CharField(max_length=100, null=True, blank=True)
    estado = models.CharField(max_length=15, choices=Estado, default=Estado.PENDIENTE, db_default=Estado.PENDIENTE)
    tipo = models.CharField(max_length=25, choices=Tipo)
    respuesta = models.TextField(null=True, blank=True)
    riesgo = models.CharField(max_length=5, choices=Riesgo, default=Riesgo.BAJO, db_default=Riesgo.BAJO)
    usuario = models.ForeignKey(settings.AUTH_USER_MODEL, models.DB_CASCADE, db_column='usuarioId',
                                related_name='peticiones_agente')
    actividad = models.ForeignKey('actividades.Actividad', models.DB_SET_NULL, null=True, blank=True,
                                  db_column='actividadId', related_name='peticiones_agente')
    # Sin dispositivo cuando la petición llega por el chat de la web
    agente = models.ForeignKey(Agente, models.DB_CASCADE, null=True, blank=True, db_column='agenteId',
                               related_name='peticiones')
    canal = models.CharField(max_length=15, choices=Canal, default=Canal.DISPOSITIVO, db_default=Canal.DISPOSITIVO)
    # Datos ya validados por la tool; al aprobarla se ejecuta con ellos (sin volver a interpretar el comando)
    parametros = models.JSONField(null=True, blank=True)
    # Tokens de la IA que usó la respuesta (entrada y salida); vacíos si no intervino la IA
    tokens_entrada = models.IntegerField(null=True, blank=True, db_column='tokensEntrada')
    tokens_salida = models.IntegerField(null=True, blank=True, db_column='tokensSalida')
    reunion = models.ForeignKey('reuniones.Reunion', models.DB_SET_NULL, null=True, blank=True,
                                db_column='reunionId', related_name='peticiones_agente')

    class Meta:
        db_table = 'PETICION_AGENTE'
        constraints = [
            check_choices('estado', EstadoPeticionAgente, 'ck_peticion_agente_estado'),
            check_choices('tipo', TipoPeticionAgente, 'ck_peticion_agente_tipo'),
            check_choices('riesgo', RiesgoPeticionAgente, 'ck_peticion_agente_riesgo'),
            check_choices('canal', CanalPeticionAgente, 'ck_peticion_agente_canal'),
        ]
        indexes = [
            models.Index(fields=['fecha_registro'], name='ix_peticion_agente_pendiente',
                         condition=Q(estado='pendiente')),
            models.Index(fields=['usuario', '-fecha_registro'], name='ix_peticion_agente_usuario'),
        ]


class AccionAgente(models.Model):
    """Acción que una tool dejó preparada y espera el «sí» del usuario. Se borra al confirmarla o cancelarla y
    vence a los VIGENCIA minutos; al confirmarla se vuelve a validar y queda registrada como PeticionAgente."""

    VIGENCIA_MINUTOS = 15
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tool = models.CharField(max_length=60)
    parametros = models.JSONField()
    resumen = models.TextField()
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    usuario = models.ForeignKey(settings.AUTH_USER_MODEL, models.DB_CASCADE, db_column='usuarioId',
                                related_name='acciones_agente')

    class Meta:
        db_table = 'ACCION_AGENTE'


class TrabajoPuente(models.Model):
    """Petición a la IA (cuerpo de /api/chat de Ollama) que espera a que un ESP puente la lleve y devuelva la
    respuesta. La cola vive en la BD para que la compartan los procesos de gunicorn; se borra al recibir la respuesta."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    cuerpo = models.JSONField()
    respuesta = models.JSONField(null=True, blank=True)
    error = models.TextField(null=True, blank=True)
    tokens_entrada = models.IntegerField(null=True, blank=True, db_column='tokensEntrada')
    tokens_salida = models.IntegerField(null=True, blank=True, db_column='tokensSalida')
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    vence = models.DateTimeField()
    tomado = models.DateTimeField(null=True, blank=True)
    agente = models.ForeignKey(Agente, models.DB_SET_NULL, null=True, blank=True, db_column='agenteId',
                               related_name='trabajos_puente')

    class Meta:
        db_table = 'PUENTE_TRABAJO'
        indexes = [models.Index(fields=['vence'], name='ix_puente_trabajo_libre', condition=Q(tomado__isnull=True))]


class ViaPregunta(models.TextChoices):
    """Cómo se resolvió una pregunta del chat (registro de la consola del agente)."""
    BANCO = 'banco', 'Banco de respuestas'
    FIJA = 'fija', 'Respuesta incluida'
    ATAJO = 'atajo', 'Atajo sin IA'
    HERRAMIENTA = 'herramienta', 'Consulta con datos'
    ACCION = 'accion', 'Acción por confirmar'
    PREGUNTA = 'pregunta', 'Pidió un dato'
    IA = 'ia', 'Redactó la IA'
    FUERA = 'fuera', 'No entendida'
    SIN_IA = 'sin_ia', 'IA no disponible'
    INACTIVO = 'inactivo', 'Agente inactivo'


class CanalPregunta(models.TextChoices):
    WEB = 'web', 'Chat web'
    CONSOLA = 'consola', 'Consola'
    M5 = 'm5', 'M5StickS3'


class RespuestaBanco(models.Model):
    """Respuesta fija que se edita desde la consola: si el mensaje coincide con la pregunta (sin acentos ni signos),
    el agente la devuelve tal cual, sin IA."""
    pregunta = models.CharField(max_length=300)
    pregunta_normal = models.CharField(max_length=300, unique=True, db_column='preguntaNormal')
    respuesta = models.TextField()
    activa = models.BooleanField(default=True, db_default=True)
    usos = models.PositiveIntegerField(default=0, db_default=0)
    creada_por = models.ForeignKey(settings.AUTH_USER_MODEL, models.SET_NULL, null=True, blank=True,
                                   db_column='creadaPorId', related_name='+')
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    actualizado = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'RESPUESTA_BANCO'
        ordering = ['pregunta']

    def __str__(self):
        return self.pregunta


class PreguntaAgente(models.Model):
    """Cada mensaje del chat con su respuesta y cómo se resolvió (para el dashboard y el registro de la consola)."""
    Via = ViaPregunta
    Canal = CanalPregunta
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    usuario = models.ForeignKey(settings.AUTH_USER_MODEL, models.CASCADE, db_column='usuarioId',
                                related_name='preguntas_agente')
    mensaje = models.CharField(max_length=500)
    respuesta = models.TextField(blank=True)
    via = models.CharField(max_length=15, choices=Via)
    tool = models.CharField(max_length=60, null=True, blank=True)
    canal = models.CharField(max_length=10, choices=Canal, default=Canal.WEB, db_default=Canal.WEB)
    tokens_entrada = models.IntegerField(default=0, db_default=0, db_column='tokensEntrada')
    tokens_salida = models.IntegerField(default=0, db_default=0, db_column='tokensSalida')
    milisegundos = models.PositiveIntegerField(default=0, db_default=0)
    respuesta_banco = models.ForeignKey(RespuestaBanco, models.SET_NULL, null=True, blank=True,
                                        db_column='respuestaBancoId', related_name='preguntas')

    class Meta:
        db_table = 'PREGUNTA_AGENTE'
        ordering = ['-fecha_registro']
        constraints = [check_choices('via', ViaPregunta, 'ck_pregunta_agente_via'),
                       check_choices('canal', CanalPregunta, 'ck_pregunta_agente_canal')]
        indexes = [models.Index(fields=['-fecha_registro'], name='ix_pregunta_agente_fecha'),
                   models.Index(fields=['via', '-fecha_registro'], name='ix_pregunta_agente_via')]


class ConversacionAgente(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    usuario = models.ForeignKey(settings.AUTH_USER_MODEL, models.CASCADE, related_name='conversaciones_agente')
    titulo = models.CharField(max_length=90)
    actualizada = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [models.Index(fields=['usuario', '-actualizada'], name='ix_conversacion_usuario')]


class TurnoAgente(models.Model):
    conversacion = models.ForeignKey(ConversacionAgente, models.CASCADE, related_name='turnos')
    mensaje = models.CharField(max_length=500)
    resultado = models.JSONField()
    fecha = models.DateTimeField(auto_now_add=True)



class VinculacionM5(models.Model):
    identificador = models.CharField(max_length=20)
    codigo_hash = models.CharField(max_length=64, unique=True)
    token_hash = models.CharField(max_length=64, unique=True)
    expira = models.DateTimeField(db_index=True)
    agente = models.OneToOneField(Agente, models.DB_CASCADE, null=True, related_name='+')


class PreferenciaAgente(models.Model):
    usuario = models.OneToOneField(settings.AUTH_USER_MODEL, models.CASCADE, related_name='+')
    proyecto = models.ForeignKey('proyectos.Proyecto', models.CASCADE, related_name='+')
