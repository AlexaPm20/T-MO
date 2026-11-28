"""Procesa lo que llega del dispositivo: responde consultas, ejecuta las acciones permitidas al usuario y rechaza
las reservadas al líder (las peticiones antiguas de alto riesgo siguen resolviéndose por un líder)."""
from datetime import datetime, timedelta

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from basedatos import procedimientos
from comun.api import proyectos_liderados
from proyectos.models import ProyectoMiembro
from basedatos.excepciones import traducir_errores
from notificaciones.models import Notificacion
from reuniones.models import Reunion, UsuarioReunion

from . import interprete, tools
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


def riesgo_de(resultado, usuario):
    """Riesgo de la acción interpretada.

    - Consultas: sin riesgo, se responden al momento.
    - Agendar reunión: riesgo bajo. Si quien pide es líder del proyecto la reunión nace aprobada; si es miembro
      nace como propuesta y la aprueba un líder desde el calendario, igual que al proponerla en la web.
    - Asignar actividad: solo un líder del proyecto la ejecuta; el miembro recibe un rechazo claro antes de crear
      una petición (decisión del usuario: las actividades no se proponen).
    """
    return PeticionAgente.Riesgo.BAJO


def procesar(agente, texto):
    """Interpreta el comando del usuario del dispositivo. Las consultas se responden al momento, las acciones de
    riesgo bajo se ejecutan con los permisos de quien pide y las de riesgo alto quedan pendientes de un líder.
    Si no se entendió, no se guarda petición. Las actividades reservadas al líder se rechazan sin crear petición."""
    usuario = agente.usuario
    resultado = interprete.interpretar(texto, usuario)
    if not resultado.tipo:
        return {'respuesta': resultado.respuesta, 'peticion': None}
    if (resultado.tipo == interprete.ASIGNAR_ACTIVIDAD and resultado.actividad is not None
            and not usuario.es_lider_de(resultado.actividad.proyecto)):
        proyecto = resultado.actividad.proyecto
        return {'respuesta': f'Solo un líder de «{proyecto.nombre}» puede asignar o reasignar actividades; '
                              'tu rol ahí es de miembro.', 'peticion': None}
    comun = {'comando': texto.strip(), 'accion': resultado.accion, 'tipo': resultado.tipo, 'usuario': usuario,
             'agente': agente, 'actividad': resultado.actividad}
    if resultado.tipo == interprete.CONSULTAR:
        with traducir_errores():
            peticion = PeticionAgente.objects.create(**comun, estado=PeticionAgente.Estado.RESPONDIDA,
                                                     respuesta=resultado.respuesta)
        return {'respuesta': resultado.respuesta, 'peticion': peticion}

    if riesgo_de(resultado, usuario) == PeticionAgente.Riesgo.ALTO:
        with traducir_errores():
            peticion = PeticionAgente.objects.create(**comun, riesgo=PeticionAgente.Riesgo.ALTO,
                                                     estado=PeticionAgente.Estado.PENDIENTE)
        return {'respuesta': f'{resultado.respuesta} Es una acción de alto riesgo: queda pendiente de que un líder '
                              'la acepte.', 'peticion': peticion}

    with transaction.atomic():
        peticion = PeticionAgente(**comun, riesgo=PeticionAgente.Riesgo.BAJO, estado=PeticionAgente.Estado.EJECUTADA)
        if resultado.tipo == interprete.ASIGNAR_ACTIVIDAD:
            respuesta = _asignar(peticion, resultado, usuario)
        else:
            respuesta = _agendar(peticion, resultado, usuario)
        peticion.respuesta = respuesta
        with traducir_errores():
            peticion.save()
    return {'respuesta': respuesta, 'peticion': peticion}


@transaction.atomic
def resolver(peticion, lider, aprobar, respuesta=''):
    """Acepta o deniega la petición de alto riesgo; al aceptarla ejecuta la acción con los permisos del líder."""
    # Si la petición dice a qué proyecto afecta (reunión, actividad o parámetros), solo lo resuelve quien lo lidera.
    # Liderar otro proyecto de la misma persona no basta.
    proyecto = tools.proyecto_de_peticion(peticion)
    if proyecto is not None:
        if not lider.es_lider_de(proyecto):
            raise PermissionDenied(f'Solo un líder de «{proyecto.nombre}» puede resolver esta petición.')
    else:
        # Peticiones antiguas sin proyecto en sus datos: se conserva la validación por participación.
        lidera = ProyectoMiembro.objects.filter(proyecto__in=proyectos_liderados(lider),
                                                usuario_id=peticion.usuario_id)
        if not lidera.exists():
            raise PermissionDenied('Solo un líder de un proyecto de quien hizo la petición puede resolverla.')
    if aprobar and peticion.estado == PeticionAgente.Estado.PENDIENTE:
        respuesta = respuesta or _ejecutar(peticion, lider)
    procedimientos.resolver_peticion(peticion, lider, aprobar, respuesta or None)


def _ejecutar(peticion, lider):
    # Las propuestas del chat traen sus datos ya validados: se ejecutan con la tool que las preparó
    if peticion.parametros is not None:
        respuesta = tools.ejecutar_peticion(peticion, lider)
        peticion.save(update_fields=['actividad', 'reunion'])
        return respuesta
    # Se vuelve a interpretar con la fecha de la petición: «el viernes» es el viernes siguiente a cuando se pidió
    resultado = interprete.interpretar(peticion.comando, peticion.usuario, peticion.fecha_registro)
    if peticion.tipo == PeticionAgente.Tipo.ASIGNAR_ACTIVIDAD:
        respuesta = _asignar(peticion, resultado, lider)
    elif peticion.tipo == PeticionAgente.Tipo.AGENDAR_REUNION:
        respuesta = _agendar(peticion, resultado, lider)
    else:
        return None
    if peticion.reunion_id:
        peticion.save(update_fields=['reunion'])
    return respuesta


def _asignar(peticion, resultado, lider):
    """Reasigna la actividad con los permisos de un líder del proyecto (quien pide o quien aprueba)."""
    actividad = peticion.actividad or resultado.actividad
    if not actividad or not resultado.responsable:
        raise ValidationError({'detail': f'No se puede ejecutar: {resultado.respuesta} Rechaza la petición.'})
    procedimientos.reasignar_actividad(actividad, resultado.responsable, lider)
    return f'Se asignó «{actividad.titulo}» a {resultado.responsable.nombre_completo}.'


def _agendar(peticion, resultado, quien):
    """Crea la reunión a nombre de quien la ejecuta: si es líder del proyecto nace aprobada; si no, como propuesta."""
    if resultado.tipo != interprete.AGENDAR_REUNION:
        raise ValidationError({'detail': f'No se puede ejecutar: {resultado.respuesta} Rechaza la petición.'})
    aprobando = peticion.pk and peticion.usuario_id != quien.pk
    if aprobando and not quien.es_lider_de(resultado.proyecto):
        raise PermissionDenied(f'Solo un líder de «{resultado.proyecto.nombre}» puede aprobar esta reunión.')
    inicio = timezone.make_aware(datetime.combine(resultado.fecha, resultado.hora))
    if inicio < timezone.now():
        raise ValidationError({'detail': f'La fecha de la reunión ({resultado.fecha:%d/%m/%Y} {resultado.hora:%H:%M}) '
                                         'ya pasó. Rechaza la petición y pide que se haga de nuevo.'})
    with traducir_errores():
        # Un trigger decide el estado: aprobada si la crea un líder (avisa a los participantes), propuesta si no
        reunion = Reunion.objects.create(
            titulo=resultado.titulo, fecha=resultado.fecha, hora=resultado.hora, modalidad=resultado.modalidad,
            proyecto=resultado.proyecto, creado_por=quien,
            notas=f'Agendada por el agente a petición de {peticion.usuario.nombre_completo}.')
        personas = dict.fromkeys([quien.pk, peticion.usuario_id, *(u.pk for u in resultado.participantes)])
        UsuarioReunion.objects.bulk_create([UsuarioReunion(reunion=reunion, usuario_id=u) for u in personas])
        reunion.refresh_from_db(fields=['estado'])
    peticion.reunion = reunion
    cuando = f'el {interprete.fecha_corta(reunion.fecha)} a las {interprete.hora_texto(reunion.hora)}'
    if reunion.estado == Reunion.Estado.PROPUESTA:
        return f'Propuse «{reunion.titulo}» {cuando}; un líder la aprueba desde el calendario.'
    return f'Se agendó «{reunion.titulo}» {cuando}.'

