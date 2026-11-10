"""Procesa lo que llega del dispositivo y ejecuta las peticiones que el líder aprueba."""
from datetime import datetime, timedelta

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from basedatos import procedimientos
from basedatos.excepciones import traducir_errores
from notificaciones.models import Notificacion
from reuniones.models import Reunion, UsuarioReunion

from . import interprete
from .models import Agente, PeticionAgente

# Sin señal del dispositivo durante este tiempo, se considera desconectado (el ESP debe avisar cada minuto)
SIN_SENAL = timedelta(minutes=2)


def marcar_conectado(agente):
    agente.estado_conexion = Agente.EstadoConexion.CONECTADO
    agente.ultima_conexion = timezone.now()
    agente.save(update_fields=['estado_conexion', 'ultima_conexion'])


def actualizar_desconectados():
    """Marca como desconectados los dispositivos que dejaron de dar señal."""
    (Agente.objects.filter(estado_conexion=Agente.EstadoConexion.CONECTADO)
     .exclude(ultima_conexion__gte=timezone.now() - SIN_SENAL)
     .update(estado_conexion=Agente.EstadoConexion.DESCONECTADO))


def avisos_pendientes(usuario):
    """Avisos del canal «dispositivo» sin entregar; se marcan como leídos al entregarlos."""
    with transaction.atomic():
        avisos = list(Notificacion.objects.select_for_update()
                      .filter(usuario=usuario, canal=Notificacion.Canal.DISPOSITIVO, leida=False)
                      .order_by('fecha_registro'))
        Notificacion.objects.filter(pk__in=[a.pk for a in avisos]).update(leida=True)
    return [{'id': a.id, 'tipo': a.tipo, 'mensaje': a.mensaje, 'fecha': a.fecha_registro} for a in avisos]


def procesar(agente, texto):
    """Interpreta el comando del usuario del dispositivo. Las consultas se responden al momento; asignar y agendar
    quedan pendientes hasta que un líder las apruebe. Si no se entendió, no se guarda petición."""
    resultado = interprete.interpretar(texto, agente.usuario)
    if not resultado.tipo:
        return {'respuesta': resultado.respuesta, 'peticion': None}
    consulta = resultado.tipo == interprete.CONSULTAR
    with traducir_errores():
        peticion = PeticionAgente.objects.create(
            comando=texto.strip(), accion=resultado.accion, tipo=resultado.tipo, usuario=agente.usuario, agente=agente,
            actividad=resultado.actividad,
            estado=PeticionAgente.Estado.RESPONDIDA if consulta else PeticionAgente.Estado.PENDIENTE,
            respuesta=resultado.respuesta if consulta else None)
    respuesta = resultado.respuesta if consulta else f'{resultado.respuesta} Queda pendiente de que el líder la apruebe.'
    return {'respuesta': respuesta, 'peticion': peticion}


@transaction.atomic
def resolver(peticion, lider, aprobar, respuesta=''):
    """Aprueba o rechaza la petición; al aprobarla ejecuta la acción con los permisos del líder."""
    if aprobar and peticion.estado == PeticionAgente.Estado.PENDIENTE:
        respuesta = respuesta or _ejecutar(peticion, lider)
    procedimientos.resolver_peticion(peticion, lider, aprobar, respuesta or None)


def _ejecutar(peticion, lider):
    # Se vuelve a interpretar con la fecha de la petición: «el viernes» es el viernes siguiente a cuando se pidió
    resultado = interprete.interpretar(peticion.comando, peticion.usuario, peticion.fecha_registro)
    if peticion.tipo == PeticionAgente.Tipo.ASIGNAR_ACTIVIDAD:
        return _asignar(peticion, resultado, lider)
    if peticion.tipo == PeticionAgente.Tipo.AGENDAR_REUNION:
        return _agendar(peticion, resultado, lider)
    return None


def _asignar(peticion, resultado, lider):
    actividad = peticion.actividad or resultado.actividad
    if not actividad or not resultado.responsable:
        raise ValidationError({'detail': f'No se puede ejecutar: {resultado.respuesta} Rechaza la petición.'})
    procedimientos.reasignar_actividad(actividad, resultado.responsable, lider)
    return f'Se asignó «{actividad.titulo}» a {resultado.responsable.nombre_completo}.'


def _agendar(peticion, resultado, lider):
    if resultado.tipo != interprete.AGENDAR_REUNION:
        raise ValidationError({'detail': f'No se puede ejecutar: {resultado.respuesta} Rechaza la petición.'})
    if not lider.es_lider_de(resultado.proyecto):
        raise PermissionDenied(f'Solo un líder de «{resultado.proyecto.nombre}» puede aprobar esta reunión.')
    inicio = timezone.make_aware(datetime.combine(resultado.fecha, resultado.hora))
    if inicio < timezone.now():
        raise ValidationError({'detail': f'La fecha de la reunión ({resultado.fecha:%d/%m/%Y} {resultado.hora:%H:%M}) '
                                         'ya pasó. Rechaza la petición y pide que se haga de nuevo.'})
    with traducir_errores():
        # La crea el líder, así que nace aprobada y avisa a los participantes
        reunion = Reunion.objects.create(
            titulo=resultado.titulo, fecha=resultado.fecha, hora=resultado.hora, modalidad=resultado.modalidad,
            proyecto=resultado.proyecto, creado_por=lider,
            notas=f'Agendada por el agente a petición de {peticion.usuario.nombre_completo}.')
        personas = dict.fromkeys([lider.pk, peticion.usuario_id, *(u.pk for u in resultado.participantes)])
        UsuarioReunion.objects.bulk_create([UsuarioReunion(reunion=reunion, usuario_id=u) for u in personas])
    peticion.reunion = reunion
    peticion.save(update_fields=['reunion'])
    return (f'Se agendó «{reunion.titulo}» el {interprete.fecha_corta(reunion.fecha)} '
            f'a las {interprete.hora_texto(reunion.hora)}.')
