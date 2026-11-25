"""Qué puede hacer cada usuario con Tmo-T AI según su rol en cada proyecto.

Antes de preparar una acción (o una consulta solo de líder), el agente revisa primero si la persona pertenece a algún
proyecto abierto y qué rol tiene en él, y responde de inmediato lo que puede o no hacer, sin pedir datos de más:

- Sin proyectos: no puede hacer nada que dependa de un proyecto.
- Solo líder (crear o asignar actividades, cambiar el estado de un incidente, consultar el presupuesto): si en ese
  proyecto (o en todos los suyos) es miembro, se le dice que no puede y en cuáles sí.
- Líder directo, miembro propone (agendar reuniones): el miembro sí puede, pero se le avisa desde el principio que
  quedará como propuesta para que el líder la apruebe.
- Cambiar el estado de una actividad: el miembro solo las suyas; se le avisa desde el principio.

Las tools y la base de datos siguen validando todo al ejecutar; esto solo adelanta la respuesta.
"""
from dataclasses import dataclass

from proyectos.models import ProyectoMiembro

from .canal import es_voz
from .interprete import normalizar, proyectos_abiertos


@dataclass(frozen=True)
class Regla:
    accion: str  # «asignar actividades»
    miembro: str  # 'directo' | 'propone' | 'suyas' | 'no'
    detalle_miembro: str = ''


REGLAS = {
    'preparar_asignar_actividad': Regla('crear, asignar o reasignar actividades', 'no'),
    'preparar_reunion': Regla('agendar reuniones', 'propone'),
    'preparar_estado_actividad': Regla('cambiar el estado de actividades', 'suyas'),
    'preparar_estado_incidente': Regla('cambiar el estado de un incidente', 'no'),
    'consultar_presupuesto': Regla('consultar el presupuesto', 'no'),
    'preparar_aviso': Regla('enviar avisos', 'directo', 'solo avisos urgentes, con copia al líder'),
    'preparar_incidente': Regla('registrar incidentes', 'directo'),
}

# Palabras con las que se pregunta «¿puedo …?» por cada acción
PALABRAS = [
    ('preparar_estado_incidente', ('estado', 'incidente')), ('preparar_estado_incidente', ('resolver', 'incidente')),
    ('preparar_estado_actividad', ('estado',)), ('preparar_estado_actividad', ('terminad',)),
    ('preparar_asignar_actividad', ('asign',)), ('preparar_asignar_actividad', ('crear', 'actividad')),
    ('preparar_asignar_actividad', ('crea', 'actividad')), ('preparar_asignar_actividad', ('tarea',)),
    ('preparar_reunion', ('reunion',)), ('preparar_reunion', ('agend',)),
    ('consultar_presupuesto', ('presupuesto',)), ('consultar_presupuesto', ('gasto',)),
    ('preparar_aviso', ('aviso',)), ('preparar_aviso', ('avis',)), ('preparar_aviso', ('correo',)),
    ('preparar_incidente', ('incidente',)),
]


class Aviso(str):
    """Aviso del rol; con solo_si_falla reemplaza el mensaje de «sin_permiso» en vez de ir antes de la pregunta."""

    def __new__(cls, texto, solo_si_falla=False):
        aviso = super().__new__(cls, texto)
        aviso.solo_si_falla = solo_si_falla
        return aviso


class SinPermiso(Exception):
    """La persona no puede hacer la acción; «mensaje» explica por qué según su rol."""

    def __init__(self, codigo, mensaje):
        super().__init__(mensaje)
        self.codigo, self.mensaje = codigo, mensaje


def roles_de(usuario):
    """[(proyecto, 'lider' | 'miembro')] de los proyectos abiertos del usuario, por nombre."""
    proyectos = list(proyectos_abiertos(usuario).order_by('nombre'))
    roles = dict(ProyectoMiembro.objects.filter(usuario=usuario, proyecto__in=proyectos).values_list('proyecto_id', 'rol'))
    return [(p, roles.get(p.pk, 'miembro')) for p in proyectos]


def _proyecto_indicado(roles, valor):
    """El proyecto que nombró el usuario entre los suyos (por id o por nombre); None si no lo encuentra o es ambiguo."""
    if valor in (None, ''):
        return None
    texto = str(valor).strip()
    if texto.isdigit():
        return next(((p, r) for p, r in roles if p.pk == int(texto)), None)
    buscado = normalizar(texto)
    exactos = [(p, r) for p, r in roles if normalizar(p.nombre) == buscado]
    parciales = exactos or [(p, r) for p, r in roles if buscado in normalizar(p.nombre)]
    return parciales[0] if len(parciales) == 1 else None


def _lista(nombres):
    nombres = [f'«{n}»' for n in nombres]
    return nombres[0] if len(nombres) == 1 else f'{", ".join(nombres[:-1])} y {nombres[-1]}'


def revisar(usuario, tool, argumentos):
    """Valida el rol antes de preparar la acción. Lanza SinPermiso si no puede; si puede con límites, regresa el aviso
    para decírselo desde el principio (o None)."""
    regla = REGLAS.get(tool)
    if not regla:
        return None
    roles = roles_de(usuario)
    if not roles:
        raise SinPermiso('sin_proyecto', (
            f'Para {regla.accion} necesitas pertenecer a un proyecto, y aún no estás en ninguno abierto. '
            'Pide a un líder que te invite.' if es_voz() else
            f'Para {regla.accion} necesitas pertenecer a un proyecto, y aún no estás en '
            'ninguno abierto. Crea uno o acepta una invitación desde Proyectos.'))
    if 'proyecto' in argumentos and argumentos['proyecto'] not in (None, ''):
        indicado = _proyecto_indicado(roles, argumentos['proyecto'])
        if indicado is None and not any(normalizar(str(argumentos['proyecto'])) in normalizar(p.nombre) for p, _ in roles):
            raise SinPermiso('no_encontrado', f'No perteneces al proyecto «{argumentos["proyecto"]}», así que no puedo '
                                            f'{regla.accion} ahí. Tus proyectos son {_lista(p.nombre for p, _ in roles)}.')
        alcance = [indicado] if indicado else roles
    else:
        alcance = roles
    lidera = [p.nombre for p, r in alcance if r == 'lider']
    miembro_en = [p.nombre for p, r in alcance if r != 'lider']
    if lidera or regla.miembro == 'directo':
        # Líder en alguno de los posibles proyectos (o acción que el miembro también hace): sigue
        if regla.miembro == 'directo' and miembro_en and not lidera and regla.detalle_miembro:
            return f'En {_lista(miembro_en)} eres miembro: puedes {regla.accion}, {regla.detalle_miembro}.'
        return None
    donde = _lista(miembro_en)
    if regla.miembro == 'no':
        liderados = [p.nombre for p, r in roles if r == 'lider']
        if es_voz() and tool == 'preparar_asignar_actividad':
            raise SinPermiso('sin_permiso', 'Solo un líder puede crear o asignar actividades.')
        if not liderados:
            raise SinPermiso('sin_permiso', f'Solo un líder puede {regla.accion}, y no lideras ningún proyecto.')
        raise SinPermiso('sin_permiso', f'En {donde} tienes rol de miembro y solo el líder del proyecto puede '
                                        f'{regla.accion}. Puedes hacerlo en {_lista(liderados)}.')
    if regla.miembro == 'propone':
        return (f'En {donde} eres miembro, así que no puedes {regla.accion} directamente: lo dejaré como propuesta '
                'para que el líder la apruebe.')
    if regla.miembro == 'suyas':
        return Aviso(f'En {donde} eres miembro: solo puedes cambiar el estado de las actividades que tienes a tu cargo.',
                     solo_si_falla=True)
    return None


def _capacidad(regla, rol):
    if rol == 'lider' or regla.miembro == 'directo':
        return 'sí' + (f' ({regla.detalle_miembro})' if rol != 'lider' and regla.detalle_miembro else '')
    return {'propone': 'como propuesta para el líder', 'suyas': 'solo las tuyas', 'no': 'no'}[regla.miembro]


def capacidades(usuario):
    """Texto de lo que puede hacer en cada uno de sus proyectos según su rol (respuesta a «¿qué puedo hacer?»)."""
    roles = roles_de(usuario)
    if not roles:
        if es_voz():
            return ('Aún no participas en ningún proyecto abierto, así que solo puedo leerte tus avisos. '
                    'Pide a un líder que te invite.')
        return ('Aún no perteneces a ningún proyecto abierto, así que solo puedo leerte tus avisos. Crea un proyecto o '
                'acepta una invitación desde Proyectos y podré ayudarte con actividades, reuniones, reportes, minutas '
                'e incidentes.')
    partes = []
    for rol in ('lider', 'miembro'):
        nombres = [p.nombre for p, r in roles if r == rol]
        if not nombres:
            continue
        if rol == 'lider':
            partes.append(f'En {_lista(nombres)} eres líder: puedo consultar actividades, vencimientos, reuniones, '
                          'presupuesto y avance; asignar actividades, cambiar su estado, enviar avisos, agendar reuniones, '
                          'consultar reportes y minutas, registrar incidentes y cambiar su estado.')
        else:
            partes.append(f'En {_lista(nombres)} eres miembro: puedo consultar tus actividades, vencimientos y '
                          'reuniones; cambiar el estado de tus actividades, enviar avisos urgentes, consultar reportes y '
                          'minutas y registrar incidentes. También puedes proponer reuniones para que el líder las '
                          'apruebe, pero no crear ni asignar actividades, consultar el presupuesto ni cambiar el estado de '
                          'los incidentes.')
    return ' '.join(partes)


def accion_preguntada(texto):
    """La acción por la que pregunta «¿puedo …?» (tool de REGLAS) o None."""
    normal = normalizar(texto)
    palabras = normal.split()
    for tool, claves in PALABRAS:
        if all(any(p.startswith(c) for p in palabras) for c in claves):
            return tool
    return None


def puede(usuario, tool):
    """Respuesta a «¿puedo …?» para esa acción, proyecto por proyecto."""
    regla = REGLAS[tool]
    roles = roles_de(usuario)
    if not roles:
        if es_voz():
            return (f'No: para {regla.accion} necesitas pertenecer a un proyecto, y aún no estás en ninguno abierto. '
                    'Pide a un líder que te invite.')
        return (f'No: para {regla.accion} necesitas pertenecer a un proyecto, y aún no estás en ninguno abierto. Crea '
                'uno o acepta una invitación desde Proyectos.')
    grupos = {}
    for p, rol in roles:
        grupos.setdefault((rol, _capacidad(regla, rol)), []).append(p.nombre)
    frases = []
    for (rol, capacidad), nombres in grupos.items():
        quien = 'eres líder' if rol == 'lider' else 'eres miembro'
        if capacidad == 'no':
            frases.append(f'en {_lista(nombres)} {quien}, así que no puedes {regla.accion}')
        elif capacidad.startswith('sí'):
            frases.append(f'en {_lista(nombres)} {quien}, así que sí puedes {regla.accion}{capacidad[2:]}')
        else:
            frases.append(f'en {_lista(nombres)} {quien}, así que puedes {regla.accion} {capacidad}')
    texto = '; '.join(frases)
    return texto[0].upper() + texto[1:] + '.'
