from django.conf import settings
from django.db import models
from django.db.models import F, Q
from django.db.models.functions import Lower, Now

from comun.modelos import DB_RESTRICT, URL_HTTP, Prioridad, check_choices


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


class Funcion(models.Model):
    """Área de trabajo de un proyecto (p. ej. Backend, Ventas); cada persona del proyecto tiene una."""

    nombre = models.CharField(max_length=60)
    color = models.CharField(max_length=7)
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    proyecto = models.ForeignKey(Proyecto, models.DB_CASCADE, db_column='proyectoId', related_name='funciones')

    class Meta:
        db_table = 'FUNCION'
        ordering = ['nombre']
        constraints = [
            models.UniqueConstraint('proyecto', Lower('nombre'), name='uq_funcion_nombre'),
            models.CheckConstraint(condition=Q(color__regex=r'^#[0-9A-Fa-f]{6}$'), name='ck_funcion_color'),
        ]

    def __str__(self):
        return self.nombre


class RolProyecto(models.TextChoices):
    """Rol de una persona dentro de un proyecto: líder o miembro."""
    LIDER = 'lider', 'Líder'
    MIEMBRO = 'miembro', 'Miembro'


class ProyectoMiembro(models.Model):
    """Persona con acceso a un proyecto, su rol y su área de trabajo; una cuenta puede liderar unos y ser miembro de otros."""

    Rol = RolProyecto
    pk = models.CompositePrimaryKey('proyecto', 'usuario')
    proyecto = models.ForeignKey(Proyecto, models.DB_CASCADE, db_column='proyectoId', related_name='miembros')
    usuario = models.ForeignKey(settings.AUTH_USER_MODEL, DB_RESTRICT, db_column='usuarioId',
                                related_name='participaciones')
    rol = models.CharField(max_length=20, choices=Rol, default=Rol.MIEMBRO, db_default=Rol.MIEMBRO)
    funcion = models.ForeignKey(Funcion, DB_RESTRICT, null=True, blank=True, db_column='funcionId', related_name='miembros')
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    # Un miembro pide salir del proyecto y un líder lo aprueba (lo quita) o lo rechaza (se borra la solicitud)
    salida_solicitada = models.DateTimeField(null=True, blank=True, db_column='salidaSolicitada')
    # Puestos fijos de la oficina virtual, del 0 al 17. Se conservan mientras la persona siga en el proyecto.
    escritorio_slot = models.SmallIntegerField(null=True, blank=True, db_column='escritorioSlot')
    cama_slot = models.SmallIntegerField(null=True, blank=True, db_column='camaSlot')

    class Meta:
        db_table = 'PROYECTO_MIEMBRO'
        constraints = [
            check_choices('rol', RolProyecto, 'ck_proyecto_miembro_rol'),
            models.CheckConstraint(condition=Q(escritorio_slot__isnull=True)
                                   | Q(escritorio_slot__gte=0, escritorio_slot__lte=17),
                                   name='ck_proyecto_miembro_escritorio_slot'),
            models.CheckConstraint(condition=Q(cama_slot__isnull=True) | Q(cama_slot__gte=0, cama_slot__lte=17),
                                   name='ck_proyecto_miembro_cama_slot'),
            models.UniqueConstraint(fields=['proyecto', 'escritorio_slot'], name='uq_proyecto_miembro_escritorio_slot'),
            models.UniqueConstraint(fields=['proyecto', 'cama_slot'], name='uq_proyecto_miembro_cama_slot'),
        ]
        indexes = [models.Index(fields=['usuario'], name='ix_proyecto_miembro_usuario')]


class EstadoInvitacion(models.TextChoices):
    """Estados de una invitación a un proyecto."""
    PENDIENTE = 'pendiente', 'Pendiente'
    ACEPTADA = 'aceptada', 'Aceptada'
    RECHAZADA = 'rechazada', 'Rechazada'
    CANCELADA = 'cancelada', 'Cancelada'


class Invitacion(models.Model):
    """Invitación por correo para unirse a un proyecto como miembro de un área de trabajo."""

    Estado = EstadoInvitacion
    correo = models.EmailField(max_length=150)
    rol = models.CharField(max_length=20, choices=RolProyecto, default=RolProyecto.MIEMBRO,
                           db_default=RolProyecto.MIEMBRO)
    estado = models.CharField(max_length=20, choices=Estado, default=Estado.PENDIENTE, db_default=Estado.PENDIENTE)
    fecha_registro = models.DateTimeField(db_default=Now(), db_column='fechaRegistro')
    fecha_respuesta = models.DateTimeField(null=True, blank=True, db_column='fechaRespuesta')
    proyecto = models.ForeignKey(Proyecto, models.DB_CASCADE, db_column='proyectoId', related_name='invitaciones')
    funcion = models.ForeignKey(Funcion, DB_RESTRICT, null=True, blank=True, db_column='funcionId', related_name='invitaciones')
    invitado_por = models.ForeignKey(settings.AUTH_USER_MODEL, DB_RESTRICT, db_column='invitadoPor',
                                     related_name='invitaciones_enviadas')

    class Meta:
        db_table = 'INVITACION'
        constraints = [
            check_choices('rol', RolProyecto, 'ck_invitacion_rol'),
            check_choices('estado', EstadoInvitacion, 'ck_invitacion_estado'),
            models.CheckConstraint(condition=Q(correo__regex=r'^[^@\s]+@[^@\s]+\.[^@\s]+$'), name='ck_invitacion_correo'),
            models.UniqueConstraint(Lower('correo'), 'proyecto', condition=Q(estado='pendiente'),
                                    name='uq_invitacion_pendiente'),
        ]
        indexes = [models.Index(Lower('correo'), 'estado', name='ix_invitacion_correo')]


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
    """Integrante de un equipo; los equipos solo agrupan personas del proyecto."""

    pk = models.CompositePrimaryKey('equipo', 'usuario')
    equipo = models.ForeignKey(Equipo, models.DB_CASCADE, db_column='equipoId', related_name='integrantes')
    usuario = models.ForeignKey(settings.AUTH_USER_MODEL, DB_RESTRICT, db_column='usuarioId',
                                related_name='membresias')

    class Meta:
        db_table = 'USUARIO_EQUIPO'


class TipoArchivoProyecto(models.TextChoices):
    """Tipo de adjunto: archivo subido al almacenamiento o enlace externo."""
    ARCHIVO = 'archivo', 'Archivo'
    ENLACE = 'enlace', 'Enlace'


class ArchivoProyecto(models.Model):
    """Archivo adjunto a un proyecto."""

    Tipo = TipoArchivoProyecto
    nombre = models.CharField(max_length=200)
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


class EstadoGasto(models.TextChoices):
    """Validación de un gasto por el líder del proyecto."""
    PENDIENTE = 'pendiente', 'Pendiente'
    APROBADO = 'aprobado', 'Aprobado'
    RECHAZADO = 'rechazado', 'Rechazado'


class Gasto(models.Model):
    """Gasto registrado contra el presupuesto del proyecto."""

    Estado = EstadoGasto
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
    # Archivado por el líder: deja de verse en la lista, pero sigue contando en el presupuesto si está aprobado
    archivado = models.BooleanField(default=False, db_default=False)
    estado = models.CharField(max_length=20, choices=EstadoGasto, default=EstadoGasto.PENDIENTE,
                              db_default=EstadoGasto.PENDIENTE)
    validado_por = models.ForeignKey(settings.AUTH_USER_MODEL, models.DB_SET_NULL, null=True, blank=True,
                                     db_column='validadoPor', related_name='gastos_validados')
    fecha_validacion = models.DateTimeField(null=True, blank=True, db_column='fechaValidacion')
    nota_validacion = models.TextField(null=True, blank=True, db_column='notaValidacion')

    class Meta:
        db_table = 'GASTO'
        constraints = [
            models.CheckConstraint(condition=Q(monto__gt=0), name='ck_gasto_monto'),
            models.CheckConstraint(condition=Q(evidencia__regex=URL_HTTP), name='ck_gasto_evidencia'),
            check_choices('estado', EstadoGasto, 'ck_gasto_estado'),
        ]
        indexes = [
            models.Index(fields=['proyecto', '-fecha_gasto'], name='ix_gasto_proyecto'),
            models.Index(fields=['proyecto', 'estado'], name='ix_gasto_proyecto_estado'),
        ]
