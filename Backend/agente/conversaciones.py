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
from .models import ConversacionAgente

VENCE_PENDIENTE = timedelta(minutes=5)


class ConversacionSerializer(serializers.ModelSerializer):
    class Meta:
        model = ConversacionAgente
        fields = ['id', 'titulo', 'actualizada']


class ConversacionesView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        conversaciones = ConversacionAgente.objects.filter(usuario=request.user).order_by('-actualizada', '-id')
        return Response(ConversacionSerializer(conversaciones, many=True).data)


class ConversacionDetalleView(APIView):
    permission_classes = [IsAuthenticated]

    def conversacion(self, request, pk, *, bloquear=False):
        propias = ConversacionAgente.objects.filter(usuario=request.user)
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


def responder(usuario, identificador, mensaje, sugerencia, proyecto_activo=None, aclara=None, turnos=6):
    """Atiende un mensaje de una conversación guardada. `turnos` es cuántos turnos previos van como historial a la IA
    (la voz manda menos). La IA se consulta fuera de toda transacción: el ESP puente lee la cola desde otra conexión y
    no vería un trabajo sin confirmar."""
    if not mensaje.strip():
        raise ValidationError({'mensaje': 'Escribe una petición para continuar la conversación.'})
    conversacion = None
    recientes = []
    if identificador is not None:
        pk = serializers.UUIDField().run_validation(identificador)
        conversacion = get_object_or_404(ConversacionAgente, pk=pk, usuario=usuario)
        recientes = list(conversacion.turnos.order_by('-id')[:turnos])
    contexto = recientes[0].resultado.get('contexto', {}) if recientes else {}
    if recientes and timezone.now() - recientes[0].fecha > VENCE_PENDIENTE:
        # Una pregunta o una acción que quedó sin responder ya no se toma como contexto: la petición empieza limpia
        contexto = {k: v for k, v in contexto.items()
                    if k not in ('pendiente', 'pendiente_previo', 'accion', 'opciones_clave')}
    if proyecto_activo is not None:
        contexto = {**contexto, 'proyecto_sidebar': serializers.IntegerField(min_value=1).run_validation(proyecto_activo)}
    historial = []
    for turno in reversed(recientes):
        historial.extend([
            {'role': 'user', 'content': turno.mensaje},
            {'role': 'assistant', 'content': turno.resultado['respuesta'][:600]},
        ])
    resultado = chat.conversar_web(usuario, mensaje, contexto, sugerencia, historial=historial, aclara=aclara)
    proyecto = (resultado.get('datos') or {}).get('proyecto_id') or chat.proyecto_mencionado(usuario, chat.normalizar(mensaje))
    if proyecto or contexto.get('proyecto_actual'):
        resultado['contexto']['proyecto_actual'] = proyecto or contexto['proyecto_actual']
    # Las tools devuelven fechas e importes: se guardan igual que como los recibe el navegador
    guardable = json.loads(json.dumps(resultado, cls=DjangoJSONEncoder))
    with transaction.atomic():
        if conversacion is None:
            conversacion = ConversacionAgente.objects.create(usuario=usuario, titulo=' '.join(mensaje.split())[:90])
        elif not ConversacionAgente.objects.select_for_update().filter(pk=conversacion.pk).exists():
            return resultado  # se eliminó mientras la IA respondía: no se revive
        conversacion.turnos.create(mensaje=mensaje, resultado=guardable)
        conversacion.save(update_fields=['actualizada'])
    return {**resultado, 'conversacion': ConversacionSerializer(conversacion).data}
