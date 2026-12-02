"""Sugerencias en tiempo real y atajos de Tmo-T AI (banco_memoria.yaml: atajos, dinamicas y siguientes).

Todo se resuelve sin modelo:

- `para_usuario` arma una sola vez la lista completa de sugerencias del usuario: los atajos de su rol más las
  plantillas dinámicas con sus datos. La web la filtra en cada tecla sin pedir nada al servidor, con las `claves` ya
  normalizadas.
- `atajo_de_texto` reconoce un mensaje escrito igual a un atajo (también sin importar los espacios), o que contiene
  una frase inconfundible, y regresa qué hacer. Así se responde sin llamar a la IA.
- `resolver` convierte el id de una sugerencia elegida («vence_semana» o «terminar_actividad:45») en la tool y sus
  argumentos. La tool vuelve a validar los permisos, así que un id manipulado no da más acceso.
- `siguientes` propone los pasos que suelen seguir después de cada tool.
"""
import re
from datetime import datetime, timedelta

from django.utils import timezone

from actividades.models import Actividad
from comun.api import proyectos_liderados
from documentos.models import Minuta
from incidentes.models import Incidente
from proyectos.models import ProyectoMiembro
from reuniones.models import Reunion

from .banco import banco
from .canal import es_voz
from .interprete import normalizar, proyectos_abiertos

POR_PLANTILLA = 8  # filas por plantilla dinámica (la web muestra pocas; las demás sirven al escribir)
MAX_SIGUIENTES = 3
CORTESIA = re.compile(r'\b(por favor|porfa|porfavor|oye|tmo t ai|tmo t|tmo|ai|hey|plis|please)\b')
DIRECTA_ID = re.compile(r'^[a-z_]+(:\d+)?$')


def _rol(usuario, proyecto=None):
    """Rol en el proyecto activo si se conoce (los roles son por proyecto); si no, si lidera alguno."""
    if isinstance(proyecto, int):
        from comun.api import proyectos_visibles
        objetivo = proyectos_visibles(usuario).filter(pk=proyecto).first()
        if objetivo:
            return 'lider' if usuario.es_lider_de(objetivo) else 'miembro'
    return 'lider' if usuario.es_lider else 'miembro'


def _limpio(texto):
    return re.sub(r'\s+', ' ', CORTESIA.sub(' ', normalizar(texto))).strip()


def _permitido(dato, rol):
    return rol in dato.get('roles', ['lider', 'miembro'])


def _texto_de(valor, rol):
    return valor.get(rol, valor.get('miembro')) if isinstance(valor, dict) else valor


def _tipo(dato):
    from . import tools
    if dato.get('respuesta'):
        return 'respuesta'
    if dato.get('modo') == 'completar' or not dato.get('tool'):
        return 'completar'
    return 'accion' if tools.TOOLS[dato['tool']].modifica else 'consulta'


def _sugerencia(id_, texto, dato, frases=()):
    claves = ' | '.join(dict.fromkeys(normalizar(t) for t in (texto, *frases)))
    return {'id': id_, 'texto': texto, 'modo': 'completar' if _tipo(dato) == 'completar' else 'enviar',
            'tipo': _tipo(dato), 'claves': claves}


# ===================== Fuentes de las plantillas dinámicas =====================

def _actividades(usuario, estados):
    return (Actividad.objects.filter(responsable=usuario, proyecto__in=proyectos_abiertos(usuario), estado__in=estados)
            .order_by('fecha_limite', 'id').values('id', 'titulo')[:POR_PLANTILLA])


def _reuniones_sin_minuta(usuario):
    ahora = timezone.localtime()
    hoy = ahora.date()
    filas = []
    reuniones = (Reunion.objects.filter(participantes__usuario=usuario, estado=Reunion.Estado.APROBADA,
                                        fecha__range=(hoy - timedelta(days=7), hoy))
                 .order_by('-fecha', '-hora').distinct()[:POR_PLANTILLA])
    for r in reuniones:
        inicio = timezone.make_aware(datetime.combine(r.fecha, r.hora))
        if inicio <= ahora and not Minuta.objects.filter(equipo__proyecto=r.proyecto_id, fecha_inicio=inicio).exists():
            filas.append({'id': r.pk, 'titulo': r.titulo})
    return filas


def _integrantes(usuario):
    filas = (ProyectoMiembro.objects.filter(proyecto__in=proyectos_abiertos(usuario)).exclude(usuario=usuario)
             .select_related('usuario').order_by('usuario__nombre_pila', 'usuario__pri_ape'))
    vistos = {}
    for m in filas:
        vistos.setdefault(m.usuario_id, {'id': m.usuario_id, 'nombre': m.usuario.nombre_completo})
    return list(vistos.values())[:POR_PLANTILLA * 2]


def _incidentes_abiertos(usuario):
    return (Incidente.objects.filter(equipo__proyecto__in=proyectos_liderados(usuario))
            .exclude(estado=Incidente.Estado.RESUELTO).order_by('-fecha_registro').values('id', 'nombre')[:POR_PLANTILLA])


FUENTES = {
    'mis_actividades_en_proceso': lambda u: _actividades(u, [Actividad.Estado.EN_PROCESO]),
    'mis_actividades_pendientes': lambda u: _actividades(u, [Actividad.Estado.PENDIENTE]),
    'mis_actividades_abiertas': lambda u: _actividades(u, [Actividad.Estado.PENDIENTE, Actividad.Estado.EN_PROCESO]),
    'reuniones_sin_minuta': _reuniones_sin_minuta,
    'integrantes': _integrantes,
    'incidentes_abiertos': _incidentes_abiertos,
}


def _dinamicas(usuario, nombres=None, limite=None, proyecto=None):
    """Sugerencias de las plantillas dinámicas (todas o las indicadas), con una consulta por fuente."""
    rol, filas_de, salida = _rol(usuario, proyecto), {}, []
    for nombre, dato in banco()['dinamicas'].items():
        if (nombres is not None and nombre not in nombres) or not _permitido(dato, rol):
            continue
        if dato['fuente'] not in filas_de:
            filas_de[dato['fuente']] = list(FUENTES[dato['fuente']](usuario))
        for fila in filas_de[dato['fuente']][:limite]:
            salida.append(_sugerencia(f'{nombre}:{fila["id"]}', dato['texto'].format(**fila), dato))
    return salida


# ===================== API del módulo =====================

def para_usuario(usuario, proyecto=None):
    """Lista completa para filtrar en la web: primero lo que depende de sus datos, luego los atajos del rol."""
    rol = _rol(usuario, proyecto)
    atajos = [_sugerencia(a['id'], a['texto'], a, a.get('frases', [])) for a in banco()['atajos'] if _permitido(a, rol)]
    return _dinamicas(usuario, proyecto=proyecto) + atajos


def _atajo(id_):
    return next((a for a in banco()['atajos'] if a['id'] == id_), None)


def resolver(usuario, id_):
    """Id de sugerencia → {'texto', 'tool', 'argumentos'} o {'texto', 'respuesta'}; None si no existe o no aplica."""
    id_ = str(id_ or '')
    if not DIRECTA_ID.match(id_):
        return None
    rol = _rol(usuario)
    nombre, _, fila = id_.partition(':')
    if fila:
        dato = banco()['dinamicas'].get(nombre)
        if not dato or not dato.get('tool') or not _permitido(dato, rol):
            return None
        argumentos = {k: int(fila) if v == '{id}' else v for k, v in (dato.get('argumentos') or {}).items()}
        return {'tool': dato['tool'], 'argumentos': argumentos}
    dato = _atajo(nombre)
    if not dato or not _permitido(dato, rol) or _tipo(dato) == 'completar':
        return None
    if dato.get('respuesta'):
        respuesta = dato.get('respuesta_voz') if es_voz() and dato.get('respuesta_voz') else dato['respuesta']
        return {'respuesta': _texto_de(respuesta, rol), 'atajo': nombre}
    return {'tool': dato['tool'], 'argumentos': dict(dato.get('argumentos') or {}), 'atajo': nombre}


def atajo_de_texto(usuario, mensaje, *, exacto=False):
    """El mensaje escrito es un atajo (igual a su texto o a una frase, sin cortesías) o contiene una frase
    inconfundible de una respuesta fija. Regresa lo mismo que `resolver`, o None."""
    limpio = _limpio(mensaje)
    if not limpio:
        return None
    rol = _rol(usuario)
    candidatos = []
    for a in banco()['atajos']:
        if not _permitido(a, rol) or _tipo(a) == 'completar':
            continue
        frases = [_limpio(f) for f in (a['texto'], *a.get('frases', []))]
        if limpio in frases:
            return resolver(usuario, a['id'])
        if a.get('contiene') and any(re.search(rf'\b{re.escape(f)}\b', limpio) for f in frases):
            dato = resolver(usuario, a['id'])
            if dato and (not exacto or dato.get('respuesta')):
                return dato
        candidatos.append((a['id'], frases))
    # Sin coincidencia exacta, se compara sin espacios: «que chambatengo» es «que chamba tengo»
    compacto = limpio.replace(' ', '')
    for id_, frases in candidatos:
        if any(f.replace(' ', '') == compacto for f in frases):
            return resolver(usuario, id_)
    return None


def siguientes(usuario, tool, excluir=(), proyecto=None):
    """Atajos y sugerencias dinámicas que suelen seguir a la tool (máximo 3), sin texto completo de búsqueda; con el
    rol del proyecto activo (un líder de A que es miembro de B no ve en B las de líder)."""
    rol, salida = _rol(usuario, proyecto), []
    for nombre in banco()['siguientes'].get(tool, []):
        if nombre in excluir:
            continue
        if nombre in banco()['dinamicas']:
            salida += _dinamicas(usuario, [nombre], limite=1, proyecto=proyecto)
        elif (a := _atajo(nombre)) and _permitido(a, rol):
            salida.append(_sugerencia(a['id'], a['texto'], a))
        if len(salida) >= MAX_SIGUIENTES:
            break
    return [{k: s[k] for k in ('id', 'texto', 'modo')} for s in salida[:MAX_SIGUIENTES]]
