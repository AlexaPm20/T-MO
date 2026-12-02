import hashlib
import hmac
import json
import math
import time
import urllib.error
import urllib.request

import psycopg
from django.conf import settings
from django.core import signing
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Q
from django.http import StreamingHttpResponse
from django.utils import timezone
from drf_spectacular.utils import OpenApiExample, OpenApiParameter, extend_schema, extend_schema_view, inline_serializer
from rest_framework import mixins, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.renderers import JSONRenderer
from rest_framework.response import Response
from rest_framework.views import APIView

from comun.api import proyectos_liderados
from proyectos.models import Proyecto, ProyectoMiembro

from . import aprendizaje, banco, chat, eventos_oficina, oficina, puente, servicio, sugerencias, tools
from .autenticacion import AutenticacionDispositivo
from .models import (Agente, DiaLibre, EscenaAgente, EscenaProyecto, LADO_ESCENA, PeticionAgente, PreguntaAgente,
                     VERSION_LAYOUT)
from .serializers import (AgenteSerializer, ClaveSerializer, ConexionSerializer, EntradaSerializer,
                          EscenaAgenteSerializer, PeticionSerializer, ResolverSerializer, RespuestaAgenteSerializer)


def _respuesta(resultado):
    return Response(RespuestaAgenteSerializer(resultado).data)


def _agente_de(usuario):
    agente = Agente.objects.filter(usuario=usuario).first()
    if not agente:
        raise NotFound('No tienes un dispositivo vinculado.')
    return agente


class MiAgenteView(APIView):
    """Consulta y registra el agente del usuario actual."""

    @extend_schema(responses={200: AgenteSerializer, 204: None})
    def get(self, request):
        servicio.actualizar_desconectados()
        agente = Agente.objects.filter(usuario=request.user).first()
        return Response(AgenteSerializer(agente).data) if agente else Response(status=204)

    @extend_schema(request=AgenteSerializer, responses={201: AgenteSerializer},
                   description='Vincula el dispositivo y regresa en «clave» la clave que se configura en el ESP '
                               '(solo se muestra esta vez).')
    def post(self, request):
        if Agente.objects.filter(usuario=request.user).exists():
            raise ValidationError({'detail': 'Ya tienes un dispositivo vinculado.'})
        datos = AgenteSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        agente = Agente(usuario=request.user, **datos.validated_data)
        clave = agente.generar_clave()
        agente.save()
        return Response({**AgenteSerializer(agente).data, 'clave': clave}, status=201)

    @extend_schema(responses={204: None})
    def delete(self, request):
        Agente.objects.filter(usuario=request.user).delete()
        return Response(status=204)


class ClaveAgenteView(APIView):
    """Genera una clave nueva para el dispositivo; la anterior deja de servir."""

    @extend_schema(request=None, responses=ClaveSerializer)
    def post(self, request):
        agente = _agente_de(request.user)
        clave = agente.generar_clave()
        agente.save(update_fields=['clave_hash'])
        return Response({'clave': clave})


class ProbarAgenteView(APIView):
    """Prueba el agente desde la web escribiendo lo que se le diría por voz (mismo proceso que el dispositivo)."""

    @extend_schema(request=EntradaSerializer, responses=RespuestaAgenteSerializer)
    def post(self, request):
        datos = EntradaSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        return _respuesta(servicio.procesar(_agente_de(request.user), datos.validated_data['texto']))


class DispositivoView(APIView):
    """Base de las rutas que usa el ESP32: se autentica con «Authorization: Dispositivo <identificador>:<clave>»."""
    authentication_classes = [AutenticacionDispositivo]
    permission_classes = [IsAuthenticated]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        servicio.marcar_conectado(request.auth)


class DispositivoConexionView(DispositivoView):
    """Señal periódica del dispositivo (cada minuto, o en cuanto hay cambios): lo marca conectado, guarda la red Wi-Fi que
    reporta ({red: {ssid, senal}, redes: [ssid], red_error, version, error_actualizacion}) y le entrega sus avisos, sus
    ajustes, los cambios de red pendientes, la red preferida (null: automática) y «actualizar» si debe actualizarse."""

    @extend_schema(request=None, responses=ConexionSerializer, tags=['dispositivo'])
    def post(self, request):
        from .vinculacion import senal_de_dispositivo

        entrega = senal_de_dispositivo(request.auth, request.data)
        return Response(ConexionSerializer({'avisos': servicio.avisos_pendientes(request.user), **entrega}).data)


class DispositivoEntradaView(DispositivoView):
    """Recibe lo que el usuario dijo (ya transcrito) y regresa la respuesta que el dispositivo leerá en voz alta."""

    @extend_schema(request=EntradaSerializer, responses=RespuestaAgenteSerializer, tags=['dispositivo'],
                   examples=[OpenApiExample('Asignar', value={'texto': 'Asigna plantillas de minuta a Luis'}),
                             OpenApiExample('Consultar', value={'texto': '¿Qué actividades tengo?'})])
    def post(self, request):
        datos = EntradaSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        return _respuesta(servicio.procesar(request.auth, datos.validated_data['texto']))


@extend_schema_view(list=extend_schema(parameters=[
    OpenApiParameter('estado', str), OpenApiParameter('tipo', str), OpenApiParameter('riesgo', str),
    OpenApiParameter('usuario', int), OpenApiParameter('desde', str, description='AAAA-MM-DD'),
    OpenApiParameter('hasta', str, description='AAAA-MM-DD'), OpenApiParameter('q', str),
    OpenApiParameter('limite', int, description='Las N más recientes')]))
class PeticionViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    """API de peticiones al agente y su resolución por el líder."""
    serializer_class = PeticionSerializer
    queryset = PeticionAgente.objects.none()

    def get_queryset(self):
        # Las propias y, como líder, las de las personas de los proyectos que lidera
        personas = ProyectoMiembro.objects.filter(proyecto__in=proyectos_liderados(self.request.user)).values('usuario')
        qs = (PeticionAgente.objects.filter(Q(usuario=self.request.user) | Q(usuario__in=personas))
              .select_related('usuario').order_by('-fecha_registro'))
        # Filtros del historial: estado, tipo, riesgo, persona, rango de fechas y texto del comando o la respuesta
        p = self.request.query_params
        filtros = {campo: p[clave] for clave, campo in (('estado', 'estado'), ('tipo', 'tipo'), ('riesgo', 'riesgo'),
                                                        ('usuario', 'usuario_id'), ('desde', 'fecha_registro__date__gte'),
                                                        ('hasta', 'fecha_registro__date__lte')) if p.get(clave)}
        qs = qs.filter(**filtros)
        if texto := p.get('q', '').strip():
            qs = qs.filter(Q(comando__icontains=texto) | Q(respuesta__icontains=texto))
        if self.action == 'list' and (limite := p.get('limite', '')).isdigit():
            qs = qs[:int(limite)]
        return qs

    @extend_schema(request=ResolverSerializer, responses=PeticionSerializer,
                   description='Acepta o deniega una petición de alto riesgo; al aceptarla se ejecuta la acción.')
    @action(detail=True, methods=['post'])
    def resolver(self, request, pk=None):
        datos = ResolverSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        servicio.resolver(self.get_object(), request.user, datos.validated_data['aprobar'],
                          datos.validated_data.get('respuesta', ''))
        return Response(self.get_serializer(self.get_object()).data)


# ===================== Tools del agente (function calling) =====================

RespuestaToolSerializer = inline_serializer('RespuestaTool', {
    'ok': serializers.BooleanField(),
    'codigo': serializers.CharField(required=False, help_text='Solo si ok es false: datos_faltantes, ambiguo, '
                                    'sin_permiso, no_encontrado, conflicto_horario, fecha_pasada, ya_asignada, '
                                    'funcion_distinta, sin_entregables, accion_vencida, correo_fallido, invalido'),
    'mensaje': serializers.CharField(help_text='Texto listo para responder al usuario'),
    'datos': serializers.JSONField(required=False),
    'faltantes': serializers.ListField(child=serializers.DictField(), required=False,
                                       help_text='[{campo, pregunta}]: el agente hace la primera pregunta'),
    'opciones': serializers.ListField(child=serializers.DictField(), required=False, help_text='[{id, texto}]'),
    'accion': serializers.DictField(required=False,
                                    help_text='{id, propuesta, expira_minutos}: se ejecuta con confirmar_accion'),
})


def _respuesta_tool(nombre, request, argumentos):
    if not puente.activo():  # sin ESP puente vivo, el agente no atiende
        return Response({'ok': False, 'codigo': 'agente_inactivo', 'mensaje': banco.error('agente_inactivo')},
                        status=503)
    cuerpo, estado = tools.llamar(nombre, request.user, argumentos)
    return Response(cuerpo, status=estado)


class CatalogoToolsView(APIView):
    """Catálogo de tools en formato de function calling (Ollama / OpenAI) para dárselo al modelo."""

    @extend_schema(tags=['agente-tools'], responses=inline_serializer('CatalogoTools', {
        'version': serializers.IntegerField(), 'tools': serializers.ListField(child=serializers.DictField())}))
    def get(self, request):
        return Response({'version': banco.banco()['version'], 'tools': tools.catalogo()})


def vista_de_tool(herramienta):
    """Una ruta por tool, documentada en Swagger con su JSON Schema."""

    class VistaTool(APIView):
        @extend_schema(tags=['agente-tools'], operation_id=f'agente_tool_{herramienta.nombre}',
                       summary=herramienta.nombre,
                       description=f'{herramienta.descripcion}\n\nRol: {herramienta.roles}. '
                                   f'{"Modifica datos." if herramienta.modifica else "Solo lectura."}',
                       request={'application/json': herramienta.esquema()['function']['parameters']},
                       responses={200: RespuestaToolSerializer, 400: RespuestaToolSerializer,
                                  403: RespuestaToolSerializer, 404: RespuestaToolSerializer,
                                  409: RespuestaToolSerializer, 503: RespuestaToolSerializer})
        def post(self, request):
            return _respuesta_tool(herramienta.nombre, request, request.data)

    VistaTool.__name__ = VistaTool.__qualname__ = f'Tool_{herramienta.nombre}'
    return VistaTool.as_view()


class ConfirmarAccionView(APIView):
    """Ejecuta la acción preparada (el usuario dijo «sí»)."""

    @extend_schema(tags=['agente-tools'], request=None, responses={200: RespuestaToolSerializer,
                                                                  404: RespuestaToolSerializer})
    def post(self, request, pk):
        return _respuesta_tool('confirmar_accion', request, {'accion_id': str(pk)})


class CancelarAccionView(APIView):
    """Descarta la acción preparada (el usuario dijo «cancela» o «no»)."""

    @extend_schema(tags=['agente-tools'], request=None, responses={200: RespuestaToolSerializer,
                                                                  404: RespuestaToolSerializer})
    def post(self, request, pk):
        return _respuesta_tool('cancelar_accion', request, {'accion_id': str(pk)})


class OficinaView(APIView):
    """Proyectos que la persona puede abrir en la oficina virtual: aquellos a los que pertenece."""

    permission_classes = [IsAuthenticated]

    @extend_schema(operation_id='agente_oficina_proyectos', responses=inline_serializer('OficinaProyectos', {
        'ahora': serializers.DateTimeField(), 'proyectos': serializers.ListField(child=serializers.DictField()),
    }))
    def get(self, request):
        # «ahora» sirve para alinear el reloj del navegador con el del servidor (reuniones a su hora).
        return Response({'ahora': timezone.now(), 'proyectos': oficina.proyectos(request.user)})


class OficinaProyectoView(APIView):
    """Oficina de un proyecto: integrantes, presencia, pendientes, reuniones de hoy y peticiones recientes.

    Es una lectura sin IA que la oficina consulta cada 10 segundos; solo para integrantes del proyecto.
    Lleva ETag: si nada cambió desde la consulta anterior, el navegador revalida solo y se contesta 304 sin cuerpo.
    """

    permission_classes = [IsAuthenticated]

    @extend_schema(operation_id='agente_oficina_proyecto', responses=inline_serializer('OficinaProyecto', {
        'proyecto': serializers.DictField(),
        'integrantes': serializers.ListField(child=serializers.DictField()),
        'reuniones': serializers.ListField(child=serializers.DictField()),
        'peticiones': serializers.ListField(child=serializers.DictField()),
        'dia_libre': serializers.BooleanField(),
    }))
    def get(self, request, pk):
        proyecto = Proyecto.objects.filter(pk=pk).first()
        if not proyecto:
            raise NotFound('El proyecto no existe.')
        if not ProyectoMiembro.objects.filter(proyecto=proyecto, usuario=request.user).exists():
            raise PermissionDenied('No perteneces a ese proyecto.')
        datos = oficina.oficina(proyecto)
        etiqueta = '"%s"' % hashlib.sha1(JSONRenderer().render(datos), usedforsecurity=False).hexdigest()[:24]
        cabeceras = {'ETag': etiqueta, 'Cache-Control': 'private, no-cache'}
        if etiqueta in request.headers.get('If-None-Match', ''):
            return Response(status=304, headers=cabeceras)
        return Response(datos, headers=cabeceras)


PRESTAMO_ESCENA = 8  # segundos sin latido antes de que otro navegador pueda ser director
MAX_ACTORES_ESCENA = 80
MAX_ORDENES_ESCENA = 40


def _director_servidor(proyecto=None):
    if getattr(settings, 'OFICINA_DIRECTOR', 'navegador') != 'servidor':
        return False
    # Todas las oficinas comparten el mismo comportamiento. Un proyecto archivado no publica escena; los demás
    # (incluidos los nuevos) usan el director de servidor sin configuración por ID.
    return proyecto is None or not getattr(proyecto, 'archivado', False)


def _token_servicio(request):
    """Autentica al servicio de simulación sin depender de una sesión de usuario."""
    esperado = getattr(settings, 'OFICINA_SIM_TOKEN', '')
    recibido = str(request.headers.get('X-Oficina-Token', ''))
    return bool(esperado) and hmac.compare_digest(recibido, esperado)
# Debe coincidir con los ids de MASCOTAS en Frontend/src/modulos/oficina/datos.js.
ACTORES_MASCOTAS = frozenset({'luna', 'toby'})


def _texto_escena(dato, nombre, limite):
    valor = dato.get(nombre)
    return str(valor)[:limite] if valor is not None else ''


def _numero_escena(dato, nombre):
    valor = dato.get(nombre)
    if valor is None or isinstance(valor, bool):
        return None
    try:
        numero = float(valor)
    except (TypeError, ValueError):
        return None
    return numero if math.isfinite(numero) else None


def _version_layout(datos):
    """Exige la versión del layout en cada escritura de la escena.

    CONTRATO FRONTEND: los POST de `/escena/`, `/escena/director/` y `/escena/director/posiciones/` deben incluir
    `version_layout: VERSION_LAYOUT` (2 para la oficina 120 x 120). Una pestaña del layout viejo (100 x 100) no
    envía el campo: se rechaza y no puede publicar posiciones ni quedarse con el turno de director.
    """
    version = _numero_escena(datos, 'version_layout')
    if version is None or version != VERSION_LAYOUT:
        raise ValidationError({
            'version_layout': f'La escena usa el layout {VERSION_LAYOUT}; recarga la oficina.',
        })
    return VERSION_LAYOUT


def _miembros_ids(proyecto):
    return ProyectoMiembro.objects.filter(proyecto=proyecto).values_list('usuario_id', flat=True)


def _actores_permitidos(proyecto):
    """Ids que puede dibujar la escena: una persona por integrante y las mascotas fijas del frontend."""
    return {f'persona-{usuario_id}' for usuario_id in _miembros_ids(proyecto)} | set(ACTORES_MASCOTAS)


def _actor_escena(dato, permitidos):
    """Normaliza una posición de la instantánea; una fila mala no tumba toda la escena.

    Se descartan coordenadas fuera de 0..LADO_ESCENA y actores que no pertenecen al proyecto (o que ya salieron):
    una escena vieja o manipulada no debe sembrar monitos ajenos ni posiciones fuera del piso.
    """
    if not isinstance(dato, dict):
        return None
    actor = str(dato.get('actor') or '')
    x = _numero_escena(dato, 'x')
    y = _numero_escena(dato, 'y')
    if actor not in permitidos or x is None or y is None:
        return None
    if not (0 <= x <= LADO_ESCENA and 0 <= y <= LADO_ESCENA):
        return None
    return {
        'actor': actor,
        'x': x,
        'y': y,
        'pose': _texto_escena(dato, 'pose', 20) or 'pie',
        'estado': _texto_escena(dato, 'estado', 80),
        'globo': (_texto_escena(dato, 'globo', 180) or None),
        'modo': _texto_escena(dato, 'modo', 15) or 'automatico',
        'mira': _numero_escena(dato, 'mira'),
        'asiento': _numero_escena(dato, 'asiento'),
        'zona': _texto_escena(dato, 'zona', 20),
        'lleva': (_texto_escena(dato, 'lleva', 20) or None),
        'celular': bool(dato.get('celular')),
        'dormido': bool(dato.get('dormido')),
    }


def _snapshot_vigente(fila):
    return (isinstance(fila.snapshot, dict)
            and fila.snapshot.get('version_layout') == VERSION_LAYOUT
            and isinstance(fila.snapshot.get('actores'), list))


def _director_vigente(proyecto, fila):
    """Un director que ya salió del proyecto no puede mantener la escena ni su instantánea."""
    return bool(fila.director_id
                and ProyectoMiembro.objects.filter(proyecto=proyecto, usuario_id=fila.director_id).exists())


def _limpiar_escena(proyecto):
    """Borra posiciones de exmiembros y del layout viejo; es idempotente y solo toca datos efímeros de la escena."""
    miembros = _miembros_ids(proyecto)
    EscenaAgente.objects.filter(proyecto=proyecto).exclude(usuario_id__in=miembros).delete()
    EscenaAgente.objects.filter(proyecto=proyecto).exclude(version_layout=VERSION_LAYOUT).delete()


class OficinaEscenaView(APIView):
    """Posiciones públicas de los monitos de un proyecto.

    Cada persona solo escribe su propia fila; la lectura es para integrantes del proyecto. La escena completa
    (la que comparten todos los dispositivos) se publica aparte por un director con préstamo corto.
    """

    permission_classes = [IsAuthenticated]

    def _proyecto(self, request, pk):
        proyecto = Proyecto.objects.filter(pk=pk).first()
        if not proyecto:
            raise NotFound('El proyecto no existe.')
        if not ProyectoMiembro.objects.filter(proyecto=proyecto, usuario=request.user).exists():
            raise PermissionDenied('No perteneces a ese proyecto.')
        return proyecto

    def _compartida(self, proyecto):
        fila = EscenaProyecto.objects.filter(proyecto=proyecto).first()
        servidor = _director_servidor(proyecto)
        if (not fila or fila.version_layout != VERSION_LAYOUT or not _snapshot_vigente(fila)
                or (not servidor and not _director_vigente(proyecto, fila))):
            return None
        permitidos = _actores_permitidos(proyecto)
        actores = [actor for actor in fila.snapshot.get('actores', [])
                   if isinstance(actor, dict) and actor.get('actor') in permitidos]
        return {
            'director': None if servidor else fila.director_id,
            'servidor': servidor,
            'latido': fila.latido,
            'version_layout': VERSION_LAYOUT,
            'actores': actores,
        }

    def get(self, request, pk):
        proyecto = self._proyecto(request, pk)
        filas = (EscenaAgente.objects.filter(proyecto=proyecto, version_layout=VERSION_LAYOUT,
                                            usuario_id__in=_miembros_ids(proyecto))
                 .select_related('usuario').order_by('usuario_id'))
        return Response({
            'ahora': timezone.now(),
            'servidor': _director_servidor(proyecto),
            'version_layout': VERSION_LAYOUT,
            'actores': EscenaAgenteSerializer(filas, many=True).data,
            'compartida': self._compartida(proyecto),
        }, headers={'Cache-Control': 'private, no-store'})

    def post(self, request, pk):
        proyecto = self._proyecto(request, pk)
        datos = request.data if isinstance(request.data, dict) else {}
        _version_layout(datos)
        datos = {k: v for k, v in datos.items()
                 if k not in ('usuario', 'usuario_nombre', 'version_layout', 'actualizado')}
        escena = EscenaAgenteSerializer(data=datos)
        escena.is_valid(raise_exception=True)
        fila, _ = EscenaAgente.objects.update_or_create(
            proyecto=proyecto, usuario=request.user,
            defaults={**escena.validated_data, 'version_layout': VERSION_LAYOUT})
        return Response(EscenaAgenteSerializer(fila).data, headers={'Cache-Control': 'private, no-store'})


class OficinaEscenaDirectorView(OficinaEscenaView):
    """Reclama el turno de director de la escena si no hay otro navegador con el préstamo vigente."""

    def post(self, request, pk):
        proyecto = self._proyecto(request, pk)
        datos = request.data if isinstance(request.data, dict) else {}
        _version_layout(datos)
        if _director_servidor(proyecto):
            return Response({
                'director': None, 'es_director': False, 'servidor': True,
                'version_layout': VERSION_LAYOUT,
            }, headers={'Cache-Control': 'private, no-store'})
        sesion = str(datos.get('sesion') or '')[:64]
        ahora = timezone.now()
        with transaction.atomic():
            fila, _ = EscenaProyecto.objects.select_for_update().get_or_create(proyecto=proyecto)
            # Escena de otro layout, instantánea vieja o director que ya salió del proyecto: se descarta el relevo
            # anterior antes de reclamar, para que una pestaña vieja no reescriba la oficina nueva.
            if (fila.version_layout != VERSION_LAYOUT
                    or (fila.snapshot is not None and not _snapshot_vigente(fila))
                    or (fila.director_id and not _director_vigente(proyecto, fila))):
                fila.version_layout = VERSION_LAYOUT
                fila.director = None
                fila.director_sesion = ''
                fila.latido = None
                fila.snapshot = None
                fila.save(update_fields=['version_layout', 'director', 'director_sesion', 'latido', 'snapshot',
                                         'actualizado'])
            _limpiar_escena(proyecto)
            vencido = fila.latido is None or (ahora - fila.latido).total_seconds() > PRESTAMO_ESCENA
            es_director = fila.director_id == request.user.id and fila.director_sesion == sesion and not vencido
            misma_sesion = fila.director_id == request.user.id and fila.director_sesion == sesion
            if not es_director and (fila.director_id is None or vencido or misma_sesion):
                fila.director = request.user
                fila.director_sesion = sesion
                fila.latido = ahora
                fila.version_layout = VERSION_LAYOUT
                fila.save(update_fields=['director', 'director_sesion', 'latido', 'version_layout', 'actualizado'])
                es_director = True
        return Response({
            'director': fila.director_id,
            'es_director': es_director,
            'latido': fila.latido,
            'version_layout': VERSION_LAYOUT,
        }, headers={'Cache-Control': 'private, no-store'})


class OficinaEscenaDirectorPosicionesView(OficinaEscenaView):
    """Publica la instantánea completa de la escena; solo la acepta el director vigente."""

    def post(self, request, pk):
        proyecto = self._proyecto(request, pk)
        datos = request.data if isinstance(request.data, dict) else {}
        _version_layout(datos)
        if _director_servidor(proyecto):
            return Response({'detail': 'El director de esta oficina es el servidor.'}, status=409)
        sesion = str(datos.get('sesion') or '')[:64]
        crudos = datos.get('actores')
        if not isinstance(crudos, list):
            raise ValidationError({'actores': 'Envía una lista de posiciones.'})
        if len(crudos) > MAX_ACTORES_ESCENA:
            raise ValidationError({'actores': f'La escena admite hasta {MAX_ACTORES_ESCENA} monitos.'})
        permitidos = _actores_permitidos(proyecto)
        actores = []
        vistos = set()
        for dato in crudos:
            normalizado = _actor_escena(dato, permitidos)
            if normalizado and normalizado['actor'] not in vistos:
                vistos.add(normalizado['actor'])
                actores.append(normalizado)
        ahora = timezone.now()
        with transaction.atomic():
            fila = EscenaProyecto.objects.select_for_update().filter(proyecto=proyecto).first()
            if (not fila or fila.director_id != request.user.id or fila.director_sesion != sesion
                    or fila.version_layout != VERSION_LAYOUT):
                return Response({'detail': 'Otro navegador tiene el turno de la escena.'}, status=409)
            fila.snapshot = {'version_layout': VERSION_LAYOUT, 'actores': actores}
            fila.latido = ahora
            fila.save(update_fields=['snapshot', 'latido', 'version_layout', 'actualizado'])
        return Response({'ok': True, 'actores': len(actores), 'latido': ahora,
                         'version_layout': VERSION_LAYOUT},
                        headers={'Cache-Control': 'private, no-store'})


class OficinaSimulacionDatosView(APIView):
    """Datos internos que consume el servicio autoritativo de la oficina."""

    permission_classes = [AllowAny]

    def get(self, request, pk):
        if not _token_servicio(request):
            raise PermissionDenied('Token de simulación inválido.')
        proyecto = Proyecto.objects.filter(pk=pk).first()
        if not proyecto:
            raise NotFound('El proyecto no existe.')
        if not _director_servidor(proyecto):
            return Response({'detail': 'Este proyecto no usa el director de servidor.'}, status=409)
        datos = oficina.oficina(proyecto)
        return Response({**datos, 'version_layout': VERSION_LAYOUT, 'servidor': True})


class OficinaSimulacionEstadoView(APIView):
    """Recibe el snapshot del director de servidor sin exigir una sesión de usuario."""

    permission_classes = [AllowAny]

    def get(self, request, pk):
        if not _token_servicio(request):
            raise PermissionDenied('Token de simulación inválido.')
        proyecto = Proyecto.objects.filter(pk=pk).first()
        if not proyecto:
            raise NotFound('El proyecto no existe.')
        fila = EscenaProyecto.objects.filter(proyecto=proyecto).first()
        if not fila or fila.version_layout != VERSION_LAYOUT or not _snapshot_vigente(fila):
            return Response({'version_layout': VERSION_LAYOUT, 'actores': [], 'latido': None},
                            headers={'Cache-Control': 'no-store'})
        return Response({
            'version_layout': VERSION_LAYOUT,
            'latido': fila.latido,
            'actores': fila.snapshot.get('actores', []),
        }, headers={'Cache-Control': 'no-store'})

    def post(self, request, pk):
        if not _token_servicio(request):
            raise PermissionDenied('Token de simulación inválido.')
        proyecto = Proyecto.objects.filter(pk=pk).first()
        if not proyecto:
            raise NotFound('El proyecto no existe.')
        if not _director_servidor(proyecto):
            return Response({'detail': 'El modo servidor está desactivado.'}, status=409)
        datos = request.data if isinstance(request.data, dict) else {}
        _version_layout(datos)
        crudos = datos.get('actores')
        if not isinstance(crudos, list):
            raise ValidationError({'actores': 'Envía una lista de posiciones.'})
        if len(crudos) > MAX_ACTORES_ESCENA:
            raise ValidationError({'actores': f'La escena admite hasta {MAX_ACTORES_ESCENA} monitos.'})
        permitidos = _actores_permitidos(proyecto)
        actores = []
        vistos = set()
        for dato in crudos:
            normalizado = _actor_escena(dato, permitidos)
            if normalizado and normalizado['actor'] not in vistos:
                vistos.add(normalizado['actor'])
                actores.append(normalizado)
        ahora = timezone.now()
        with transaction.atomic():
            fila, _ = EscenaProyecto.objects.select_for_update().get_or_create(proyecto=proyecto)
            fila.director = None
            fila.director_sesion = ''
            fila.version_layout = VERSION_LAYOUT
            fila.snapshot = {'version_layout': VERSION_LAYOUT, 'actores': actores}
            fila.latido = ahora
            fila.save(update_fields=['director', 'director_sesion', 'version_layout', 'snapshot', 'latido',
                                     'actualizado'])
        return Response({'ok': True, 'actores': len(actores), 'latido': ahora,
                         'version_layout': VERSION_LAYOUT}, headers={'Cache-Control': 'no-store'})


class OficinaSimulacionEventosView(APIView):
    """SSE interno para que cada instancia de oficina reciba los eventos del agente en vivo."""

    permission_classes = [AllowAny]

    def get(self, request, pk):
        if not _token_servicio(request):
            raise PermissionDenied('Token de simulación inválido.')
        proyecto = Proyecto.objects.filter(pk=pk).first()
        if not proyecto:
            raise NotFound('El proyecto no existe.')
        respuesta = StreamingHttpResponse(_eventos_oficina(pk), content_type='text/event-stream')
        respuesta['Cache-Control'] = 'no-cache'
        respuesta['X-Accel-Buffering'] = 'no'
        return respuesta


class OficinaSimulacionOrdenesView(APIView):
    """Cola de órdenes del navegador para el servicio de simulación."""

    permission_classes = [AllowAny]

    def get(self, request, pk):
        if not _token_servicio(request):
            raise PermissionDenied('Token de simulación inválido.')
        proyecto = Proyecto.objects.filter(pk=pk).first()
        if not proyecto:
            raise NotFound('El proyecto no existe.')
        fila = EscenaProyecto.objects.filter(proyecto=proyecto).first()
        return Response({
            'version_layout': VERSION_LAYOUT,
            'ordenes': (fila.ordenes if fila and isinstance(fila.ordenes, list) else []),
        }, headers={'Cache-Control': 'no-store'})

    def post(self, request, pk):
        if not _token_servicio(request):
            raise PermissionDenied('Token de simulación inválido.')
        proyecto = Proyecto.objects.filter(pk=pk).first()
        if not proyecto:
            raise NotFound('El proyecto no existe.')
        ids = request.data.get('ids') if isinstance(request.data, dict) else None
        if not isinstance(ids, list):
            raise ValidationError({'ids': 'Envía una lista de ids.'})
        borrar = {str(valor) for valor in ids}
        with transaction.atomic():
            fila = EscenaProyecto.objects.select_for_update().filter(proyecto=proyecto).first()
            if fila:
                fila.ordenes = [orden for orden in (fila.ordenes or [])
                                if str(orden.get('id')) not in borrar]
                fila.save(update_fields=['ordenes', 'actualizado'])
        return Response({'ok': True, 'restantes': len(fila.ordenes or []) if fila else 0},
                        headers={'Cache-Control': 'no-store'})


def _control_oficina(proyecto, accion):
    """Habla con el controlador local que inicia/apaga la instancia de este proyecto."""
    url = f"{settings.OFICINA_CONTROL_URL}{accion}"
    cuerpo = json.dumps({'proyecto': proyecto.pk}).encode('utf-8')
    peticion = urllib.request.Request(  # noqa: S310 (controlador local de settings)
        url, data=cuerpo, method='POST',
        headers={'Content-Type': 'application/json', 'X-Oficina-Token': settings.OFICINA_SIM_TOKEN},
    )
    try:
        with urllib.request.urlopen(peticion, timeout=2) as respuesta:  # noqa: S310 (controlador local de settings)
            return json.loads(respuesta.read().decode('utf-8') or '{}')
    except (urllib.error.URLError, TimeoutError, OSError, ValueError):
        return None


class OficinaAbrirView(OficinaEscenaView):
    """Avisa al controlador que alguien abrió la oficina y mantiene el latido de espectador."""

    def post(self, request, pk):
        proyecto = self._proyecto(request, pk)
        if not _director_servidor(proyecto):
            return Response({'detail': 'Esta oficina no usa el director de servidor.'}, status=409)
        accion = 'abrir' if request.data.get('abrir', True) else 'latido'
        resultado = _control_oficina(proyecto, accion)
        if resultado is None:
            return Response({'detail': 'La oficina está iniciando; reintenta en unos segundos.'}, status=503)
        return Response({'ok': True, 'proyecto': proyecto.pk, **resultado}, headers={'Cache-Control': 'no-store'})


class OficinaEscenaOrdenView(OficinaEscenaView):
    """Encola una orden de mueble para el director de servidor."""

    def post(self, request, pk):
        proyecto = self._proyecto(request, pk)
        if not _director_servidor(proyecto):
            return Response({'detail': 'La oficina no está en modo servidor.'}, status=409)
        datos = request.data if isinstance(request.data, dict) else {}
        _version_layout(datos)
        actor = str(datos.get('actor') or '')
        propio = f'persona-{request.user.id}'
        if actor != propio:
            raise PermissionDenied('Solo puedes mover a tu propio monito.')
        orden = datos.get('orden')
        if not isinstance(orden, dict):
            raise ValidationError({'orden': 'La orden debe ser un objeto.'})
        orden = {k: orden[k] for k in ('tipo', 'x', 'y', 'indice', 'mesa', 'maquina', 'juego', 'mascota', 'propio',
                                        'dueno') if k in orden}
        ahora = timezone.now()
        with transaction.atomic():
            fila, _ = EscenaProyecto.objects.select_for_update().get_or_create(proyecto=proyecto)
            actuales = fila.ordenes if isinstance(fila.ordenes, list) else []
            actuales.append({'id': f'{request.user.id}-{time.time_ns()}', 'actor': actor,
                             'orden': orden, 'creado': ahora.isoformat()})
            fila.ordenes = actuales[-MAX_ORDENES_ESCENA:]
            fila.version_layout = VERSION_LAYOUT
            fila.save(update_fields=['ordenes', 'version_layout', 'actualizado'])
        return Response({'ok': True, 'encolada': True}, status=202,
                        headers={'Cache-Control': 'no-store'})


class DiaLibreView(APIView):
    """Da o quita el día libre de hoy para un proyecto; solo su líder."""

    permission_classes = [IsAuthenticated]

    def _proyecto(self, request, pk):
        proyecto = Proyecto.objects.filter(pk=pk).first()
        if not proyecto or not ProyectoMiembro.objects.filter(proyecto=proyecto, usuario=request.user).exists():
            raise NotFound('El proyecto no existe.')
        if not request.user.es_lider_de(proyecto):
            raise PermissionDenied('Solo el líder del proyecto puede dar el día libre.')
        return proyecto

    @extend_schema(request=None, responses={200: inline_serializer('DiaLibre', {
        'dia_libre': serializers.BooleanField(), 'fecha': serializers.DateField()})})
    def post(self, request, pk):
        proyecto = self._proyecto(request, pk)
        fecha = timezone.localdate()
        DiaLibre.objects.get_or_create(proyecto=proyecto, fecha=fecha, defaults={'creado_por': request.user})
        return Response({'dia_libre': True, 'fecha': fecha})

    @extend_schema(request=None, responses={204: None})
    def delete(self, request, pk):
        proyecto = self._proyecto(request, pk)
        DiaLibre.objects.filter(proyecto=proyecto, fecha=timezone.localdate()).delete()
        return Response(status=204)


class OficinaEventosTokenView(APIView):
    """Token corto (60 s) para abrir el EventSource de la oficina de un proyecto."""

    permission_classes = [IsAuthenticated]

    @extend_schema(operation_id='agente_oficina_eventos_token', request=None,
                   responses=inline_serializer('TokenEventos', {'token': serializers.CharField()}))
    def post(self, request, pk):
        proyecto = Proyecto.objects.filter(pk=pk).first()
        if not proyecto:
            raise NotFound('El proyecto no existe.')
        if not ProyectoMiembro.objects.filter(proyecto=proyecto, usuario=request.user).exists():
            raise PermissionDenied('No perteneces a ese proyecto.')
        return Response({'token': eventos_oficina.token(request.user, proyecto)})


class OficinaEventosView(APIView):
    """Respaldo SSE para desarrollo; en producción Caddy manda esta ruta al servicio tmo-eventos."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request, pk):
        try:
            datos = signing.loads(request.query_params.get('t', ''), salt=eventos_oficina.SAL_TOKEN,
                                  max_age=eventos_oficina.VIGENCIA_TOKEN)
        except (signing.BadSignature, signing.SignatureExpired):
            raise PermissionDenied('Token de eventos inválido o vencido.')
        if datos.get('p') != int(pk):
            raise PermissionDenied('El token no corresponde a este proyecto.')
        respuesta = StreamingHttpResponse(_eventos_oficina(pk), content_type='text/event-stream')
        respuesta['Cache-Control'] = 'no-cache'
        respuesta['X-Accel-Buffering'] = 'no'
        return respuesta


def _eventos_oficina(proyecto_id):
    """Generador SSE del servidor de desarrollo: escucha el canal y filtra el proyecto."""
    datos = settings.DATABASES['default']
    try:
        conexion = psycopg.connect(dbname=datos['NAME'], user=datos['USER'], password=datos['PASSWORD'],
                                   host=datos['HOST'] or None, port=datos['PORT'] or None, autocommit=True,
                                   application_name='tmo-oficina-sse')
        conexion.execute(f'LISTEN {eventos_oficina.CANAL}')
    except Exception:
        yield 'retry: 5000\n\n'
        return
    try:
        yield 'retry: 3000\n\n'
        while True:
            hubo = False
            for notificacion in conexion.notifies(timeout=20):
                hubo = True
                try:
                    payload = json.loads(notificacion.payload)
                except ValueError:
                    continue
                if payload.get('proyecto') == proyecto_id:
                    yield f'data: {notificacion.payload}\n\n'
            if not hubo:
                yield ': ping\n\n'
    finally:
        conexion.close()


class EscuchandoView(APIView):
    """Avisa que el micrófono del navegador empezó o terminó de grabar, para el globo de la oficina."""

    permission_classes = [IsAuthenticated]

    @extend_schema(operation_id='agente_escuchando', request=inline_serializer('Escuchando', {'activo': serializers.BooleanField()}),
                   responses={204: None})
    def post(self, request):
        activo = bool(request.data.get('activo', True))
        eventos_oficina.emitir(request.user, 'escuchando' if activo else 'listo', origen='web')
        return Response(status=204)


class ChatView(APIView):
    """Chat de texto de Tmo-T AI: un mensaje y el contexto que regresó el mensaje anterior. Con mensaje vacío
    responde el resumen de pendientes y avisos (al abrir el chat). Con «sugerencia» ejecuta esa sugerencia sin IA."""

    @extend_schema(tags=['agente-tools'], responses=inline_serializer('EstadoChat', {'activo': serializers.BooleanField()}),
                   description='Disponibilidad del agente web.')
    def get(self, request):
        return Response({'activo': True})

    @extend_schema(tags=['agente-tools'], request=inline_serializer('MensajeChat', {
        'mensaje': serializers.CharField(max_length=500, allow_blank=True, required=False),
        'contexto': serializers.JSONField(required=False, help_text='El «contexto» de la respuesta anterior'),
        'conversacion': serializers.UUIDField(required=False, allow_null=True,
                                             help_text='ID del chat guardado. Envía null para iniciar uno.'),
        'proyecto_activo': serializers.IntegerField(required=False, allow_null=True, min_value=1),
        'sugerencia': serializers.CharField(required=False, help_text='Id de la sugerencia elegida (GET sugerencias/)'),
        'aclara': serializers.IntegerField(required=False, allow_null=True,
                                           help_text='Id de la pregunta con dislike que este mensaje aclara'),
    }), responses=inline_serializer('RespuestaChat', {
        'respuesta': serializers.CharField(), 'contexto': serializers.JSONField(),
        'tokens': serializers.DictField(child=serializers.IntegerField()),
        'tool': serializers.CharField(required=False), 'codigo': serializers.CharField(required=False),
        'opciones': serializers.ListField(child=serializers.DictField(), required=False),
        'accion': serializers.DictField(required=False), 'datos': serializers.JSONField(required=False),
        'sugerencias': serializers.ListField(child=serializers.DictField(), required=False,
                                             help_text='Siguientes pasos: {id, texto, modo}'),
        'pregunta': serializers.IntegerField(allow_null=True, help_text='Id del mensaje registrado, para calificarlo'),
    }))
    def post(self, request):
        mensaje = str(request.data.get('mensaje') or '')[:500]
        contexto = request.data.get('contexto')
        sugerencia = str(request.data.get('sugerencia') or '')[:80] or None
        aclara = aclara_de(request.data)
        if 'conversacion' in request.data:
            from .conversaciones import responder
            return Response(responder(request.user, request.data['conversacion'], mensaje, sugerencia,
                                      request.data.get('proyecto_activo'), aclara=aclara))
        return Response(chat.conversar_web(request.user, mensaje, contexto if isinstance(contexto, dict) else {}, sugerencia,
                                           aclara=aclara))


def aclara_de(datos):
    """Id opcional de la pregunta con dislike que el mensaje aclara."""
    if datos.get('aclara') in (None, ''):
        return None
    try:
        return serializers.IntegerField(min_value=1).run_validation(datos['aclara'])
    except ValidationError:
        raise ValidationError({'aclara': 'Id de pregunta inválido.'}) from None


class CalificarSerializer(serializers.Serializer):
    pregunta = serializers.IntegerField(min_value=1)
    valor = serializers.ChoiceField(PreguntaAgente.Calificacion.values)


class CalificarView(APIView):
    """Like o dislike a una respuesta del chat. Con like aprende la frase si salió de una consulta o acción; con dislike
    pide que se diga de otra forma (el siguiente mensaje llega con «aclara»). Recalificar sobrescribe."""

    @extend_schema(tags=['agente-tools'], request=CalificarSerializer, responses=inline_serializer('Calificacion', {
        'calificacion': serializers.CharField(), 'aprendido': serializers.DictField(allow_null=True),
        'aclarar': serializers.CharField(allow_null=True), 'mensaje': serializers.CharField()}))
    def post(self, request):
        datos = CalificarSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        preguntas = PreguntaAgente.objects.select_related('aclara', 'usuario')
        if not request.user.admin_agente:
            preguntas = preguntas.filter(usuario=request.user)
        pregunta = preguntas.filter(pk=datos.validated_data['pregunta']).first()
        if pregunta is None:
            raise NotFound('No encontré ese mensaje del chat.')
        return Response(aprendizaje.calificar(pregunta, datos.validated_data['valor'], request.user))


class SugerenciasView(APIView):
    """Todas las sugerencias del usuario para filtrarlas en la web mientras escribe (sin pedir nada por tecla): las
    que salen de sus datos y los atajos de su rol. «claves» viene sin acentos ni signos, en minúsculas."""

    @extend_schema(tags=['agente-tools'], responses=inline_serializer('Sugerencias', {
        'version': serializers.IntegerField(), 'sugerencias': serializers.ListField(child=inline_serializer(
            'Sugerencia', {'id': serializers.CharField(), 'texto': serializers.CharField(),
                           'modo': serializers.ChoiceField(['enviar', 'completar']),
                           'tipo': serializers.ChoiceField(['consulta', 'accion', 'respuesta', 'completar']),
                           'claves': serializers.CharField()}))}))
    def get(self, request):
        proyecto = request.query_params.get('proyecto', '').strip()
        proyecto_id = int(proyecto) if proyecto.isdigit() else None
        lista = sugerencias.para_usuario(request.user, proyecto_id)
        return Response({'version': banco.banco()['version'], 'sugerencias': lista})


class DispositivoPuenteTomarView(DispositivoView):
    """El ESP puente pide trabajo (espera larga de hasta 15 s): regresa {id, ruta, cuerpo} para mandar tal cual a
    Ollama por /puente-ia/<ruta>, 204 si no hay o 205 si debe pedir sus ajustes nuevos. Cada llamada lo mantiene como
    puente vivo. Un dispositivo que no es puente espera igual por si cambian sus ajustes y después recibe 403."""

    @extend_schema(tags=['dispositivo'], responses={200: inline_serializer('TrabajoPuente', {
        'id': serializers.UUIDField(), 'ruta': serializers.CharField(), 'cuerpo': serializers.JSONField()}), 204: None})
    def get(self, request):
        # 205: hay ajustes o cambios de red desde la web; el dispositivo manda su señal de inmediato para recibirlos
        if not puente.puede_ser_puente(request.auth):
            if puente.esperar_ajustes(request.auth):
                return Response(status=205)
            raise PermissionDenied('Este dispositivo no está configurado como puente de la IA.')
        trabajo = puente.tomar(request.auth)
        if trabajo == puente.AJUSTES:
            return Response(status=205)
        return Response(trabajo) if trabajo else Response(status=204)


class DispositivoPuenteEntregarView(DispositivoView):
    """El ESP puente devuelve el «message» de la respuesta de Ollama (con tool_calls) y los tokens, o el error."""

    @extend_schema(tags=['dispositivo'], request=inline_serializer('EntregaPuente', {
        'id': serializers.UUIDField(), 'mensaje': serializers.JSONField(required=False),
        'error': serializers.CharField(required=False), 'tokens_entrada': serializers.IntegerField(required=False),
        'tokens_salida': serializers.IntegerField(required=False)}), responses={204: None})
    def post(self, request):
        d = request.data
        try:
            puente.entregar(request.auth, d.get('id'), d.get('mensaje'), d.get('error'), d.get('tokens_entrada'),
                            d.get('tokens_salida'))
        except (ValueError, DjangoValidationError):
            raise ValidationError({'id': 'Id de trabajo inválido.'})
        return Response(status=204)
