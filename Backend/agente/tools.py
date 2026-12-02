"""Tools de Tmo-T AI (function calling): una por intención del catálogo, independientes del canal (texto o voz).

Cada tool recibe argumentos simples (ids o nombres), resuelve los nombres en el servidor, valida con los serializers
y procedimientos que ya usa la web, y responde compacto:

    {ok, codigo?, mensaje, datos?, faltantes?: [{campo, pregunta}], opciones?: [{id, texto}], accion?: {id, resumen}}

Las que modifican datos solo preparan: dejan una AccionAgente y regresan su resumen; se ejecutan con confirmar_accion
después del «sí» del usuario. Las preguntas por dato faltante y los textos de error salen del banco de memoria.
"""
import html
import re
import uuid
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from difflib import SequenceMatcher
from typing import Callable

from django.db import transaction
from django.db.models import Count, Q
from django.http import Http404
from django.utils import timezone
from django.utils.html import strip_tags
from rest_framework import exceptions as drf

from actividades.models import Actividad, Entregable
from actividades.serializers import ActividadSerializer
from basedatos import procedimientos
from basedatos.excepciones import (NoEncontradoError, PermisoDenegadoError, ReglaNegocioError, traducir_errores)
from basedatos.models import (VistaActividadPorVencer, VistaCargaTrabajo, VistaDashboardProyecto,
                              VistaGastosPorCategoria, VistaPresupuestoProyecto)
from comun import correo
from documentos.models import Minuta, PlantillaDocumento, Reporte
from incidentes.models import Incidente
from incidentes.serializers import IncidenteSerializer
from notificaciones.models import Notificacion
from notificaciones.views import visibles as avisos_visibles
from proyectos.models import (ArchivoProyecto, Equipo, Funcion, Gasto, Invitacion, Proyecto, ProyectoMiembro)

from . import dia_libre, eventos_oficina
from reuniones.models import Reunion
from reuniones.serializers import ReunionSerializer
from usuarios.models import Usuario

from .canal import es_voz
from . import permisos

from . import banco, consultas
from .dia_libre import liderados as proyectos_liderados, visibles as proyectos_visibles
from .interprete import MESES_CORTOS, _fecha, _hora, lista, normalizar, proyectos_abiertos as _proyectos_abiertos, proyectos_aproximados
from .models import AccionAgente, PeticionAgente

def proyectos_abiertos(usuario):
    """Como los abiertos, pero sin los proyectos de día libre durante una consulta de lectura."""
    consulta = _proyectos_abiertos(usuario)
    return consulta.exclude(pk__in=dia_libre.EXCLUIR.get()) if dia_libre.EXCLUIR.get() else consulta


PRIORIDADES = ['baja', 'media', 'alta', 'urgente']
ESTADOS_ACTIVIDAD = ['pendiente', 'en_proceso', 'terminada']
ESTADOS_INCIDENTE = ['abierto', 'en_atencion', 'resuelto']
MODALIDADES = ['presencial', 'virtual']
# «terminada» no es un estado guardado de la reunión: es una reunión aprobada con terminada_en.
ESTADOS_REUNION = ['propuesta', 'aprobada', 'rechazada', 'terminada']
TIPOS_ENTREGABLE = ['archivo', 'enlace']
ROLES_PROYECTO = ['lider', 'miembro']
CANALES = ['aviso', 'correo', 'ambos']
TODOS = {'todos', 'todo el equipo', 'todo el proyecto', 'el equipo', 'equipo', 'todas', 'todos los integrantes'}
MAX_OPCIONES = 5
ESTADO_TEXTO = {'pendiente': 'pendiente', 'en_proceso': 'en proceso', 'terminada': 'terminada',
                'abierto': 'abierto', 'en_atencion': 'en atención', 'resuelto': 'resuelto'}
ESTADO_REUNION_TEXTO = {'propuesta': 'propuesta', 'aprobada': 'aprobada', 'rechazada': 'rechazada',
                        'terminada': 'terminada'}
# Código → estado HTTP de la respuesta (el cuerpo siempre trae ok y codigo)
HTTP = {'datos_faltantes': 400, 'ambiguo': 400, 'invalido': 400, 'fecha_pasada': 400, 'ya_asignada': 400,
        'funcion_distinta': 400, 'sin_entregables': 400, 'sin_permiso': 403, 'sin_proyecto': 403, 'no_encontrado': 404,
        'accion_vencida': 404, 'conflicto_horario': 409, 'correo_fallido': 502, 'agente_inactivo': 503,
        'ia_no_disponible': 503}


# ===================== Resultado y errores =====================

class FallaTool(Exception):
    """La tool no pudo completar la petición; el agente responde con mensaje y pregunta lo que indique."""

    def __init__(self, codigo, mensaje=None, faltantes=None, opciones=None, datos=None, **formato):
        super().__init__(codigo)
        self.codigo = codigo
        self.mensaje = mensaje or banco.error(codigo, **formato)
        self.faltantes, self.opciones, self.datos = faltantes, opciones, datos

    def respuesta(self):
        return _compacto({'ok': False, 'codigo': self.codigo, 'mensaje': self.mensaje, 'faltantes': self.faltantes,
                          'opciones': self.opciones, 'datos': self.datos})


def _compacto(datos):
    return {k: v for k, v in datos.items() if v not in (None, [], {})}


def ok(mensaje, datos=None, **extra):
    return _compacto({'ok': True, 'mensaje': mensaje, 'datos': datos, **extra})


def _texto(web, voz):
    """Mensaje para el chat web o para el Stick; el de voz nunca menciona la interfaz."""
    return voz if es_voz() else web


def faltan(tool, *campos, opciones=None, mensaje=None, **formato):
    """Error datos_faltantes con la pregunta del banco para cada campo (el agente hace la primera)."""
    faltantes = [{'campo': c, 'pregunta': banco.pregunta(tool, c, **formato)} for c in campos]
    raise FallaTool('datos_faltantes', mensaje or faltantes[0]['pregunta'], faltantes=faltantes, opciones=opciones)


def _primer_error(detalle):
    if isinstance(detalle, dict):
        return _primer_error(next(iter(detalle.values()), ''))
    if isinstance(detalle, list):
        return _primer_error(detalle[0]) if detalle else ''
    return str(detalle)


def traducir(error):
    """Convierte los errores de DRF y de la BD en FallaTool con código estable."""
    if isinstance(error, FallaTool):
        return error
    if isinstance(error, (drf.PermissionDenied, PermisoDenegadoError)):
        return FallaTool('sin_permiso', getattr(error, 'mensaje', None) or _primer_error(error.detail))
    if isinstance(error, (drf.NotFound, Http404, NoEncontradoError)):
        return FallaTool('no_encontrado', getattr(error, 'mensaje', None) or str(error))
    if isinstance(error, ReglaNegocioError):
        return FallaTool('sin_entregables' if 'entregable' in error.mensaje else 'invalido', error.mensaje)
    if isinstance(error, drf.ValidationError):
        return FallaTool('invalido', _primer_error(error.detail))
    raise error


# ===================== Registro de tools =====================

@dataclass
class Tool:
    nombre: str
    descripcion: str
    propiedades: dict
    funcion: Callable
    requeridos: list = field(default_factory=list)
    modifica: bool = False
    roles: str = 'lider, miembro'
    tipo_peticion: str | None = None
    ejecutar: Callable | None = None

    def esquema(self):
        """Definición para function calling (formato de Ollama / OpenAI)."""
        return {'type': 'function', 'function': {
            'name': self.nombre, 'description': self.descripcion,
            'parameters': {'type': 'object', 'properties': self.propiedades, 'required': self.requeridos}}}


TOOLS: dict[str, Tool] = {}


def tool(nombre, descripcion, propiedades=None, requeridos=(), modifica=False, roles='lider, miembro', tipo=None):
    def registrar(funcion):
        TOOLS[nombre] = Tool(nombre, descripcion, propiedades or {}, funcion, list(requeridos), modifica, roles, tipo)
        return funcion
    return registrar


def ejecutor(nombre):
    def registrar(funcion):
        TOOLS[nombre].ejecutar = funcion
        return funcion
    return registrar


def catalogo():
    return [t.esquema() for t in TOOLS.values()]


def llamar(nombre, usuario, argumentos):
    """Ejecuta la tool con los permisos del usuario. Regresa (cuerpo, estado HTTP)."""
    herramienta = TOOLS.get(nombre)
    if not herramienta:
        return FallaTool('fuera_de_alcance').respuesta(), 404
    token = None
    if not herramienta.modifica and 'proyecto' in herramienta.propiedades:
        # Las consultas generales no mezclan los proyectos que hoy están de día libre.
        token = dia_libre.EXCLUIR.set(dia_libre.ids(usuario))
    try:
        return _llamar(nombre, usuario, argumentos)
    finally:
        if token is not None:
            dia_libre.EXCLUIR.reset(token)


def _llamar(nombre, usuario, argumentos):
    herramienta = TOOLS.get(nombre)
    argumentos = {k: v for k, v in (argumentos or {}).items() if v not in (None, '', [])}
    # «_avisado»: el aviso de su rol ya se le dio en un mensaje anterior de esta misma acción
    avisado = argumentos.pop('_avisado', False)
    # Nombre de proyecto dictado con relleno o mal transcrito («de inventario», «app alimentario»): se cambia por el
    # nombre real antes de revisar el rol, que solo reconoce nombres exactos o contenidos
    try:
        if 'proyecto' in herramienta.propiedades and 'proyecto' in argumentos:
            argumentos['proyecto'] = _nombre_real_de_proyecto(usuario, argumentos['proyecto'])
    except FallaTool as falla:
        return falla.respuesta(), HTTP.get(falla.codigo, 400)
    if herramienta.modifica and isinstance(argumentos.get('proyecto'), int) and argumentos['proyecto'] in set(dia_libre.ids(usuario)):
        return FallaTool('dia_libre', banco.error('dia_libre')).respuesta(), 409
    # Primero el rol: si pertenece a un proyecto y qué rol tiene en él (permisos.py); responde antes de pedir datos
    try:
        aviso = permisos.revisar(usuario, nombre, argumentos)
    except permisos.SinPermiso as falla:
        return FallaTool(falla.codigo, falla.mensaje).respuesta(), HTTP.get(falla.codigo, 403)
    try:
        if vacios := [c for c in herramienta.requeridos if c not in argumentos]:
            faltan(nombre, *vacios)
        resultado = herramienta.funcion(usuario, argumentos)
        if isinstance(resultado, Preparacion):
            resultado = _guardar_preparacion(herramienta, usuario, resultado)
        estado = 200
    except Exception as error:  # noqa: BLE001 - se traducen a códigos estables; lo desconocido se vuelve a lanzar
        falla = traducir(error)
        resultado, estado = falla.respuesta(), HTTP.get(falla.codigo, 400)
    # El aviso del rol va una sola vez, al principio (la propuesta ya lo dice en su propio resumen)
    if getattr(aviso, 'solo_si_falla', False):
        if resultado.get('codigo') == 'sin_permiso':
            resultado = {**resultado, 'mensaje': str(aviso)}
    elif aviso and not avisado and not (resultado.get('accion') or {}).get('propuesta'):
        resultado = {**resultado, 'mensaje': f'{aviso} {resultado["mensaje"]}', 'aviso_rol': str(aviso)}
    return resultado, estado


# ===================== Preparar y confirmar =====================

@dataclass
class Preparacion:
    """Lo que devuelve una tool preparar_*: resumen para leerle al usuario y los datos validados."""
    resumen: str
    parametros: dict
    propuesta: bool = False  # se guarda como petición pendiente y la ejecuta el líder al aprobarla
    datos: dict | None = None
    aprueba_lider: bool | None = None  # queda pendiente de un líder (por defecto, igual que propuesta)


def _guardar_preparacion(herramienta, usuario, prep):
    proyecto_id = prep.parametros.get('proyecto') if isinstance(prep.parametros, dict) else None
    if isinstance(proyecto_id, int) and proyecto_id in set(dia_libre.ids(usuario)):
        raise FallaTool('dia_libre', banco.error('dia_libre'))
    AccionAgente.objects.filter(usuario=usuario, fecha_registro__lt=timezone.now() - _vigencia()).delete()
    accion = AccionAgente.objects.create(usuario=usuario, tool=herramienta.nombre, resumen=prep.resumen,
                                         parametros={**prep.parametros, '_propuesta': prep.propuesta})
    aprueba_lider = prep.propuesta if prep.aprueba_lider is None else prep.aprueba_lider
    datos = dict(prep.datos or {})
    if 'proyecto' in prep.parametros and 'proyecto_id' not in datos:
        datos['proyecto_id'] = prep.parametros['proyecto']  # la conversación recuerda el proyecto elegido
    eventos_oficina.emitir(usuario, 'preparando', tipo=herramienta.nombre, objeto=prep.resumen,
                           resumen=prep.resumen, proyecto=eventos_oficina.proyecto_de_parametros(usuario, prep.parametros))
    return ok(prep.resumen, datos, accion={'id': str(accion.pk), 'propuesta': aprueba_lider,
                                           'expira_minutos': AccionAgente.VIGENCIA_MINUTOS})


def _vigencia():
    return timedelta(minutes=AccionAgente.VIGENCIA_MINUTOS)


def _accion(usuario, accion_id):
    try:
        accion = AccionAgente.objects.get(pk=uuid.UUID(str(accion_id)), usuario=usuario)
    except (ValueError, AccionAgente.DoesNotExist):
        raise FallaTool('accion_vencida') from None
    if accion.fecha_registro < timezone.now() - _vigencia():
        accion.delete()
        raise FallaTool('accion_vencida')
    return accion


def confirmar(usuario, accion_id, canal=PeticionAgente.Canal.WEB, agente=None):
    """Ejecuta la acción preparada (con el «sí» del usuario) y la deja registrada como petición al agente.
    Si la acción requiere la aprobación de un líder, queda pendiente de que la resuelva."""
    accion = _accion(usuario, accion_id)
    herramienta = TOOLS[accion.tool]
    parametros = {k: v for k, v in accion.parametros.items() if k != '_propuesta'}
    proyecto_evento = eventos_oficina.proyecto_de_parametros(usuario, parametros)
    comun = {'comando': accion.resumen, 'accion': accion.tool, 'tipo': herramienta.tipo_peticion, 'usuario': usuario,
             'canal': canal, 'agente': agente, 'parametros': parametros}
    with transaction.atomic():
        if accion.parametros.get('_propuesta'):
            with traducir_errores():
                peticion = PeticionAgente.objects.create(**comun, riesgo=PeticionAgente.Riesgo.ALTO,
                                                         actividad_id=parametros.get('actividad'))
            accion.delete()
            eventos_oficina.emitir(usuario, 'preparando', tipo=accion.tool, proyecto=proyecto_evento,
                                   texto='Esperando aprobación del líder')
            return ok(_texto('Listo. Quedó como propuesta; el líder la revisa en «Por aprobar».',
                             'Listo. Quedó como propuesta; un líder la revisará.'),
                      {'peticion': peticion.pk, 'estado': peticion.estado})
        try:
            resultado = herramienta.ejecutar(usuario, parametros)
        except FallaTool as falla:
            eventos_oficina.emitir(usuario, 'error', tipo=accion.tool, resumen=falla.mensaje, proyecto=proyecto_evento)
            raise
        with traducir_errores():
            peticion = PeticionAgente.objects.create(
                **comun, estado=PeticionAgente.Estado.EJECUTADA, respuesta=resultado['mensaje'],
                actividad=resultado.pop('actividad', None), reunion=resultado.pop('reunion', None))
        accion.delete()
    codigo = resultado.pop('codigo', None)
    datos = {**resultado.get('datos', {}), 'peticion': peticion.pk}
    if codigo:
        eventos_oficina.emitir(usuario, 'error', tipo=accion.tool, resumen=resultado['mensaje'], proyecto=proyecto_evento)
        return _compacto({'ok': False, 'codigo': codigo, 'mensaje': resultado['mensaje'], 'datos': datos})
    eventos_oficina.emitir(usuario, 'ejecutado', tipo=accion.tool, resumen=resultado['mensaje'], proyecto=proyecto_evento)
    return ok(resultado['mensaje'], datos)


def proyecto_de_peticion(peticion):
    """Proyecto al que afecta una petición, para que solo lo resuelva quien lo lidera."""
    if peticion.reunion_id:
        return peticion.reunion.proyecto
    if peticion.actividad_id:
        return peticion.actividad.proyecto
    parametros = peticion.parametros or {}
    for clave in ('proyecto', 'proyecto_id'):
        try:
            proyecto = Proyecto.objects.filter(pk=int(parametros[clave])).first()
        except (KeyError, TypeError, ValueError):
            continue
        if proyecto:
            return proyecto
    for clave, modelo in (('actividad', Actividad), ('reunion', Reunion), ('incidente', Incidente)):
        try:
            objeto = modelo.objects.filter(pk=int(parametros[clave])).first()
        except (KeyError, TypeError, ValueError):
            continue
        if objeto is None:
            continue
        proyecto = getattr(objeto, 'proyecto', None)
        if proyecto is None and getattr(objeto, 'equipo', None) is not None:
            proyecto = objeto.equipo.proyecto
        if proyecto is None and getattr(objeto, 'actividad', None) is not None:
            proyecto = objeto.actividad.proyecto
        if proyecto is not None:
            return proyecto
    return None


def ejecutar_peticion(peticion, lider):
    """Ejecuta una propuesta aprobada con los permisos del líder que la aprueba (ver servicio.resolver)."""
    herramienta = TOOLS.get(peticion.accion)
    if not herramienta or not herramienta.ejecutar:
        raise drf.ValidationError({'detail': 'No se puede ejecutar esta petición; recházala.'})
    if (proyecto := proyecto_de_peticion(peticion)) is not None and not lider.es_lider_de(proyecto):
        raise drf.PermissionDenied(f'Solo un líder de «{proyecto.nombre}» puede aprobar esta petición.')
    try:
        resultado = herramienta.ejecutar(lider, peticion.parametros)
    except FallaTool as falla:
        raise drf.ValidationError({'detail': f'No se puede ejecutar: {falla.mensaje} Rechaza la petición.'})
    if resultado.get('actividad'):
        peticion.actividad = resultado['actividad']
    if resultado.get('reunion'):
        peticion.reunion = resultado['reunion']
    return resultado['mensaje']


# ===================== Texto, fechas y números =====================

def _hoy():
    return timezone.localdate()


def fecha_texto(valor, hoy=None):
    hoy = hoy or _hoy()
    if valor == hoy:
        return 'hoy'
    if valor == hoy + timedelta(days=1):
        return 'mañana'
    return f'el {valor.day} {MESES_CORTOS[valor.month - 1]}'


def hora_texto(valor):
    return valor.strftime('%H:%M')


def _cantidad(n, singular, plural, femenino=True):
    if n == 1:
        return f'{"una" if femenino else "un"} {singular}'
    return f'{n} {plural}'


def leer_fecha(valor, campo):
    """Fecha ISO (AAAA-MM-DD) o en español: «hoy», «mañana», «el viernes», «15/11», «15 de noviembre»."""
    if isinstance(valor, date):
        return valor
    texto = str(valor).strip()
    try:
        return date.fromisoformat(texto)
    except ValueError:
        pass
    normal = normalizar(texto)
    resultado = _fecha(normal if re.match(r'(el|este|para el) ', normal) else f'el {normal}', _hoy())
    if not resultado:
        raise FallaTool('invalido', f'No entendí la fecha «{texto}». Dime por ejemplo «el viernes» o «15/11».')
    return resultado


def leer_hora(valor):
    """Hora HH:MM o en español: «a las 4», «4:30 de la tarde», «mediodía»."""
    if isinstance(valor, time):
        return valor
    texto = str(valor).strip()
    if m := re.fullmatch(r'(\d{1,2}):(\d{2})', texto):
        if int(m.group(1)) < 24 and int(m.group(2)) < 60:
            return time(int(m.group(1)), int(m.group(2)))
    normal = re.sub(r'^(?:mejor|como|tipo|para)\s+', '', normalizar(texto))
    if normal.startswith(('las ', 'la ')):
        normal = f'a {normal}'
    resultado, _ = _hora(normal if normal.startswith(('a la', 'medio', 'al medio')) else f'a las {normal}')
    if not resultado:
        if m := re.search(r'\b(?:en|por|de|a) la (manana|tarde|noche)\b', normal):
            parte = {'manana': 'mañana'}.get(m[1], m[1])
            ejemplo = {'manana': 'a las 10', 'tarde': 'a las 4', 'noche': 'a las 7 de la noche'}[m[1]]
            raise FallaTool('invalido', f'¿A qué hora de la {parte}? Dime la hora exacta, por ejemplo «{ejemplo}».')
        raise FallaTool('invalido', f'No entendí la hora «{texto}». Dime por ejemplo «a las 4 de la tarde».')
    return resultado


def leer_opcion(valor, permitidos, tool, campo):
    normal = normalizar(str(valor)).replace(' ', '_')
    if normal not in permitidos:
        faltan(tool, campo, mensaje=f'«{valor}» no es válido. {banco.pregunta(tool, campo)}')
    return normal


def _entero(valor):
    if isinstance(valor, int) and not isinstance(valor, bool):
        return valor
    return int(valor) if isinstance(valor, str) and valor.strip().isdigit() else None


def _lista_ids(valor):
    if isinstance(valor, (list, tuple)):
        return list(valor)
    return [p.strip() for p in str(valor).replace(' y ', ',').split(',') if p.strip()]


def _parrafos(texto):
    """Texto dictado → HTML del editor de documentos (escapado, un párrafo por línea)."""
    lineas = [html.escape(linea.strip()) for linea in str(texto).splitlines() if linea.strip()]
    return ''.join(f'<p>{linea}</p>' for linea in lineas)


def _opcion(id_, texto):
    return {'id': id_, 'texto': texto}


def _ambiguo(objetos, texto_de, que='a cuál te refieres'):
    opciones = [_opcion(o.pk, texto_de(o)) for o in objetos[:MAX_OPCIONES]]
    raise FallaTool('ambiguo', banco.error('ambiguo', opciones=lista(o['texto'] for o in opciones).replace(' y ', ' o ')),
                    opciones=opciones, datos={'que': que})


# ===================== Resolución de nombres a registros =====================

def _parecido(a, b):
    return SequenceMatcher(None, a, b).ratio()


def _elegir_por_nombre(texto, objetos, nombre_de):
    """Coincidencia exacta con el nombre completo (el primero de nombre_de); si no, los que contienen todas las
    palabras (así «Luis» es ambiguo entre «Luis Morales» y «Luis Alberto Vega»); si no, los más parecidos (≥ 0.75)."""
    buscado = normalizar(texto)
    exactos = [o for o in objetos if buscado == normalizar(nombre_de(o)[0])]
    if exactos:
        return exactos
    palabras = buscado.split()
    parciales = [o for o in objetos if any(all(any(t.startswith(p) for t in normalizar(n).split()) for p in palabras)
                                           for n in nombre_de(o))]
    if parciales:
        return parciales
    puntajes = [(max(_parecido(buscado, normalizar(n)) for n in nombre_de(o)), o) for o in objetos]
    mejor = max((p for p, _ in puntajes), default=0)
    return [o for p, o in puntajes if p >= 0.75 and p >= mejor - 0.05]


def _nombre_real_de_proyecto(usuario, valor):
    """Nombre de proyecto que la revisión del rol (permisos.py, que solo reconoce nombres iguales o contenidos) no
    reconocería, pero que se parece a un solo proyecto abierto del usuario (proyectos_aproximados): regresa el nombre
    real. Si se parece a varios, pregunta cuál. En cualquier otro caso regresa el valor tal cual (y la revisión del
    rol responde que no lo encontró, como siempre)."""
    if not isinstance(valor, str) or _entero(valor) is not None:
        return valor
    candidatos = list(proyectos_abiertos(usuario))
    buscado = normalizar(valor)
    if not buscado or any(buscado in normalizar(p.nombre) for p in candidatos):
        return valor
    encontrados = proyectos_aproximados(valor, candidatos)
    if len(encontrados) > 1:
        _ambiguo(encontrados, lambda p: p.nombre, 'proyecto')
    return encontrados[0].nombre if encontrados else valor


def resolver_proyecto(usuario, valor, tool, obligatorio=True, solo_liderados=False):
    """Proyecto abierto del usuario por id o nombre; sin indicar, el único que tiene."""
    candidatos = proyectos_abiertos(usuario).filter(archivado=False)
    if solo_liderados:
        candidatos = candidatos.filter(pk__in=proyectos_liderados(usuario).values('pk'))
    if valor is None:
        candidatos = list(candidatos.order_by('nombre'))
        if len(candidatos) == 1:
            return candidatos[0]
        if not obligatorio:
            return None
        if not candidatos:
            raise FallaTool('no_encontrado', 'No participas en ningún proyecto abierto.')
        opciones = [_opcion(p.pk, p.nombre) for p in candidatos]
        faltan(tool, 'proyecto', opciones=opciones if es_voz() else opciones[:MAX_OPCIONES],
               mensaje=banco.error('proyecto_no_indicado'))
    if (pk := _entero(valor)) is not None:
        proyecto = proyectos_visibles(usuario).filter(pk=pk).first()
        if not proyecto:
            raise FallaTool('no_encontrado', que='ese proyecto entre los tuyos')
        return proyecto
    candidatos = list(candidatos)
    encontrados = _elegir_por_nombre(valor, candidatos, lambda p: [p.nombre])
    if not encontrados:  # «de inventario», «app alimentario»: nombre dictado con relleno o mal transcrito
        encontrados = proyectos_aproximados(str(valor), candidatos)
    if not encontrados:
        raise FallaTool('no_encontrado', que=f'el proyecto «{valor}» entre los tuyos')
    if len(encontrados) > 1:
        _ambiguo(encontrados, lambda p: p.nombre, 'proyecto')
    return encontrados[0]


def miembros_de(proyectos):
    return list({pm.usuario_id: pm.usuario for pm in ProyectoMiembro.objects.filter(proyecto__in=proyectos)
                 .select_related('usuario').order_by('usuario__nombre_pila')}.values())


def resolver_persona(valor, proyectos, campo='persona'):
    """Integrante de los proyectos por id o por nombre (sin adivinar entre nombres parecidos)."""
    personas = miembros_de(proyectos)
    if (pk := _entero(valor)) is not None:
        persona = next((p for p in personas if p.pk == pk), None)
        if not persona:
            raise FallaTool('no_encontrado', que='a esa persona en el proyecto')
        return persona
    encontrados = _elegir_por_nombre(valor, personas, lambda u: [u.nombre_completo, u.nombre_pila])
    if not encontrados:
        raise FallaTool('no_encontrado', que=f'a «{valor}» en el proyecto')
    if len(encontrados) > 1:
        _ambiguo(encontrados, lambda u: u.nombre_completo, campo)
    return encontrados[0]


def resolver_actividad(valor, proyectos, incluir_terminadas=True):
    qs = Actividad.objects.filter(proyecto__in=proyectos).select_related('responsable', 'proyecto', 'funcion')
    if not incluir_terminadas:
        qs = qs.exclude(estado=Actividad.Estado.TERMINADA)
    if (pk := _entero(valor)) is not None:
        actividad = qs.filter(pk=pk).first()
        if not actividad:
            raise FallaTool('no_encontrado', que='esa actividad en tus proyectos')
        return actividad
    actividades = list(qs)
    encontradas = _elegir_por_nombre(valor, actividades, lambda a: [a.titulo])
    if not encontradas:
        buscado = normalizar(valor)
        encontradas = [a for a in actividades if buscado in normalizar(a.titulo)]
    if not encontradas:
        raise FallaTool('no_encontrado', que=f'una actividad llamada «{valor}»')
    if len(encontradas) > 1:
        _ambiguo(encontradas, lambda a: a.titulo, 'actividad')
    return encontradas[0]


def resolver_equipo(usuario, valor, proyecto, tool):
    equipos = list(Equipo.objects.filter(proyecto=proyecto).order_by('nombre'))
    if not equipos:
        raise FallaTool('invalido', _texto(
            f'«{proyecto.nombre}» todavía no tiene equipos; crea uno desde la web.',
            f'«{proyecto.nombre}» todavía no tiene equipos. Pide a un líder que cree uno.'))
    if valor is not None:
        if (pk := _entero(valor)) is not None:
            equipo = next((e for e in equipos if e.pk == pk), None)
        else:
            encontrados = _elegir_por_nombre(valor, equipos, lambda e: [e.nombre])
            if len(encontrados) > 1:
                _ambiguo(encontrados, lambda e: e.nombre, 'equipo')
            equipo = encontrados[0] if encontrados else None
        if not equipo:
            raise FallaTool('no_encontrado', que=f'el equipo «{valor}» en {proyecto.nombre}')
        return equipo
    if len(equipos) == 1:
        return equipos[0]
    propios = [e for e in equipos if e.integrantes.filter(usuario=usuario).exists()]
    if len(propios) == 1:
        return propios[0]
    faltan(tool, 'equipo', opciones=[_opcion(e.pk, e.nombre) for e in (propios or equipos)[:MAX_OPCIONES]])


def plantillas_de(tipo, proyecto):
    return (PlantillaDocumento.objects.filter(tipo=tipo).filter(Q(equipo__isnull=True) | Q(equipo__proyecto=proyecto))
            .order_by('id'))


def resolver_plantilla(argumentos, tipo, proyecto, equipo, tool):
    disponibles = list(plantillas_de(tipo, proyecto))
    opciones = [_opcion(p.pk, p.nombre) for p in disponibles]
    valor = argumentos.get('plantilla')
    if valor is None and argumentos.get('usar_predeterminada'):
        # Primero la del equipo; si no tiene, la general
        predeterminada = (next((p for p in disponibles if p.predeterminada and p.equipo_id == equipo.pk), None)
                          or next((p for p in disponibles if p.predeterminada and p.equipo_id is None), None))
        if predeterminada:
            return predeterminada
        faltan(tool, 'plantilla', opciones=opciones,
               mensaje=f'No hay una plantilla por defecto de {tipo}. Las disponibles son: '
                       f'{lista(o["texto"] for o in opciones)}. ¿Cuál usamos?')
    if valor is None:
        faltan(tool, 'plantilla', opciones=opciones)
    if (pk := _entero(valor)) is not None:
        plantilla = next((p for p in disponibles if p.pk == pk), None)
    else:
        encontradas = _elegir_por_nombre(valor, disponibles, lambda p: [p.nombre])
        if len(encontradas) > 1:
            _ambiguo(encontradas, lambda p: p.nombre, 'plantilla')
        plantilla = encontradas[0] if encontradas else None
    if not plantilla:
        raise FallaTool('no_encontrado', f'No encontré la plantilla «{valor}». Las disponibles son: '
                                         f'{lista(o["texto"] for o in opciones)}.', opciones=opciones)
    if plantilla.archivo:
        raise FallaTool('invalido', _texto(
            f'«{plantilla.nombre}» es una plantilla de Word; ese documento se llena desde la web.',
            f'«{plantilla.nombre}» es una plantilla de Word; no puedo llenarla por voz.'))
    return plantilla


def llenar_campos(plantilla, campos, tool):
    """Asigna lo dictado a los campos de la plantilla (por clave o por etiqueta) y pregunta por los que falten."""
    campos = campos if isinstance(campos, dict) else {}
    por_nombre = {}
    for campo in plantilla.campos:
        por_nombre[normalizar(campo['clave'])] = campo
        por_nombre[normalizar(campo['etiqueta'])] = campo
    contenido, desconocidos = {}, []
    for nombre, texto in campos.items():
        campo = por_nombre.get(normalizar(str(nombre)))
        if campo is None:
            desconocidos.append(str(nombre))
        else:
            contenido[campo['clave']] = str(texto)
    if desconocidos:
        raise FallaTool('invalido', f'«{plantilla.nombre}» no tiene {lista(f"«{d}»" for d in desconocidos)}. Sus campos son: '
                                    f'{lista(c["etiqueta"] for c in plantilla.campos)}.')
    pendientes = [c for c in plantilla.campos if c['clave'] not in contenido]
    if pendientes:
        faltantes = [{'campo': f'campos.{c["etiqueta"]}', 'pregunta': banco.pregunta(tool, 'campos', campo=c['etiqueta'])}
                     for c in pendientes]
        raise FallaTool('datos_faltantes', faltantes[0]['pregunta'], faltantes=faltantes)
    return contenido


def _validar(serializer_clase, datos, **contexto):
    serializer = serializer_clase(data=datos, context=contexto)
    if not serializer.is_valid():
        raise FallaTool('invalido', _primer_error(serializer.errors))
    return serializer


# ===================== Consultas =====================

def _texto_actividad(a, hoy):
    return f'«{a.titulo}» de «{a.proyecto.nombre}» ({fecha_texto(a.fecha_limite, hoy)})'


def _ver_todas(enlaces, hay_mas, pantalla, ruta):
    """Con una lista que no cupo, además de «¿sigo con las demás?» va el enlace a la pantalla que la muestra completa
    (decisión de la persona usuaria: paginar en el chat y ofrecer la pantalla)."""
    return [*enlaces, {'texto': f'Ver todas en {pantalla}', 'ruta': ruta}] if hay_mas else enlaces


def _enlaces(actividades):
    """Botones para abrir cada actividad en la web (la web cambia al proyecto de la actividad si hace falta)."""
    vistos, enlaces = set(), []
    for a in actividades:
        if a.pk not in vistos:
            vistos.add(a.pk)
            enlaces.append({'texto': a.titulo, 'proyecto': a.proyecto.nombre, 'ruta': f'/actividades?actividad={a.pk}'})
    return enlaces[:4]


@tool('resumen_inicio', 'Resumen al abrir el chat: actividades pendientes, las que vencen pronto, reuniones de hoy y '
      'avisos sin leer. Llámala al iniciar la conversación.',
      {'proyecto': {'type': ['integer', 'string'], 'description': 'Id o nombre; sin indicar, todos los proyectos abiertos'}})
def resumen_inicio(usuario, a):
    hoy = _hoy()
    ahora = timezone.localtime()
    proyecto = resolver_proyecto(usuario, a.get('proyecto'), 'resumen_inicio', obligatorio=False) if a.get('proyecto') else None
    proyectos = [proyecto] if proyecto else proyectos_abiertos(usuario)
    pendientes = list(Actividad.objects.filter(responsable=usuario, proyecto__in=proyectos)
                      .exclude(estado=Actividad.Estado.TERMINADA).select_related('proyecto').order_by('fecha_limite'))
    vencen = [x for x in pendientes if hoy <= x.fecha_limite <= hoy + timedelta(days=x.proyecto.dias_alerta)]
    retrasadas = [x for x in pendientes if x.fecha_limite < hoy]
    avisos = avisos_visibles(usuario).filter(leida=False).count()
    reuniones = list(Reunion.objects.filter(participantes__usuario=usuario, estado=Reunion.Estado.APROBADA, fecha=hoy,
                                            proyecto__in=proyectos).order_by('hora'))
    por_aprobar = 0
    if usuario.es_lider:
        personas = ProyectoMiembro.objects.filter(proyecto__in=proyectos_liderados(usuario)).values('usuario')
        por_aprobar = (PeticionAgente.objects.filter(estado=PeticionAgente.Estado.PENDIENTE, usuario__in=personas).count()
                       + Reunion.objects.filter(estado=Reunion.Estado.PROPUESTA,
                                                proyecto__in=proyectos_liderados(usuario)).count())

    saludo = 'Buen día' if ahora.hour < 12 else 'Buenas tardes' if ahora.hour < 19 else 'Buenas noches'
    if not pendientes and not avisos and not reuniones and not por_aprobar:
        mensaje = f'{saludo}. No tienes actividades pendientes ni avisos nuevos.'
    else:
        partes = [f'{saludo}.']
        partes.append(f'Tienes {_cantidad(len(pendientes), "actividad pendiente", "actividades pendientes")}.'
                      if pendientes else 'No tienes actividades pendientes.')
        if retrasadas:
            partes.append(f'Retrasadas: {lista(_texto_actividad(x, hoy) for x in retrasadas[:3])}.')
        if vencen:
            cuantas = 'Una vence' if len(vencen) == 1 else f'{len(vencen)} vencen'
            partes.append(f'{cuantas} pronto: {lista(_texto_actividad(x, hoy) for x in vencen[:3])}.')
        if reuniones:
            partes.append(f'Hoy tienes {lista(f"«{r.titulo}» a las {hora_texto(r.hora)}" for r in reuniones[:3])}.')
        if por_aprobar:
            partes.append(f'Hay {_cantidad(por_aprobar, "propuesta", "propuestas")} por aprobar.')
        if avisos:
            partes.append(f'También tienes {_cantidad(avisos, "aviso nuevo", "avisos nuevos", False)}. ¿Quieres que te los lea?')
        mensaje = ' '.join(partes)
    # «sí» a «¿Quieres que te los lea?» lee los avisos sin pasar por la IA (chat.py, seguimiento)
    siguiente = {'tool': 'leer_avisos', 'argumentos': {}} if avisos else None
    return ok(mensaje, siguiente=siguiente, datos={'pendientes': len(pendientes), 'retrasadas': len(retrasadas), 'vencen_pronto': len(vencen),
                        'reuniones_hoy': len(reuniones), 'avisos_sin_leer': avisos, 'por_aprobar': por_aprobar,
                        'enlaces': _enlaces(retrasadas[:3] + vencen[:3])})


def _siguiente(tool, a, omitir):
    """La misma consulta desde el resultado omitir: lo que hace el «sí» a «¿Quieres que siga con las demás?»."""
    return {'tool': tool, 'argumentos': {**{k: v for k, v in a.items() if k != 'omitir'}, 'omitir': omitir}}


@tool('consultar_actividades', 'Actividades propias, de un integrante o de los proyectos que lidera (sin terminar por defecto). '
      'Con «actividad» responde en qué va esa actividad.',
      {'proyecto': {'type': ['integer', 'string']},
       'miembro': {'type': ['integer', 'string'], 'description': 'Id o nombre del integrante; sin indicar, el usuario'},
       'actividad': {'type': ['integer', 'string'], 'description': 'Id o título aproximado de una actividad'},
       'estado': {'type': 'string', 'enum': ESTADOS_ACTIVIDAD},
       'alcance': {'type': 'string', 'enum': ['mias', 'liderados']},
       'limite': {'type': 'integer', 'description': 'Máximo 10 (5 por defecto)'}, 'omitir': {'type': 'integer', 'description': 'Cuántos saltar, para «¿sigo con las demás?»'}})
def consultar_actividades(usuario, a):
    hoy = _hoy()
    proyecto = resolver_proyecto(usuario, a['proyecto'], 'consultar_actividades') if 'proyecto' in a else None
    proyectos = [proyecto] if proyecto else proyectos_abiertos(usuario)
    if 'actividad' in a:
        x = resolver_actividad(a['actividad'], proyectos)
        entregables = x.entregables.count()
        mensaje = (f'«{x.titulo}» está {ESTADO_TEXTO[x.estado]}, a cargo de {x.responsable.nombre_completo}, '
                   f'vence {fecha_texto(x.fecha_limite, hoy)}, prioridad {x.prioridad}'
                   + (f', con {_cantidad(entregables, "entregable", "entregables", False)}.' if entregables else '.'))
        return ok(mensaje, {'id': x.pk, 'titulo': x.titulo, 'estado': x.estado, 'responsable': x.responsable.nombre_completo,
                            'fecha_limite': x.fecha_limite, 'prioridad': x.prioridad, 'proyecto': x.proyecto.nombre,
                            'entregables': entregables, 'enlaces': _enlaces([x])})
    equipo = a.get('alcance') == 'liderados' and 'miembro' not in a
    persona = resolver_persona(a['miembro'], proyectos, 'miembro') if 'miembro' in a else usuario
    qs = Actividad.objects.filter(proyecto__in=proyectos).select_related('proyecto', 'responsable').order_by('fecha_limite')
    if equipo:
        qs = qs.filter(proyecto__in=proyectos_liderados(usuario))
    else:
        qs = qs.filter(responsable=persona)
    if 'estado' in a:
        qs = qs.filter(estado=leer_opcion(a['estado'], ESTADOS_ACTIVIDAD, 'consultar_actividades', 'estado'))
    else:
        qs = qs.exclude(estado=Actividad.Estado.TERMINADA)
    limite = min(_entero(a.get('limite')) or 5, 10)
    omitir = max(_entero(a.get('omitir')) or 0, 0)
    total, primeras = qs.count(), list(qs[omitir:omitir + limite])
    hay_mas = total > omitir + limite
    quien = 'Tu equipo tiene' if equipo else ('Tienes' if persona == usuario else f'{persona.nombre_completo} tiene')
    if omitir and primeras:
        mensaje = (f'Siguen {omitir + 1} a {omitir + len(primeras)} de {total}: '
                   + '; '.join(f'«{x.titulo}» ({ESTADO_TEXTO[x.estado]}, vence {fecha_texto(x.fecha_limite, hoy)})'
                               + (f', a cargo de {x.responsable.nombre_completo}' if equipo else '') for x in primeras)
                   + ('… ¿Quieres que siga con las demás?' if hay_mas else '. Esas son todas.'))
    elif omitir:
        mensaje = 'Ya no hay más actividades pendientes.'
    elif not total:
        if equipo:
            mensaje = 'Por el momento no hay actividades pendientes en el equipo.'
        elif persona != usuario:
            mensaje = f'Por el momento {persona.nombre_completo} no tiene actividades pendientes.'
        elif a.get('estado') == 'en_proceso':
            mensaje = 'Por el momento no tienes actividades en proceso.'
        elif a.get('estado') == 'terminada':
            mensaje = 'Todavía no tienes actividades terminadas.'
        else:
            mensaje = 'Por el momento no tienes actividades pendientes.'
    else:
        estado = ESTADO_TEXTO.get(a.get('estado'), 'sin terminar')
        mensaje = (f'{quien} {total} {estado}: '
                   + '; '.join(
                       f'«{x.titulo}» ({ESTADO_TEXTO[x.estado]}, vence {fecha_texto(x.fecha_limite, hoy)})'
                       + (f', a cargo de {x.responsable.nombre_completo}' if equipo else '') for x in primeras)
                   + ('… ¿Quieres que siga con las demás?' if hay_mas else '.'))
    siguiente = _siguiente('consultar_actividades', a, omitir + limite) if hay_mas else None
    return ok(mensaje, siguiente=siguiente, datos={'total': total, 'actividades': [
        {'id': x.pk, 'titulo': x.titulo, 'estado': x.estado, 'fecha_limite': x.fecha_limite,
         'prioridad': x.prioridad, 'responsable': x.responsable.nombre_completo}
        for x in primeras], 'enlaces': _ver_todas(_enlaces(primeras), hay_mas, 'Actividades', '/actividades')})


@tool('consultar_vencimientos', 'Actividades sin terminar que vencen pronto (días de aviso del proyecto, 5 por defecto) '
      'y las retrasadas. Para «esta semana» usa semana=true; para «¿hay algo retrasado?» usa alcance=proyecto.',
      {'proyecto': {'type': ['integer', 'string']}, 'dias': {'type': 'integer'},
       'alcance': {'type': 'string', 'enum': ['mias', 'proyecto', 'liderados']},
       'semana': {'type': 'boolean', 'description': 'Solo vencimientos desde hoy hasta el domingo de esta semana'},
       'miembro': {'type': ['integer', 'string']}, 'omitir': {'type': 'integer', 'description': 'Cuántos saltar, para «¿sigo con las demás?»'}})
def consultar_vencimientos(usuario, a):
    hoy = _hoy()
    proyecto = resolver_proyecto(usuario, a['proyecto'], 'consultar_vencimientos') if 'proyecto' in a else None
    proyectos = [proyecto] if proyecto else proyectos_abiertos(usuario)
    qs = (Actividad.objects.filter(proyecto__in=proyectos).exclude(estado=Actividad.Estado.TERMINADA)
          .select_related('responsable', 'proyecto').order_by('fecha_limite'))
    persona = resolver_persona(a['miembro'], proyectos, 'miembro') if 'miembro' in a else None
    alcance = a.get('alcance')
    semana = a.get('semana')
    if persona:
        qs = qs.filter(responsable=persona)
    elif alcance == 'liderados':
        qs = qs.filter(proyecto__in=proyectos_liderados(usuario))
    elif alcance != 'proyecto':
        qs = qs.filter(responsable=usuario)
    dias = 6 - hoy.weekday() if semana else _entero(a.get('dias'))
    if semana:
        qs = qs.filter(fecha_limite__range=(hoy, hoy + timedelta(days=dias)))
    actividades = list(qs)
    retrasadas = [] if semana else [x for x in actividades if x.fecha_limite < hoy]
    proximas = [x for x in actividades
                if hoy <= x.fecha_limite <= hoy + timedelta(days=dias if dias is not None else x.proyecto.dias_alerta)]
    de_quien = persona is not None or alcance in ('proyecto', 'liderados')

    def texto(x):
        return _texto_actividad(x, hoy) + (f' de {x.responsable.nombre_completo}' if de_quien else '')
    omitir = max(_entero(a.get('omitir')) or 0, 0)
    partes = []
    if omitir:
        partes.append('Siguen.')
    if pagina := retrasadas[omitir:omitir + 5]:
        partes.append(f'Retrasadas: {lista(texto(x) for x in pagina)}.')
    if pagina := proximas[omitir:omitir + 5]:
        partes.append(f'Por vencer: {lista(texto(x) for x in pagina)}.')
    hay_mas = len(retrasadas) > omitir + 5 or len(proximas) > omitir + 5
    if hay_mas:
        partes.append('¿Quieres que siga con las demás?')
    if omitir and len(partes) == 1:
        partes = ['Ya no hay más actividades por vencer ni retrasadas.']
    mensaje = ' '.join(partes) or ('No hay actividades que venzan en lo que queda de esta semana.' if semana
                                   else 'No hay actividades retrasadas ni por vencer.')

    def fila(x):
        return {'id': x.pk, 'titulo': x.titulo, 'fecha_limite': x.fecha_limite, 'responsable': x.responsable.nombre_completo}
    siguiente = _siguiente('consultar_vencimientos', a, omitir + 5) if hay_mas else None
    return ok(mensaje, siguiente=siguiente, datos={
        'retrasadas': [fila(x) for x in retrasadas[omitir:omitir + 10]],
        'por_vencer': [fila(x) for x in proximas[omitir:omitir + 10]],
        'enlaces': _ver_todas(_enlaces(retrasadas[omitir:omitir + 5] + proximas[omitir:omitir + 5]), hay_mas,
                              'Actividades', '/actividades')})


@tool('consultar_reuniones', 'Reuniones aprobadas del usuario en un rango de fechas (de hoy a 7 días si no se indica).',
      {'desde': {'type': 'string', 'description': 'AAAA-MM-DD o «hoy», «el jueves»…'},
       'hasta': {'type': 'string'}, 'proyecto': {'type': ['integer', 'string']}, 'omitir': {'type': 'integer', 'description': 'Cuántos saltar, para «¿sigo con las demás?»'}})
def consultar_reuniones(usuario, a):
    hoy = _hoy()
    desde = leer_fecha(a['desde'], 'desde') if 'desde' in a else hoy
    hasta = leer_fecha(a['hasta'], 'hasta') if 'hasta' in a else (desde if 'desde' in a else hoy + timedelta(days=7))
    qs = (Reunion.objects.filter(participantes__usuario=usuario, estado=Reunion.Estado.APROBADA,
                                 fecha__range=(desde, hasta)).order_by('fecha', 'hora'))
    if 'proyecto' in a:
        qs = qs.filter(proyecto=resolver_proyecto(usuario, a['proyecto'], 'consultar_reuniones'))
    omitir = max(_entero(a.get('omitir')) or 0, 0)
    reuniones = list(qs[omitir:omitir + 6])
    periodo = fecha_texto(desde, hoy) if desde == hasta else f'del {desde:%d/%m} al {hasta:%d/%m}'
    hay_mas = len(reuniones) > 5
    if not reuniones:
        mensaje = 'Ya no hay más reuniones.' if omitir else f'No tienes reuniones {periodo}.'
    else:
        mensaje = (('Siguen: ' if omitir else f'Reuniones {periodo}: ')
                   + '; '.join(f'«{r.titulo}» {fecha_texto(r.fecha, hoy)} a las {hora_texto(r.hora)}, {r.modalidad}'
                               for r in reuniones[:5]) + ('… ¿Quieres que siga?' if hay_mas else '.'))
    siguiente = _siguiente('consultar_reuniones', a, omitir + 5) if hay_mas else None
    return ok(mensaje, siguiente=siguiente, datos={'reuniones': [{'id': r.pk, 'titulo': r.titulo, 'fecha': r.fecha, 'hora': hora_texto(r.hora),
                                       'modalidad': r.modalidad} for r in reuniones[:5]],
                                       'enlaces': _ver_todas([], hay_mas, 'Calendario', '/calendario')})


@tool('leer_avisos', 'Avisos sin leer del usuario. Después pregunta si los marca como leídos (marcar_avisos_leidos).',
      {'limite': {'type': 'integer', 'description': 'Máximo 10 (5 por defecto)'}, 'omitir': {'type': 'integer', 'description': 'Cuántos saltar, para «¿sigo con las demás?»'}})
def leer_avisos(usuario, a):
    qs = avisos_visibles(usuario).filter(leida=False).order_by('-fecha_registro', '-id')
    limite = min(_entero(a.get('limite')) or 5, 10)
    omitir = max(_entero(a.get('omitir')) or 0, 0)
    total, avisos = qs.count(), list(qs[omitir:omitir + limite])
    if not total:
        return ok('No tienes avisos nuevos.', {'total': 0})
    hay_mas = total > omitir + limite
    inicio = f'Siguen {omitir + 1} a {omitir + len(avisos)} de {total}: ' if omitir else \
        f'Tienes {_cantidad(total, "aviso nuevo", "avisos nuevos", False)}: '
    mensaje = (inicio + ' '.join(f'{i}) {n.mensaje}' for i, n in enumerate(avisos, omitir + 1))
               + (' ¿Sigo con los demás?' if hay_mas else ' ¿Los marco como leídos?'))
    # «sí» sigue leyendo o marca como leídos los que escuchó (todos, si leyó varias páginas)
    ids = [n.pk for n in qs[:omitir + limite]]
    siguiente = (_siguiente('leer_avisos', a, omitir + limite) if hay_mas
                 else {'tool': 'marcar_avisos_leidos', 'argumentos': {'ids': ids}})
    return ok(mensaje, siguiente=siguiente, datos={'total': total, 'avisos': [{'id': n.pk, 'mensaje': n.mensaje}
                                                                             for n in avisos],
                                                   'enlaces': _ver_todas([], hay_mas, 'Notificaciones', '/notificaciones')})


@tool('marcar_avisos_leidos', 'Marca como leídos los avisos indicados (o todos). Úsala solo después de que el usuario '
      'diga que sí a «¿Los marco como leídos?».', {'ids': {'type': 'array', 'items': {'type': 'integer'}}}, modifica=True)
def marcar_avisos_leidos(usuario, a):
    if 'ids' in a:
        ids = [i for i in (_entero(x) for x in _lista_ids(a['ids'])) if i is not None]
        marcados = avisos_visibles(usuario).filter(pk__in=ids, leida=False).update(leida=True)
    else:
        marcados = avisos_visibles(usuario).filter(leida=False).count()
        procedimientos.marcar_notificaciones_leidas(usuario)
    return ok('Listo, los marqué como leídos.' if marcados else 'No había avisos por marcar.', {'marcados': marcados})


@tool('listar_plantillas', 'Consulta de solo lectura: plantillas de reporte o de minuta disponibles en el proyecto '
      '(las generales y las de sus equipos), indicando cuál es la de por defecto.',
      {'tipo': {'type': 'string', 'enum': ['reporte', 'minuta']}, 'proyecto': {'type': ['integer', 'string']}},
      requeridos=['tipo'])
def listar_plantillas(usuario, a):
    tipo = leer_opcion(a['tipo'], ['reporte', 'minuta'], 'listar_plantillas', 'tipo')
    proyecto = resolver_proyecto(usuario, a.get('proyecto'), 'listar_plantillas')
    plantillas = list(plantillas_de(tipo, proyecto))
    if not plantillas:
        return ok(f'No hay plantillas de {tipo} en «{proyecto.nombre}».', {'plantillas': []})

    def nombre(p):
        word = _texto(' (Word, se llena en la web)', ' (Word; no se puede llenar por voz)') if p.archivo else ''
        return p.nombre + (' (por defecto)' if p.predeterminada else '') + word
    return ok(f'Las plantillas disponibles son: {lista(nombre(p) for p in plantillas)}.',
              {'plantillas': [{'id': p.pk, 'nombre': p.nombre, 'predeterminada': p.predeterminada, 'word': bool(p.archivo),
                               'campos': [c['etiqueta'] for c in p.campos]} for p in plantillas]})


@tool('buscar_miembro', 'Busca a una persona por nombre en los proyectos del usuario y regresa su id.',
      {'nombre': {'type': 'string'}, 'proyecto': {'type': ['integer', 'string']}}, requeridos=['nombre'])
def buscar_miembro(usuario, a):
    proyecto = resolver_proyecto(usuario, a['proyecto'], 'buscar_miembro') if 'proyecto' in a else None
    persona = resolver_persona(a['nombre'], [proyecto] if proyecto else proyectos_abiertos(usuario))
    return ok(persona.nombre_completo, {'id': persona.pk, 'nombre': persona.nombre_completo})


@tool('buscar_actividad', 'Busca una actividad por título aproximado en los proyectos del usuario y regresa su id.',
      {'texto': {'type': 'string'}, 'proyecto': {'type': ['integer', 'string']},
       'incluir_terminadas': {'type': 'boolean'}}, requeridos=['texto'])
def buscar_actividad(usuario, a):
    proyecto = resolver_proyecto(usuario, a['proyecto'], 'buscar_actividad') if 'proyecto' in a else None
    x = resolver_actividad(a['texto'], [proyecto] if proyecto else proyectos_abiertos(usuario),
                           bool(a.get('incluir_terminadas', True)))
    return ok(f'«{x.titulo}»', {'id': x.pk, 'titulo': x.titulo, 'estado': x.estado, 'proyecto': x.proyecto.nombre,
                                'responsable': x.responsable.nombre_completo})


@tool('listar_mis_invitaciones', 'Invitaciones pendientes recibidas por la cuenta del usuario.',
      {'proyecto': {'type': ['integer', 'string'], 'description': 'Proyecto de la invitación; puede no ser uno al que ya pertenezca'}})
def listar_mis_invitaciones(usuario, a):
    # La invitación puede ser a un proyecto al que todavía no pertenece: se resuelve desde la propia invitación,
    # no desde proyectos_visibles (resolver_proyecto exigiría pertenecer y la ocultaría).
    qs = (Invitacion.objects.filter(correo__iexact=usuario.correo, estado=Invitacion.Estado.PENDIENTE)
          .select_related('proyecto'))
    if 'proyecto' in a:
        valor = a['proyecto']
        if (pk := _entero(valor)) is not None:
            qs = qs.filter(proyecto_id=pk)
        else:
            proyectos = list({invitacion.proyecto_id: invitacion.proyecto for invitacion in qs}.values())
            encontrados = _elegir_por_nombre(valor, proyectos, lambda p: [p.nombre])
            if not encontrados:
                raise FallaTool('no_encontrado', que=f'una invitación pendiente al proyecto «{valor}»')
            if len(encontrados) > 1:
                _ambiguo(encontrados, lambda p: p.nombre, 'proyecto')
            qs = qs.filter(proyecto=encontrados[0])
    total = qs.count()
    if not total:
        return ok('No tienes invitaciones pendientes.', {'total': 0, 'invitaciones': []})
    filas = list(qs.order_by('-fecha_registro', '-pk').values('id', 'proyecto__nombre', 'fecha_registro')[:10])
    nombres = lista(f'«{fila["proyecto__nombre"]}»' for fila in filas)
    mensaje = f'Tienes {_cantidad(total, "invitación pendiente", "invitaciones pendientes")}. Proyectos: {nombres}.'
    if total > len(filas):
        mensaje += _texto(' Consulta Invitaciones para ver las demás.',
                          ' Puedo mencionarte las primeras si quieres.')
    return ok(mensaje, {'total': total, 'invitaciones': filas})


@tool('listar_mis_proyectos', 'Lista los proyectos visibles para la cuenta que inició sesión.')
def listar_mis_proyectos(usuario, a):
    qs = (proyectos_visibles(usuario).filter(archivado=False).order_by('nombre', 'pk')
          .values('id', 'nombre', 'estado'))
    proyectos = list(qs if es_voz() else qs[:21])
    if not proyectos:
        return ok('No tienes proyectos visibles.', {'proyectos': []})
    mostrados = proyectos if es_voz() else proyectos[:20]
    texto = ', '.join(f'«{p["nombre"]}»' for p in mostrados)
    sufijo = (_texto('. Consulta Proyectos para ver el resto.',
                     '. Te muestro los primeros 20; dime el nombre de otro si quieres.')
              if not es_voz() and len(proyectos) > 20 else '.')
    return ok('Tus proyectos son ' + texto + sufijo, {'proyectos': mostrados})


@tool(
    'consultar_datos',
    'Consulta flexible de solo lectura. Combina filtros, cuenta registros, lista resultados o suma gastos. '
    'Puede agrupar para comparar proyectos, estados, prioridades, fechas o categorías. Solo Django decide el acceso. '
    'El rango de fechas corresponde a inicio de proyecto, vencimiento de actividad, fecha de gasto o registro de los demás.',
    {
        'recurso': {'type': 'string', 'enum': list(consultas.RECURSOS)},
        'operacion': {'type': 'string', 'enum': ['listar', 'contar', 'sumar']},
        'proyecto': {'type': ['integer', 'string'], 'description': 'ID o nombre del proyecto. Omite para abarcar los accesibles.'},
        'texto': {'type': 'string', 'description': 'Busca en el título, nombre o concepto.'},
        'estados': {'type': 'array', 'items': {'type': 'string'},
                    'description': 'Estados según recurso, por ejemplo pendiente, en_proceso, terminada, abierto o resuelto.'},
        'prioridades': {'type': 'array', 'items': {'type': 'string'},
                        'description': 'Prioridades como alta o urgente.'},
        'categoria': {'type': 'string', 'description': 'Categoría de gasto.'},
        'desde': {'type': 'string', 'description': 'Fecha inicial inclusiva en formato AAAA-MM-DD.'},
        'hasta': {'type': 'string', 'description': 'Fecha final inclusiva en formato AAAA-MM-DD.'},
        'antes_de': {'type': 'string', 'description': 'Fecha final excluida (antes de), en formato AAAA-MM-DD.'},
        'periodo': {'type': 'string', 'enum': list(consultas.PERIODOS),
                    'description': 'Atajo de fechas: hoy, semana, mes, mes_pasado o todo.'},
        'solo_mias': {'type': 'boolean', 'description': 'En actividades, incluye solo las asignadas al usuario actual.'},
        'agrupar_por': {'type': 'string', 'enum': list(consultas.AGRUPACIONES)},
        'limite': {'type': 'integer', 'minimum': 1, 'maximum': 20},
    }, requeridos=('recurso',),
)
def consultar_datos(usuario, argumentos):
    return consultas.consultar(usuario, argumentos)


@tool('buscar_proyecto', 'Consulta la ficha de un proyecto visible: objetivos, propósito, descripción o nombre. '
      'Si el usuario dice proyecto activo, usa proyecto. Si no se conoce, pregunta cuál.',
      {'nombre': {'type': 'string'}, 'proyecto': {'type': ['integer', 'string']},
       'campo': {'type': 'string', 'enum': ['objetivos', 'descripcion']}})
def buscar_proyecto(usuario, a):
    proyecto = resolver_proyecto(usuario, a.get('proyecto') or a.get('nombre'), 'buscar_proyecto')
    if campo := a.get('campo'):
        etiquetas = {'objetivos': 'Objetivos', 'descripcion': 'Descripción'}
        if campo not in etiquetas:
            raise FallaTool('invalido', 'Puedes consultar los objetivos o la descripción del proyecto.')
        bruto = getattr(proyecto, campo) or ''
        texto = html.unescape(strip_tags(re.sub(r'<(?:br\b[^>]*|/(?:p|li|div|h[1-6]))>', '\n', bruto, flags=re.I)))
        texto = '\n'.join(linea.strip() for linea in texto.splitlines() if linea.strip())
        if not texto:
            return ok(f'«{proyecto.nombre}» aún no tiene {etiquetas[campo].lower()} registrados.',
                      {'proyecto_id': proyecto.pk})
        extracto = texto[:1800] + ('…' if len(texto) > 1800 else '')
        return ok(f'**{etiquetas[campo]} de «{proyecto.nombre}»**\n{extracto}',
                  {'proyecto_id': proyecto.pk, campo: extracto})
    return ok(proyecto.nombre, {'id': proyecto.pk, 'nombre': proyecto.nombre,
                                'rol': 'lider' if usuario.es_lider_de(proyecto) else 'miembro'})


@tool('listar_integrantes', 'Lista los nombres y roles de quienes participan en un proyecto visible para el usuario.',
      {'proyecto': {'type': ['integer', 'string']}})
def listar_integrantes(usuario, a):
    proyecto = resolver_proyecto(usuario, a.get('proyecto'), 'listar_integrantes')
    filas = ProyectoMiembro.objects.filter(proyecto=proyecto).select_related('usuario').order_by('usuario__nombre_pila', 'pk')
    integrantes = [{'nombre': fila.usuario.nombre_completo, 'rol': fila.get_rol_display()} for fila in filas[:21]]
    texto = ', '.join(f'{fila["nombre"]} ({fila["rol"]})' for fila in integrantes[:20])
    extra = ' Consulta la sección de equipo para ver el resto.' if len(integrantes) > 20 else ''
    return ok(f'En «{proyecto.nombre}» participan {texto}.' + extra,
              {'proyecto_id': proyecto.pk, 'integrantes': integrantes[:20]})


@tool('consultar_presupuesto', 'Presupuesto total, utilizado y disponible del proyecto y las categorías con más gasto. '
      'Solo líder.', {'proyecto': {'type': ['integer', 'string']}}, roles='lider')
def consultar_presupuesto(usuario, a):
    proyecto = resolver_proyecto(usuario, a.get('proyecto'), 'consultar_presupuesto')
    if not usuario.es_lider_de(proyecto):
        raise FallaTool('sin_permiso', f'En «{proyecto.nombre}» eres miembro: solo un líder puede consultar el presupuesto.')
    p = VistaPresupuestoProyecto.objects.get(proyecto_id=proyecto.pk)
    categorias = list(VistaGastosPorCategoria.objects.filter(proyecto_id=proyecto.pk).order_by('-total')[:3])
    mensaje = (f'«{proyecto.nombre}» tiene ${p.presupuesto:,.2f} de presupuesto: se han usado ${p.utilizado:,.2f} '
               f'({p.porcentaje_utilizado:.0f} %) y quedan ${p.disponible:,.2f}.'
               + (f' Lo que más se gasta: {lista(f"{c.categoria} (${c.total:,.2f})" for c in categorias)}.' if categorias else ''))
    return ok(mensaje, {'presupuesto': p.presupuesto, 'utilizado': p.utilizado, 'disponible': p.disponible,
                        'porcentaje_utilizado': p.porcentaje_utilizado,
                        'categorias': [{'categoria': c.categoria, 'total': c.total} for c in categorias]})


def _dashboard_miembro(usuario, proyecto):
    """Tablero del miembro: solo sus actividades del proyecto."""
    hoy = _hoy()
    mias = list(Actividad.objects.filter(proyecto=proyecto, responsable=usuario).order_by('fecha_limite'))
    conteo = {e: sum(1 for x in mias if x.estado == e) for e in ESTADOS_ACTIVIDAD}
    abiertas = [x for x in mias if x.estado != Actividad.Estado.TERMINADA]
    retrasadas = [x for x in abiertas if x.fecha_limite < hoy]
    por_vencer = [x for x in abiertas if hoy <= x.fecha_limite <= hoy + timedelta(days=proyecto.dias_alerta)]
    avance = round(conteo['terminada'] * 100 / len(mias)) if mias else 0
    if not mias:
        mensaje = f'No tienes actividades asignadas en «{proyecto.nombre}».'
    else:
        mensaje = (f'En «{proyecto.nombre}» llevas el {avance} % de tus actividades: {conteo["terminada"]} terminadas, '
                   f'{conteo["en_proceso"]} en proceso y {conteo["pendiente"]} pendientes de {len(mias)}.')
        if retrasadas:
            mensaje += f' Retrasadas: {lista(_texto_actividad(x, hoy) for x in retrasadas[:3])}.'
        if por_vencer:
            mensaje += f' Por vencer: {lista(_texto_actividad(x, hoy) for x in por_vencer[:3])}.'
    return ok(mensaje, {'avance': avance, 'actividades': len(mias), 'pendientes': conteo['pendiente'],
                        'en_proceso': conteo['en_proceso'], 'terminadas': conteo['terminada'],
                        'retrasadas': len(retrasadas), 'por_vencer': len(por_vencer)})


@tool('consultar_dashboard', 'Indicadores: el líder ve el avance del proyecto, actividades por estado, quién tiene más '
      'carga, lo que vence y las propuestas por aprobar; el miembro ve solo sus propias actividades.',
      {'proyecto': {'type': ['integer', 'string']}}, roles='lider (proyecto completo), miembro (sus actividades)')
def consultar_dashboard(usuario, a):
    proyecto = resolver_proyecto(usuario, a.get('proyecto'), 'consultar_dashboard')
    if not usuario.es_lider_de(proyecto):
        return _dashboard_miembro(usuario, proyecto)
    d = VistaDashboardProyecto.objects.get(proyecto_id=proyecto.pk)
    mensaje = (f'«{proyecto.nombre}» va al {d.avance:.0f} %: {d.terminadas} terminadas, {d.en_proceso} en proceso y '
               f'{d.pendientes} pendientes de {d.actividades}.')
    carga = list(VistaCargaTrabajo.objects.filter(proyecto_id=proyecto.pk).order_by('-activas')[:3])
    por_vencer = VistaActividadPorVencer.objects.filter(proyecto_id=proyecto.pk).count()
    propuestas = (PeticionAgente.objects.filter(estado=PeticionAgente.Estado.PENDIENTE,
                                                usuario__participaciones__proyecto=proyecto).distinct().count()
                  + Reunion.objects.filter(proyecto=proyecto, estado=Reunion.Estado.PROPUESTA).count())
    if carga and carga[0].activas:
        mensaje += f' Más carga: {lista(f"{c.usuario} ({c.activas})" for c in carga if c.activas)}.'
    if por_vencer:
        mensaje += f' Por vencer o vencidas: {por_vencer}.'
    if propuestas:
        mensaje += f' Hay {_cantidad(propuestas, "propuesta", "propuestas")} por aprobar.'
    return ok(mensaje, {'avance': d.avance, 'actividades': d.actividades, 'pendientes': d.pendientes,
                        'en_proceso': d.en_proceso, 'terminadas': d.terminadas,
                        'carga': [{'usuario': c.usuario, 'activas': c.activas} for c in carga],
                        'por_vencer': por_vencer, 'propuestas_por_aprobar': propuestas})


# ===================== Consultas de detalle y de módulos =====================

def _texto_plano(valor, limite=260):
    """Texto de un campo con HTML a una línea corta para el mensaje del chat."""
    texto = html.unescape(strip_tags(re.sub(r'<(?:br\b[^>]*|/(?:p|li|div|h[1-6]))>', ' ', valor or '', flags=re.I)))
    texto = re.sub(r'\s+', ' ', texto).strip()
    return texto if len(texto) <= limite else texto[:limite - 1].rsplit(' ', 1)[0] + '…'


def _booleano(valor):
    if isinstance(valor, bool):
        return valor
    return str(valor).strip().lower() in ('1', 'true', 'si', 'sí', 'yes')


def _estado_reunion(reunion):
    """Estado visible de una reunión: «terminada» si ya la cerró el líder."""
    if reunion.estado == Reunion.Estado.APROBADA and reunion.terminada_en:
        return 'terminada'
    return reunion.estado


def _participantes_reunion(reunion):
    return [p.usuario.nombre_completo for p in reunion.participantes.all()]


def _fila_reunion_calendario(reunion):
    return {'id': reunion.pk, 'titulo': reunion.titulo, 'fecha': reunion.fecha.isoformat(),
            'hora': hora_texto(reunion.hora), 'modalidad': reunion.modalidad, 'estado': _estado_reunion(reunion),
            'participantes': _participantes_reunion(reunion), 'enlace': reunion.enlace,
            'proyecto': reunion.proyecto.nombre, 'terminada': bool(reunion.terminada_en)}


def _proyecto_de_lider(usuario, valor, tool, accion):
    """Proyecto que lidera el usuario: el indicado o el único que lidera. Si no lidera, sin_permiso."""
    if valor is not None:
        proyecto = resolver_proyecto(usuario, valor, tool)
        if not usuario.es_lider_de(proyecto):
            raise FallaTool('sin_permiso', f'En «{proyecto.nombre}» eres miembro: solo un líder puede {accion}.')
        return proyecto
    if not proyectos_liderados(usuario).exists():
        raise FallaTool('sin_permiso', f'Solo un líder puede {accion}, y no lideras ningún proyecto.')
    return resolver_proyecto(usuario, None, tool, solo_liderados=True)


@tool('consultar_calendario',
      'Calendario de reuniones de un proyecto o de todos los visibles, con propuestas, aprobadas, rechazadas y '
      'terminadas en un rango de fechas. Solo lectura.',
      {'proyecto': {'type': ['integer', 'string'], 'description': 'Id o nombre; sin indicar, todos los visibles'},
       'desde': {'type': 'string', 'description': 'AAAA-MM-DD o «hoy», «el viernes»…'},
       'hasta': {'type': 'string', 'description': 'AAAA-MM-DD o «hoy», «el viernes»…'},
       'estado': {'type': 'string', 'enum': ESTADOS_REUNION},
       'limite': {'type': 'integer', 'minimum': 1, 'maximum': 20}},
      modifica=False)
def consultar_calendario(usuario, a):
    nombre_tool = 'consultar_calendario'
    proyectos = proyectos_visibles(usuario)
    proyecto = None
    if 'proyecto' in a:
        proyecto = resolver_proyecto(usuario, a['proyecto'], nombre_tool)
        proyectos = proyectos.filter(pk=proyecto.pk)
    hoy = _hoy()
    desde = leer_fecha(a['desde'], 'desde') if 'desde' in a else hoy
    hasta = leer_fecha(a['hasta'], 'hasta') if 'hasta' in a else (desde if 'desde' in a else hoy + timedelta(days=7))
    if desde > hasta:
        raise FallaTool('invalido', 'La fecha inicial debe ser anterior o igual a la fecha final.')
    qs = (Reunion.objects.filter(proyecto__in=proyectos, fecha__range=(desde, hasta))
          .select_related('proyecto', 'creado_por').prefetch_related('participantes__usuario')
          .order_by('fecha', 'hora', 'pk'))
    estado = leer_opcion(a['estado'], ESTADOS_REUNION, nombre_tool, 'estado') if 'estado' in a else None
    if estado == 'terminada':
        qs = qs.filter(estado=Reunion.Estado.APROBADA, terminada_en__isnull=False)
    elif estado == 'aprobada':
        # Una reunión terminada se muestra como terminada, no como aprobada.
        qs = qs.filter(estado=Reunion.Estado.APROBADA, terminada_en__isnull=True)
    elif estado:
        qs = qs.filter(estado=estado)
    total = qs.count()
    limite = min(_entero(a.get('limite')) or 10, 20)
    reuniones = list(qs[:limite])
    periodo = fecha_texto(desde, hoy) if desde == hasta else f'del {desde:%d/%m} al {hasta:%d/%m}'
    donde = f'En «{proyecto.nombre}»' if proyecto else 'En tus proyectos'
    if not total:
        mensaje = f'{donde} no hay reuniones {periodo}'
        mensaje += f' en estado {ESTADO_REUNION_TEXTO[estado]}.' if estado else '.'
    else:
        detalle = '; '.join(f'«{r.titulo}» {fecha_texto(r.fecha, hoy)} a las {hora_texto(r.hora)} '
                            f'({ESTADO_REUNION_TEXTO[_estado_reunion(r)]}, {r.modalidad})' for r in reuniones)
        mensaje = f'{donde} hay {_cantidad(total, "reunión", "reuniones")} {periodo}: {detalle}.'
        if total > len(reuniones):
            mensaje += f' Te muestro {len(reuniones)}; acota las fechas o el proyecto para ver las demás.'
    return ok(mensaje, {'total': total, 'reuniones': [_fila_reunion_calendario(r) for r in reuniones],
                        'enlaces': [{'texto': 'Ver calendario', 'ruta': '/calendario'}]})


@tool('consultar_reunion',
      'Detalle de una reunión por id o título en un proyecto visible: estado, participantes, notas, enlace, creador '
      'y si ya terminó. Solo lectura.',
      {'reunion': {'type': ['integer', 'string'], 'description': 'Id o título de la reunión'},
       'proyecto': {'type': ['integer', 'string'], 'description': 'Id o nombre; acota la búsqueda'}},
      requeridos=['reunion'], modifica=False)
def consultar_reunion(usuario, a):
    nombre_tool = 'consultar_reunion'
    proyectos = proyectos_visibles(usuario)
    proyecto = None
    if 'proyecto' in a:
        proyecto = resolver_proyecto(usuario, a['proyecto'], nombre_tool)
        proyectos = proyectos.filter(pk=proyecto.pk)
    qs = (Reunion.objects.filter(proyecto__in=proyectos).select_related('proyecto', 'creado_por')
          .prefetch_related('participantes__usuario').order_by('-fecha', '-hora', '-pk'))
    valor = a['reunion']
    reunion = None
    if (pk := _entero(valor)) is not None:
        reunion = qs.filter(pk=pk).first()
    else:
        encontradas = _elegir_por_nombre(valor, list(qs), lambda r: [r.titulo])
        if len(encontradas) > 1:
            _ambiguo(encontradas, lambda r: r.titulo, 'reunion')
        reunion = encontradas[0] if encontradas else None
    if not reunion:
        raise FallaTool('no_encontrado', que=f'la reunión «{valor}» en tus proyectos')
    participantes = _participantes_reunion(reunion)
    estado = reunion.estado
    cuando = f'{fecha_texto(reunion.fecha)} a las {hora_texto(reunion.hora)}'
    mensaje = (f'«{reunion.titulo}» de «{reunion.proyecto.nombre}» es {cuando}, {reunion.modalidad}, '
               f'{ESTADO_REUNION_TEXTO[estado]}. La creó {reunion.creado_por.nombre_completo}')
    mensaje += f' y participan {lista(participantes)}.' if participantes else ' y no tiene participantes registrados.'
    if reunion.notas:
        mensaje += f' Notas: {_texto_plano(reunion.notas)}.'
    if reunion.enlace:
        mensaje += f' Enlace: {reunion.enlace}.'
    if reunion.terminada_en:
        mensaje += ' Ya se marcó como terminada.'
    return ok(mensaje, {'id': reunion.pk, 'titulo': reunion.titulo, 'proyecto': reunion.proyecto.nombre,
                        'fecha': reunion.fecha.isoformat(), 'hora': hora_texto(reunion.hora),
                        'modalidad': reunion.modalidad, 'estado': estado, 'participantes': participantes,
                        'notas': reunion.notas, 'enlace': reunion.enlace,
                        'creador': reunion.creado_por.nombre_completo,
                        'terminada': bool(reunion.terminada_en),
                        'terminada_en': reunion.terminada_en.isoformat() if reunion.terminada_en else None})


@tool('consultar_actividad',
      'Detalle de una actividad por id o título: descripción, fechas, prioridad, estado, responsable, área, creador, '
      'comentarios, entregables y vistas. Solo proyectos visibles; solo lectura.',
      {'actividad': {'type': ['integer', 'string'], 'description': 'Id o título de la actividad'},
       'proyecto': {'type': ['integer', 'string'], 'description': 'Id o nombre; acota la búsqueda'}},
      requeridos=['actividad'], modifica=False)
def consultar_actividad(usuario, a):
    nombre_tool = 'consultar_actividad'
    proyectos = proyectos_visibles(usuario)
    if 'proyecto' in a:
        proyecto = resolver_proyecto(usuario, a['proyecto'], nombre_tool)
        proyectos = proyectos.filter(pk=proyecto.pk)
    actividad = resolver_actividad(a['actividad'], proyectos)
    comentarios = list(actividad.comentarios.select_related('usuario').order_by('fecha_registro', 'pk'))
    vistas = list(actividad.vistas.select_related('usuario').order_by('-fecha_registro', '-pk'))
    entregables = list(actividad.entregables.select_related('usuario').order_by('fecha_registro', 'pk'))
    hoy = _hoy()
    mensaje = (f'«{actividad.titulo}» de «{actividad.proyecto.nombre}» está {ESTADO_TEXTO[actividad.estado]}, '
               f'prioridad {actividad.prioridad}, a cargo de {actividad.responsable.nombre_completo} '
               f'({actividad.funcion.nombre}).')
    mensaje += (f' Inició {fecha_texto(actividad.fecha_inicio, hoy)} y vence '
                f'{fecha_texto(actividad.fecha_limite, hoy)}.')
    if actividad.fecha_terminada:
        mensaje += f' Terminó {fecha_texto(actividad.fecha_terminada, hoy)}.'
    if descripcion := _texto_plano(actividad.descripcion):
        mensaje += f' Descripción: {descripcion}.'
    if entregables:
        mensaje += f' Entregables: {lista(e.nombre for e in entregables)}.'
    if comentarios:
        mensaje += f' Tiene {_cantidad(len(comentarios), "comentario", "comentarios", False)}.'
    if vistas:
        mensaje += f' La han visto {_cantidad(len(vistas), "persona", "personas")}.'
    return ok(mensaje, {
        'id': actividad.pk, 'titulo': actividad.titulo, 'descripcion': actividad.descripcion,
        'fecha_inicio': actividad.fecha_inicio.isoformat(), 'fecha_limite': actividad.fecha_limite.isoformat(),
        'fecha_registro': actividad.fecha_registro.isoformat(),
        'fecha_terminada': actividad.fecha_terminada.isoformat() if actividad.fecha_terminada else None,
        'estado': actividad.estado, 'prioridad': actividad.prioridad,
        'responsable': actividad.responsable.nombre_completo, 'area': actividad.funcion.nombre,
        'creador': actividad.creado_por.nombre_completo, 'proyecto': actividad.proyecto.nombre,
        'comentarios': [{'id': c.pk, 'usuario': c.usuario.nombre_completo, 'contenido': c.contenido,
                         'fecha_registro': c.fecha_registro.isoformat()} for c in comentarios],
        'entregables': [{'id': e.pk, 'nombre': e.nombre, 'tipo': e.tipo, 'url': e.url,
                         'usuario': e.usuario.nombre_completo,
                         'fecha_registro': e.fecha_registro.isoformat()} for e in entregables],
        'vistas': len(vistas),
        'vistos_por': [{'usuario': v.usuario.nombre_completo, 'fecha_registro': v.fecha_registro.isoformat()}
                       for v in vistas],
        'enlaces': _enlaces([actividad])})


@tool('consultar_entregables',
      'Archivos y enlaces entregados en actividades, filtrados por proyecto, actividad, persona, tipo o texto. '
      'Solo proyectos visibles; solo lectura.',
      {'proyecto': {'type': ['integer', 'string'], 'description': 'Id o nombre; sin indicar, todos los visibles'},
       'actividad': {'type': ['integer', 'string'], 'description': 'Id o título de la actividad'},
       'persona': {'type': ['integer', 'string'], 'description': 'Id o nombre de quien lo subió'},
       'tipo': {'type': 'string', 'enum': TIPOS_ENTREGABLE},
       'texto': {'type': 'string', 'description': 'Busca en el nombre o en la actividad'},
       'limite': {'type': 'integer', 'minimum': 1, 'maximum': 20}},
      modifica=False)
def consultar_entregables(usuario, a):
    nombre_tool = 'consultar_entregables'
    proyectos = proyectos_visibles(usuario)
    proyecto = None
    if 'proyecto' in a:
        proyecto = resolver_proyecto(usuario, a['proyecto'], nombre_tool)
        proyectos = proyectos.filter(pk=proyecto.pk)
    qs = (Entregable.objects.filter(actividad__proyecto__in=proyectos)
          .select_related('actividad__proyecto', 'usuario').order_by('-fecha_registro', '-pk'))
    if 'actividad' in a:
        actividad = resolver_actividad(a['actividad'], [proyecto] if proyecto else proyectos)
        qs = qs.filter(actividad=actividad)
    if 'persona' in a:
        persona = resolver_persona(a['persona'], [proyecto] if proyecto else proyectos, 'persona')
        qs = qs.filter(usuario=persona)
    if 'tipo' in a:
        qs = qs.filter(tipo=leer_opcion(a['tipo'], TIPOS_ENTREGABLE, nombre_tool, 'tipo'))
    if texto := a.get('texto'):
        qs = qs.filter(Q(nombre__icontains=texto) | Q(actividad__titulo__icontains=texto))
    total = qs.count()
    limite = min(_entero(a.get('limite')) or 10, 20)
    entregables = list(qs[:limite])
    donde = f'En «{proyecto.nombre}»' if proyecto else 'En tus proyectos'
    if not total:
        mensaje = f'{donde} no hay entregables que coincidan con esos filtros.'
    else:
        mensaje = (f'{donde} hay {_cantidad(total, "entregable", "entregables", False)}: '
                   + '; '.join(f'«{e.nombre}» ({e.tipo}, de «{e.actividad.titulo}», {e.usuario.nombre_completo})'
                               for e in entregables) + '.')
        if total > len(entregables):
            mensaje += f' Te muestro {len(entregables)}; acota los filtros para ver los demás.'
    return ok(mensaje, {'total': total, 'entregables': [
        {'id': e.pk, 'nombre': e.nombre, 'tipo': e.tipo, 'url': e.url, 'descarga': e.url,
         'actividad': {'id': e.actividad_id, 'titulo': e.actividad.titulo},
         'proyecto': e.actividad.proyecto.nombre, 'persona': e.usuario.nombre_completo,
         'fecha': e.fecha_registro.isoformat(), 'fecha_registro': e.fecha_registro.isoformat()}
        for e in entregables],
        'enlaces': [{'texto': 'Ver archivos', 'ruta': '/archivos'}]})


@tool('consultar_archivos_proyecto',
      'Archivos y enlaces adjuntos al proyecto (documentos de referencia), con quién los subió y su URL o descarga. '
      'Solo proyectos visibles; solo lectura.',
      {'proyecto': {'type': ['integer', 'string'], 'description': 'Id o nombre'},
       'tipo': {'type': 'string', 'enum': TIPOS_ENTREGABLE},
       'texto': {'type': 'string', 'description': 'Busca por nombre'},
       'limite': {'type': 'integer', 'minimum': 1, 'maximum': 20}},
      modifica=False)
def consultar_archivos_proyecto(usuario, a):
    nombre_tool = 'consultar_archivos_proyecto'
    proyecto = resolver_proyecto(usuario, a.get('proyecto'), nombre_tool)
    qs = (ArchivoProyecto.objects.filter(proyecto=proyecto).select_related('usuario')
          .order_by('-fecha_registro', '-pk'))
    if 'tipo' in a:
        qs = qs.filter(tipo=leer_opcion(a['tipo'], TIPOS_ENTREGABLE, nombre_tool, 'tipo'))
    if texto := a.get('texto'):
        qs = qs.filter(nombre__icontains=texto)
    total = qs.count()
    limite = min(_entero(a.get('limite')) or 10, 20)
    archivos = list(qs[:limite])
    if not total:
        mensaje = f'«{proyecto.nombre}» no tiene archivos ni enlaces que coincidan con esos filtros.'
    else:
        mensaje = (f'«{proyecto.nombre}» tiene {_cantidad(total, "archivo o enlace", "archivos y enlaces")}: '
                   + '; '.join(f'«{archivo.nombre}» ({archivo.tipo}, lo subió {archivo.usuario.nombre_completo})'
                               for archivo in archivos) + '.')
        if total > len(archivos):
            mensaje += f' Te muestro {len(archivos)}; acota los filtros para ver los demás.'
    return ok(mensaje, {'total': total, 'archivos': [
        {'id': archivo.pk, 'nombre': archivo.nombre, 'tipo': archivo.tipo, 'url': archivo.url,
         'descarga': (f'/api/archivos-proyecto/{archivo.pk}/descargar/'
                      if archivo.tipo == ArchivoProyecto.Tipo.ARCHIVO else archivo.url),
         'persona': archivo.usuario.nombre_completo, 'fecha': archivo.fecha_registro.isoformat(),
         'fecha_registro': archivo.fecha_registro.isoformat()} for archivo in archivos]})


@tool('consultar_personas',
      'Integrantes del proyecto con rol, área, equipos, estado y correo visible para integrantes. No muestra cuentas '
      'de otros proyectos. Solo lectura.',
      {'proyecto': {'type': ['integer', 'string'], 'description': 'Id o nombre'},
       'persona': {'type': ['integer', 'string'], 'description': 'Id o nombre de una persona'},
       'rol': {'type': 'string', 'enum': ROLES_PROYECTO}},
      modifica=False)
def consultar_personas(usuario, a):
    nombre_tool = 'consultar_personas'
    proyecto = resolver_proyecto(usuario, a.get('proyecto'), nombre_tool)
    qs = (ProyectoMiembro.objects.filter(proyecto=proyecto).select_related('usuario', 'funcion')
          .prefetch_related('usuario__membresias__equipo').order_by('usuario__nombre_pila', 'usuario__pri_ape', 'pk'))
    if 'persona' in a:
        qs = qs.filter(usuario=resolver_persona(a['persona'], [proyecto], 'persona'))
    if 'rol' in a:
        qs = qs.filter(rol=leer_opcion(a['rol'], ROLES_PROYECTO, nombre_tool, 'rol'))
    integrantes = []
    for miembro in qs:
        equipos = [m.equipo.nombre for m in miembro.usuario.membresias.all()
                   if m.equipo.proyecto_id == proyecto.pk]
        integrantes.append({'id': miembro.usuario_id, 'nombre': miembro.usuario.nombre_completo,
                            'rol': miembro.get_rol_display(), 'area': miembro.funcion.nombre if miembro.funcion else None,
                            'equipos': equipos, 'estado': miembro.usuario.estado,
                            'correo': miembro.usuario.correo,
                            'fecha_registro': miembro.fecha_registro.isoformat()})
    if not integrantes:
        mensaje = f'«{proyecto.nombre}» no tiene integrantes que coincidan con ese filtro.'
    else:
        mensaje = (f'En «{proyecto.nombre}» participan {_cantidad(len(integrantes), "persona", "personas")}: '
                   + '; '.join(f'{p["nombre"]} ({p["rol"]}, {p["area"] or "sin área"})' for p in integrantes[:20]) + '.')
        if len(integrantes) > 20:
            mensaje += ' Se muestran las primeras 20.'
    return ok(mensaje, {'total': len(integrantes), 'integrantes': integrantes[:20]})


@tool('consultar_organizacion',
      'Áreas y equipos del proyecto con sus integrantes y conteos. Solo lectura.',
      {'proyecto': {'type': ['integer', 'string'], 'description': 'Id o nombre'}},
      modifica=False)
def consultar_organizacion(usuario, a):
    nombre_tool = 'consultar_organizacion'
    proyecto = resolver_proyecto(usuario, a.get('proyecto'), nombre_tool)
    areas = list(Funcion.objects.filter(proyecto=proyecto).prefetch_related('miembros__usuario')
                 .annotate(num_actividades=Count('actividades', distinct=True)).order_by('nombre', 'pk'))
    equipos = list(Equipo.objects.filter(proyecto=proyecto).prefetch_related('integrantes__usuario')
                   .order_by('nombre', 'pk'))
    filas_areas = [{'id': area.pk, 'nombre': area.nombre, 'color': area.color,
                    'integrantes': [m.usuario.nombre_completo for m in area.miembros.all()],
                    'total_integrantes': len(area.miembros.all()), 'actividades': area.num_actividades}
                   for area in areas]
    filas_equipos = [{'id': equipo.pk, 'nombre': equipo.nombre,
                      'integrantes': [m.usuario.nombre_completo for m in equipo.integrantes.all()],
                      'total_integrantes': len(equipo.integrantes.all())} for equipo in equipos]
    mensaje = (f'«{proyecto.nombre}» tiene {_cantidad(len(areas), "área", "áreas")} y '
               f'{_cantidad(len(equipos), "equipo", "equipos", False)}.')
    if filas_areas:
        mensaje += ' Áreas: ' + '; '.join(
            f'{area["nombre"]} ({area["total_integrantes"]} integrantes, {area["actividades"]} actividades)'
            for area in filas_areas) + '.'
    if filas_equipos:
        mensaje += ' Equipos: ' + '; '.join(
            f'{equipo["nombre"]} ({equipo["total_integrantes"]}: {lista(equipo["integrantes"])})'
            for equipo in filas_equipos) + '.'
    return ok(mensaje, {'areas': filas_areas, 'equipos': filas_equipos,
                        'total_areas': len(areas), 'total_equipos': len(equipos)})


@tool('consultar_ficha_proyecto',
      'Ficha visible del proyecto: estado, prioridad, fechas, presupuesto total, rol del usuario, cantidad de '
      'integrantes y equipos. Solo lectura; no se puede editar.',
      {'proyecto': {'type': ['integer', 'string'], 'description': 'Id o nombre'}},
      modifica=False)
def consultar_ficha_proyecto(usuario, a):
    nombre_tool = 'consultar_ficha_proyecto'
    proyecto = resolver_proyecto(usuario, a.get('proyecto'), nombre_tool)
    integrantes = ProyectoMiembro.objects.filter(proyecto=proyecto).count()
    equipos = Equipo.objects.filter(proyecto=proyecto).count()
    rol = 'lider' if usuario.es_lider_de(proyecto) else 'miembro'
    fin = f' y termina {fecha_texto(proyecto.fecha_fin)}' if proyecto.fecha_fin else ''
    mensaje = (f'«{proyecto.nombre}» está {proyecto.estado}, prioridad {proyecto.prioridad}; empieza '
               f'{fecha_texto(proyecto.fecha_inicio)}{fin}. Presupuesto total: ${proyecto.presupuesto:,.2f}. '
               f'Eres {rol}. Tiene {_cantidad(integrantes, "integrante", "integrantes")} y '
               f'{_cantidad(equipos, "equipo", "equipos", False)}.')
    return ok(mensaje, {'id': proyecto.pk, 'nombre': proyecto.nombre, 'estado': proyecto.estado,
                        'prioridad': proyecto.prioridad, 'fecha_inicio': proyecto.fecha_inicio.isoformat(),
                        'fecha_fin': proyecto.fecha_fin.isoformat() if proyecto.fecha_fin else None,
                        'presupuesto': float(proyecto.presupuesto), 'rol': rol,
                        'integrantes': integrantes, 'equipos': equipos, 'archivado': proyecto.archivado})


@tool('consultar_gastos',
      'Gastos del proyecto con concepto, monto, categoría, fecha, evidencia y estado. Solo un líder del proyecto; '
      'por defecto no muestra los archivados. Solo lectura.',
      {'proyecto': {'type': ['integer', 'string'], 'description': 'Id o nombre'},
       'incluir_archivados': {'type': 'boolean', 'description': 'Incluye los gastos archivados'},
       'categoria': {'type': 'string'}, 'texto': {'type': 'string', 'description': 'Busca en concepto o detalle'},
       'desde': {'type': 'string', 'description': 'Fecha inicial del gasto (AAAA-MM-DD)'},
       'hasta': {'type': 'string', 'description': 'Fecha final del gasto (AAAA-MM-DD)'},
       'limite': {'type': 'integer', 'minimum': 1, 'maximum': 50}},
      modifica=False, roles='lider')
def consultar_gastos(usuario, a):
    nombre_tool = 'consultar_gastos'
    proyecto = _proyecto_de_lider(usuario, a.get('proyecto'), nombre_tool, 'consultar los gastos')
    qs = Gasto.objects.filter(proyecto=proyecto).select_related('usuario').order_by('-fecha_gasto', '-pk')
    incluir_archivados = _booleano(a.get('incluir_archivados'))
    if not incluir_archivados:
        qs = qs.filter(archivado=False)
    if categoria := a.get('categoria'):
        qs = qs.filter(categoria__iexact=categoria)
    if texto := a.get('texto'):
        qs = qs.filter(Q(concepto__icontains=texto) | Q(detalles__icontains=texto))
    desde = leer_fecha(a['desde'], 'desde') if 'desde' in a else None
    hasta = leer_fecha(a['hasta'], 'hasta') if 'hasta' in a else None
    if desde and hasta and desde > hasta:
        raise FallaTool('invalido', 'La fecha inicial debe ser anterior o igual a la fecha final.')
    if desde:
        qs = qs.filter(fecha_gasto__gte=desde)
    if hasta:
        qs = qs.filter(fecha_gasto__lte=hasta)
    total = qs.count()
    limite = min(_entero(a.get('limite')) or 10, 50)
    gastos = list(qs[:limite])
    if not total:
        mensaje = f'«{proyecto.nombre}» no tiene gastos que coincidan con esos filtros.'
    else:
        suma = sum(gasto.monto for gasto in gastos)
        mensaje = (f'«{proyecto.nombre}» tiene {_cantidad(total, "gasto", "gastos", False)}'
                   + (' (incluidos los archivados)' if incluir_archivados else '')
                   + f'; estos suman ${suma:,.2f}: '
                   + '; '.join(f'«{g.concepto}» ${g.monto:,.2f} ({g.categoria}, {g.fecha_gasto:%d/%m}'
                               f'{", archivado" if g.archivado else ""})' for g in gastos) + '.')
        if total > len(gastos):
            mensaje += f' Te muestro {len(gastos)}; acota los filtros para ver los demás.'
    return ok(mensaje, {'total': total, 'gastos': [
        {'id': gasto.pk, 'concepto': gasto.concepto, 'monto': float(gasto.monto), 'categoria': gasto.categoria,
         'fecha': gasto.fecha_gasto.isoformat(), 'fecha_gasto': gasto.fecha_gasto.isoformat(),
         'evidencia': gasto.evidencia, 'estado': 'archivado' if gasto.archivado else 'activo',
         'usuario': gasto.usuario.nombre_completo, 'detalles': gasto.detalles} for gasto in gastos]})


@tool('consultar_reportes_recientes',
      'Reportes del proyecto o de todos los visibles registrados en los últimos días (7 por defecto). Solo lectura; '
      'no crea reportes ni lista plantillas.',
      {'proyecto': {'type': ['integer', 'string'], 'description': 'Id o nombre; sin indicar, todos los visibles'},
       'dias': {'type': 'integer', 'minimum': 1, 'maximum': 90},
       'limite': {'type': 'integer', 'minimum': 1, 'maximum': 20}},
      modifica=False)
def consultar_reportes_recientes(usuario, a):
    nombre_tool = 'consultar_reportes_recientes'
    proyectos = proyectos_visibles(usuario)
    proyecto = None
    if 'proyecto' in a:
        proyecto = resolver_proyecto(usuario, a['proyecto'], nombre_tool)
        proyectos = proyectos.filter(pk=proyecto.pk)
    dias = min(max(_entero(a.get('dias')) or 7, 1), 90)
    desde = timezone.now() - timedelta(days=dias)
    qs = (Reporte.objects.filter(equipo__proyecto__in=proyectos, fecha_registro__gte=desde)
          .select_related('equipo__proyecto', 'creado_por').order_by('-fecha_registro', '-pk'))
    total = qs.count()
    limite = min(_entero(a.get('limite')) or 10, 20)
    reportes = list(qs[:limite])
    donde = f'En «{proyecto.nombre}»' if proyecto else 'En tus proyectos'
    if not total:
        mensaje = f'{donde} no hay reportes de los últimos {dias} días.'
    else:
        mensaje = (f'{donde} hay {_cantidad(total, "reporte", "reportes", False)} de los últimos {dias} días: '
                   + '; '.join(f'«{r.nombre}» ({r.equipo.nombre}, {r.creado_por.nombre_completo}, '
                               f'{fecha_texto(r.fecha_registro.date())})' for r in reportes) + '.')
        if total > len(reportes):
            mensaje += f' Te muestro {len(reportes)}; acota el proyecto o los días para ver los demás.'
    return ok(mensaje, {'total': total, 'reportes': [
        {'id': reporte.pk, 'nombre': reporte.nombre, 'descripcion': reporte.descripcion,
         'proyecto': reporte.equipo.proyecto.nombre, 'equipo': reporte.equipo.nombre,
         'autor': reporte.creado_por.nombre_completo, 'fecha_registro': reporte.fecha_registro.isoformat(),
         'archivo': reporte.archivo} for reporte in reportes],
        'enlaces': [{'texto': 'Ver reportes', 'ruta': '/reportes'}]})


@tool('consultar_avisos',
      'Avisos propios con filtros de leídos, no leídos, tipo y límite. Solo lectura: no marca nada como leído.',
      {'leida': {'type': 'boolean', 'description': 'true para leídos; false para no leídos; omitir para todos'},
       'tipo': {'type': 'string', 'enum': list(Notificacion.Tipo.values)},
       'limite': {'type': 'integer', 'minimum': 1, 'maximum': 20}},
      modifica=False)
def consultar_avisos(usuario, a):
    nombre_tool = 'consultar_avisos'
    qs = avisos_visibles(usuario).order_by('-fecha_registro', '-pk')
    if 'leida' in a:
        qs = qs.filter(leida=_booleano(a['leida']))
    if 'tipo' in a:
        qs = qs.filter(tipo=leer_opcion(a['tipo'], list(Notificacion.Tipo.values), nombre_tool, 'tipo'))
    total = qs.count()
    limite = min(_entero(a.get('limite')) or 10, 20)
    avisos = list(qs[:limite])
    if not total:
        mensaje = 'No tienes avisos que coincidan con ese filtro.'
    else:
        mensaje = (f'Tienes {_cantidad(total, "aviso", "avisos", False)}: '
                   + '; '.join(f'«{n.mensaje}» ({n.get_tipo_display()}, '
                               f'{"leído" if n.leida else "sin leer"})' for n in avisos) + '.')
        if total > len(avisos):
            mensaje += f' Te muestro {len(avisos)}; ajusta el límite o el filtro para ver los demás.'
    return ok(mensaje, {'total': total, 'avisos': [
        {'id': aviso.pk, 'mensaje': aviso.mensaje, 'tipo': aviso.tipo, 'leida': aviso.leida,
         'fecha_registro': aviso.fecha_registro.isoformat(), 'enlace': aviso.enlace,
         'proyecto': aviso.proyecto.nombre if aviso.proyecto else None} for aviso in avisos]})


@tool('consultar_aprobaciones',
      'Solo líder: peticiones pendientes de sus proyectos y reuniones en estado propuesta, con quién las pidió, qué '
      'pide, cuándo y un resumen. Solo lectura: no aprueba ni rechaza.',
      {'proyecto': {'type': ['integer', 'string'], 'description': 'Id o nombre de un proyecto que lidera'},
       'limite': {'type': 'integer', 'minimum': 1, 'maximum': 20}},
      modifica=False, roles='lider')
def consultar_aprobaciones(usuario, a):
    nombre_tool = 'consultar_aprobaciones'
    proyectos = proyectos_liderados(usuario)
    if not proyectos.exists():
        raise FallaTool('sin_permiso', 'Solo un líder puede consultar las aprobaciones, y no lideras ningún proyecto.')
    if 'proyecto' in a:
        proyecto = resolver_proyecto(usuario, a['proyecto'], nombre_tool)
        if not usuario.es_lider_de(proyecto):
            raise FallaTool('sin_permiso', f'En «{proyecto.nombre}» eres miembro: solo su líder puede consultar '
                                            'las aprobaciones.')
        proyectos = proyectos.filter(pk=proyecto.pk)
    limite = min(_entero(a.get('limite')) or 10, 20)
    ids_proyectos = set(proyectos.values_list('pk', flat=True))
    # El proyecto de la petición sale de su actividad, su reunión o sus parámetros: no basta con que quien la pidió
    # participe en uno de los proyectos liderados (podría pertenecer a varios y la petición ser de otro).
    peticiones_de_proyectos = []
    for peticion in (PeticionAgente.objects.filter(estado=PeticionAgente.Estado.PENDIENTE)
                     .select_related('usuario', 'actividad__proyecto', 'reunion__proyecto')
                     .prefetch_related('usuario__participaciones__proyecto')
                     .order_by('-fecha_registro', '-pk')):
        proyecto_peticion = proyecto_de_peticion(peticion)
        if proyecto_peticion is None:
            # Sin actividad, reunión ni parámetros: solo se puede ubicar si la persona pertenece a un único
            # proyecto de los liderados. Si participa en varios, no se adivina.
            participaciones = [pm.proyecto for pm in peticion.usuario.participaciones.all()
                                if pm.proyecto_id in ids_proyectos]
            if len(participaciones) == 1:
                proyecto_peticion = participaciones[0]
        if proyecto_peticion is not None and proyecto_peticion.pk in ids_proyectos:
            peticiones_de_proyectos.append((peticion, proyecto_peticion))
    reuniones_qs = (Reunion.objects.filter(estado=Reunion.Estado.PROPUESTA, proyecto__in=proyectos)
                    .select_related('proyecto', 'creado_por').order_by('fecha', 'hora', 'pk'))
    total_peticiones, total_reuniones = len(peticiones_de_proyectos), reuniones_qs.count()
    peticiones = [{'id': peticion.pk, 'quien': peticion.usuario.nombre_completo,
                   'que': peticion.get_tipo_display(), 'cuando': peticion.fecha_registro.isoformat(),
                   'resumen': peticion.comando, 'proyecto': proyecto_peticion.nombre}
                  for peticion, proyecto_peticion in peticiones_de_proyectos[:limite]]
    reuniones = [{'id': reunion.pk, 'quien': reunion.creado_por.nombre_completo, 'que': 'Reunión propuesta',
                  'cuando': f'{reunion.fecha.isoformat()} {hora_texto(reunion.hora)}',
                  'resumen': f'«{reunion.titulo}» ({reunion.modalidad})'
                             + (f': {_texto_plano(reunion.notas)}' if reunion.notas else ''),
                  'proyecto': reunion.proyecto.nombre} for reunion in reuniones_qs[:limite]]
    total = total_peticiones + total_reuniones
    if not total:
        mensaje = 'No hay aprobaciones pendientes en tus proyectos.'
    else:
        partes = []
        if total_peticiones:
            partes.append(f'{_cantidad(total_peticiones, "petición pendiente", "peticiones pendientes")}: '
                          + '; '.join(f'«{p["resumen"]}» de {p["quien"]}' for p in peticiones) + '.')
        if total_reuniones:
            partes.append(f'{_cantidad(total_reuniones, "reunión propuesta", "reuniones propuestas")}: '
                          + '; '.join(f'«{r["resumen"]}» de {r["quien"]}' for r in reuniones) + '.')
        mensaje = 'Tienes ' + ' '.join(partes)
        if total > len(peticiones) + len(reuniones):
            mensaje += ' Se muestran las primeras de cada tipo.'
    return ok(mensaje, {'total': total, 'total_peticiones': total_peticiones,
                        'total_reuniones': total_reuniones, 'peticiones': peticiones, 'reuniones': reuniones})


@tool('consultar_banco_memoria', 'Conocimiento fijo del agente, automatizado: campos y preguntas de cada intención, preguntas '
      'frecuentes con su respuesta, permisos por rol y textos de error. Busca por intención, por palabras o por sección. '
      'Indica el proyecto cuando la respuesta dependa del rol.',
      {'intencion': {'type': 'string'}, 'palabras': {'type': 'string'},
       'seccion': {'type': 'string', 'enum': banco.SECCIONES},
       'proyecto': {'type': ['integer', 'string'], 'description': 'Proyecto cuyo rol se usa para la respuesta'}})
def consultar_banco_memoria(usuario, a):
    # El rol es por proyecto: no se usa es_lider global (podría liderar uno y ser miembro en el consultado).
    proyecto = resolver_proyecto(usuario, a.get('proyecto'), 'consultar_banco_memoria', obligatorio=False)
    if proyecto is not None:
        rol = 'lider' if usuario.es_lider_de(proyecto) else 'miembro'
    else:
        # Sin proyecto, solo se responde como líder si lidera todos sus proyectos abiertos; si hay mezcla,
        # se usa la respuesta de miembro para no conceder permisos que no tiene en alguno de ellos.
        roles = set(ProyectoMiembro.objects.filter(usuario=usuario, proyecto__in=proyectos_abiertos(usuario))
                    .values_list('rol', flat=True))
        rol = 'lider' if roles == {'lider'} else 'miembro'
    resultado = banco.consultar(a.get('intencion'), a.get('palabras'), a.get('seccion'), rol)
    if resultado is None:
        raise FallaTool('no_encontrado', que='eso en el banco de memoria',
                        datos={'intenciones': list(banco.banco()['intenciones'])})
    return ok('Banco de memoria', resultado)


# ===================== Asignar actividades =====================

def _funcion_de(persona, proyecto):
    pm = ProyectoMiembro.objects.filter(proyecto=proyecto, usuario=persona).select_related('funcion').first()
    return pm.funcion if pm else None


def _revisar_funcion(a, persona, proyecto, funcion):
    """Si el responsable es de otra función, lo menciona y pregunta si continuar (ignorar_funcion=true)."""
    propia = _funcion_de(persona, proyecto)
    if funcion and propia and propia.pk != funcion.pk and not a.get('ignorar_funcion'):
        raise FallaTool('funcion_distinta', persona=persona.nombre_completo, funcion_persona=propia.nombre,
                        funcion=funcion.nombre, datos={'campo_para_continuar': 'ignorar_funcion'})


def _resolver_funcion(valor, proyecto):
    funciones = list(Funcion.objects.filter(proyecto=proyecto))
    if (pk := _entero(valor)) is not None:
        funcion = next((f for f in funciones if f.pk == pk), None)
    else:
        encontradas = _elegir_por_nombre(valor, funciones, lambda f: [f.nombre])
        if len(encontradas) > 1:
            _ambiguo(encontradas, lambda f: f.nombre, 'funcion')
        funcion = encontradas[0] if encontradas else None
    if not funcion:
        raise FallaTool('no_encontrado', f'No encontré la función «{valor}». Las de «{proyecto.nombre}» son: '
                                         f'{lista(f.nombre for f in funciones) or "ninguna"}.',
                        opciones=[_opcion(f.pk, f.nombre) for f in funciones])
    return funcion


def _pedir_responsable(tool, proyecto, excluir=None, error=None):
    personas = [u for u in miembros_de([proyecto]) if u.is_active and u.pk != excluir]
    opciones = [_opcion(u.pk, u.nombre_completo) for u in personas[:20]]
    if not opciones:
        mensaje = f'No hay integrantes activos disponibles en «{proyecto.nombre}».'
    else:
        mensaje = f'¿A quién se la asigno? Elige a un integrante de «{proyecto.nombre}».'
        if len(personas) > len(opciones):
            mensaje += ' Se muestran los primeros 20 integrantes.'
    faltan(tool, 'responsable', opciones=opciones, mensaje=f'{error} {mensaje}' if error else mensaje)


def _responsable_actividad(valor, proyecto, tool, excluir=None):
    try:
        persona = resolver_persona(valor, [proyecto], 'responsable')
        if not persona.is_active:
            _pedir_responsable(tool, proyecto, excluir, error='Esa persona está inactiva.')
        return persona
    except FallaTool as falla:
        if falla.codigo != 'no_encontrado':
            raise
        _pedir_responsable(tool, proyecto, excluir, error=falla.mensaje)


@tool('preparar_asignar_actividad',
      'Prepara crear una actividad con un solo responsable, o reasignar una existente (actividad + responsable + '
      'reasignar=true). Solo un líder, en los proyectos que lidera. Requiere confirmar_accion.',
      {'proyecto': {'type': ['integer', 'string']},
       'actividad': {'type': ['integer', 'string'], 'description': 'Solo para reasignar una existente'},
       'titulo': {'type': 'string'}, 'descripcion': {'type': 'string'},
       'responsable': {'type': ['integer', 'string'], 'description': 'Id o nombre'},
       'fecha_inicio': {'type': 'string', 'description': 'AAAA-MM-DD o «hoy», «el lunes»… (hoy por defecto)'},
       'fecha_limite': {'type': 'string'}, 'prioridad': {'type': 'string', 'enum': PRIORIDADES},
       'funcion': {'type': ['integer', 'string'], 'description': 'Por defecto, la del responsable'},
       'reasignar': {'type': 'boolean'}, 'ignorar_funcion': {'type': 'boolean'}},
      modifica=True, roles='lider', tipo=PeticionAgente.Tipo.CREAR_ACTIVIDAD)
def preparar_asignar_actividad(usuario, a):
    nombre_tool = 'preparar_asignar_actividad'
    hoy = _hoy()
    if 'actividad' in a:
        # Reasignar también es solo de líder: se busca la actividad únicamente en los proyectos que lidera
        alcance = ([resolver_proyecto(usuario, a['proyecto'], nombre_tool, solo_liderados=True)] if 'proyecto' in a
                   else proyectos_abiertos(usuario).filter(pk__in=proyectos_liderados(usuario).values('pk')))
        actividad = resolver_actividad(a['actividad'], alcance, incluir_terminadas=False)
        proyecto = actividad.proyecto
        if not usuario.es_lider_de(proyecto):
            raise FallaTool('sin_permiso', f'En «{proyecto.nombre}» no eres líder: solo un líder puede reasignar actividades.')
        if 'responsable' not in a:
            _pedir_responsable(nombre_tool, proyecto, excluir=actividad.responsable_id)
        persona = _responsable_actividad(a['responsable'], proyecto, nombre_tool, actividad.responsable_id)
        if persona.pk == actividad.responsable_id:
            raise FallaTool('invalido', f'«{actividad.titulo}» ya es de {persona.nombre_completo}.')
        if not a.get('reasignar'):
            raise FallaTool('ya_asignada', datos={'responsable_actual': actividad.responsable.nombre_completo,
                                                  'campo_para_continuar': 'reasignar'})
        _revisar_funcion(a, persona, proyecto, actividad.funcion)
        resumen = (f'Voy a reasignar «{actividad.titulo}» de {actividad.responsable.nombre_completo} a '
                   f'{persona.nombre_completo}. ¿La reasigno?')
        return Preparacion(resumen, {'modo': 'reasignar', 'actividad': actividad.pk, 'responsable': persona.pk})

    # Solo un líder crea actividades: las opciones son únicamente los proyectos que lidera
    proyecto = resolver_proyecto(usuario, a.get('proyecto'), nombre_tool, solo_liderados=True)
    if not usuario.es_lider_de(proyecto):
        raise FallaTool('sin_permiso', f'En «{proyecto.nombre}» no eres líder: solo un líder puede crear actividades.')
    # Primero se valida lo que sí vino; después se pregunta lo que falta. Así un dato mal escrito no espera al final.
    titulo = str(a['titulo']).strip()[:200] if 'titulo' in a else None
    persona = _responsable_actividad(a['responsable'], proyecto, nombre_tool) if 'responsable' in a else None
    inicio = leer_fecha(a['fecha_inicio'], 'fecha_inicio') if 'fecha_inicio' in a else hoy
    limite = leer_fecha(a['fecha_limite'], 'fecha_limite') if 'fecha_limite' in a else None
    if limite is not None and limite < hoy:
        pregunta = 'La fecha límite ya pasó. ¿Para cuándo debe estar lista?'
        raise FallaTool('fecha_pasada', pregunta, faltantes=[{'campo': 'fecha_limite', 'pregunta': pregunta}])
    prioridad = leer_opcion(a['prioridad'], PRIORIDADES, nombre_tool, 'prioridad') if 'prioridad' in a else None
    if vacios := [c for c in ('titulo', 'responsable', 'fecha_limite', 'prioridad') if c not in a]:
        if vacios[0] == 'responsable':
            _pedir_responsable(nombre_tool, proyecto)
        faltan(nombre_tool, *vacios)
    if 'funcion' in a:
        funcion = _resolver_funcion(a['funcion'], proyecto)
        _revisar_funcion(a, persona, proyecto, funcion)
    else:
        funcion = _funcion_de(persona, proyecto)
        if not funcion:
            faltan(nombre_tool, 'funcion', opciones=[_opcion(f.pk, f.nombre) for f in proyecto.funciones.all()])
    datos = {'titulo': titulo, 'descripcion': a.get('descripcion'), 'fecha_inicio': inicio,
             'fecha_limite': limite, 'prioridad': prioridad, 'responsable': persona.pk, 'proyecto': proyecto.pk,
             'funcion': funcion.pk}
    _validar(ActividadSerializer, datos)
    resumen = (f'Voy a crear la actividad «{datos["titulo"]}» en «{proyecto.nombre}», asignada a {persona.nombre_completo}, '
               f'del {inicio:%d/%m} al {limite:%d/%m}, prioridad {prioridad}, función {funcion.nombre}. ¿La asigno?')
    return Preparacion(resumen, {'modo': 'crear', **datos, 'fecha_inicio': inicio.isoformat(),
                                 'fecha_limite': limite.isoformat()})


@ejecutor('preparar_asignar_actividad')
def ejecutar_asignar_actividad(lider, p):
    if p['modo'] == 'reasignar':
        actividad = Actividad.objects.select_related('proyecto').get(pk=p['actividad'])
        persona = Usuario.objects.get(pk=p['responsable'])
        if not lider.es_lider_de(actividad.proyecto):
            raise FallaTool('sin_permiso', f'En «{actividad.proyecto.nombre}» solo un líder puede reasignar actividades.')
        procedimientos.reasignar_actividad(actividad, persona, lider)
        return {'mensaje': f'Listo. «{actividad.titulo}» ahora es de {persona.nombre_completo} y será notificado.',
                'actividad': actividad, 'datos': {'actividad': actividad.pk}}
    datos = {k: v for k, v in p.items() if k != 'modo'}
    serializer = _validar(ActividadSerializer, datos)
    if not lider.es_lider_de(serializer.validated_data['proyecto']):
        raise FallaTool('sin_permiso', f'En «{serializer.validated_data["proyecto"].nombre}» solo un líder puede crear '
                                       'actividades.')
    with traducir_errores():
        actividad = serializer.save(creado_por=lider)
    return {'mensaje': f'Listo. La actividad fue asignada y {actividad.responsable.nombre_completo} será notificado.',
            'actividad': actividad, 'datos': {'actividad': actividad.pk}}


# ===================== Estado de actividades =====================

@tool('preparar_estado_actividad', 'Prepara cambiar el estado de una actividad (las propias; el líder, cualquiera del '
      'proyecto). Terminarla requiere al menos un entregable. Requiere confirmar_accion.',
      {'actividad': {'type': ['integer', 'string']}, 'estado': {'type': 'string', 'enum': ESTADOS_ACTIVIDAD}},
      requeridos=['actividad', 'estado'], modifica=True, tipo=PeticionAgente.Tipo.ESTADO_ACTIVIDAD)
def preparar_estado_actividad(usuario, a):
    actividad = resolver_actividad(a['actividad'], proyectos_abiertos(usuario))
    estado = leer_opcion(a['estado'], ESTADOS_ACTIVIDAD, 'preparar_estado_actividad', 'estado')
    if actividad.responsable_id != usuario.pk and not usuario.es_lider_de(actividad.proyecto):
        raise FallaTool('sin_permiso', 'Solo el responsable o un líder del proyecto pueden cambiar su estado.')
    if actividad.estado == estado:
        raise FallaTool('invalido', f'«{actividad.titulo}» ya está {ESTADO_TEXTO[estado]}.')
    if estado == Actividad.Estado.TERMINADA and not actividad.entregables.exists():
        raise FallaTool('sin_entregables')
    return Preparacion(f'Voy a marcar «{actividad.titulo}» como {ESTADO_TEXTO[estado]}. ¿Confirmas?',
                       {'actividad': actividad.pk, 'estado': estado})


@ejecutor('preparar_estado_actividad')
def ejecutar_estado_actividad(usuario, p):
    actividad = Actividad.objects.get(pk=p['actividad'])
    procedimientos.cambiar_estado_actividad(actividad, usuario, p['estado'])
    return {'mensaje': f'Listo. «{actividad.titulo}» quedó {ESTADO_TEXTO[p["estado"]]}.', 'actividad': actividad}


# ===================== Avisos y correos =====================

def _comparten_proyecto(usuario, persona):
    return proyectos_abiertos(usuario).filter(miembros__usuario=persona)


def _es_urgente(usuario, persona):
    """El miembro solo envía avisos de emergencia: van marcados como urgentes y con copia al líder."""
    return not _comparten_proyecto(usuario, persona).filter(pk__in=proyectos_liderados(usuario).values('pk')).exists()


@tool('preparar_aviso', 'Prepara un aviso en la aplicación, un correo o ambos para un integrante de los proyectos del '
      'usuario, con el texto indicado. El miembro solo lo usa en emergencias: va como aviso urgente con copia al '
      'líder. Requiere confirmar_accion.',
      {'destinatario': {'type': ['integer', 'string']}, 'mensaje': {'type': 'string'},
       'canal': {'type': 'string', 'enum': CANALES}, 'proyecto': {'type': ['integer', 'string']}},
      modifica=True, roles='lider; miembro solo urgentes (con copia al líder)', tipo=PeticionAgente.Tipo.ENVIAR_AVISO)
def preparar_aviso(usuario, a):
    nombre_tool = 'preparar_aviso'
    proyectos = [resolver_proyecto(usuario, a['proyecto'], nombre_tool)] if 'proyecto' in a else proyectos_abiertos(usuario)
    # Valida lo que vino antes de preguntar lo que falta
    persona = resolver_persona(a['destinatario'], proyectos, 'destinatario') if 'destinatario' in a else None
    canal = leer_opcion(a['canal'], CANALES, nombre_tool, 'canal') if 'canal' in a else None
    texto = str(a['mensaje']).strip() if 'mensaje' in a else None
    if texto is not None and not texto:
        faltan(nombre_tool, 'mensaje')
    if vacios := [c for c in ('destinatario', 'mensaje', 'canal') if c not in a]:
        faltan(nombre_tool, *vacios)
    if persona.pk == usuario.pk:
        raise FallaTool('invalido', 'No puedes enviarte un aviso a ti mismo.')
    urgente = _es_urgente(usuario, persona)
    como = {'aviso': 'El aviso', 'correo': 'El correo', 'ambos': 'El aviso y el correo'}[canal]
    nota = ' Como eres miembro, irá como aviso urgente y el líder recibirá una copia.' if urgente else ''
    return Preparacion(f'{como} para {persona.nombre_completo} dirá: «{texto}».{nota} ¿Lo envío?',
                       {'destinatario': persona.pk, 'mensaje': texto, 'canal': canal})


@ejecutor('preparar_aviso')
def ejecutar_aviso(usuario, p):
    persona = Usuario.objects.get(pk=p['destinatario'])
    compartidos = _comparten_proyecto(usuario, persona)
    if not compartidos.exists():
        raise FallaTool('sin_permiso', 'Solo puedes enviar avisos a personas de tus proyectos.')
    urgente = _es_urgente(usuario, persona)
    marca = 'Urgente · ' if urgente else ''
    mensaje = f'{marca}{usuario.nombre_completo}: {p["mensaje"]}'
    if p['canal'] in ('aviso', 'ambos'):
        Notificacion.objects.create(usuario=persona, tipo=Notificacion.Tipo.AVISO, mensaje=mensaje)
    if urgente:
        lideres = (Usuario.objects.filter(participaciones__proyecto__in=compartidos, participaciones__rol='lider')
                   .exclude(pk__in=[usuario.pk, persona.pk]).distinct())
        Notificacion.objects.bulk_create([Notificacion(
            usuario=lider, tipo=Notificacion.Tipo.AVISO,
            mensaje=f'{usuario.nombre_completo} envió un aviso urgente a {persona.nombre_completo}: «{p["mensaje"]}»')
            for lider in lideres])
    if p['canal'] in ('correo', 'ambos'):
        asunto = f'{"Aviso urgente" if urgente else "Aviso"} de {usuario.nombre_completo}'
        if not correo.enviar(persona.correo, asunto,
                             [f'{usuario.nombre_completo} te envió este aviso por medio de Tmo-T AI:'],
                             nombre=persona.nombre_pila, datos=[('Mensaje', p['mensaje'])],
                             boton=("Abrir T'MO", correo.enlace('/')), urgente=urgente,
                             motivo=f"Recibes este correo porque {usuario.nombre_completo} te envió un aviso en T'MO."):
            enviado = ' El aviso en la aplicación sí se envió.' if p['canal'] == 'ambos' else ''
            return {'mensaje': banco.error('correo_fallido') + enviado, 'codigo': 'correo_fallido',
                    'datos': {'aviso_enviado': p['canal'] == 'ambos'}}
        Notificacion.objects.create(usuario=persona, tipo=Notificacion.Tipo.AVISO, mensaje=mensaje,
                                    canal=Notificacion.Canal.CORREO, leida=True)
    enviado = {'aviso': 'Aviso enviado.', 'correo': 'Correo enviado.', 'ambos': 'Aviso y correo enviados.'}[p['canal']]
    return {'mensaje': enviado + (' El líder recibió una copia.' if urgente else '')}


# ===================== Reuniones =====================

def _participantes(valor, proyecto):
    if isinstance(valor, str) and normalizar(valor) in TODOS:
        return miembros_de([proyecto])
    personas = []
    for parte in _lista_ids(valor):
        if isinstance(parte, str) and normalizar(parte) in TODOS:
            return miembros_de([proyecto])
        personas.append(resolver_persona(parte, [proyecto], 'participantes'))
    return list({p.pk: p for p in personas}.values())


@tool('preparar_reunion', 'Prepara una reunión: el líder la agenda; el miembro la propone y queda pendiente hasta que '
      'el líder la apruebe. Revisa conflictos de horario. Requiere confirmar_accion.',
      {'proyecto': {'type': ['integer', 'string']}, 'titulo': {'type': 'string'},
       'fecha': {'type': 'string', 'description': 'AAAA-MM-DD o «el jueves», «mañana»…'},
       'hora': {'type': 'string', 'description': 'HH:MM o «a las 4 de la tarde»'},
       'modalidad': {'type': 'string', 'enum': MODALIDADES},
       'participantes': {'type': ['array', 'string'], 'items': {'type': ['integer', 'string']},
                         'description': 'Ids o nombres, o «todos» para todo el equipo'},
       'notas': {'type': 'string'}},
      modifica=True, roles='lider agenda; miembro propone', tipo=PeticionAgente.Tipo.AGENDAR_REUNION)
def preparar_reunion(usuario, a):
    nombre_tool = 'preparar_reunion'
    proyecto = resolver_proyecto(usuario, a.get('proyecto'), nombre_tool)
    # Valida lo que vino antes de preguntar lo que falta
    fecha = leer_fecha(a['fecha'], 'fecha') if 'fecha' in a else None
    hora = leer_hora(a['hora']) if 'hora' in a else None
    modalidad = leer_opcion(a['modalidad'], MODALIDADES, nombre_tool, 'modalidad') if 'modalidad' in a else None
    personas = _participantes(a['participantes'], proyecto) if 'participantes' in a else None
    if vacios := [c for c in ('fecha', 'hora', 'modalidad', 'participantes') if c not in a]:
        faltan(nombre_tool, *vacios)
    if timezone.make_aware(datetime.combine(fecha, hora)) < timezone.now():
        # Se queda a medias en la fecha: la siguiente respuesta («el viernes», «a las 5») la completa
        campo = 'hora' if fecha == _hoy() else 'fecha'
        pregunta = (f'Entendí {fecha_texto(fecha)} a las {hora_texto(hora)} y eso ya pasó. '
                    + ('¿A qué otra hora?' if campo == 'hora' else '¿Qué otro día?'))
        raise FallaTool('fecha_pasada', pregunta, faltantes=[{'campo': campo, 'pregunta': pregunta}])
    ids = list(dict.fromkeys([usuario.pk, *(p.pk for p in personas)]))
    choque = (Reunion.objects.filter(fecha=fecha, hora=hora, estado__in=[Reunion.Estado.APROBADA, Reunion.Estado.PROPUESTA])
              .filter(Q(proyecto=proyecto) | Q(participantes__usuario__in=ids)).first())
    if choque:
        pregunta = f'Ya hay una reunión («{choque.titulo}») {fecha_texto(fecha)} a las {hora_texto(hora)}. ¿A qué otra hora?'
        raise FallaTool('conflicto_horario', pregunta, faltantes=[{'campo': 'hora', 'pregunta': pregunta}],
                        datos={'reunion': choque.titulo})
    titulo = str(a.get('titulo') or 'Reunión de equipo').strip()[:200]
    datos = {'titulo': titulo, 'fecha': fecha.isoformat(), 'hora': hora.strftime('%H:%M'), 'modalidad': modalidad,
             'notas': a.get('notas'), 'proyecto': proyecto.pk, 'participantes': ids}
    _validar(ReunionSerializer, datos)
    lider = usuario.es_lider_de(proyecto)
    otros = [p for p in personas if p.pk != usuario.pk]
    if len(otros) > 2:
        con = f'con los {len(ids)} integrantes'
    else:
        con = f'con {lista(p.nombre_completo for p in otros)}' if otros else 'sin más participantes'

    cuando = f'{fecha_texto(fecha)} a las {hora_texto(hora)}, {modalidad}, {con}'
    resumen = (f'Agendo «{titulo}» {cuando}. ¿Confirmas?' if lider else
               f'Propongo «{titulo}» {cuando}. Quedará pendiente hasta que el líder la apruebe. ¿La propongo?')
    # La reunión del miembro se crea al confirmar y nace como propuesta (el líder la aprueba en el calendario)
    return Preparacion(resumen, datos, aprueba_lider=not lider)


@ejecutor('preparar_reunion')
def ejecutar_reunion(usuario, p):
    serializer = _validar(ReunionSerializer, p)
    if serializer.validated_data['proyecto'] not in proyectos_visibles(usuario):
        raise FallaTool('sin_permiso', 'No tienes acceso a ese proyecto.')
    with traducir_errores():
        # Un trigger decide el estado: aprobada si la crea un líder (avisa a los participantes), propuesta si no
        reunion = serializer.save(creado_por=usuario)
    if reunion.estado == Reunion.Estado.PROPUESTA:
        mensaje = 'Listo. Propuse la reunión; el líder la aprueba o la rechaza desde el calendario.'
    else:
        mensaje = 'Reunión agendada y participantes notificados.'
    return {'mensaje': mensaje, 'reunion': reunion, 'datos': {'reunion': reunion.pk, 'estado': reunion.estado}}


# ===================== Minutas (solo lectura) =====================

def _inicio_reunion(reunion):
    return timezone.make_aware(datetime.combine(reunion.fecha, reunion.hora))


def resolver_reunion(usuario, a, tool):
    """Reunión aprobada de los proyectos del usuario por id, título o fecha; sin indicar, pregunta cuál."""
    qs = (Reunion.objects.filter(proyecto__in=proyectos_abiertos(usuario), estado=Reunion.Estado.APROBADA)
          .select_related('proyecto').order_by('-fecha', '-hora'))
    if 'fecha' in a:
        qs = qs.filter(fecha=leer_fecha(a['fecha'], 'fecha'))
    valor = a.get('reunion')
    if valor is not None and (pk := _entero(valor)) is not None:
        reunion = qs.filter(pk=pk).first()
        if not reunion:
            raise FallaTool('no_encontrado', que='esa reunión aprobada en tus proyectos')
        return reunion
    candidatas = list(qs[:30])
    if valor is not None:
        candidatas = _elegir_por_nombre(valor, candidatas, lambda r: [r.titulo])
    if len(candidatas) == 1:
        return candidatas[0]

    def texto(r):
        return f'{r.titulo} ({fecha_texto(r.fecha)} a las {hora_texto(r.hora)})'
    if not candidatas:
        raise FallaTool('no_encontrado', 'No encontré una reunión aprobada con esos datos; la minuta es de una reunión '
                                         'agendada en el calendario.')
    if valor is not None or 'fecha' in a:
        _ambiguo(candidatas, texto, 'reunion')
    faltan(tool, 'reunion', opciones=[_opcion(r.pk, texto(r)) for r in candidatas[:MAX_OPCIONES]])


def _fila_reunion(reunion):
    return {'id': reunion.pk, 'titulo': reunion.titulo, 'fecha': reunion.fecha.isoformat(),
            'hora': reunion.hora.strftime('%H:%M'), 'proyecto': reunion.proyecto.nombre}


def _cuando_reunion(reunion):
    return f'{fecha_texto(reunion.fecha)} a las {hora_texto(reunion.hora)}, «{reunion.proyecto.nombre}»'


@tool('consultar_minutas_pendientes',
      'Consulta de solo lectura: reuniones aprobadas que ya pasaron y todavía no tienen minuta. Filtra por proyecto, '
      'reunión o periodo. No crea ni modifica nada.',
      {'proyecto': {'type': ['integer', 'string']},
       'reunion': {'type': ['integer', 'string'], 'description': 'Id o título de una reunión concreta'},
       'fecha': {'type': 'string', 'description': 'Fecha de la reunión, p. ej. «hoy»'},
       'desde': {'type': 'string', 'description': 'Fecha inicial inclusiva (AAAA-MM-DD)'},
       'hasta': {'type': 'string', 'description': 'Fecha final inclusiva (AAAA-MM-DD)'},
       'periodo': {'type': 'string', 'enum': list(consultas.PERIODOS)},
       'limite': {'type': 'integer', 'minimum': 1, 'maximum': 20}},
      modifica=False)
def consultar_minutas_pendientes(usuario, a):
    nombre_tool = 'consultar_minutas_pendientes'
    if 'reunion' in a or 'fecha' in a:
        reunion = resolver_reunion(usuario, a, nombre_tool)
        if _inicio_reunion(reunion) > timezone.now():
            return ok(f'«{reunion.titulo}» todavía no ha pasado ({_cuando_reunion(reunion)}); su minuta se revisa '
                      f'después de la reunión.', {'total': 0, 'reuniones': []})
        if Minuta.objects.filter(equipo__proyecto=reunion.proyecto_id,
                                 fecha_inicio=_inicio_reunion(reunion)).exists():
            return ok(f'«{reunion.titulo}» ya tiene minuta.', {'total': 0, 'reuniones': []})
        return ok(f'Falta la minuta de «{reunion.titulo}» ({_cuando_reunion(reunion)}).',
                  {'total': 1, 'reuniones': [_fila_reunion(reunion)]})

    proyectos = proyectos_visibles(usuario)
    if 'proyecto' in a:
        proyecto = resolver_proyecto(usuario, a['proyecto'], nombre_tool)
        proyectos = proyectos.filter(pk=proyecto.pk)
    qs = (Reunion.objects.filter(proyecto__in=proyectos, estado=Reunion.Estado.APROBADA)
          .select_related('proyecto'))
    hoy = timezone.localdate()
    desde = leer_fecha(a['desde'], 'desde') if 'desde' in a else None
    hasta = leer_fecha(a['hasta'], 'hasta') if 'hasta' in a else None
    if a.get('periodo') and a['periodo'] != 'todo':
        pdesde, phasta = consultas.rango_periodo(a['periodo'])
        desde = desde or pdesde
        hasta = hasta or phasta
    if desde and hasta and desde > hasta:
        raise FallaTool('invalido', 'La fecha inicial debe ser anterior o igual a la fecha final.')
    if desde:
        qs = qs.filter(fecha__gte=desde)
    if hasta:
        qs = qs.filter(fecha__lte=hasta)
    qs = qs.filter(fecha__lte=min(hasta, hoy) if hasta else hoy)
    limite = min(int(a.get('limite') or 5), 20)
    pendientes, total = [], 0
    for reunion in qs.order_by('-fecha', '-hora')[:100]:
        if Minuta.objects.filter(equipo__proyecto=reunion.proyecto_id,
                                 fecha_inicio=_inicio_reunion(reunion)).exists():
            continue
        total += 1
        if len(pendientes) < limite:
            pendientes.append(reunion)
    if not total:
        if not qs.exists():
            return ok('No hay reuniones aprobadas en ese periodo.', {'total': 0, 'reuniones': []})
        return ok('No faltan minutas: todas las reuniones aprobadas de ese periodo ya tienen la suya.',
                  {'total': 0, 'reuniones': []})
    filas = [_fila_reunion(r) for r in pendientes]
    detalle = '; '.join(f'«{r.titulo}» ({_cuando_reunion(r)})' for r in pendientes)
    if total == 1:
        mensaje = f'Falta la minuta de {detalle}.'
    else:
        mensaje = f'Faltan {total} minutas: {detalle}.'
        if total > len(pendientes):
            mensaje += f' Te muestro {len(pendientes)}; acota por proyecto o fecha para ver el resto.'
    return ok(mensaje, {'total': total, 'reuniones': filas})


# ===================== Incidentes =====================

@tool('preparar_incidente', 'Prepara el registro de un incidente asociado a una actividad. Para prioridad alta o '
      'urgente pregunta si avisa al líder por correo (avisar_lider). La evidencia se sube después en la web. '
      'Requiere confirmar_accion.',
      {'actividad': {'type': ['integer', 'string']}, 'descripcion': {'type': 'string', 'description': 'El problema'},
       'prioridad': {'type': 'string', 'enum': PRIORIDADES},
       'nombre': {'type': 'string', 'description': 'Título corto; por defecto, el inicio de la descripción'},
       'detalle': {'type': 'string'}, 'avisar_lider': {'type': 'boolean'}, 'equipo': {'type': ['integer', 'string']}},
      modifica=True, tipo=PeticionAgente.Tipo.REGISTRAR_INCIDENTE)
def preparar_incidente(usuario, a):
    nombre_tool = 'preparar_incidente'
    # Valida lo que vino antes de preguntar lo que falta
    actividad = resolver_actividad(a['actividad'], proyectos_abiertos(usuario)) if 'actividad' in a else None
    prioridad = leer_opcion(a['prioridad'], PRIORIDADES, nombre_tool, 'prioridad') if 'prioridad' in a else None
    descripcion = str(a['descripcion']).strip() if 'descripcion' in a else None
    if descripcion is not None and not descripcion:
        faltan(nombre_tool, 'descripcion')
    equipo = (resolver_equipo(usuario, a['equipo'], actividad.proyecto, nombre_tool)
              if actividad is not None and 'equipo' in a else None)
    if vacios := [c for c in ('actividad', 'descripcion', 'prioridad') if c not in a]:
        faltan(nombre_tool, *vacios)
    if prioridad in ('alta', 'urgente') and 'avisar_lider' not in a:
        faltan(nombre_tool, 'avisar_lider')
    if equipo is None:
        equipo = resolver_equipo(usuario, a.get('equipo'), actividad.proyecto, nombre_tool)
    nombre = str(a.get('nombre') or descripcion).strip()
    nombre = nombre if len(nombre) <= 80 else nombre[:77].rsplit(' ', 1)[0] + '…'
    datos = {'nombre': nombre, 'descripcion': descripcion, 'contenido': a.get('detalle'), 'prioridad': prioridad,
             'equipo': equipo.pk, 'actividad': actividad.pk}
    _validar(IncidenteSerializer, datos)
    aviso = ' y avisaré al líder por correo' if a.get('avisar_lider') else ''
    return Preparacion(_texto(
        f'Registraré el incidente «{nombre}», en la actividad «{actividad.titulo}», prioridad '
        f'{prioridad}{aviso}. La evidencia puedes subirla después desde la web. ¿Lo registro?',
        f'Registraré el incidente «{nombre}», en la actividad «{actividad.titulo}», prioridad '
        f'{prioridad}{aviso}. La evidencia no se puede adjuntar por voz; dejaré un recordatorio para subirla. '
        f'¿Lo registro?'),
        {**datos, 'avisar_lider': bool(a.get('avisar_lider'))})


def _recordar_evidencia(incidente, usuario):
    """Avisa a quien reportó y a los líderes que falta la evidencia. Se repite a diario mientras siga faltando."""
    destinatarios = {usuario.pk: usuario}
    for lider in (Usuario.objects.filter(participaciones__proyecto=incidente.equipo.proyecto,
                                         participaciones__rol='lider')):
        destinatarios.setdefault(lider.pk, lider)
    mensaje = f'Falta subir la evidencia del incidente «{incidente.nombre}».'
    Notificacion.objects.bulk_create([
        Notificacion(usuario=persona, tipo=Notificacion.Tipo.INCIDENTE, mensaje=mensaje,
                     enlace=f'/incidentes?incidente={incidente.pk}', proyecto_id=incidente.equipo.proyecto_id)
        for persona in destinatarios.values()
    ])
    Incidente.objects.filter(pk=incidente.pk).update(ultimo_recordatorio=timezone.now())


@ejecutor('preparar_incidente')
def ejecutar_incidente(usuario, p):
    datos = {k: v for k, v in p.items() if k != 'avisar_lider'}
    serializer = _validar(IncidenteSerializer, datos)
    if serializer.validated_data['equipo'].proyecto not in proyectos_visibles(usuario):
        raise FallaTool('sin_permiso', 'No tienes acceso a ese equipo.')
    with traducir_errores():
        # El trigger avisa en la aplicación a los líderes del proyecto
        incidente = serializer.save(reportado_por=usuario)
    if not incidente.evidencia:
        _recordar_evidencia(incidente, usuario)
    # El incidente se registra sin evidencia (la web sí la exige); el agente debe recordar que falta subirla.
    falta_evidencia = '' if incidente.evidencia else _texto(
        ' Falta subir la evidencia; puedes hacerlo desde la web.',
        ' Falta subir la evidencia; te dejaré un recordatorio.')
    mensaje = _texto('Incidente registrado; el líder ya fue avisado en la aplicación.',
                     'Incidente registrado; el líder ya fue avisado.') + falta_evidencia
    if p.get('avisar_lider'):
        lideres = Usuario.objects.filter(participaciones__proyecto=incidente.equipo.proyecto,
                                         participaciones__rol='lider').exclude(pk=usuario.pk)
        datos = [('Incidente', incidente.nombre), ('Prioridad', incidente.prioridad),
                 ('Actividad', incidente.actividad.titulo), ('Reportó', usuario.nombre_completo),
                 ('Descripción', incidente.descripcion)]
        enviados = [correo.enviar(lider.correo, 'Incidente reportado',
                                  ['Se reportó un incidente en un proyecto que lideras.'],
                                  nombre=lider.nombre_pila, datos=datos,
                                  boton=('Ver incidentes', correo.enlace('/incidentes')),
                                  motivo="Recibes este correo porque eres líder del proyecto en T'MO.")
                    for lider in lideres]
        mensaje = _texto(
            'Incidente registrado y el líder fue avisado por correo.' if enviados and all(enviados) else
            'Incidente registrado. No pude enviar el correo al líder, pero ya tiene el aviso en la aplicación.',
            'Incidente registrado y el líder fue avisado por correo.' if enviados and all(enviados) else
            'Incidente registrado. No pude enviar el correo al líder, pero ya tiene el aviso.') + falta_evidencia
    return {'mensaje': mensaje, 'actividad': incidente.actividad, 'datos': {'incidente': incidente.pk}}


def resolver_incidente(usuario, valor):
    qs = Incidente.objects.filter(equipo__proyecto__in=proyectos_abiertos(usuario)).select_related('equipo__proyecto')
    if (pk := _entero(valor)) is not None:
        incidente = qs.filter(pk=pk).first()
        if not incidente:
            raise FallaTool('no_encontrado', que='ese incidente en tus proyectos')
        return incidente
    encontrados = _elegir_por_nombre(valor, list(qs), lambda i: [i.nombre])
    if not encontrados:
        raise FallaTool('no_encontrado', que=f'un incidente llamado «{valor}»')
    if len(encontrados) > 1:
        _ambiguo(encontrados, lambda i: i.nombre, 'incidente')
    return encontrados[0]


@tool('preparar_estado_incidente', 'Prepara cambiar el estado de un incidente (abierto, en_atencion, resuelto). Solo '
      'líder del proyecto. Requiere confirmar_accion.',
      {'incidente': {'type': ['integer', 'string']}, 'estado': {'type': 'string', 'enum': ESTADOS_INCIDENTE}},
      requeridos=['incidente', 'estado'], modifica=True, roles='lider', tipo=PeticionAgente.Tipo.ESTADO_INCIDENTE)
def preparar_estado_incidente(usuario, a):
    incidente = resolver_incidente(usuario, a['incidente'])
    estado = leer_opcion(a['estado'], ESTADOS_INCIDENTE, 'preparar_estado_incidente', 'estado')
    if not usuario.es_lider_de(incidente.equipo.proyecto):
        raise FallaTool('sin_permiso', f'En «{incidente.equipo.proyecto.nombre}» solo un líder puede cambiar el estado '
                                       'de un incidente.')
    if incidente.estado == estado:
        raise FallaTool('invalido', f'El incidente «{incidente.nombre}» ya está {ESTADO_TEXTO[estado]}.')
    return Preparacion(f'Voy a cambiar el incidente «{incidente.nombre}» a {ESTADO_TEXTO[estado]}. ¿Confirmas?',
                       {'incidente': incidente.pk, 'estado': estado})


@ejecutor('preparar_estado_incidente')
def ejecutar_estado_incidente(lider, p):
    incidente = Incidente.objects.select_related('actividad').get(pk=p['incidente'])
    procedimientos.cambiar_estado_incidente(incidente, lider, p['estado'])
    return {'mensaje': f'Listo. El incidente «{incidente.nombre}» quedó {ESTADO_TEXTO[p["estado"]]} y quien lo reportó '
                       'será notificado.', 'actividad': incidente.actividad}


# ===================== Confirmar o cancelar =====================

@tool('confirmar_accion', 'Ejecuta la acción preparada después de que el usuario dijo que sí.',
      {'accion_id': {'type': 'string'}}, requeridos=['accion_id'], modifica=True)
def confirmar_accion(usuario, a):
    return confirmar(usuario, a['accion_id'])


@tool('cancelar_accion', 'Descarta la acción preparada cuando el usuario dice «cancela» o que no.',
      {'accion_id': {'type': 'string'}}, requeridos=['accion_id'])
def cancelar_accion(usuario, a):
    accion = _accion(usuario, a['accion_id'])
    proyecto = eventos_oficina.proyecto_de_parametros(usuario, accion.parametros)
    accion.delete()
    eventos_oficina.emitir(usuario, 'cancelado', tipo=accion.tool, proyecto=proyecto)
    return ok('Listo, cancelé la acción.')
