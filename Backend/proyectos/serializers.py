from django.utils import timezone
from django.utils.html import strip_tags
from rest_framework import serializers

from basedatos.models import (VistaActividadPorVencer, VistaCalendario, VistaCargaTrabajo, VistaDashboardProyecto,
                              VistaGastosPorCategoria, VistaMiembrosProyecto, VistaPresupuestoProyecto)

from usuarios.models import Usuario

from .html import limpiar_html_proyecto
from .models import ArchivoProyecto, Equipo, Funcion, Gasto, Invitacion, Proyecto, ProyectoMiembro, UsuarioEquipo


class FuncionSerializer(serializers.ModelSerializer):
    """Serializa las áreas de trabajo de un proyecto."""
    integrantes = serializers.IntegerField(source='num_integrantes', read_only=True)
    actividades = serializers.IntegerField(source='num_actividades', read_only=True)

    class Meta:
        model = Funcion
        fields = ['id', 'nombre', 'color', 'proyecto', 'fecha_registro', 'integrantes', 'actividades']
        read_only_fields = ['fecha_registro']

    def validate_nombre(self, valor):
        return valor.strip()

    def validate(self, attrs):
        proyecto = attrs.get('proyecto', getattr(self.instance, 'proyecto', None))
        if self.instance and 'proyecto' in attrs and attrs['proyecto'] != self.instance.proyecto:
            raise serializers.ValidationError({'proyecto': 'Un área no puede cambiarse de proyecto.'})
        nombre = attrs.get('nombre')
        if nombre and Funcion.objects.filter(proyecto=proyecto, nombre__iexact=nombre).exclude(
                pk=getattr(self.instance, 'pk', None)).exists():
            raise serializers.ValidationError({'nombre': 'Esa área ya existe en el proyecto.'})
        return attrs


class ProyectoSerializer(serializers.ModelSerializer):
    """Serializa y valida los proyectos; mi_rol es el rol de quien consulta en ese proyecto."""
    avance = serializers.DecimalField(max_digits=5, decimal_places=2, read_only=True)
    mi_rol = serializers.SerializerMethodField()
    # Pedí salir de este proyecto y espero la aprobación del líder
    salida_pendiente = serializers.SerializerMethodField()
    # Todas las personas que lideran el proyecto; el detalle las muestra a cualquier miembro
    lideres = serializers.SerializerMethodField()
    presupuesto = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=0, required=False)
    dias_alerta = serializers.IntegerField(min_value=1, max_value=365, required=False)

    class Meta:
        model = Proyecto
        fields = ['id', 'nombre', 'archivado', 'prioridad', 'objetivos', 'estado', 'presupuesto', 'fecha_inicio', 'fecha_fin',
                  'descripcion', 'dias_alerta', 'creado_por', 'avance', 'mi_rol', 'salida_pendiente', 'lideres']
        read_only_fields = ['creado_por', 'fecha_inicio', 'lideres']

    def validate_objetivos(self, valor):
        try:
            limpio = limpiar_html_proyecto(valor)
        except ValueError as error:
            raise serializers.ValidationError(str(error))
        if not strip_tags(limpio).replace('\xa0', ' ').strip():
            raise serializers.ValidationError('Agrega al menos un objetivo.')
        return limpio

    def validate_descripcion(self, valor):
        try:
            return limpiar_html_proyecto(valor)
        except ValueError as error:
            raise serializers.ValidationError(str(error))

    def get_mi_rol(self, proyecto) -> str | None:
        if hasattr(proyecto, 'mi_rol'):
            return proyecto.mi_rol
        return self.context['request'].user.rol_en(proyecto)

    def get_salida_pendiente(self, proyecto) -> bool:
        if hasattr(proyecto, 'salida_pendiente'):
            return bool(proyecto.salida_pendiente)
        return ProyectoMiembro.objects.filter(proyecto=proyecto, usuario=self.context['request'].user,
                                              salida_solicitada__isnull=False).exists()

    def get_lideres(self, proyecto) -> list[str]:
        return [miembro.usuario.nombre_completo for miembro in proyecto.miembros.all()
                if miembro.rol == ProyectoMiembro.Rol.LIDER and miembro.usuario.estado == Usuario.Estado.ACTIVO]

    def validate(self, attrs):
        if self.instance is None:
            attrs['fecha_inicio'] = timezone.localdate()
            attrs['estado'] = Proyecto.Estado.PENDIENTE
        inicio = attrs.get('fecha_inicio', getattr(self.instance, 'fecha_inicio', None))
        fin = attrs.get('fecha_fin', getattr(self.instance, 'fecha_fin', None))
        if inicio and fin and fin < inicio:
            raise serializers.ValidationError({'fecha_fin': 'La fecha de fin no puede ser anterior a la de inicio.'})
        return attrs


class IntegranteSerializer(serializers.ModelSerializer):
    """Serializa un integrante de equipo."""
    class Meta:
        model = UsuarioEquipo
        fields = ['usuario']


class EquipoSerializer(serializers.ModelSerializer):
    """Serializa los equipos (grupos de personas del proyecto) con sus integrantes."""
    integrantes = IntegranteSerializer(many=True, read_only=True)
    usuarios = serializers.ListField(child=serializers.IntegerField(), write_only=True, required=False)

    class Meta:
        model = Equipo
        fields = ['id', 'nombre', 'proyecto', 'fecha_registro', 'integrantes', 'usuarios']
        read_only_fields = ['fecha_registro']

    def validate_nombre(self, valor):
        return valor.strip()

    def validate(self, attrs):
        if self.instance and 'proyecto' in attrs and attrs['proyecto'] != self.instance.proyecto:
            raise serializers.ValidationError({'proyecto': 'Un equipo no puede cambiarse de proyecto.'})
        return attrs

    def create(self, datos):
        usuarios = datos.pop('usuarios', [])
        equipo = super().create(datos)
        UsuarioEquipo.objects.bulk_create([UsuarioEquipo(equipo=equipo, usuario_id=u) for u in dict.fromkeys(usuarios)])
        return equipo


class ColaboradorSerializer(serializers.ModelSerializer):
    """Persona con acceso al proyecto, su rol, su área de trabajo y sus equipos."""
    usuario = serializers.IntegerField(source='usuario_id', read_only=True)
    nombre = serializers.CharField(source='usuario.nombre_completo', read_only=True)
    correo = serializers.CharField(source='usuario.correo', read_only=True)
    foto = serializers.CharField(source='usuario.foto', read_only=True, allow_null=True)
    estado = serializers.CharField(source='usuario.estado', read_only=True)
    equipos = serializers.SerializerMethodField()

    class Meta:
        model = ProyectoMiembro
        fields = ['usuario', 'nombre', 'correo', 'foto', 'estado', 'rol', 'funcion', 'fecha_registro', 'equipos',
                  'salida_solicitada']
        read_only_fields = fields

    def get_equipos(self, miembro) -> list[str]:
        # Una membresía huérfana (equipo borrado sin cascada) no debe tumbar el listado de colaboradores.
        equipos = []
        for membresia in miembro.usuario.membresias.all():
            equipo = getattr(membresia, 'equipo', None)
            if equipo and equipo.proyecto_id == miembro.proyecto_id:
                equipos.append(equipo.nombre)
        return equipos


class DecisionSalidaSerializer(serializers.Serializer):
    """Respuesta del líder a una solicitud de salida: true la aprueba (quita a la persona), false la rechaza."""
    aprobar = serializers.BooleanField()


class AreaColaboradorSerializer(serializers.Serializer):
    """Nueva área de trabajo de una persona en el proyecto."""
    funcion = serializers.IntegerField()


class InvitacionSerializer(serializers.ModelSerializer):
    """Invitación a un proyecto, vista por el líder o por la persona invitada; siempre invita como miembro."""
    proyecto_nombre = serializers.CharField(source='proyecto.nombre', read_only=True)
    funcion = serializers.PrimaryKeyRelatedField(queryset=Funcion.objects.all(),
                                                 error_messages={'required': 'Elige el área de trabajo.',
                                                                 'null': 'Elige el área de trabajo.'})
    funcion_nombre = serializers.CharField(source='funcion.nombre', read_only=True, default=None)
    invitado_por_nombre = serializers.CharField(source='invitado_por.nombre_completo', read_only=True)
    tiene_cuenta = serializers.SerializerMethodField()

    class Meta:
        model = Invitacion
        fields = ['id', 'correo', 'rol', 'funcion', 'funcion_nombre', 'estado', 'fecha_registro', 'fecha_respuesta',
                  'proyecto', 'proyecto_nombre', 'invitado_por_nombre', 'tiene_cuenta']
        read_only_fields = ['rol', 'estado', 'fecha_registro', 'fecha_respuesta', 'proyecto']

    def validate_correo(self, valor):
        return Usuario.objects.normalize_email(valor)

    def validate_funcion(self, funcion):
        proyecto = self.context.get('proyecto')
        if proyecto is not None and funcion.proyecto_id != proyecto.pk:
            raise serializers.ValidationError('Elige un área de este proyecto.')
        return funcion

    def get_tiene_cuenta(self, invitacion) -> bool:
        return Usuario.objects.filter(correo=invitacion.correo).exists()


class AgregarIntegranteSerializer(serializers.Serializer):
    """Datos para agregar un integrante a un equipo."""
    usuario = serializers.IntegerField()


class GastoSerializer(serializers.ModelSerializer):
    """Serializa los gastos y su estado de validación."""
    validado_por_nombre = serializers.CharField(source='validado_por.nombre_completo', read_only=True, default=None)
    detalles = serializers.CharField(max_length=250, allow_blank=True, allow_null=True, required=False,
                                  trim_whitespace=True)

    class Meta:
        model = Gasto
        fields = ['id', 'monto', 'concepto', 'detalles', 'fecha_registro', 'evidencia', 'categoria', 'fecha_gasto',
                  'proyecto', 'usuario', 'archivado', 'estado', 'validado_por', 'validado_por_nombre',
                  'fecha_validacion', 'nota_validacion']
        read_only_fields = ['fecha_registro', 'usuario', 'archivado', 'estado', 'validado_por',
                            'fecha_validacion', 'nota_validacion']


class GastoRechazoSerializer(serializers.Serializer):
    """Motivo obligatorio para rechazar un gasto."""
    nota = serializers.CharField(allow_blank=False, trim_whitespace=True,
                                 error_messages={'blank': 'Escribe el motivo del rechazo.'})


class ArchivoProyectoSerializer(serializers.ModelSerializer):
    """Serializa los archivos del proyecto."""
    class Meta:
        model = ArchivoProyecto
        fields = ['id', 'nombre', 'tipo', 'url', 'fecha_registro', 'proyecto', 'usuario']
        read_only_fields = ['fecha_registro', 'usuario']


# ===================== Lecturas de las vistas SQL =====================

def de_vista(modelo):
    campos = [f.name for f in modelo._meta.concrete_fields]
    meta = type('Meta', (), {'model': modelo, 'fields': campos, 'read_only_fields': campos})
    return type(f'{modelo.__name__}Serializer', (serializers.ModelSerializer,), {'Meta': meta})


DashboardSerializer = de_vista(VistaDashboardProyecto)
CargaTrabajoSerializer = de_vista(VistaCargaTrabajo)
PorVencerSerializer = de_vista(VistaActividadPorVencer)
PresupuestoSerializer = de_vista(VistaPresupuestoProyecto)
GastosCategoriaSerializer = de_vista(VistaGastosPorCategoria)
CalendarioSerializer = de_vista(VistaCalendario)
MiembroProyectoSerializer = de_vista(VistaMiembrosProyecto)
