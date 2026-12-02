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
from .models import AccionAgente, ConversacionAgente, PreguntaAgente

# Una pregunta a medias se olvida a los 5 minutos. Una acción por confirmar dura lo mismo que en la base
# (AccionAgente.VIGENCIA_MINUTOS) y, si ya venció, el «sí» responde que venció y ofrece prepararla de nuevo. Al
# retomar una conversación después de VENCE_AL_ABRIR se empieza limpio: una acción vieja no debe atrapar una consulta
# nueva. VENCE_AL_ABRIR manda sobre VENCE_ACCION al abrir: si el hueco es mayor, se limpia todo.
VENCE_PENDIENTE = timedelta(minutes=5)
VENCE_ACCION = timedelta(minutes=AccionAgente.VIGENCIA_MINUTOS)
VENCE_AL_ABRIR = timedelta(minutes=10)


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
    # Al retomar después de 10 minutos se empieza limpio: una pregunta o una acción de una conversación vieja no debe
    # atrapar la consulta nueva. Dentro de un hilo activo, la pregunta vence a los 5 minutos y la acción a los 15.
    viejos = {'pendiente', 'accion', 'pendiente_previo', 'opciones_clave', 'seguimiento', 'entidades',
              'duda_correccion'}
    if recientes and transcurrido > VENCE_AL_ABRIR:
        contexto = {k: v for k, v in contexto.items() if k not in viejos}
    elif transcurrido > VENCE_PENDIENTE:
        # La acción por confirmar se conserva mientras siga vigente; lo demás se descarta.
        con_accion = bool(contexto.get('accion')) and transcurrido <= VENCE_ACCION
        quitar = viejos - {'pendiente', 'accion'}
        if not con_accion:
            quitar |= {'pendiente', 'accion'}
        contexto = {k: v for k, v in contexto.items() if k not in quitar}
    sidebar = None
    if proyecto_activo is not None:
        sidebar = serializers.IntegerField(min_value=1).run_validation(proyecto_activo)
        contexto = {**contexto, 'proyecto_sidebar': sidebar}
        pendiente = contexto.get('pendiente') if isinstance(contexto.get('pendiente'), dict) else {}
        proyecto_pendiente = (pendiente.get('argumentos') or {}).get('proyecto') if isinstance(pendiente, dict) else None
        # El proyecto del menú manda para las consultas nuevas; una acción o pregunta que ya tiene proyecto conserva el suyo.
        if not isinstance(proyecto_pendiente, int):
            contexto['proyecto_actual'] = sidebar
    historial = []
    for turno in reversed(recientes):
        historial.extend([
            {'role': 'user', 'content': turno.mensaje},
            {'role': 'assistant', 'content': turno.resultado['respuesta'][:600]},
        ])
    canal = canal or (PreguntaAgente.Canal.CONSOLA if consola else PreguntaAgente.Canal.WEB)
    resultado = chat.conversar_web(usuario, mensaje, contexto, sugerencia, canal=canal, historial=historial, aclara=aclara)
    proyecto = (resultado.get('datos') or {}).get('proyecto_id')
    # Solo se recuerda el proyecto cuando la petición se entendió: un nombre suelto que terminó en «no lo puedo hacer»
    # no debe cambiar el proyecto de las preguntas siguientes.
    if not proyecto and resultado.get('tool'):
        proyecto = chat.proyecto_mencionado(usuario, chat.normalizar(mensaje))
    if proyecto:
        resultado['contexto']['proyecto_actual'] = proyecto
    elif sidebar and not resultado['contexto'].get('pendiente') and not resultado['contexto'].get('accion'):
        resultado['contexto']['proyecto_actual'] = sidebar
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
