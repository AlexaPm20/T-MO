from urllib.parse import urlparse

from django.utils import timezone
from rest_framework import serializers

from reuniones.models import Reunion

from .html import MAXIMO_CAMPOS, MAXIMO_CONTENIDO, limpiar_html
from .models import Comentario, Minuta, PlantillaDocumento, Reporte


class PlantillaSerializer(serializers.ModelSerializer):
    """Serializa y valida las plantillas."""
    class Meta:
        model = PlantillaDocumento
        fields = ['id', 'nombre', 'campos', 'archivo', 'tipo', 'creado_por', 'equipo', 'predeterminada']
        extra_kwargs = {'campos': {'required': False}}
        read_only_fields = ['creado_por']

    def validate_campos(self, campos):
        if not isinstance(campos, list):
            raise serializers.ValidationError('Los campos deben ser una lista.')
        if len(campos) > MAXIMO_CAMPOS:
            raise serializers.ValidationError(f'La plantilla puede tener a lo más {MAXIMO_CAMPOS} campos.')
        normalizados = []
        for i, campo in enumerate(campos):
            if isinstance(campo, str):
                campo = {'clave': f'c{i}', 'etiqueta': campo}
            if not isinstance(campo, dict) or not str(campo.get('etiqueta', '')).strip():
                raise serializers.ValidationError('Cada campo necesita una etiqueta.')
            normalizado = {'clave': str(campo.get('clave') or f'c{i}'), 'etiqueta': str(campo['etiqueta']).strip()[:100]}
            contenido = limpiar_html(str(campo.get('contenido') or ''))
            if len(contenido) > MAXIMO_CONTENIDO:
                raise serializers.ValidationError(f'El contenido de «{normalizado["etiqueta"]}» es demasiado largo.')
            if contenido.strip():
                normalizado['contenido'] = contenido
            normalizados.append(normalizado)
        if len({c['clave'] for c in normalizados}) != len(normalizados):
            raise serializers.ValidationError('Las claves de los campos no pueden repetirse.')
        if len({c['etiqueta'].lower() for c in normalizados}) != len(normalizados):
            raise serializers.ValidationError('Hay campos con el mismo nombre.')
        return normalizados

    def validate(self, attrs):
        archivo = attrs.get('archivo', getattr(self.instance, 'archivo', None))
        campos = attrs.get('campos', getattr(self.instance, 'campos', []))
        if self.instance and bool(archivo) != bool(self.instance.archivo):
            raise serializers.ValidationError('Una plantilla no puede cambiar entre Word y campos.')
        if archivo:
            if not urlparse(archivo).path.lower().endswith('.docx'):
                raise serializers.ValidationError({'archivo': 'La plantilla Word debe ser un archivo .docx.'})
            attrs['campos'] = []
        elif not campos:
            raise serializers.ValidationError({'campos': 'La plantilla necesita al menos un campo o un documento Word.'})
        return attrs


class DocumentoSerializer(serializers.ModelSerializer):
    """Base para serializar reportes y minutas."""
    comentarios = serializers.IntegerField(source='num_comentarios', read_only=True)
    vistos_por = serializers.SerializerMethodField()

    class Meta:
        fields = ['id', 'nombre', 'descripcion', 'contenido', 'archivo', 'fecha_registro', 'fecha_actualizacion', 'creado_por',
                  'equipo', 'plantilla_documento', 'comentarios', 'vistos_por']
        read_only_fields = ['fecha_registro', 'fecha_actualizacion', 'creado_por']
        extra_kwargs = {'contenido': {'required': False}}

    def validate(self, attrs):
        if not self.instance:
            attrs.setdefault('contenido', {})
        return attrs

    def get_vistos_por(self, documento) -> list[int]:
        return [v.usuario_id for v in documento.vistas.all()]


class ReporteSerializer(DocumentoSerializer):
    """Serializa los reportes."""
    class Meta(DocumentoSerializer.Meta):
        model = Reporte


class MinutaSerializer(DocumentoSerializer):
    """Serializa las minutas."""
    class Meta(DocumentoSerializer.Meta):
        model = Minuta
        fields = DocumentoSerializer.Meta.fields + ['fecha_inicio']

    def validate(self, attrs):
        # Una minuta es de una reunión aprobada del proyecto (misma fecha y hora) y cada reunión tiene una sola minuta
        attrs = super().validate(attrs)
        fecha = attrs.get('fecha_inicio', getattr(self.instance, 'fecha_inicio', None))
        equipo = attrs.get('equipo', getattr(self.instance, 'equipo', None))
        if not fecha:
            raise serializers.ValidationError({'fecha_inicio': 'Elige la reunión de la minuta.'})
        local = timezone.localtime(fecha)
        proyecto = equipo.proyecto_id
        if not Reunion.objects.filter(proyecto_id=proyecto, estado=Reunion.Estado.APROBADA,
                                      fecha=local.date(), hora=local.time().replace(second=0, microsecond=0)).exists():
            raise serializers.ValidationError({'fecha_inicio': 'No hay una reunión aprobada en esa fecha y hora.'})
        otras = Minuta.objects.filter(equipo__proyecto_id=proyecto, fecha_inicio=fecha)
        if self.instance:
            otras = otras.exclude(pk=self.instance.pk)
        if otras.exists():
            raise serializers.ValidationError({'fecha_inicio': 'Esa reunión ya tiene una minuta.'})
        return attrs


class ComentarioSerializer(serializers.ModelSerializer):
    """Serializa los comentarios."""
    class Meta:
        model = Comentario
        fields = ['id', 'contenido', 'fecha_registro', 'usuario', 'actividad', 'reporte', 'minuta']
        read_only_fields = ['fecha_registro', 'usuario']

    def validate(self, attrs):
        if sum(attrs.get(k) is not None for k in ('actividad', 'reporte', 'minuta')) != 1:
            raise serializers.ValidationError('Indica una sola actividad, reporte o minuta.')
        if not attrs.get('contenido', '').strip():
            raise serializers.ValidationError({'contenido': 'El comentario no puede estar vacío.'})
        return attrs
