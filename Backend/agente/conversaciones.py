import json
from datetime import timedelta

from django.core.serializers.json import DjangoJSONEncoder
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from . import chat
from .models import ConversacionAgente, PreguntaAgente

# Una pregunta a medias se olvida a los 5 minutos. Una acción por confirmar sigue en el contexto mientras exista: la
# base la vence a los AccionAgente.VIGENCIA_MINUTOS (15) y, si ya venció, el «sí» responde que venció y ofrece
# prepararla de nuevo; después de VENCE_ACCION ya no se recuerda.
VENCE_PENDIENTE = timedelta(minutes=5)
VENCE_ACCION = timedelta(hours=1)


class ConversacionSerializer(serializers.ModelSerializer):
    class Meta:
        model = ConversacionAgente
        fields = ['id', 'titulo', 'actualizada']


class ConversacionesView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        conversaciones = (ConversacionAgente.objects.filter(usuario=request.user, consola=False)
                          .order_by('-actualizada', '-id'))
        return Response(ConversacionSerializer(conversaciones, many=True).data)


class ConversacionDetalleView(APIView):
    permission_classes = [IsAuthenticated]

    def conversacion(self, request, pk, *, bloquear=False):
        propias = ConversacionAgente.objects.filter(usuario=request.user, consola=False)
        if bloquear:
            propias = propias.select_for_update()
        return get_object_or_404(propias, pk=pk)

    def get(self, request, pk):
        conversacion = self.conversacion(request, pk)
        turnos = [{'mensaje': t.mensaje, 'resultado': {k: v for k, v in t.resultado.items() if k != 'contexto'}}
                  for t in conversacion.turnos.order_by('id')]
        return Response({**ConversacionSerializer(conversacion).data, 'turnos': turnos})


    @transaction.atomic
    def patch(self, request, pk):
        conversacion = self.conversacion(request, pk, bloquear=True)
        datos = ConversacionSerializer(conversacion, data=request.data)
        datos.is_valid(raise_exception=True)
        conversacion.titulo = datos.validated_data['titulo']
        conversacion.save(update_fields=['titulo'])
        return Response(ConversacionSerializer(conversacion).data)

    @transaction.atomic
    def delete(self, request, pk):
        self.conversacion(request, pk, bloquear=True).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


def responder(usuario, identificador, mensaje, sugerencia, proyecto_activo=None, aclara=None, turnos=6, consola=False,
              canal=None):
    """Atiende un mensaje de una conversación guardada. `turnos` es cuántos turnos previos van como historial a la IA
    (la voz manda menos). Con `consola`, es el chat de prueba de la consola: se comporta igual que el principal (mismo
    historial y vencimientos) pero queda con canal «consola» y fuera de la lista de conversaciones. `canal` permite
    marcar la voz del Stick sin cambiar el resto del flujo. La IA se consulta fuera de toda transacción: el ESP puente
    lee la cola desde otra conexión y no vería un trabajo sin confirmar."""
    if not mensaje.strip():
        raise ValidationError({'mensaje': 'Escribe una petición para continuar la conversación.'})
    conversacion = None
    recientes = []
    if identificador is not None:
        pk = serializers.UUIDField().run_validation(identificador)
        conversacion = get_object_or_404(ConversacionAgente, pk=pk, usuario=usuario, consola=consola)
        recientes = list(conversacion.turnos.order_by('-id')[:turnos])
    contexto = recientes[0].resultado.get('contexto', {}) if recientes else {}
    transcurrido = timezone.now() - recientes[0].fecha if recientes else timedelta(0)
    if transcurrido > VENCE_PENDIENTE:
        # Una pregunta que quedó sin responder ya no se toma como contexto: la petición empieza limpia. La acción por
        # confirmar (y lo que la describe) se conserva hasta VENCE_ACCION.
        con_accion = bool(contexto.get('accion')) and transcurrido <= VENCE_ACCION
        quitar = {'pendiente_previo', 'opciones_clave', 'seguimiento', 'entidades'}
        if not con_accion:
            quitar |= {'pendiente', 'accion'}
        contexto = {k: v for k, v in contexto.items() if k not in quitar}
    if proyecto_activo is not None:
        contexto = {**contexto, 'proyecto_sidebar': serializers.IntegerField(min_value=1).run_validation(proyecto_activo)}
    historial = []
    for turno in reversed(recientes):
        historial.extend([
            {'role': 'user', 'content': turno.mensaje},
            {'role': 'assistant', 'content': turno.resultado['respuesta'][:600]},
        ])
    canal = canal or (PreguntaAgente.Canal.CONSOLA if consola else PreguntaAgente.Canal.WEB)
    resultado = chat.conversar_web(usuario, mensaje, contexto, sugerencia, canal=canal, historial=historial, aclara=aclara)
    proyecto = (resultado.get('datos') or {}).get('proyecto_id') or chat.proyecto_mencionado(usuario, chat.normalizar(mensaje))
    if proyecto or contexto.get('proyecto_actual'):
        resultado['contexto']['proyecto_actual'] = proyecto or contexto['proyecto_actual']
    # Las tools devuelven fechas e importes: se guardan igual que como los recibe el navegador
    guardable = json.loads(json.dumps(resultado, cls=DjangoJSONEncoder))
    with transaction.atomic():
        if conversacion is None:
            conversacion = ConversacionAgente.objects.create(usuario=usuario, titulo=' '.join(mensaje.split())[:90],
                                                             consola=consola)
        elif not ConversacionAgente.objects.select_for_update().filter(pk=conversacion.pk).exists():
            return resultado  # se eliminó mientras la IA respondía: no se revive
        conversacion.turnos.create(mensaje=mensaje, resultado=guardable)
        conversacion.save(update_fields=['actualizada'])
    return {**resultado, 'conversacion': ConversacionSerializer(conversacion).data}
