import io

from django.db.models import Count, Q
from django.http import FileResponse, Http404, HttpResponse
from django.utils import timezone
from django.utils.http import content_disposition_header
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import mixins, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView

from basedatos import procedimientos
from comun.almacenamiento import leer_archivo
from comun.api import (BorradoRestringidoMixin, FiltroProyectoMixin, LiderEscribe, exigir_lider, proyecto_param,
                        proyectos_visibles)
from comun.archivos import TAMANO_MAXIMO

from notificaciones.servicio import notificar_comentario

from proyectos.models import Equipo

from . import conversion
from .hoja import datos_hoja, docx_hoja
from .models import Comentario, Minuta, PlantillaDocumento, Reporte
from .serializers import ComentarioSerializer, MinutaSerializer, PlantillaSerializer, ReporteSerializer


def nombre_de_archivo(nombre, extension):
    """Nombre limpio para la descarga, con el mismo criterio que las descargas del proyecto."""
    base = (nombre or '').replace('\\', '/').split('/')[-1].replace('\r', '').replace('\n', '').strip()
    return f'{base or "documento"}{extension}'


def respuesta_pdf(datos, nombre):
    respuesta = FileResponse(io.BytesIO(datos), as_attachment=True,
                             filename=nombre_de_archivo(nombre, '.pdf'), content_type='application/pdf')
    respuesta['X-Content-Type-Options'] = 'nosniff'
    respuesta['Cache-Control'] = 'private, no-store'
    return respuesta


@extend_schema(parameters=[OpenApiParameter('tipo', str, enum=['reporte', 'minuta']),
                           OpenApiParameter('proyecto', int)])
class PlantillaViewSet(BorradoRestringidoMixin, viewsets.ModelViewSet):
    """API de plantillas de documentos."""
    serializer_class = PlantillaSerializer
    permission_classes = [LiderEscribe]
    campo_proyecto = 'equipo__proyecto'

    # Plantillas generales (sin equipo) y las de los equipos de mis proyectos
    def get_queryset(self):
        qs = PlantillaDocumento.objects.filter(
            Q(equipo__isnull=True) | Q(equipo__proyecto__in=proyectos_visibles(self.request.user))).order_by('id')
        tipo = self.request.query_params.get('tipo')
        if tipo:
            qs = qs.filter(tipo=tipo)
        proyecto = proyecto_param(self.request, obligatorio=False)
        if proyecto:
            qs = qs.filter(Q(equipo__isnull=True) | Q(equipo__proyecto=proyecto))
        return qs

    def perform_create(self, serializer):
        equipo = serializer.validated_data.get('equipo')
        exigir_lider(self.request.user, equipo.proyecto if equipo else None)
        serializer.save(creado_por=self.request.user)


class DocumentoViewSet(FiltroProyectoMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin,
                       mixins.CreateModelMixin, mixins.UpdateModelMixin, mixins.DestroyModelMixin,
                       viewsets.GenericViewSet):
    """Base de la API de reportes y minutas."""
    campo_proyecto = 'equipo__proyecto'
    permission_classes = [IsAuthenticated]
    modelo = None
    campo_vista = None

    def get_queryset(self):
        self.queryset = (self.modelo.objects.prefetch_related('vistas')
                         .annotate(num_comentarios=Count('comentarios', distinct=True))
                         .order_by('-fecha_registro'))
        qs = super().get_queryset()
        if self.request.query_params.get('mios') == '1':
            qs = qs.filter(creado_por=self.request.user)
        return qs

    def retrieve(self, request, *args, **kwargs):
        procedimientos.registrar_vista(request.user, **{self.campo_vista: self.get_object()})
        return super().retrieve(request, *args, **kwargs)

    @extend_schema(responses={(200, 'application/pdf'): OpenApiTypes.BINARY})
    @action(detail=True, methods=['get'], url_path='pdf')
    def pdf(self, request, *args, **kwargs):
        """PDF del Word del documento, convertido por LibreOffice. No registra vista."""
        documento = self.get_object()
        return respuesta_pdf(conversion.pdf_de(documento), documento.nombre)

    def perform_create(self, serializer):
        if serializer.validated_data['equipo'].proyecto not in proyectos_visibles(self.request.user):
            raise ValidationError({'equipo': 'No tienes acceso a ese equipo.'})
        serializer.save(creado_por=self.request.user)

    def _exigir_autor_o_lider(self, documento, accion):
        if documento.creado_por_id != self.request.user.pk and not self.request.user.es_lider_de(documento.equipo.proyecto):
            raise PermissionDenied(f'Solo su autor o un líder del proyecto puede {accion}lo.')

    def perform_update(self, serializer):
        self._exigir_autor_o_lider(serializer.instance, 'editar')
        serializer.save(fecha_actualizacion=timezone.now())

    def perform_destroy(self, instance):
        # Sus comentarios y vistas se borran con él. Una minuta se liga a su reunión por la fecha y hora
        # (fecha_inicio), así que al borrarla la reunión queda libre para hacerle una minuta nueva.
        self._exigir_autor_o_lider(instance, 'eliminar')
        conversion.borrar_pdf(instance)
        instance.delete()

    @extend_schema(responses={(200, conversion.TIPO_DOCX): OpenApiTypes.BINARY})
    @action(detail=True, methods=['get'], url_path='docx')
    def docx(self, request, *args, **kwargs):
        """Word del documento: el archivo guardado o uno generado con el contenido de sus campos."""
        documento = self.get_object()
        if documento.archivo:
            datos = leer_archivo(documento.archivo, carpetas=('documentos',))
        else:
            datos = docx_hoja(datos_hoja(documento))
        respuesta = HttpResponse(datos, content_type=conversion.TIPO_DOCX)
        respuesta['Content-Disposition'] = content_disposition_header(
            True, nombre_de_archivo(documento.nombre, '.docx'))
        respuesta['X-Content-Type-Options'] = 'nosniff'
        respuesta['Cache-Control'] = 'private, no-store'
        return respuesta


class ReporteViewSet(DocumentoViewSet):
    """API de reportes."""
    serializer_class = ReporteSerializer
    modelo = Reporte
    queryset = Reporte.objects.none()
    campo_vista = 'reporte'


class MinutaViewSet(DocumentoViewSet):
    """API de minutas."""
    serializer_class = MinutaSerializer
    modelo = Minuta
    queryset = Minuta.objects.none()
    campo_vista = 'minuta'


@extend_schema(parameters=[OpenApiParameter('actividad', int), OpenApiParameter('reporte', int),
                           OpenApiParameter('minuta', int)])
class ComentarioViewSet(mixins.ListModelMixin, mixins.CreateModelMixin, mixins.DestroyModelMixin,
                        viewsets.GenericViewSet):
    """API de comentarios."""
    serializer_class = ComentarioSerializer
    queryset = Comentario.objects.none()

    def get_queryset(self):
        visibles = proyectos_visibles(self.request.user)
        qs = Comentario.objects.filter(
            Q(actividad__proyecto__in=visibles) | Q(reporte__equipo__proyecto__in=visibles)
            | Q(minuta__equipo__proyecto__in=visibles)).order_by('fecha_registro', 'id')
        if self.action == 'list':
            filtros = {k: v for k in ('actividad', 'reporte', 'minuta') if (v := self.request.query_params.get(k))}
            if len(filtros) != 1:
                raise ValidationError({'detail': 'Indica ?actividad=, ?reporte= o ?minuta=.'})
            qs = qs.filter(**filtros)
        return qs

    def perform_create(self, serializer):
        comentario = serializer.save(usuario=self.request.user)
        notificar_comentario(comentario)

    def perform_destroy(self, instance):
        procedimientos.eliminar_comentario(instance, self.request.user)


class PdfBorradorView(APIView):
    """PDF de un borrador Word del editor, sin guardarlo en el documento."""

    parser_classes = [MultiPartParser]

    @extend_schema(
        request={'multipart/form-data': inline_serializer('PdfBorrador', {
            'archivo': serializers.FileField(help_text='Documento Word (.docx) de hasta 10 MB.'),
            'nombre': serializers.CharField(help_text='Nombre del documento para el archivo descargado.'),
            'equipo': serializers.IntegerField(help_text='Equipo del proyecto al que pertenece el documento.'),
        })},
        responses={(200, 'application/pdf'): OpenApiTypes.BINARY},
    )
    def post(self, request):
        try:
            equipo = Equipo.objects.get(pk=int(request.data.get('equipo')))
        except (TypeError, ValueError, Equipo.DoesNotExist):
            raise Http404('No tienes acceso a ese equipo.')
        if not proyectos_visibles(request.user).filter(pk=equipo.proyecto_id).exists():
            raise Http404('No tienes acceso a ese equipo.')
        nombre = str(request.data.get('nombre') or '').strip()
        if not nombre:
            raise ValidationError({'nombre': 'Indica el nombre del documento.'})
        archivo = request.FILES.get('archivo')
        if not archivo:
            raise ValidationError({'archivo': 'Adjunta un archivo.'})
        if archivo.size > TAMANO_MAXIMO:
            raise ValidationError({'archivo': 'El archivo no puede pesar más de 10 MB.'})
        return respuesta_pdf(conversion.docx_a_pdf(archivo.read()), nombre)
