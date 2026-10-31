from django.contrib.postgres.fields import ArrayField
from django.db import models


class VistaBase(models.Model):
    """Base de solo lectura para los modelos de vistas SQL."""
    class Meta:
        abstract = True
        managed = False

    def save(self, *args, **kwargs):
        raise NotImplementedError('Las vistas son de solo lectura.')

    def delete(self, *args, **kwargs):
        raise NotImplementedError('Las vistas son de solo lectura.')


class VistaMiembrosProyecto(VistaBase):
    """Integrantes de cada proyecto con su equipo y función."""

    pk = models.CompositePrimaryKey('equipo_id', 'usuario_id')
    proyecto_id = models.BigIntegerField(db_column='proyectoId')
    equipo_id = models.BigIntegerField(db_column='equipoId')
    equipo = models.CharField(max_length=100)
    usuario_id = models.BigIntegerField(db_column='usuarioId')
    usuario = models.TextField()
    correo = models.CharField(max_length=150)
    rol = models.CharField(max_length=20)
    estado = models.CharField(max_length=20)
    funcion_id = models.BigIntegerField(db_column='funcionId')
    funcion = models.CharField(max_length=60)
    funcion_color = models.CharField(max_length=7, db_column='funcionColor')

    class Meta(VistaBase.Meta):
        db_table = 'vw_miembros_proyecto'


class CamposActividad(VistaBase):
    """Columnas comunes de las vistas de actividades."""

    id = models.BigIntegerField(primary_key=True)
    proyecto_id = models.BigIntegerField(db_column='proyectoId')
    proyecto = models.CharField(max_length=150)
    titulo = models.CharField(max_length=200)
    descripcion = models.TextField(null=True)
    estado = models.CharField(max_length=20)
    prioridad = models.CharField(max_length=20)
    fecha_inicio = models.DateField(db_column='fechaInicio')
    fecha_limite = models.DateField(db_column='fechaLimite')
    dias_restantes = models.IntegerField(db_column='diasRestantes')
    responsable_id = models.BigIntegerField(db_column='responsableId')
    responsable = models.TextField()
    funcion_id = models.BigIntegerField(db_column='funcionId')
    funcion = models.CharField(max_length=60)
    funcion_color = models.CharField(max_length=7, db_column='funcionColor')
    creado_por_id = models.BigIntegerField(db_column='creadoPor')
    comentarios = models.BigIntegerField()
    entregables = models.BigIntegerField()

    class Meta(VistaBase.Meta):
        abstract = True


class VistaActividad(CamposActividad):
    """Actividades con los datos del tablero y la lista."""

    class Meta(VistaBase.Meta):
        db_table = 'vw_actividades'


class VistaActividadPorVencer(CamposActividad):
    """Actividades no terminadas próximas a vencer."""

    dias_alerta = models.SmallIntegerField(db_column='diasAlerta')
    vencida = models.BooleanField()

    class Meta(VistaBase.Meta):
        db_table = 'vw_actividades_por_vencer'


class VistaPresupuestoProyecto(VistaBase):
    """Presupuesto total, utilizado y disponible por proyecto."""

    proyecto_id = models.BigIntegerField(primary_key=True, db_column='proyectoId')
    proyecto = models.CharField(max_length=150)
    presupuesto = models.DecimalField(max_digits=12, decimal_places=2)
    utilizado = models.DecimalField(max_digits=12, decimal_places=2)
    disponible = models.DecimalField(max_digits=12, decimal_places=2)
    porcentaje_utilizado = models.DecimalField(max_digits=7, decimal_places=2, db_column='porcentajeUtilizado')
    gastos = models.BigIntegerField()

    class Meta(VistaBase.Meta):
        db_table = 'vw_presupuesto_proyecto'


class VistaGastosPorCategoria(VistaBase):
    """Gastos del proyecto agrupados por categoría."""

    pk = models.CompositePrimaryKey('proyecto_id', 'categoria')
    proyecto_id = models.BigIntegerField(db_column='proyectoId')
    categoria = models.CharField(max_length=50)
    gastos = models.BigIntegerField()
    total = models.DecimalField(max_digits=12, decimal_places=2)

    class Meta(VistaBase.Meta):
        db_table = 'vw_gastos_por_categoria'


class VistaDashboardProyecto(VistaBase):
    """KPIs del dashboard por proyecto."""

    proyecto_id = models.BigIntegerField(primary_key=True, db_column='proyectoId')
    nombre = models.CharField(max_length=150)
    estado = models.CharField(max_length=20)
    prioridad = models.CharField(max_length=20)
    dias_alerta = models.SmallIntegerField(db_column='diasAlerta')
    actividades = models.BigIntegerField()
    pendientes = models.BigIntegerField()
    en_proceso = models.BigIntegerField(db_column='enProceso')
    terminadas = models.BigIntegerField()
    avance = models.DecimalField(max_digits=5, decimal_places=2)
    por_vencer = models.BigIntegerField(db_column='porVencer')
    reuniones_por_aprobar = models.BigIntegerField(db_column='reunionesPorAprobar')
    incidentes_abiertos = models.BigIntegerField(db_column='incidentesAbiertos')
    presupuesto_disponible = models.DecimalField(max_digits=12, decimal_places=2, db_column='presupuestoDisponible')

    class Meta(VistaBase.Meta):
        db_table = 'vw_dashboard_proyecto'


class VistaCargaTrabajo(VistaBase):
    """Actividades pendientes por miembro y proyecto."""

    pk = models.CompositePrimaryKey('proyecto_id', 'usuario_id')
    proyecto_id = models.BigIntegerField(db_column='proyectoId')
    usuario_id = models.BigIntegerField(db_column='usuarioId')
    usuario = models.TextField()
    pendientes = models.BigIntegerField()
    en_proceso = models.BigIntegerField(db_column='enProceso')
    activas = models.BigIntegerField()

    class Meta(VistaBase.Meta):
        db_table = 'vw_carga_trabajo'


class VistaCalendario(VistaBase):
    """Fechas límite de actividades y reuniones para el calendario."""

    pk = models.CompositePrimaryKey('tipo', 'id')
    tipo = models.CharField(max_length=10)
    id = models.BigIntegerField()
    proyecto_id = models.BigIntegerField(db_column='proyectoId')
    titulo = models.CharField(max_length=200)
    fecha = models.DateField()
    hora = models.TimeField(null=True)
    fecha_inicio = models.DateField(null=True, db_column='fechaInicio')
    etiqueta = models.CharField(max_length=60)
    color = models.CharField(max_length=7)
    estado = models.CharField(max_length=20)

    class Meta(VistaBase.Meta):
        db_table = 'vw_calendario'


class VistaReunion(VistaBase):
    """Reuniones con autor y participantes."""

    id = models.BigIntegerField(primary_key=True)
    titulo = models.CharField(max_length=200)
    fecha = models.DateField()
    hora = models.TimeField()
    modalidad = models.CharField(max_length=15)
    notas = models.TextField(null=True)
    fecha_registro = models.DateTimeField(db_column='fechaRegistro')
    estado = models.CharField(max_length=15)
    proyecto_id = models.BigIntegerField(db_column='proyectoId')
    creado_por_id = models.BigIntegerField(db_column='creadoPor')
    autor = models.TextField()
    participantes = ArrayField(models.BigIntegerField())

    class Meta(VistaBase.Meta):
        db_table = 'vw_reuniones'


class VistaIncidente(VistaBase):
    """Incidentes con proyecto, actividad y autor."""

    id = models.BigIntegerField(primary_key=True)
    proyecto_id = models.BigIntegerField(db_column='proyectoId')
    equipo_id = models.BigIntegerField(db_column='equipoId')
    nombre = models.CharField(max_length=200)
    descripcion = models.TextField()
    estado = models.CharField(max_length=20)
    prioridad = models.CharField(max_length=20)
    fecha_registro = models.DateTimeField(db_column='fechaRegistro')
    evidencia = models.CharField(max_length=500, null=True)
    actividad_id = models.BigIntegerField(db_column='actividadId')
    actividad = models.CharField(max_length=200)
    reportado_por_id = models.BigIntegerField(db_column='reportadoPor')
    reporta = models.TextField()

    class Meta(VistaBase.Meta):
        db_table = 'vw_incidentes'


class VistaDocumento(VistaBase):
    """Reportes y minutas en una sola lista."""

    pk = models.CompositePrimaryKey('tipo', 'id')
    tipo = models.CharField(max_length=10)
    id = models.BigIntegerField()
    proyecto_id = models.BigIntegerField(db_column='proyectoId')
    equipo_id = models.BigIntegerField(db_column='equipoId')
    nombre = models.CharField(max_length=200)
    descripcion = models.CharField(max_length=300, null=True)
    fecha_registro = models.DateTimeField(db_column='fechaRegistro')
    creado_por_id = models.BigIntegerField(db_column='creadoPor')
    autor = models.TextField()
    plantilla = models.CharField(max_length=120)
    comentarios = models.BigIntegerField()
    vistas = models.BigIntegerField()

    class Meta(VistaBase.Meta):
        db_table = 'vw_documentos'


class VistaPeticionPendiente(VistaBase):
    """Peticiones al agente pendientes de aprobar."""

    id = models.BigIntegerField(primary_key=True)
    fecha_registro = models.DateTimeField(db_column='fechaRegistro')
    tipo = models.CharField(max_length=25)
    comando = models.TextField()
    accion = models.CharField(max_length=100, null=True)
    usuario_id = models.BigIntegerField(db_column='usuarioId')
    usuario = models.TextField()
    actividad_id = models.BigIntegerField(null=True, db_column='actividadId')
    reunion_id = models.BigIntegerField(null=True, db_column='reunionId')
    dispositivo = models.CharField(max_length=80)

    class Meta(VistaBase.Meta):
        db_table = 'vw_peticiones_pendientes'


class VistaNotificacionesPendientes(VistaBase):
    """Número de notificaciones sin leer por usuario."""

    usuario_id = models.BigIntegerField(primary_key=True, db_column='usuarioId')
    no_leidas = models.BigIntegerField(db_column='noLeidas')
    ultima = models.DateTimeField()

    class Meta(VistaBase.Meta):
        db_table = 'vw_notificaciones_pendientes'


class VistaDatasetActividad(VistaBase):
    """Dataset de actividades para el módulo analítico."""

    actividad_id = models.BigIntegerField(primary_key=True, db_column='actividadId')
    proyecto_id = models.BigIntegerField(db_column='proyectoId')
    prioridad_proyecto = models.CharField(max_length=20, db_column='prioridadProyecto')
    estado_proyecto = models.CharField(max_length=20, db_column='estadoProyecto')
    funcion = models.CharField(max_length=60)
    prioridad = models.CharField(max_length=20)
    estado = models.CharField(max_length=20)
    responsable_id = models.BigIntegerField(db_column='responsableId')
    duracion_planeada_dias = models.IntegerField(db_column='duracionPlaneadaDias')
    dia_del_proyecto = models.IntegerField(db_column='diaDelProyecto')
    comentarios = models.BigIntegerField()
    entregables = models.BigIntegerField()
    incidentes = models.BigIntegerField()
    carga_responsable = models.BigIntegerField(db_column='cargaResponsable')
    vencida = models.BooleanField()

    class Meta(VistaBase.Meta):
        db_table = 'vw_dataset_actividades'
