from django.db import transaction
from rest_framework import serializers

from notificaciones.models import Notificacion

from . import google
from .models import Reunion, UsuarioReunion


class ReunionSerializer(serializers.ModelSerializer):
    """Serializa y valida las reuniones."""
    participantes = serializers.ListField(child=serializers.IntegerField(), required=False, write_only=True)
    enlace = serializers.URLField(required=False, allow_null=True, allow_blank=True)

    class Meta:
        model = Reunion
        fields = ['id', 'titulo', 'fecha', 'hora', 'modalidad', 'notas', 'enlace', 'evento_google_id',
                  'fecha_registro', 'estado', 'terminada_en', 'proyecto', 'creado_por', 'participantes']
        read_only_fields = ['fecha_registro', 'estado', 'terminada_en', 'creado_por', 'evento_google_id']

    def to_representation(self, reunion):
        datos = super().to_representation(reunion)
        datos['participantes'] = [p.usuario_id for p in reunion.participantes.all()]
        return datos

    @transaction.atomic
    def create(self, datos):
        participantes = datos.pop('participantes', [])
        datos['enlace'] = datos.get('enlace') or None
        reunion = super().create(datos)
        reunion.refresh_from_db(fields=['estado'])
        UsuarioReunion.objects.bulk_create(
            [UsuarioReunion(reunion=reunion, usuario_id=u) for u in dict.fromkeys([reunion.creado_por_id, *participantes])])
        if reunion.estado == Reunion.Estado.APROBADA and reunion.modalidad == Reunion.Modalidad.VIRTUAL \
                and not reunion.enlace:
            agendar_google(reunion)
        return reunion

    @transaction.atomic
    def update(self, reunion, datos):
        participantes = datos.pop('participantes', None)
        if 'enlace' in datos and not datos['enlace']:
            datos['enlace'] = None
        antes = (reunion.fecha, reunion.hora, reunion.enlace)
        reunion = super().update(reunion, datos)
        cambio_hora = (reunion.fecha, reunion.hora) != antes[:2]
        cambio_enlace = reunion.enlace != antes[2]
        self._sincronizar_participantes(reunion, participantes)
        if cambio_hora or cambio_enlace:
            reunion.recordatorios.all().delete()  # los recordatorios se envían de nuevo con la nueva fecha
        if reunion.modalidad == Reunion.Modalidad.VIRTUAL and reunion.estado == Reunion.Estado.APROBADA:
            if cambio_hora and reunion.evento_google_id:
                google.mover_evento(reunion)
            elif not reunion.evento_google_id and not reunion.enlace:
                agendar_google(reunion)
        if cambio_hora:
            self._avisar(reunion, f'La reunión «{reunion.titulo}» se reprogramó para el '
                                  f'{reunion.fecha:%d/%m/%Y} a las {reunion.hora:%H:%M}.')
        elif cambio_enlace and reunion.enlace:
            self._avisar(reunion, f'Ya hay link de videollamada para «{reunion.titulo}».')
        return reunion

    def _sincronizar_participantes(self, reunion, participantes):
        """Agrega a los nuevos (el trigger de SQL los avisa) y quita a los que ya no están; el creador siempre."""
        if participantes is None:
            return
        actuales = {p.usuario_id for p in reunion.participantes.all()}
        pedidos = list(dict.fromkeys(participantes))
        nuevos = [u for u in pedidos if u not in actuales and u != reunion.creado_por_id]
        quitar = [u for u in actuales - set(pedidos) if u != reunion.creado_por_id]
        if nuevos:
            UsuarioReunion.objects.bulk_create(
                [UsuarioReunion(reunion=reunion, usuario_id=u) for u in nuevos])
        if quitar:
            UsuarioReunion.objects.filter(reunion=reunion, usuario_id__in=quitar).delete()

    def _avisar(self, reunion, mensaje):
        """Notificación in-app a los participantes (menos a quien hizo el cambio) con enlace a la reunión."""
        editor = self.context['request'].user if 'request' in self.context else None
        # Se consulta de nuevo: la vista trae los participantes precargados y, si la misma edición quitó a alguien,
        # el caché todavía los incluiría y les llegaría un aviso que ya no les corresponde.
        for participante in UsuarioReunion.objects.filter(reunion=reunion).select_related('usuario'):
            if editor and participante.usuario_id == editor.pk:
                continue
            Notificacion.objects.create(usuario=participante.usuario, tipo='reunion', mensaje=mensaje,
                                        canal='app', enlace=f'/calendario?reunion={reunion.id}',
                                        proyecto_id=reunion.proyecto_id)


def agendar_google(reunion):
    """Crea el evento en Google Calendar con un link de Meet y lo guarda en la reunión.

    Preferencia automática con fallback manual: si no hay credenciales o la API falla, la reunión
    queda sin enlace y se puede pegar uno a mano; nunca bloquea el guardado.
    """
    enlace, evento = google.crear_evento(reunion)
    if enlace and evento:
        reunion.enlace, reunion.evento_google_id = enlace, evento
        reunion.save(update_fields=['enlace', 'evento_google_id'])


class DecisionSerializer(serializers.Serializer):
    """Datos para aprobar o rechazar una reunión."""
    aprobar = serializers.BooleanField()
