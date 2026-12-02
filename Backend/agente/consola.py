"""Consola de Tmo-T AI (/consola en la web): para quien administra el agente (Usuario.admin_agente).

- Resumen: cifras y gráficas de uso (preguntas por día y por hora, cómo se resolvieron, herramientas más usadas y lo
  que más no entiende).
- Chat: el mismo agente, con los permisos de quien prueba; sus mensajes quedan en el registro con canal «consola».
- Banco de respuestas: respuestas fijas (RespuestaBanco) que el agente devuelve tal cual, sin IA, y las incluidas en
  banco_memoria.yaml (solo lectura).
- Registro de preguntas: cada mensaje del chat con su respuesta, cómo se resolvió y su calificación; «Enseñar» le
  dice al agente qué función (y con qué opciones) responde esa frase, eligiendo la rama en el catálogo.
- Aprendizaje: frases aprendidas de los likes, las aclaraciones, lo enseñado en la consola y sus variantes; se pueden
  desactivar o borrar. Las variantes que propone la IA llegan «por revisar» (apagadas) y se aprueban una por una.
- Conocimiento: extracción, conjuntos y modelos sobre las preguntas al agente (app analitica).
"""
import base64
import json
from datetime import timedelta
from pathlib import Path

from django.conf import settings
from django.db.models import Avg, Count, Q, Sum
from django.http import FileResponse
from django.db.models.functions import ExtractHour, TruncDate
from django.utils import timezone
from django.shortcuts import get_object_or_404
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound
from rest_framework.permissions import BasePermission, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from . import aprendizaje, banco, chat, conflictos, guia as guias, puente, revision, vocabulario
from .interprete import normalizar
from .models import AliasGuia, AprendizajeAgente, CorreccionVoz, PreguntaAgente, RespuestaBanco

DIAS_GRAFICA = 14
DIAS_RESUMEN = 30
MAX_REGISTRO = 300
BYTES_POR_SEGUNDO_HABLA = 22050 * 2  # la voz del Stick: PCM de 16 bits, mono y 22050 Hz


def _segundos(milisegundos):
    return round((milisegundos or 0) / 1000, 1)


class EsAdminAgente(BasePermission):
    message = 'Solo quien administra el agente puede usar la consola.'

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.admin_agente)


class ConsolaMixin:
    permission_classes = [IsAuthenticated, EsAdminAgente]


class ResumenView(ConsolaMixin, APIView):
    """Cifras del dashboard de la consola."""

    def get(self, request):
        ahora = timezone.localtime()
        hoy = ahora.date()
        desde = ahora - timedelta(days=DIAS_RESUMEN)
        recientes = PreguntaAgente.objects.filter(fecha_registro__gte=desde)
        no_entendida = Q(via=PreguntaAgente.Via.FUERA) | Q(no_entendida=True)
        totales = recientes.aggregate(
            preguntas=Count('id'), no_entendidas=Count('id', filter=no_entendida),
            usuarios=Count('usuario', distinct=True), entrada=Sum('tokens_entrada'), salida=Sum('tokens_salida'),
            milisegundos=Avg('milisegundos'))

        inicio_dias = hoy - timedelta(days=DIAS_GRAFICA - 1)
        por_dia = {f['dia']: f for f in PreguntaAgente.objects
                   .filter(fecha_registro__date__gte=inicio_dias)
                   .annotate(dia=TruncDate('fecha_registro', tzinfo=timezone.get_current_timezone()))
                   .values('dia').annotate(total=Count('id'), fuera=Count('id', filter=no_entendida))}
        dias = [inicio_dias + timedelta(days=i) for i in range(DIAS_GRAFICA)]

        por_hora = dict(recientes.annotate(h=ExtractHour('fecha_registro', tzinfo=timezone.get_current_timezone()))
                        .values_list('h').annotate(total=Count('id')))
        por_via = dict(recientes.values_list('via').annotate(total=Count('id')))
        tiempo = dict(recientes.values_list('via').annotate(ms=Avg('milisegundos')))
        # La voz se parte en sus tres esperas: audio a texto, el agente y texto a voz
        voz = recientes.filter(canal=PreguntaAgente.Canal.VOZ).aggregate(
            total=Count('id'), transcripcion=Avg('ms_transcripcion'),
            agente=Avg('milisegundos', filter=Q(milisegundos__gt=0)),
            habla=Avg('ms_habla'), habla_total=Avg('ms_habla_total'), bytes_habla=Avg('bytes_habla'))
        segundos_audio = (voz['bytes_habla'] or 0) / BYTES_POR_SEGUNDO_HABLA
        herramientas = list(recientes.exclude(tool__isnull=True).exclude(tool='')
                            .values('tool').annotate(total=Count('id')).order_by('-total')[:6])

        return Response({
            'activo': puente.activo(),
            'dias': DIAS_RESUMEN,
            'preguntas': totales['preguntas'],
            'no_entendidas': totales['no_entendidas'],
            'usuarios': totales['usuarios'],
            'tokens': (totales['entrada'] or 0) + (totales['salida'] or 0),
            'segundos_promedio': round((totales['milisegundos'] or 0) / 1000, 1),
            'banco': RespuestaBanco.objects.filter(activa=True).count(),
            'hoy': por_dia.get(hoy, {}).get('total', 0),
            'por_dia': [{'fecha': d.isoformat(), 'total': por_dia.get(d, {}).get('total', 0),
                         'no_entendidas': por_dia.get(d, {}).get('fuera', 0)} for d in dias],
            'por_hora': [{'hora': h, 'total': por_hora.get(h, 0)} for h in range(24)],
            'por_via': [{'via': v, 'etiqueta': etiqueta, 'total': por_via.get(v, 0),
                         'segundos': round((tiempo.get(v) or 0) / 1000, 1)}
                        for v, etiqueta in PreguntaAgente.Via.choices],
            'herramientas': herramientas,
            'voz': {
                'turnos': voz['total'] or 0,
                'transcripcion': _segundos(voz['transcripcion']),
                'agente': _segundos(voz['agente']),
                'habla': _segundos(voz['habla']),
                'habla_total': _segundos(voz['habla_total']),
                'audio': round(segundos_audio, 1),
                'tiempo_real': round((voz['habla_total'] or 0) / 1000 / segundos_audio, 2) if segundos_audio else 0,
                'hasta_responder': _segundos((voz['transcripcion'] or 0) + (voz['agente'] or 0)),
                'hasta_sonar': _segundos((voz['transcripcion'] or 0) + (voz['agente'] or 0) + (voz['habla'] or 0)),
            },
        })


class ChatConsolaView(ConsolaMixin, APIView):
    """El mismo chat del agente, con los permisos de quien prueba; queda en el registro con canal «consola». Con
    «conversacion» usa una conversación guardada, igual que el chat principal."""

    def get(self, request):
        return Response({'activo': True})

    def post(self, request):
        mensaje = str(request.data.get('mensaje') or '')[:500]
        contexto = request.data.get('contexto')
        sugerencia = str(request.data.get('sugerencia') or '')[:80] or None
        from .views import aclara_de
        if 'conversacion' in request.data:
            from .conversaciones import responder
            return Response(responder(request.user, request.data['conversacion'], mensaje, sugerencia,
                                      request.data.get('proyecto_activo'), aclara=aclara_de(request.data), consola=True))
        return Response(chat.conversar_web(request.user, mensaje, contexto if isinstance(contexto, dict) else {}, sugerencia,
                                           canal=PreguntaAgente.Canal.CONSOLA, aclara=aclara_de(request.data)))


# Mensajes que el chat atiende antes del banco o que piden una acción: una respuesta fija los taparía
RESERVADAS = (chat.SI, chat.NO, chat.CANCELA, chat.REPITE)


def _incluidas():
    return [{'pregunta': f['pregunta'], 'intencion': f['intencion'],
             'respuesta': f.get('respuesta_fija') or f.get('respuesta'), 'fija': bool(f.get('respuesta_fija'))}
            for f in banco.banco()['preguntas_frecuentes']]


class RespuestaBancoSerializer(serializers.ModelSerializer):
    creada_por_nombre = serializers.CharField(source='creada_por.nombre_completo', read_only=True, default=None)
    reemplaza = serializers.SerializerMethodField()
    advertencia = serializers.SerializerMethodField()

    class Meta:
        model = RespuestaBanco
        fields = ['id', 'pregunta', 'respuesta', 'activa', 'usos', 'creada_por_nombre', 'fecha_registro',
                  'actualizado', 'reemplaza', 'advertencia']
        read_only_fields = ['usos', 'fecha_registro', 'actualizado']

    def get_advertencia(self, r):
        """Aviso si la respuesta fija lleva datos que cambian (cuántas actividades, cuánto presupuesto…)."""
        if revision.DATOS_QUE_CAMBIAN.search(r.respuesta or '') and any(c.isdigit() for c in r.respuesta or ''):
            return ('Tiene datos que cambian con el tiempo: mejor enséñala como frase desde el registro de preguntas, '
                    'así Tmo-T AI consulta los datos al momento.')
        return None

    def get_reemplaza(self, r):
        """Pregunta incluida en el agente que esta respuesta tapa, si la hay."""
        return next((f['pregunta'] for f in _incluidas() if normalizar(f['pregunta']) == r.pregunta_normal), None)

    def validate_pregunta(self, valor):
        valor = ' '.join(valor.split())
        normal = normalizar(valor)
        if len(normal) < 3:
            raise serializers.ValidationError('Escribe la pregunta.')
        if any(p.match(normal) for p in RESERVADAS):
            raise serializers.ValidationError('Esa frase confirma, cancela o repite en el chat; no puede tener respuesta fija.')
        if chat.CREAR_ACTIVIDAD.search(normal):
            raise serializers.ValidationError('Esa pregunta pide crear o asignar una actividad; una respuesta fija '
                                              'impediría hacerlo.')
        otra = RespuestaBanco.objects.filter(pregunta_normal=normal)
        if self.instance:
            otra = otra.exclude(pk=self.instance.pk)
        if otra.exists():
            raise serializers.ValidationError('Ya hay una respuesta para esa pregunta.')
        from . import conflictos
        usuario = self.context.get('request').user if self.context.get('request') else None
        if usuario is not None:
            choque = conflictos.revisar_banco(usuario, valor)
            if choque['estado'] == 'conflicto':
                raise serializers.ValidationError(choque['motivo'])
        return valor

    def validate_respuesta(self, valor):
        valor = valor.strip()
        if not valor:
            raise serializers.ValidationError('Escribe la respuesta.')
        return valor

    def save(self, **extra):
        if 'pregunta' in self.validated_data:
            extra['pregunta_normal'] = normalizar(self.validated_data['pregunta'])
        return super().save(**extra)


class AliasGuiaSerializer(serializers.ModelSerializer):
    guia_titulo = serializers.SerializerMethodField()
    creada_por_nombre = serializers.CharField(source='creada_por.nombre_completo', read_only=True, default=None)

    class Meta:
        model = AliasGuia
        fields = ['id', 'frase', 'guia', 'guia_titulo', 'activa', 'usos', 'creada_por_nombre', 'fecha_registro',
                  'actualizado']
        read_only_fields = ['usos', 'fecha_registro', 'actualizado', 'creada_por_nombre']

    def get_guia_titulo(self, alias):
        return next((t.titulo for t in guias.repositorio()[1] if t.id == alias.guia), alias.guia)

    def validate_frase(self, valor):
        valor = ' '.join(valor.split())[:300]
        normal = normalizar(valor)
        if len(normal) < 4:
            raise serializers.ValidationError('Escribe una frase más completa.')
        if not guias.es_peticion(normal):
            raise serializers.ValidationError(
                'La frase debe pedir una guía: usa «cómo», «paso a paso», «guía», «tutorial» o «instrucciones».')
        # Un alias solo se usa si ninguna guía del código coincide. Si ya coincide, no hace falta o se contradice.
        tema = next((t for t in guias.repositorio()[1] if t.patron.search(normal)), None)
        if tema:
            if tema.id == (self.initial_data.get('guia') or (self.instance.guia if self.instance else None)):
                raise serializers.ValidationError('El sistema ya entiende esa frase con esta misma guía; no hace falta.')
            raise serializers.ValidationError(
                f'El sistema ya lleva esa frase a la guía «{tema.titulo}»; un alias no puede contradecirla.')
        otra = AliasGuia.objects.filter(frase_normal=normal)
        if self.instance:
            otra = otra.exclude(pk=self.instance.pk)
        if otra.exists():
            raise serializers.ValidationError('Ya hay un alias para esa frase.')
        return valor

    def validate_guia(self, valor):
        if valor not in {t.id for t in guias.repositorio()[1]}:
            raise serializers.ValidationError('Elige una guía del catálogo.')
        return valor

    def save(self, **extra):
        if 'frase' in self.validated_data:
            extra['frase_normal'] = normalizar(self.validated_data['frase'])
        if self.instance is None:
            extra['creada_por'] = self.context['request'].user
        return super().save(**extra)


class AliasGuiaViewSet(ConsolaMixin, viewsets.ModelViewSet):
    """Frases extra que llevan a una guía. No pueden contradecir una guía del código."""
    serializer_class = AliasGuiaSerializer
    pagination_class = None

    def get_queryset(self):
        consulta = AliasGuia.objects.select_related('creada_por')
        p = self.request.query_params
        if q := p.get('q', '').strip():
            consulta = consulta.filter(Q(frase__icontains=q) | Q(guia__icontains=q))
        if guia := p.get('guia', '').strip():
            consulta = consulta.filter(guia=guia)
        if p.get('activa', '').strip().lower() in ('1', 'true', 'si'):
            consulta = consulta.filter(activa=True)
        return consulta


class GuiaOpcionesView(ConsolaMixin, APIView):
    """Todas las guías del catálogo para el selector de la consola."""

    def get(self, request):
        return Response([{'id': t.id, 'titulo': t.titulo} for t in guias.repositorio()[1]])


class GuiasIncluidasView(ConsolaMixin, APIView):
    """Guías del código con el comando que las activa; se muestran junto a las frases personalizadas."""

    def get(self, request):
        return Response(guias.incluidas())


class CorreccionVozSerializer(serializers.ModelSerializer):
    creada_por_nombre = serializers.CharField(source='creada_por.nombre_completo', read_only=True, default=None)

    class Meta:
        model = CorreccionVoz
        fields = ['id', 'dice', 'debe_decir', 'activa', 'usos', 'creada_por_nombre', 'fecha_registro']
        read_only_fields = ['usos', 'fecha_registro', 'creada_por_nombre']

    def validate_dice(self, valor):
        valor = ' '.join(valor.split())[:120]
        normal = normalizar(valor)
        if len(normal) < 3:
            raise serializers.ValidationError('Escribe lo que el micrófono entiende mal.')
        otra = CorreccionVoz.objects.filter(dice_normal=normal)
        if self.instance:
            otra = otra.exclude(pk=self.instance.pk)
        if otra.exists():
            raise serializers.ValidationError('Ya hay una corrección para eso.')
        return valor

    def validate_debe_decir(self, valor):
        valor = ' '.join(valor.split())[:120]
        if not valor:
            raise serializers.ValidationError('Escribe lo que debería decir.')
        return valor

    def validate(self, datos):
        dice = datos.get('dice', getattr(self.instance, 'dice', ''))
        debe = datos.get('debe_decir', getattr(self.instance, 'debe_decir', ''))
        if normalizar(dice) == normalizar(debe):
            raise serializers.ValidationError({'debe_decir': 'Debe ser distinto de lo que se oye.'})
        return datos

    def save(self, **extra):
        if 'dice' in self.validated_data:
            extra['dice_normal'] = normalizar(self.validated_data['dice'])
        if self.instance is None:
            extra['creada_por'] = self.context['request'].user
        return super().save(**extra)


class CorreccionVozViewSet(ConsolaMixin, viewsets.ModelViewSet):
    """Correcciones de voz: lo que el transcriptor oye mal y cómo debe quedar (se aplica antes de atender la voz)."""
    serializer_class = CorreccionVozSerializer
    pagination_class = None

    def get_queryset(self):
        consulta = CorreccionVoz.objects.select_related('creada_por')
        if q := self.request.query_params.get('q', '').strip():
            consulta = consulta.filter(Q(dice__icontains=q) | Q(debe_decir__icontains=q))
        return consulta


class ProbarVozView(ConsolaMixin, APIView):
    """Muestra cómo quedaría una frase después de las correcciones y el vocabulario, sin usar el Stick."""

    def post(self, request):
        texto = str(request.data.get('texto') or '')[:500]
        if not texto.strip():
            return Response({'detail': 'Escribe una frase.'}, status=status.HTTP_400_BAD_REQUEST)
        return Response({'texto': texto, 'corregido': vocabulario.corregir(texto, request.user)})


class MuestrasVozView(ConsolaMixin, APIView):
    """Lista o borra todas las muestras de voz guardadas durante la calibración."""

    def get(self, request):
        carpeta = Path(settings.VOZ_MUESTRAS_DIR)
        if not carpeta.exists():
            return Response([])
        filas = []
        for ruta in sorted(carpeta.glob('*.json'), reverse=True)[:100]:
            try:
                datos = json.loads(ruta.read_text(encoding='utf-8'))
            except (OSError, ValueError):
                continue
            datos['nombre'] = ruta.stem
            datos['audio'] = f'consola/voz/muestras/{ruta.stem}/audio/'
            wav = ruta.with_suffix('.wav')
            if wav.is_file() and wav.stat().st_size <= 1_500_000:
                datos['audio_b64'] = base64.b64encode(wav.read_bytes()).decode()
            filas.append(datos)
        return Response(filas)

    def delete(self, request):
        """Borra todas las muestras (WAV y JSON). No toca las preguntas del registro."""
        carpeta = Path(settings.VOZ_MUESTRAS_DIR)
        nombres = {ruta.stem for ruta in carpeta.glob('*.json')} | {ruta.stem for ruta in carpeta.glob('*.wav')}
        for nombre in nombres:
            for sufijo in ('.wav', '.json'):
                try:
                    (carpeta / f'{nombre}{sufijo}').unlink(missing_ok=True)
                except OSError:
                    pass
        return Response({'borradas': len(nombres)})


class MuestraVozAudioView(ConsolaMixin, APIView):
    """Entrega o borra una muestra de voz; solo administradores del agente."""

    def get(self, request, nombre):
        nombre = Path(nombre).name
        if not nombre or '/' in nombre or '\\' in nombre:
            raise NotFound('Muestra no encontrada.')
        ruta = Path(settings.VOZ_MUESTRAS_DIR) / f'{nombre}.wav'
        if not ruta.is_file():
            raise NotFound('Muestra no encontrada.')
        return FileResponse(open(ruta, 'rb'), content_type='audio/wav')

    def delete(self, request, nombre):
        nombre = Path(nombre).name
        if not nombre or '/' in nombre or '\\' in nombre:
            raise NotFound('Muestra no encontrada.')
        carpeta = Path(settings.VOZ_MUESTRAS_DIR)
        borrada = False
        for sufijo in ('.wav', '.json'):
            ruta = carpeta / f'{nombre}{sufijo}'
            if ruta.is_file():
                ruta.unlink()
                borrada = True
        if not borrada:
            raise NotFound('Muestra no encontrada.')
        return Response(status=status.HTTP_204_NO_CONTENT)


class BancoViewSet(ConsolaMixin, viewsets.ModelViewSet):
    """Respuestas fijas del banco; ?q= busca en la pregunta o la respuesta. incluidas/ lista las del código."""
    serializer_class = RespuestaBancoSerializer
    pagination_class = None

    def get_queryset(self):
        consulta = RespuestaBanco.objects.select_related('creada_por')
        if q := self.request.query_params.get('q', '').strip():
            consulta = consulta.filter(Q(pregunta__icontains=q) | Q(respuesta__icontains=q))
        return consulta

    def perform_create(self, serializer):
        serializer.save(creada_por=self.request.user)


class IncluidasView(ConsolaMixin, APIView):
    """Preguntas frecuentes que el agente ya trae en banco_memoria.yaml (solo lectura)."""

    def get(self, request):
        return Response(_incluidas())


class PreguntaSerializer(serializers.ModelSerializer):
    usuario_nombre = serializers.CharField(source='usuario.nombre_completo', read_only=True)
    via_etiqueta = serializers.CharField(source='get_via_display', read_only=True)
    en_banco = serializers.SerializerMethodField()
    guia_posible = serializers.SerializerMethodField()

    class Meta:
        model = PreguntaAgente
        fields = ['id', 'fecha_registro', 'usuario', 'usuario_nombre', 'mensaje', 'respuesta', 'via', 'via_etiqueta',
                  'tool', 'canal', 'tokens_entrada', 'tokens_salida', 'milisegundos', 'ms_transcripcion', 'ms_habla',
                  'ms_habla_total', 'bytes_habla', 'en_banco', 'calificacion', 'no_entendida', 'guia_posible']

    def get_en_banco(self, p):
        return normalizar(p.mensaje) in self.context.get('en_banco', set())

    def get_guia_posible(self, p):
        """Solo ofrece «Enseñar guía» cuando la pregunta pide pasos o una explicación."""
        return guias.es_peticion(normalizar(p.mensaje))


class RegistroViewSet(ConsolaMixin, mixins.ListModelMixin, viewsets.GenericViewSet):
    """Registro de preguntas, de la más reciente; filtros ?via=, ?canal=, ?usuario=, ?q=, ?desde=, ?hasta=."""
    serializer_class = PreguntaSerializer
    pagination_class = None
    lookup_value_regex = r'\d+'

    def get_queryset(self):
        p = self.request.query_params
        consulta = PreguntaAgente.objects.select_related('usuario')
        if via := p.get('via'):
            consulta = consulta.filter(via=via)
        if canal := p.get('canal'):
            consulta = consulta.filter(canal=canal)
        if p.get('no_entendida', '').strip().lower() in ('1', 'true', 'si'):
            consulta = consulta.filter(Q(no_entendida=True) | Q(via=PreguntaAgente.Via.FUERA))
        if (usuario := p.get('usuario', '')).isdigit():
            consulta = consulta.filter(usuario_id=int(usuario))
        if q := p.get('q', '').strip():
            consulta = consulta.filter(Q(mensaje__icontains=q) | Q(respuesta__icontains=q))
        if desde := p.get('desde'):
            consulta = consulta.filter(fecha_registro__date__gte=desde)
        if hasta := p.get('hasta'):
            consulta = consulta.filter(fecha_registro__date__lte=hasta)
        return consulta[:MAX_REGISTRO]

    def get_serializer_context(self):
        return {**super().get_serializer_context(),
                'en_banco': set(RespuestaBanco.objects.values_list('pregunta_normal', flat=True))}

    def list(self, request, *args, **kwargs):
        respuesta = super().list(request, *args, **kwargs)
        usuarios = (PreguntaAgente.objects.values('usuario', 'usuario__nombre_pila', 'usuario__pri_ape')
                    .annotate(total=Count('id')).order_by('usuario__nombre_pila'))
        return Response({'preguntas': respuesta.data, 'limite': MAX_REGISTRO,
                         'usuarios': [{'id': u['usuario'], 'nombre': f"{u['usuario__nombre_pila']} {u['usuario__pri_ape']}"}
                                      for u in usuarios],
                         'vias': [{'via': v, 'etiqueta': e} for v, e in PreguntaAgente.Via.choices]})

    @action(detail=True, methods=['post'])
    def ensenar(self, request, pk=None):
        """{tool, argumentos}: el agente aprende que la frase de esta pregunta se responde con esa tool."""
        pregunta = get_object_or_404(PreguntaAgente, pk=pk)
        datos = request.data if isinstance(request.data, dict) else {}
        try:
            return Response(aprendizaje.ensenar(pregunta, datos.get('tool'), datos.get('argumentos'), request.user))
        except aprendizaje.EnsenanzaInvalida as error:
            return Response({'detail': str(error)}, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=True, methods=['patch'])
    def no_entendida(self, request, pk=None):
        """{no_entendida: bool}: marca o desmarca la pregunta sin borrarla ni crear una guía/aprendizaje."""
        pregunta = get_object_or_404(PreguntaAgente, pk=pk)
        valor = request.data.get('no_entendida', True)
        if not isinstance(valor, bool):
            return Response({'detail': 'no_entendida debe ser verdadero o falso.'},
                            status=status.HTTP_400_BAD_REQUEST)
        pregunta.no_entendida = valor
        pregunta.save(update_fields=['no_entendida'])
        return Response(self.get_serializer(pregunta).data)


class EnsenarOpcionesView(ConsolaMixin, APIView):
    """Catálogo de funciones para enseñar, agrupado por rama."""

    def get(self, request):
        return Response(aprendizaje.catalogo_ensenar())


class AprendizajeSerializer(serializers.ModelSerializer):
    creada_por_nombre = serializers.CharField(source='creada_por.nombre_completo', read_only=True, default=None)
    variantes = serializers.IntegerField(source='total_variantes', read_only=True, default=0)
    por_revisar = serializers.SerializerMethodField()

    class Meta:
        model = AprendizajeAgente
        fields = ['id', 'frase', 'tool', 'tipo', 'origen', 'madre', 'usos', 'activa', 'creada_por_nombre',
                  'fecha_registro', 'variantes', 'por_revisar']
        read_only_fields = ['id', 'frase', 'tool', 'tipo', 'origen', 'madre', 'usos', 'fecha_registro']

    def get_por_revisar(self, a):
        """Variante apagada que nadie ha aprobado (la IA las crea apagadas)."""
        return a.origen == AprendizajeAgente.Origen.VARIANTE and not a.activa


class AprendizajeViewSet(ConsolaMixin, mixins.ListModelMixin, mixins.UpdateModelMixin, mixins.DestroyModelMixin,
                         viewsets.GenericViewSet):
    """Frases aprendidas; ?q= busca en la frase o la tool, ?origen= filtra y ?por_revisar=1 deja solo las variantes
    por aprobar. PATCH {activa} (aprueba una variante, o apaga una frase con sus variantes) y DELETE (borra también sus
    variantes)."""
    serializer_class = AprendizajeSerializer
    pagination_class = None
    http_method_names = ['get', 'post', 'patch', 'delete', 'head', 'options']  # post: solo la acción borrar

    def get_queryset(self):
        p = self.request.query_params
        consulta = (AprendizajeAgente.objects.select_related('creada_por')
                    .annotate(total_variantes=Count('variantes')).order_by('-fecha_registro', '-id'))
        if q := p.get('q', '').strip():
            consulta = consulta.filter(Q(frase__icontains=q) | Q(frase_normal__icontains=normalizar(q))
                                       | Q(tool__icontains=q))
        if origen := p.get('origen', '').strip():
            consulta = consulta.filter(origen=origen)
        if p.get('por_revisar', '').strip().lower() in ('1', 'true', 'si'):
            consulta = consulta.filter(origen=AprendizajeAgente.Origen.VARIANTE, activa=False)
        return consulta

    @action(detail=False, methods=['post'])
    def borrar(self, request):
        """{ids: [..]}: borra varias frases a la vez (con sus variantes)."""
        ids = request.data.get('ids') if isinstance(request.data, dict) else None
        if not isinstance(ids, list) or not ids or not all(isinstance(i, int) for i in ids):
            return Response({'detail': 'Elige al menos una frase.'}, status=status.HTTP_400_BAD_REQUEST)
        borradas, _ = AprendizajeAgente.objects.filter(pk__in=ids).delete()
        return Response({'borradas': borradas})

    @action(detail=False, methods=['get'])
    def revision(self, request):
        """Lo que parece mal aprendido o mal guardado en el banco (no cambia nada)."""
        return Response(revision.revisar())

    @action(detail=False, methods=['get'])
    def conflictos(self, request):
        """Frases activas que chocan con una capa del sistema (no cambia nada)."""
        return Response(conflictos.revisar(request.user, incluir_redundantes=True))

    @action(detail=False, methods=['post'])
    def desactivar(self, request):
        """{ids: [..]}: apaga varias frases aprendidas sin borrarlas."""
        ids = request.data.get('ids') if isinstance(request.data, dict) else None
        if not isinstance(ids, list) or not ids or not all(isinstance(i, int) for i in ids):
            return Response({'detail': 'Elige al menos una frase.'}, status=status.HTTP_400_BAD_REQUEST)
        return Response(conflictos.desactivar(ids_aprendidas=ids))

    def perform_update(self, serializer):
        aprendida = serializer.save()
        # Apagar una frase apaga sus variantes; encenderla no las aprueba: cada variante se aprueba sola
        if aprendida.madre_id is None and not aprendida.activa:
            aprendida.variantes.update(activa=False)
