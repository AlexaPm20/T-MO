import hashlib
import hmac
import secrets
import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.db.models.functions import Now

from comun.modelos import DB_RESTRICT, check_choices

# Contrato de la escena de la oficina. El layout 2 es la oficina de 120 x 120; el 1 (implícito) era la de 100.
# Las filas y las instantáneas sin la versión actual se descartan: una pestaña vieja no puede sembrar ni dirigir
# la oficina nueva. El cliente debe enviar «version_layout» en cada POST de la escena (ver views.py).
LADO_ESCENA = 120
VERSION_LAYOUT = 2


class EstadoConexionAgente(models.TextChoices):
    """Estados de conexión del agente."""
    CONECTADO = 'conectado', 'Conectado'
    DESCONECTADO = 'desconectado', 'Desconectado'


class CaritaAgente(models.TextChoices):
    """Carita que el StickS3 dibuja en pantalla mientras escucha, piensa y habla."""
    CLASICA = 'clasica', 'Clásica'
    ROBOT = 'robot', 'Robot'
    GATITO = 'gatito', 'Gatito'
    MINIMAL = 'minimal', 'Minimal'
    CONSOLA = 'consola', 'Consola'


class Agente(models.Model):
    """Agente inteligente vinculado al dispositivo de un usuario."""

    EstadoConexion = EstadoConexionAgente
    Carita = CaritaAgente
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
    # Ajustes que el dispositivo recibe en cada señal de conexión (se cambian desde la web)
    volumen = models.PositiveSmallIntegerField(default=70, db_default=70)
    carita = models.CharField(max_length=15, choices=CaritaAgente, default=CaritaAgente.CONSOLA,
                              db_default=CaritaAgente.CONSOLA)
    fondo = models.CharField(max_length=7, default='#0B1220', db_default='#0B1220')
    color = models.CharField(max_length=7, default='#FFFFFF', db_default='#FFFFFF')
    animaciones = models.BooleanField(default=True, db_default=True)
    hora = models.BooleanField(default=True, db_default=True)
    # Zona horaria fija en minutos respecto a UTC (p. ej. -360 = Centro de México); vacío: hora del Pacífico con su horario
    zona_minutos = models.SmallIntegerField(null=True, blank=True, db_column='zonaMinutos')
    # Firmware: huella que reporta el Stick, si la web pidió actualizarlo y el último error al hacerlo
    version_firmware = models.CharField(max_length=12, null=True, blank=True, db_column='versionFirmware')
    actualizar_pendiente = models.BooleanField(default=False, db_default=False, db_column='actualizarPendiente')
    error_actualizacion = models.CharField(max_length=200, null=True, blank=True, db_column='errorActualizacion')
    # Hay ajustes o cambios de red sin entregar: la espera larga del dispositivo termina antes para que los pida ya
    ajustes_pendientes = models.BooleanField(default=False, db_default=False, db_column='ajustesPendientes')
    # Red Wi-Fi que el dispositivo reportó en su última señal (sin IP) y las redes que tiene guardadas (solo nombres)
    red_actual = models.CharField(max_length=32, null=True, blank=True, db_column='redActual')
    red_senal = models.SmallIntegerField(null=True, blank=True, db_column='redSenal')
    redes_guardadas = models.JSONField(null=True, blank=True, db_column='redesGuardadas')
    # Cambios de red pedidos desde la web: [{accion: agregar, ssid, clave} | {accion: quitar, ssid}]. Se borran en
    # cuanto se entregan al dispositivo, así la contraseña no se queda en el servidor.
    redes_pendientes = models.JSONField(null=True, blank=True, db_column='redesPendientes')
    # Red elegida desde la web: el dispositivo se cambia a ella y la prueba primero al reconectar; sin ella, automática.
    # red_error es la red preferida a la que el dispositivo no pudo conectarse (la reporta él mismo).
    red_preferida = models.CharField(max_length=32, null=True, blank=True, db_column='redPreferida')
    red_error = models.CharField(max_length=32, null=True, blank=True, db_column='redError')

    class Meta:
        db_table = 'AGENTE'
        constraints = [check_choices('estado_conexion', EstadoConexionAgente, 'ck_agente_estado_conexion'),
                       check_choices('carita', CaritaAgente, 'ck_agente_carita'),
                       models.CheckConstraint(condition=Q(volumen__lte=100), name='ck_agente_volumen'),
                       models.CheckConstraint(condition=Q(fondo__regex=r'^#[0-9A-F]{6}$') & Q(color__regex=r'^#[0-9A-F]{6}$'),
                                              name='ck_agente_colores'),
                       models.CheckConstraint(condition=Q(zona_minutos__isnull=True) |
                                              Q(zona_minutos__gte=-720, zona_minutos__lte=840), name='ck_agente_zona')]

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


class VinculacionDispositivo(models.Model):
    """Código de 6 dígitos que muestra un dispositivo sin clave para vincularse desde la web.

    El dispositivo lo pide con su identificador; la persona lo escribe en la web y queda ligado a su agente. La clave se
    genera hasta que el dispositivo vuelve a consultar, se le entrega esa única vez y el código se borra: nunca se guarda
    la clave en claro.
    """
    VIGENCIA_SEGUNDOS = 600

    identificador = models.CharField(max_length=64, unique=True)
    codigo = models.CharField(max_length=6, unique=True)
    expira = models.DateTimeField()
    agente = models.ForeignKey(Agente, models.DB_CASCADE, null=True, blank=True, db_column='agenteId',
                               related_name='vinculaciones')

    class Meta:
        db_table = 'VINCULACION_DISPOSITIVO'

    def __str__(self):
        return f'{self.identificador} · {self.codigo}'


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
    # El chat (0) va antes que las variantes de aprendizaje (1); a igual prioridad, la más antigua
    prioridad = models.PositiveSmallIntegerField(default=0, db_default=0)

    class Meta:
        db_table = 'PUENTE_TRABAJO'
        indexes = [models.Index(fields=['vence'], name='ix_puente_trabajo_libre', condition=Q(tomado__isnull=True))]


class ViaPregunta(models.TextChoices):
    """Cómo se resolvió una pregunta del chat (registro de la consola del agente)."""
    BANCO = 'banco', 'Banco de respuestas'
    FIJA = 'fija', 'Respuesta incluida'
    ATAJO = 'atajo', 'Automatizado'
    HERRAMIENTA = 'herramienta', 'Consulta con datos'
    ACCION = 'accion', 'Acción por confirmar'
    PREGUNTA = 'pregunta', 'Pidió un dato'
    IA = 'ia', 'Redactó la IA'
    FUERA = 'fuera', 'No entendida'
    SIN_IA = 'sin_ia', 'IA no disponible'
    INACTIVO = 'inactivo', 'Agente inactivo'
    APRENDIDA = 'aprendida', 'Frase aprendida'


class CalificacionPregunta(models.TextChoices):
    """Calificación que el usuario le dio a la respuesta del agente."""
    LIKE = 'like', 'Me gusta'
    DISLIKE = 'dislike', 'No me gusta'


class CanalPregunta(models.TextChoices):
    WEB = 'web', 'Chat web'
    CONSOLA = 'consola', 'Consola'
    VOZ = 'voz', 'Voz del Stick'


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


class AliasGuia(models.Model):
    """Frase extra que lleva a una guía de instructions.md, editable desde la consola.

    El sistema revisa primero sus patrones; un alias solo se usa cuando ninguna guía del código coincide. Así lo
    enseñado no puede contradecir una guía existente.
    """
    frase = models.CharField(max_length=300)
    frase_normal = models.CharField(max_length=300, unique=True, db_column='fraseNormal')
    guia = models.CharField(max_length=60)
    activa = models.BooleanField(default=True, db_default=True)
    usos = models.PositiveIntegerField(default=0, db_default=0)
    creada_por = models.ForeignKey(settings.AUTH_USER_MODEL, models.SET_NULL, null=True, blank=True,
                                   db_column='creadaPorId', related_name='+')
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    actualizado = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'ALIAS_GUIA'
        ordering = ['guia', 'frase']

    def __str__(self):
        return f'{self.frase} → {self.guia}'


class CorreccionVoz(models.Model):
    """Corrección de lo que el transcriptor oye mal («amanda un aviso» → «manda un aviso»): se aplica a la voz del
    Stick y del navegador antes de atenderla. Se edita desde la consola (Voz)."""
    dice = models.CharField(max_length=120)
    dice_normal = models.CharField(max_length=120, unique=True, db_column='diceNormal')
    debe_decir = models.CharField(max_length=120, db_column='debeDecir')
    activa = models.BooleanField(default=True, db_default=True)
    usos = models.PositiveIntegerField(default=0, db_default=0)
    creada_por = models.ForeignKey(settings.AUTH_USER_MODEL, models.SET_NULL, null=True, blank=True,
                                   db_column='creadaPorId', related_name='+')
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')

    class Meta:
        db_table = 'CORRECCION_VOZ'
        ordering = ['dice']

    def __str__(self):
        return f'{self.dice} → {self.debe_decir}'


class PreguntaAgente(models.Model):
    """Cada mensaje del chat con su respuesta y cómo se resolvió (para el dashboard y el registro de la consola)."""
    Via = ViaPregunta
    Canal = CanalPregunta
    Calificacion = CalificacionPregunta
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
    calificacion = models.CharField(max_length=10, choices=CalificacionPregunta, null=True, blank=True)
    # Marca manual de la consola: la pregunta se oyó o se interpretó mal, pero se conserva para medir y revisar.
    no_entendida = models.BooleanField(default=False, db_default=False, db_column='noEntendida')
    # Argumentos con los que se ejecutó la tool (sin claves privadas «_…»). Solo se guardan si la tool respondió bien
    # y el mensaje no completaba una acción a medias: así se sabe si la frase se puede aprender con un like.
    argumentos = models.JSONField(null=True, blank=True)
    # Mensaje con dislike que esta pregunta aclara («¿qué querías decir?»)
    aclara = models.ForeignKey('self', models.SET_NULL, null=True, blank=True, db_column='aclaraId',
                               related_name='aclaraciones')
    # Pregunta del agente que el mensaje contestaba (tool y campo, o «confirmar» con una acción preparada): mide cuántas
    # llamadas a la IA son solo para llenar un dato
    pendiente_tool = models.CharField(max_length=60, null=True, blank=True, db_column='pendienteTool')
    pendiente_campo = models.CharField(max_length=60, null=True, blank=True, db_column='pendienteCampo')
    # Tiempo dentro de la llamada a la IA y, de él, lo que esperó en la cola a que el ESP puente la tomara
    ms_ia = models.PositiveIntegerField(null=True, blank=True, db_column='msIa')
    ms_cola = models.PositiveIntegerField(null=True, blank=True, db_column='msCola')
    # Voz del Stick: el turno se parte en tres tiempos para saber dónde se va la espera. «milisegundos» es el agente
    # (IA y tools); estos son el audio a texto y el texto a voz. bytes_habla / 44100 da los segundos de la respuesta.
    ms_transcripcion = models.PositiveIntegerField(null=True, blank=True)
    ms_habla = models.PositiveIntegerField(null=True, blank=True)  # hasta el primer trozo de audio
    ms_habla_total = models.PositiveIntegerField(null=True, blank=True)  # hasta el último trozo (o el corte)
    bytes_habla = models.PositiveIntegerField(null=True, blank=True)

    class Meta:
        db_table = 'PREGUNTA_AGENTE'
        ordering = ['-fecha_registro']
        constraints = [check_choices('via', ViaPregunta, 'ck_pregunta_agente_via'),
                       check_choices('canal', CanalPregunta, 'ck_pregunta_agente_canal'),
                       check_choices('calificacion', CalificacionPregunta, 'ck_pregunta_agente_calificacion')]
        indexes = [models.Index(fields=['-fecha_registro'], name='ix_pregunta_agente_fecha'),
                   models.Index(fields=['via', '-fecha_registro'], name='ix_pregunta_agente_via')]


class TipoAprendizaje(models.TextChoices):
    CONSULTA = 'consulta', 'Consulta'
    INTENCION = 'intencion', 'Intención'


class OrigenAprendizaje(models.TextChoices):
    LIKE = 'like', 'Like'
    ACLARACION = 'aclaracion', 'Aclaración'
    VARIANTE = 'variante', 'Variante'
    CONSOLA = 'consola', 'Consola'


class AprendizajeAgente(models.Model):
    """Frase que el agente aprendió de un like, de una aclaración tras un dislike, de lo que enseñó un administrador
    desde la consola o como variante generada por la IA.
    Consulta: ejecuta la tool con sus argumentos (sin proyecto: se usa el activo). Intención: llama la tool sin datos
    para que pregunte lo que falta y pida confirmación."""
    Tipo = TipoAprendizaje
    Origen = OrigenAprendizaje
    frase = models.CharField(max_length=300)
    frase_normal = models.CharField(max_length=300, unique=True, db_column='fraseNormal')
    tool = models.CharField(max_length=60)
    argumentos = models.JSONField(null=True, blank=True)
    tipo = models.CharField(max_length=10, choices=Tipo)
    origen = models.CharField(max_length=12, choices=Origen)
    # Las variantes apuntan a la frase de la que salieron; al borrar la frase se borran sus variantes
    madre = models.ForeignKey('self', models.CASCADE, null=True, blank=True, db_column='madreId',
                              related_name='variantes')
    pregunta = models.ForeignKey(PreguntaAgente, models.SET_NULL, null=True, blank=True, db_column='preguntaId',
                                 related_name='aprendizajes')
    creada_por = models.ForeignKey(settings.AUTH_USER_MODEL, models.SET_NULL, null=True, blank=True,
                                   db_column='creadaPorId', related_name='+')
    usos = models.PositiveIntegerField(default=0, db_default=0)
    activa = models.BooleanField(default=True, db_default=True)
    variantes_generadas = models.BooleanField(default=False, db_default=False, db_column='variantesGeneradas')
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')

    class Meta:
        db_table = 'APRENDIZAJE_AGENTE'
        ordering = ['-fecha_registro']
        constraints = [check_choices('tipo', TipoAprendizaje, 'ck_aprendizaje_agente_tipo'),
                       check_choices('origen', OrigenAprendizaje, 'ck_aprendizaje_agente_origen')]
        indexes = [models.Index(fields=['variantes_generadas'], name='ix_aprendizaje_pendiente',
                                condition=Q(variantes_generadas=False))]

    def __str__(self):
        return self.frase


class ConversacionAgente(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    usuario = models.ForeignKey(settings.AUTH_USER_MODEL, models.CASCADE, related_name='conversaciones_agente')
    titulo = models.CharField(max_length=90)
    actualizada = models.DateTimeField(auto_now=True)
    # Solo en las conversaciones por voz: el Stick que habló y el día que agrupa lo hablado
    dispositivo = models.CharField(max_length=64, null=True, blank=True)
    dia = models.DateField(null=True, blank=True)
    sesion = models.PositiveIntegerField(default=1, db_default=1)
    # Conversación del chat de prueba de la consola: se guarda igual que la principal, pero no aparece en su lista
    consola = models.BooleanField(default=False, db_default=False)

    class Meta:
        indexes = [models.Index(fields=['usuario', '-actualizada'], name='ix_conversacion_usuario')]
        constraints = [models.UniqueConstraint(fields=['dispositivo', 'dia', 'sesion'],
                                               condition=models.Q(dispositivo__isnull=False),
                                               name='uq_conversacion_dispositivo_dia_sesion')]


class TurnoAgente(models.Model):
    conversacion = models.ForeignKey(ConversacionAgente, models.CASCADE, related_name='turnos')
    mensaje = models.CharField(max_length=500)
    resultado = models.JSONField()
    fecha = models.DateTimeField(auto_now_add=True)


class DiaLibre(models.Model):
    """Día libre que el líder da a un proyecto: ese día los agentes de la oficina hacen fiesta."""
    proyecto = models.ForeignKey('proyectos.Proyecto', DB_RESTRICT, db_column='proyectoId', related_name='dias_libres')
    fecha = models.DateField()
    creado_por = models.ForeignKey(settings.AUTH_USER_MODEL, DB_RESTRICT, db_column='creadoPor', related_name='+')
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')

    class Meta:
        db_table = 'DIA_LIBRE'
        constraints = [models.UniqueConstraint(fields=['proyecto', 'fecha'], name='uq_dia_libre')]


class EscenaAgente(models.Model):
    """Última posición pública de un monito en la escena compartida del proyecto.

    Cada usuario actualiza solo su propia fila. Un navegador director mezcla estas posiciones con su simulación
    de los agentes sin conexión y publica la instantánea completa en EscenaProyecto; los demás dibujan esa misma
    instantánea. Así cada persona mueve solo su monito y todos ven la misma oficina.
    """
    proyecto = models.ForeignKey('proyectos.Proyecto', models.DB_CASCADE, db_column='proyectoId',
                                 related_name='escena_agentes')
    usuario = models.ForeignKey(settings.AUTH_USER_MODEL, models.DB_CASCADE, db_column='usuarioId',
                                related_name='escena_agente')
    x = models.FloatField()
    y = models.FloatField()
    # Versión del layout con el que se publicó esta posición. 0 = fila anterior a la oficina 120.
    version_layout = models.PositiveSmallIntegerField(default=0, db_default=0, db_column='versionLayout')
    pose = models.CharField(max_length=20, blank=True, default='pie')
    estado = models.CharField(max_length=80, blank=True, default='')
    globo = models.CharField(max_length=200, blank=True, null=True)
    modo = models.CharField(max_length=15, blank=True, default='automatico')
    mira = models.FloatField(null=True, blank=True)
    asiento = models.FloatField(null=True, blank=True)
    zona = models.CharField(max_length=20, blank=True, default='')
    lleva = models.CharField(max_length=20, blank=True, null=True)
    celular = models.BooleanField(default=False, db_default=False)
    dormido = models.BooleanField(default=False, db_default=False)
    actualizado = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'ESCENA_AGENTE'
        constraints = [models.UniqueConstraint(fields=['proyecto', 'usuario'], name='uq_escena_agente')]
        indexes = [models.Index(fields=['proyecto', 'actualizado'], name='ix_escena_agente_proyecto')]


class EscenaProyecto(models.Model):
    """Escena completa y autoritativa de un proyecto, publicada por uno de los navegadores abiertos.

    El servidor elige un director con un préstamo corto (`latido`). Ese navegador simula a todos los monitos,
    mezcla las posiciones que publican los demás dueños y sube una instantánea. Los demás navegadores dibujan esa
    misma instantánea; si el director se va, otro toma el relevo y la escena continúa.
    """
    proyecto = models.OneToOneField('proyectos.Proyecto', models.DB_CASCADE, db_column='proyectoId',
                                    related_name='escena_oficina')
    director = models.ForeignKey(settings.AUTH_USER_MODEL, models.DB_CASCADE, null=True, blank=True,
                                 db_column='directorId', related_name='+')
    # Identifica la pestaña/dispositivo exacto: dos dispositivos con la misma cuenta no deben dirigir a la vez.
    director_sesion = models.CharField(max_length=64, blank=True, default='', db_column='directorSesion')
    latido = models.DateTimeField(null=True, blank=True)
    snapshot = models.JSONField(null=True, blank=True)
    # Órdenes de muebles pendientes para el director de servidor. El navegador las encola y el servicio las aplica.
    ordenes = models.JSONField(default=list, blank=True)
    # Versión del layout de la instantánea. 0 = escena anterior a la oficina 120; no se reutiliza.
    version_layout = models.PositiveSmallIntegerField(default=0, db_default=0, db_column='versionLayout')
    actualizado = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'ESCENA_PROYECTO'

