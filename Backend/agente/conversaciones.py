from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import serializers, status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from . import chat
from .models import ConversacionAgente, PreguntaAgente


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


@transaction.atomic
def responder(usuario, identificador, mensaje, sugerencia, proyecto_activo=None, *, desde_m5=False):
    if not mensaje.strip():
        raise ValidationError({'mensaje': 'Escribe una petición para continuar la conversación.'})
    if identificador is None:
        conversacion = ConversacionAgente.objects.create(usuario=usuario, titulo=' '.join(mensaje.split())[:90])
    else:
        pk = serializers.UUIDField().run_validation(identificador)
        conversacion = get_object_or_404(ConversacionAgente.objects.select_for_update(), pk=pk, usuario=usuario)
    recientes = list(conversacion.turnos.order_by('-id')[:6])
    contexto = recientes[0].resultado.get('contexto', {}) if recientes else {}
    if proyecto_activo is not None:
        contexto = {**contexto, 'proyecto_sidebar': serializers.IntegerField(min_value=1).run_validation(proyecto_activo)}
    historial = []
    for turno in reversed(recientes):
        historial.extend([
            {'role': 'user', 'content': turno.mensaje},
            {'role': 'assistant', 'content': turno.resultado['respuesta'][:600]},
        ])
    canal = PreguntaAgente.Canal.M5 if desde_m5 else PreguntaAgente.Canal.WEB
    resultado = chat.conversar_web(usuario, mensaje, contexto, sugerencia, canal=canal, historial=historial,
                                  solo_lectura=desde_m5)
    proyecto = (resultado.get('datos') or {}).get('proyecto_id') or chat.proyecto_mencionado(usuario, chat.normalizar(mensaje))
    if proyecto or contexto.get('proyecto_actual'):
        resultado['contexto']['proyecto_actual'] = proyecto or contexto['proyecto_actual']
    turno = conversacion.turnos.create(mensaje=mensaje, resultado=resultado)
    if desde_m5:
        resultado['turno_id'] = turno.pk
    conversacion.save(update_fields=['actualizada'])
    return {**resultado, 'conversacion': ConversacionSerializer(conversacion).data}
