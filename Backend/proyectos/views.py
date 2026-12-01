from datetime import date, timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Count, IntegerField, OuterRef, Q, Subquery, Value
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import mixins, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.exceptions import MethodNotAllowed, PermissionDenied, ValidationError
from rest_framework.response import Response

from actividades.models import Actividad
from agente.models import PeticionAgente
from basedatos.models import (VistaActividadPorVencer, VistaCalendario, VistaCargaTrabajo, VistaDashboardProyecto,
                              VistaGastosPorCategoria, VistaMiembrosProyecto, VistaPresupuestoProyecto)
from basedatos import procedimientos
from comun.api import (BorradoRestringidoMixin, EsLiderDelProyecto, FiltroProyectoMixin, LiderEscribe, exigir_lider,
                        proyectos_visibles)
from comun.correo import DIAS_INVITACION, enlace, enviar, firmar
from incidentes.serializers import ArchivarSerializer
from notificaciones.models import Notificacion
from usuarios.models import Usuario

from .consultas import proyectos_con_rol
from .descargas import descargar_archivo
from .models import (ArchivoProyecto, Equipo, Funcion, Gasto, Invitacion, Proyecto, ProyectoMiembro,
                     UsuarioEquipo)
from .serializers import (AgregarIntegranteSerializer, AreaColaboradorSerializer, ArchivoProyectoSerializer,
                          CalendarioSerializer, CargaTrabajoSerializer, ColaboradorSerializer, DashboardSerializer,
                          DecisionSalidaSerializer, EquipoSerializer, FuncionSerializer, GastosCategoriaSerializer,
                          GastoRechazoSerializer, GastoSerializer, InvitacionSerializer, MiembroProyectoSerializer,
                          PorVencerSerializer, PresupuestoSerializer, ProyectoSerializer)


def contar(modelo):
    filas = modelo.objects.filter(funcion=OuterRef('pk')).values('funcion').annotate(n=Count('funcion')).values('n')
    return Coalesce(Subquery(filas, output_field=IntegerField()), Value(0))


class FuncionViewSet(BorradoRestringidoMixin, FiltroProyectoMixin, viewsets.ModelViewSet):
    """API de las áreas de trabajo de cada proyecto; solo su líder las crea, edita o borra."""
    serializer_class = FuncionSerializer
    permission_classes = [LiderEscribe]
    campo_proyecto = 'proyecto'
    queryset = Funcion.objects.annotate(num_integrantes=contar(ProyectoMiembro), num_actividades=contar(Actividad))

    def perform_create(self, serializer):
        exigir_lider(self.request.user, serializer.validated_data['proyecto'])
        serializer.save()


def burndown(proyecto, actividades):
    """Actividades sin terminar al cierre de cada día, del inicio del proyecto a hoy (o a su fin)."""
    fechas = list(actividades.values_list('fecha_terminada', flat=True))
    fin = proyecto.fecha_fin or max(actividades.values_list('fecha_limite', flat=True), default=proyecto.fecha_inicio)
    ultimo = min(date.today(), fin)
    dias = (ultimo - proyecto.fecha_inicio).days + 1
    restantes = [sum(1 for f in fechas if f is None or f > proyecto.fecha_inicio + timedelta(d)) for d in range(max(dias, 0))]
    return {'inicio': proyecto.fecha_inicio, 'fin': fin, 'total': len(fechas), 'restantes': restantes}


def enviar_invitacion(invitacion):
    """Correo de invitación: con cuenta, lleva a responderla; sin cuenta, a registrarse con ese correo."""
    proyecto, area = invitacion.proyecto.nombre, invitacion.funcion.nombre if invitacion.funcion else ''
    if Usuario.objects.filter(correo=invitacion.correo).exists():
        destino, paso = enlace('/invitaciones'), 'Inicia sesión para aceptarla o rechazarla:'
    else:
        token = firmar({'i': invitacion.pk, 'c': invitacion.correo}, 'invitacion')
        destino, paso = enlace('/registro', correo=invitacion.correo, invitacion=token), 'Crea tu cuenta con este correo para unirte:'
    quien = invitacion.invitado_por.nombre_completo
    datos = [('Proyecto', proyecto)] + ([('Área', area)] if area else []) + [('Invitado por', quien)]
    con_cuenta = destino.endswith('/invitaciones')
    enviado = enviar(invitacion.correo, f'Te invitaron a «{proyecto}»',
                     [f'{quien} te invitó a unirte al proyecto «{proyecto}»{f" en el área de {area}" if area else ""}.',
                      paso],
                     datos=datos, boton=('Ver invitación' if con_cuenta else 'Crear mi cuenta', destino),
                     nota=f'La invitación vence en {DIAS_INVITACION} días. Si no la esperabas, ignora este correo.',
                     motivo="Recibes este correo porque te invitaron a un proyecto en T'MO.")
    return destino, enviado


class ProyectoViewSet(viewsets.ModelViewSet):
    """API de proyectos con su dashboard, presupuesto, calendario, colaboradores e invitaciones.
    Cualquier cuenta crea proyectos y queda como su líder."""
    serializer_class = ProyectoSerializer
    queryset = Proyecto.objects.none()
    permission_classes = [LiderEscribe]
    campo_proyecto = ''
    http_method_names = ['get', 'post', 'patch', 'put', 'delete', 'head', 'options']

    def get_queryset(self):
        qs = proyectos_con_rol(self.request.user)
        estado = self.request.query_params.get('estado')
        return qs.filter(estado=estado) if estado else qs

    def perform_create(self, serializer):
        serializer.save(creado_por=self.request.user)

    @extend_schema(responses=inline_serializer('Dashboard', {
        'resumen': DashboardSerializer(), 'carga': CargaTrabajoSerializer(many=True),
        'por_vencer': PorVencerSerializer(many=True), 'peticiones_pendientes': serializers.IntegerField(),
        'burndown': inline_serializer('Burndown', {
            'inicio': serializers.DateField(), 'fin': serializers.DateField(), 'total': serializers.IntegerField(),
            'restantes': serializers.ListField(child=serializers.IntegerField())})}))
    @action(detail=True, permission_classes=[EsLiderDelProyecto])
    def dashboard(self, request, pk=None):
        proyecto = self.get_object()
        actividades = Actividad.objects.filter(proyecto=proyecto)
        terminadas = dict(actividades.filter(estado=Actividad.Estado.TERMINADA)
                          .values_list('responsable').annotate(n=Count('id')))
        carga = CargaTrabajoSerializer(
            VistaCargaTrabajo.objects.filter(proyecto_id=proyecto.pk).order_by('-activas'), many=True).data
        for c in carga:
            c['terminadas'] = terminadas.get(c['usuario_id'], 0)
        areas = (Funcion.objects.filter(proyecto=proyecto)
                 .annotate(total=Count('actividades'),
                           terminadas=Count('actividades', filter=Q(actividades__estado=Actividad.Estado.TERMINADA)),
                           en_proceso=Count('actividades', filter=Q(actividades__estado=Actividad.Estado.EN_PROCESO)),
                           pendientes=Count('actividades', filter=Q(actividades__estado=Actividad.Estado.PENDIENTE)))
                 .filter(total__gt=0).order_by('-total', 'nombre')[:5])
        return Response({
            'resumen': DashboardSerializer(VistaDashboardProyecto.objects.get(proyecto_id=proyecto.pk)).data,
            'areas': [{'funcion_id': area.pk, 'funcion': area.nombre, 'color': area.color,
                       'total': area.total, 'terminadas': area.terminadas, 'en_proceso': area.en_proceso,
                       'pendientes': area.pendientes,
                       'avance': round(area.terminadas * 100 / area.total, 1)} for area in areas],
            'carga': carga,
            'burndown': burndown(proyecto, actividades),
            'por_vencer': PorVencerSerializer(
                VistaActividadPorVencer.objects.filter(proyecto_id=proyecto.pk).order_by('fecha_limite'), many=True).data,
            'peticiones_pendientes': PeticionAgente.objects.filter(
                estado='pendiente', usuario__participaciones__proyecto=proyecto).count(),
        })

    @extend_schema(responses=inline_serializer('Presupuesto', {
        'resumen': PresupuestoSerializer(), 'categorias': GastosCategoriaSerializer(many=True)}))
    @action(detail=True, permission_classes=[IsAuthenticated])
    def presupuesto(self, request, pk=None):
        proyecto = self.get_object()
        return Response({
            'resumen': PresupuestoSerializer(VistaPresupuestoProyecto.objects.get(proyecto_id=proyecto.pk)).data,
            'categorias': GastosCategoriaSerializer(
                VistaGastosPorCategoria.objects.filter(proyecto_id=proyecto.pk).order_by('-total'), many=True).data,
        })

    @extend_schema(parameters=[OpenApiParameter('desde', str), OpenApiParameter('hasta', str)],
                   responses=CalendarioSerializer(many=True))
    @action(detail=True)
    def calendario(self, request, pk=None):
        qs = VistaCalendario.objects.filter(proyecto_id=self.get_object().pk)
        try:
            if request.query_params.get('desde'):
                qs = qs.filter(fecha__gte=request.query_params['desde'])
            if request.query_params.get('hasta'):
                qs = qs.filter(fecha__lte=request.query_params['hasta'])
            return Response(CalendarioSerializer(qs.order_by('fecha', 'hora'), many=True).data)
        except Exception:
            raise ValidationError({'detail': 'Usa fechas con formato AAAA-MM-DD.'})

    @extend_schema(responses=MiembroProyectoSerializer(many=True))
    @action(detail=True)
    def miembros(self, request, pk=None):
        qs = VistaMiembrosProyecto.objects.filter(proyecto_id=self.get_object().pk).order_by('usuario')
        return Response(MiembroProyectoSerializer(qs, many=True).data)

    # DELETE se habilita solo para las rutas de colaboradores e invitaciones; los proyectos no se eliminan
    def destroy(self, request, *args, **kwargs):
        raise MethodNotAllowed('DELETE')

    @extend_schema(responses=ColaboradorSerializer(many=True))
    @action(detail=True, permission_classes=[IsAuthenticated])
    def colaboradores(self, request, pk=None):
        qs = (ProyectoMiembro.objects.filter(proyecto=self.get_object())
              .select_related('usuario').prefetch_related('usuario__membresias__equipo')
              .order_by('rol', 'usuario__nombre_pila', 'usuario__pri_ape'))
        return Response(ColaboradorSerializer(qs, many=True).data)

    @extend_schema(request=AreaColaboradorSerializer, responses=ColaboradorSerializer, methods=['PATCH'])
    @extend_schema(responses={204: None}, methods=['DELETE'])
    @action(detail=True, methods=['patch', 'delete'], url_path=r'colaboradores/(?P<usuario>\d+)',
            permission_classes=[IsAuthenticated])
    def colaborador(self, request, pk=None, usuario=None):
        proyecto = self.get_object()
        miembro = get_object_or_404(ProyectoMiembro.objects.select_related('usuario'), proyecto=proyecto, usuario_id=usuario)
        # Un miembro no sale directo: pide su salida y un líder la aprueba. Cambiar el área o quitar a otros es del líder
        if request.method == 'DELETE' and miembro.usuario_id == request.user.pk and miembro.rol != ProyectoMiembro.Rol.LIDER:
            if miembro.salida_solicitada is None:
                ProyectoMiembro.objects.filter(proyecto=proyecto, usuario_id=usuario).update(salida_solicitada=timezone.now())
                for lider in proyecto.miembros.filter(rol=ProyectoMiembro.Rol.LIDER).exclude(usuario_id=usuario):
                    Notificacion.objects.create(
                        usuario_id=lider.usuario_id, tipo=Notificacion.Tipo.AVISO, enlace='/usuarios-equipos',
                        proyecto=proyecto,
                        mensaje=f'{miembro.usuario.nombre_completo} pidió salir del proyecto «{proyecto.nombre}». Apruébalo o recházalo en Usuarios y equipos.')
            return Response({'salida_pendiente': True}, status=202)
        if not (request.method == 'DELETE' and miembro.usuario_id == request.user.pk):
            exigir_lider(request.user, proyecto)
        if request.method == 'PATCH':
            datos = AreaColaboradorSerializer(data=request.data)
            datos.is_valid(raise_exception=True)
            if not proyecto.funciones.filter(pk=datos.validated_data['funcion']).exists():
                raise ValidationError({'funcion': 'Elige un área de este proyecto.'})
            with transaction.atomic():
                ProyectoMiembro.objects.filter(proyecto=proyecto, usuario_id=usuario).update(
                    funcion_id=datos.validated_data['funcion'])
            miembro.refresh_from_db()
            return Response(ColaboradorSerializer(miembro).data)
        if proyecto.actividades.filter(responsable_id=usuario).exclude(estado='terminada').exists():
            raise ValidationError({'detail': 'Reasigna primero sus actividades activas.'})
        with transaction.atomic():
            ProyectoMiembro.objects.filter(proyecto=proyecto, usuario_id=usuario).delete()
        return Response(status=204)

    @extend_schema(request=DecisionSalidaSerializer, responses={204: None})
    @action(detail=True, methods=['post'], url_path=r'colaboradores/(?P<usuario>\d+)/salida', permission_classes=[IsAuthenticated])
    def salida(self, request, pk=None, usuario=None):
        """El líder aprueba (quita a la persona) o rechaza la solicitud de salida de un miembro."""
        proyecto = self.get_object()
        exigir_lider(request.user, proyecto)
        miembro = get_object_or_404(ProyectoMiembro.objects.select_related('usuario'), proyecto=proyecto, usuario_id=usuario,
                                    salida_solicitada__isnull=False)
        datos = DecisionSalidaSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        if datos.validated_data['aprobar']:
            if proyecto.actividades.filter(responsable_id=usuario).exclude(estado='terminada').exists():
                raise ValidationError({'detail': 'Reasigna primero sus actividades activas.'})
            with transaction.atomic():
                ProyectoMiembro.objects.filter(proyecto=proyecto, usuario_id=usuario).delete()
            texto = f'Tu salida del proyecto «{proyecto.nombre}» fue aprobada.'
        else:
            ProyectoMiembro.objects.filter(proyecto=proyecto, usuario_id=usuario).update(salida_solicitada=None)
            texto = f'El líder rechazó tu salida del proyecto «{proyecto.nombre}»; sigues en el proyecto.'
        Notificacion.objects.create(usuario_id=usuario, tipo=Notificacion.Tipo.AVISO, mensaje=texto, enlace='/proyectos',
                                    proyecto=proyecto)
        return Response(status=204)

    @extend_schema(request=InvitacionSerializer, responses=InvitacionSerializer(many=True), methods=['GET'])
    @extend_schema(request=InvitacionSerializer, responses={201: InvitacionSerializer}, methods=['POST'])
    @action(detail=True, methods=['get', 'post'], permission_classes=[IsAuthenticated])
    def invitaciones(self, request, pk=None):
        proyecto = self.get_object()
        exigir_lider(request.user, proyecto)
        if request.method == 'GET':
            qs = proyecto.invitaciones.filter(estado=Invitacion.Estado.PENDIENTE).select_related('proyecto', 'invitado_por', 'funcion')
            return Response(InvitacionSerializer(qs.order_by('-fecha_registro'), many=True).data)
        datos = InvitacionSerializer(data=request.data, context={'proyecto': proyecto})
        datos.is_valid(raise_exception=True)
        with transaction.atomic():
            invitacion = datos.save(proyecto=proyecto, invitado_por=request.user, rol=ProyectoMiembro.Rol.MIEMBRO)
        destino, enviado = enviar_invitacion(invitacion)
        respuesta = InvitacionSerializer(invitacion).data
        # Si el correo no salió (sin SMTP o por un error), el líder recibe el enlace para compartirlo él mismo
        respuesta['correo_enviado'] = enviado
        if settings.DEBUG or not enviado:
            respuesta['enlace'] = destino
        return Response(respuesta, status=201)

    @extend_schema(responses={204: None})
    @action(detail=True, methods=['delete'], url_path=r'invitaciones/(?P<invitacion>\d+)',
            permission_classes=[IsAuthenticated])
    def cancelar_invitacion(self, request, pk=None, invitacion=None):
        proyecto = self.get_object()
        exigir_lider(request.user, proyecto)
        actualizadas = proyecto.invitaciones.filter(pk=invitacion, estado=Invitacion.Estado.PENDIENTE).update(
            estado=Invitacion.Estado.CANCELADA)
        if not actualizadas:
            raise ValidationError({'detail': 'La invitación no existe o ya fue respondida.'})
        return Response(status=204)

    @extend_schema(request=None, responses=InvitacionSerializer)
    @action(detail=True, methods=['post'], url_path=r'invitaciones/(?P<invitacion>\d+)/reenviar',
            permission_classes=[IsAuthenticated])
    def reenviar_invitacion(self, request, pk=None, invitacion=None):
        """Vuelve a mandar el correo de una invitación pendiente."""
        proyecto = self.get_object()
        exigir_lider(request.user, proyecto)
        invitacion = proyecto.invitaciones.filter(pk=invitacion, estado=Invitacion.Estado.PENDIENTE).first()
        if not invitacion:
            raise ValidationError({'detail': 'La invitación no existe o ya fue respondida.'})
        destino, enviado = enviar_invitacion(invitacion)
        respuesta = {**InvitacionSerializer(invitacion).data, 'correo_enviado': enviado}
        if settings.DEBUG or not enviado:
            respuesta['enlace'] = destino
        return Response(respuesta)


class InvitacionViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    """Invitaciones pendientes dirigidas al correo de quien consulta."""
    serializer_class = InvitacionSerializer

    def get_queryset(self):
        return (Invitacion.objects.filter(correo=self.request.user.correo, estado=Invitacion.Estado.PENDIENTE)
                .select_related('proyecto', 'invitado_por').order_by('-fecha_registro'))

    @extend_schema(request=None, responses={204: None})
    @action(detail=True, methods=['post'])
    def aceptar(self, request, pk=None):
        procedimientos.responder_invitacion(self.get_object(), request.user, True)
        return Response(status=204)

    @extend_schema(request=None, responses={204: None})
    @action(detail=True, methods=['post'])
    def rechazar(self, request, pk=None):
        procedimientos.responder_invitacion(self.get_object(), request.user, False)
        return Response(status=204)


class EquipoViewSet(BorradoRestringidoMixin, FiltroProyectoMixin, viewsets.ModelViewSet):
    """API de equipos (grupos de personas del proyecto) y sus integrantes."""
    serializer_class = EquipoSerializer
    permission_classes = [LiderEscribe]
    campo_proyecto = 'proyecto'
    queryset = Equipo.objects.prefetch_related('integrantes').order_by('id')

    def perform_create(self, serializer):
        exigir_lider(self.request.user, serializer.validated_data['proyecto'])
        serializer.save()

    @extend_schema(request=AgregarIntegranteSerializer, responses=EquipoSerializer)
    @action(detail=True, methods=['post'])
    def integrantes(self, request, pk=None):
        equipo = self.get_object()
        datos = AgregarIntegranteSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        UsuarioEquipo.objects.create(equipo=equipo, usuario_id=datos.validated_data['usuario'])
        return Response(self.get_serializer(self.get_object()).data, status=201)

    @extend_schema(responses=EquipoSerializer)
    @action(detail=True, methods=['delete'], url_path=r'integrantes/(?P<usuario>\d+)')
    def integrante(self, request, pk=None, usuario=None):
        # Salir de un equipo no saca a la persona del proyecto ni cambia sus actividades
        get_object_or_404(UsuarioEquipo, equipo=self.get_object(), usuario_id=usuario).delete()
        return Response(self.get_serializer(self.get_object()).data)


class GastoViewSet(FiltroProyectoMixin, mixins.ListModelMixin, mixins.CreateModelMixin,
                   mixins.RetrieveModelMixin, mixins.UpdateModelMixin, mixins.DestroyModelMixin,
                   viewsets.GenericViewSet):
    """API de gastos del proyecto y su validación por el líder."""
    serializer_class = GastoSerializer
    permission_classes = [IsAuthenticated]
    queryset = Gasto.objects.select_related('usuario', 'validado_por').order_by('-fecha_gasto', '-id')

    def get_queryset(self):
        qs = super().get_queryset()
        if self.action == 'list':
            qs = qs.filter(archivado=self.request.query_params.get('archivados') == '1')
            estado = self.request.query_params.get('estado')
            if estado:
                qs = qs.filter(estado=estado)
        return qs

    @staticmethod
    def _mensaje_gasto(gasto, texto):
        return f'{texto}: «{gasto.concepto}» (${gasto.monto:,.2f}).'

    def _avisar_lideres(self, gasto):
        lideres = (gasto.proyecto.miembros
                   .filter(rol=ProyectoMiembro.Rol.LIDER, usuario__estado=Usuario.Estado.ACTIVO)
                   .exclude(usuario_id=self.request.user.pk)
                   .select_related('usuario'))
        mensaje = self._mensaje_gasto(
            gasto, f'{self.request.user.nombre_completo} registró un gasto pendiente de validación')
        Notificacion.objects.bulk_create([
            Notificacion(usuario=lider.usuario, tipo=Notificacion.Tipo.GASTO, mensaje=mensaje,
                         enlace=f'/presupuesto?gasto={gasto.pk}', proyecto_id=gasto.proyecto_id)
            for lider in lideres
        ])

    def _avisar_creador(self, gasto, texto):
        if gasto.usuario_id == self.request.user.pk:
            return
        Notificacion.objects.create(
            usuario=gasto.usuario, tipo=Notificacion.Tipo.GASTO, mensaje=self._mensaje_gasto(gasto, texto),
            enlace=f'/presupuesto?gasto={gasto.pk}', proyecto_id=gasto.proyecto_id)

    def perform_create(self, serializer):
        proyecto = serializer.validated_data['proyecto']
        if proyecto not in proyectos_visibles(self.request.user):
            raise ValidationError({'proyecto': 'No tienes acceso a ese proyecto.'})
        es_lider = self.request.user.es_lider_de(proyecto)
        gasto = serializer.save(
            usuario=self.request.user,
            estado=Gasto.Estado.APROBADO if es_lider else Gasto.Estado.PENDIENTE,
            validado_por=self.request.user if es_lider else None,
            fecha_validacion=timezone.now() if es_lider else None,
        )
        if not es_lider:
            self._avisar_lideres(gasto)

    def perform_update(self, serializer):
        gasto = self.get_object()
        if gasto.usuario_id != self.request.user.pk:
            raise PermissionDenied('Solo quien registró el gasto puede editarlo.')
        if gasto.estado == Gasto.Estado.APROBADO:
            raise ValidationError({'detail': 'Un gasto aprobado ya no se puede editar; solo archivar.'})
        proyecto = serializer.validated_data.get('proyecto')
        if proyecto is not None and proyecto.pk != gasto.proyecto_id:
            raise ValidationError({'proyecto': 'El proyecto del gasto no se puede cambiar.'})
        gasto = serializer.save(estado=Gasto.Estado.PENDIENTE, validado_por=None,
                                fecha_validacion=None, nota_validacion=None)
        self._avisar_lideres(gasto)

    def perform_destroy(self, instance):
        if instance.usuario_id != self.request.user.pk:
            raise PermissionDenied('Solo quien registró el gasto puede eliminarlo.')
        if instance.estado == Gasto.Estado.APROBADO:
            raise ValidationError({'detail': 'Un gasto aprobado ya no se puede eliminar; solo archivar.'})
        instance.delete()

    @extend_schema(request=None, responses=GastoSerializer)
    @action(detail=True, methods=['post'])
    def aprobar(self, request, pk=None):
        gasto = self.get_object()
        exigir_lider(request.user, gasto.proyecto)
        if gasto.estado != Gasto.Estado.PENDIENTE:
            raise ValidationError({'detail': 'Solo se pueden aprobar gastos pendientes.'})
        gasto.estado = Gasto.Estado.APROBADO
        gasto.validado_por = request.user
        gasto.fecha_validacion = timezone.now()
        gasto.nota_validacion = None
        gasto.save(update_fields=['estado', 'validado_por', 'fecha_validacion', 'nota_validacion'])
        self._avisar_creador(gasto, f'{request.user.nombre_completo} aprobó tu gasto')
        return Response(self.get_serializer(gasto).data)

    @extend_schema(request=GastoRechazoSerializer, responses=GastoSerializer)
    @action(detail=True, methods=['post'])
    def rechazar(self, request, pk=None):
        gasto = self.get_object()
        exigir_lider(request.user, gasto.proyecto)
        if gasto.estado != Gasto.Estado.PENDIENTE:
            raise ValidationError({'detail': 'Solo se pueden rechazar gastos pendientes.'})
        datos = GastoRechazoSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        gasto.estado = Gasto.Estado.RECHAZADO
        gasto.validado_por = request.user
        gasto.fecha_validacion = timezone.now()
        gasto.nota_validacion = datos.validated_data['nota']
        gasto.save(update_fields=['estado', 'validado_por', 'fecha_validacion', 'nota_validacion'])
        self._avisar_creador(gasto, f'{request.user.nombre_completo} rechazó tu gasto: {gasto.nota_validacion}')
        return Response(self.get_serializer(gasto).data)

    @extend_schema(request=ArchivarSerializer, responses=GastoSerializer)
    @action(detail=True, methods=['post'])
    def archivar(self, request, pk=None):
        """Archiva o desarchiva un gasto aprobado; archivado sigue contando en el presupuesto."""
        gasto = self.get_object()
        exigir_lider(request.user, gasto.proyecto)
        if gasto.estado != Gasto.Estado.APROBADO:
            raise ValidationError({'detail': 'Solo se pueden archivar gastos aprobados.'})
        datos = ArchivarSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        gasto.archivado = datos.validated_data['archivado']
        gasto.save(update_fields=['archivado'])
        return Response(self.get_serializer(gasto).data)


class ArchivoProyectoViewSet(FiltroProyectoMixin, mixins.ListModelMixin, mixins.CreateModelMixin,
                             mixins.DestroyModelMixin, viewsets.GenericViewSet):
    """API de archivos del proyecto."""
    serializer_class = ArchivoProyectoSerializer
    queryset = ArchivoProyecto.objects.order_by('-fecha_registro')

    @extend_schema(responses={(200, 'application/octet-stream'): bytes})
    @action(detail=True)
    def descargar(self, request, pk=None):
        return descargar_archivo(self.get_object())

    def perform_create(self, serializer):
        if serializer.validated_data['proyecto'] not in proyectos_visibles(self.request.user):
            raise ValidationError({'proyecto': 'No tienes acceso a ese proyecto.'})
        serializer.save(usuario=self.request.user)

    def perform_destroy(self, instance):
        if not (self.request.user.es_lider_de(instance.proyecto) or instance.usuario_id == self.request.user.pk):
            raise ValidationError({'detail': 'Solo quien lo subió o el líder puede eliminarlo.'})
        instance.delete()
