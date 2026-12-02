"""Peticiones frecuentes dichas completas en un solo mensaje, entendidas sin IA (Fase 3 del plan del agente).

Cada función regresa (tool, argumentos) con lo que la persona dijo explícitamente, o None si el mensaje no tiene esa
forma. La tool sigue validando y pregunta lo que falte; las que modifican datos siempre terminan en un resumen que
hay que confirmar con «sí», así que un dato mal leído se ve antes de ejecutar nada.

- Reunión: «agenda una reunión de planeación el jueves a las 4 virtual con todo el equipo».
- Estado: «marca Login como terminada», «pon el tablero en proceso», «ya terminé Login», «márcala como terminada
  la segunda» (sobre la lista que se acaba de mostrar).
- Reasignar: «reasigna Login a Luis».
- Aviso: «avísale a Ana por correo que la entrega se movió al lunes».
- Consultas: «¿qué tiene Luis?», «actividades de Ana», «¿qué reuniones tengo el jueves?», «¿qué tengo el jueves?».
"""
import re
from datetime import timedelta

from django.utils import timezone

from . import campos, tools
from .interprete import (DIAS, SEMANA_SIGUIENTE, _titulo_reunion, buscar_personas, normalizar,
                         proyectos_abiertos)

AGENDAR = re.compile(r'\b(?:agenda|agendar|agendame|asigna|asignar|asigname|programa|programar|programame|organiza|convoca|crea|crear|'
                     r'creame|pon|ponme|haz|hazme|propon|proponer)\b(?:\s+\w+){0,3}?\s+(?:una |la )?(?:reunion|junta)\b')
REUNION_TEMA = re.compile(r'(?:reuni[oó]n|junta)\s+(?:de|para|sobre)\s+', re.I)

ESTADOS = '|'.join(sorted({f for frases in campos.SINONIMOS['estado_actividad'].values() for f in frases}, key=len,
                          reverse=True))
ESTADOS_INCIDENTE = '|'.join(sorted({f for frases in campos.SINONIMOS['estado_incidente'].values() for f in frases},
                                    key=len, reverse=True))
# El estado va después de «como / a / en» («marca X como terminada»); los que empiezan con «en» pueden ir solos
# («pon en proceso X», «pon X en proceso»)
EN_ESTADO = '|'.join(sorted({f for f in (ESTADOS + '|' + ESTADOS_INCIDENTE).split('|') if f.startswith('en ')}, key=len,
                            reverse=True))
CAMBIA_ESTADO = re.compile(
    r'^(?:por favor )?(?:marca|marcala|marcalo|pon|ponla|ponlo|cambia|cambiala|cambialo|pasa|pasala|pasalo|deja|'
    r'dejala|dejalo)\s+(?:(?:la|el) (?:actividad|tarea|incidente)\s+|a\s+)?(?P<antes>.*?)\s*'
    r'\b(?:(?:como|a|en)\s+(?P<estado>' + ESTADOS + '|' + ESTADOS_INCIDENTE + r')|(?P<en>' + EN_ESTADO + r'))\b'
    r'\s*(?P<despues>.*)$')
YA_TERMINE = re.compile(r'^(?:ya )?(?:termine|acabe|complete|finalice)\s+(?:con\s+)?(?:la actividad\s+|la tarea\s+)?(.+)$')
EMPECE = re.compile(r'^(?:ya )?(?:empece|empiezo|inicie|comence|arranque)\s+(?:con\s+)?(?:la actividad\s+|la tarea\s+)?(.+)$')
REASIGNA = re.compile(r'^(?:por favor )?(?:reasigna|reasignale|reasignar|cambia el responsable de)\s+'
                      r'(?:la actividad\s+|la tarea\s+)?(.+?)\s+a\s+(.+)$')
# Sobre el texto original (en minúsculas): conserva acentos y mayúsculas del mensaje que se envía
AVISA = re.compile(
    r'^(?:por favor\s+)?(?:av[ií]sa(?:le|les)?|m[aá]nda(?:le)?|env[ií]a(?:le)?|escr[ií]be(?:le)?|notif[ií]ca(?:le)?)\s+'
    r'(?:(?:un|el)\s+(?P<medio>aviso|correo|mensaje|email)\s+)?a\s+(?P<persona>.+?)'
    r'(?:\s+(?:por|como|en|con)\s+(?P<canal>correo y aviso|aviso y correo|correo|email|aviso|la app|la aplicaci[oó]n|'
    r'ambos|los dos))?(?:\s*(?:,\s*)?(?:que|diciendo|:)\s+(?P<mensaje>.+))?$', re.I | re.S)
ACTIVIDADES_DE = re.compile(r'^(?:y )?(?:que (?:actividades |tareas |pendientes )?(?:tiene|le toca a|lleva)|'
                            r'(?:cuales son )?(?:las )?(?:actividades|tareas|pendientes) (?:de|que tiene)|'
                            r'en que (?:esta|anda) (?:trabajando )?)\s+(?P<persona>.+?)(?: (?:pendientes|asignadas))?$')
REUNIONES_DIA = re.compile(r'^(?:y )?(?:que (?:reuniones|juntas) (?:tengo|hay|tenemos)|(?:tengo|hay) (?:reuniones|juntas|'
                           r'alguna reunion|algo)|que tengo|mis reuniones|reuniones)\b')
REFERENCIA = re.compile(r'^(?:la |el )?(?:esa|ese|esta|este|esa actividad|esta actividad)?$')


def _proyecto(usuario, normal, sidebar):
    from .chat import proyecto_mencionado  # chat importa este módulo
    return proyecto_mencionado(usuario, normal) or sidebar


def reunion(usuario, original, normal, sidebar):
    if not AGENDAR.search(normal) or re.search(r'\bminuta\b', normal):
        return None
    propiedades = tools.TOOLS['preparar_reunion'].propiedades
    argumentos = campos.extraer('preparar_reunion', normal, timezone.localdate(), propiedades)
    if proyecto := _proyecto(usuario, normal, sidebar):
        argumentos['proyecto'] = proyecto
    if REUNION_TEMA.search(original) and (titulo := _titulo_reunion(original)) != 'Reunión del equipo':
        argumentos['titulo'] = titulo
    if 'participantes' not in argumentos and (con := re.search(r'\bcon (.+)$', normal)):
        visibles = proyectos_abiertos(usuario).filter(pk=proyecto) if isinstance(proyecto, int) else proyectos_abiertos(usuario)
        personas, _ = buscar_personas(con[1], visibles)
        if personas:
            argumentos['participantes'] = [p.pk for p in personas]
    return 'preparar_reunion', argumentos


def _por_referencia(texto, entidades):
    """«la segunda», «esa», «la última» sobre la lista de actividades del turno anterior."""
    ids = (entidades or {}).get('ids') if (entidades or {}).get('tipo') == 'actividad' else None
    if not ids:
        return None
    if (i := campos.posicion(texto, len(ids))) is not None:
        return ids[i]
    if REFERENCIA.fullmatch(texto) and len(ids) == 1:
        return ids[0]
    return None


def estado(normal, entidades):
    tool = 'preparar_estado_actividad'
    if m := CAMBIA_ESTADO.match(normal):
        texto = (m['antes'] or m['despues']).strip()
        incidente = re.search(r'\bincidente\b', normal)
        tool = 'preparar_estado_incidente' if incidente else tool
        valor = campos.valor_de_lista('estado_incidente' if incidente else 'estado_actividad', m['estado'] or m['en'])
        if not valor:
            return None
    elif m := YA_TERMINE.match(normal) or EMPECE.match(normal):
        texto, valor = m[1].strip(), 'terminada' if YA_TERMINE.match(normal) else 'en_proceso'
    else:
        return None
    texto = re.sub(r'^(?:(?:la|el|los|las) )?(?:(?:actividad|tarea|incidente)\s+)?', '', texto)
    argumentos = {'estado': valor}
    if tool == 'preparar_estado_actividad' and (referida := _por_referencia(texto, entidades)):
        argumentos['actividad'] = referida
    elif texto and not REFERENCIA.fullmatch(texto):
        argumentos['incidente' if tool == 'preparar_estado_incidente' else 'actividad'] = texto
    return tool, argumentos


def reasignar(normal):
    if not (m := REASIGNA.match(normal)):
        return None
    return 'preparar_asignar_actividad', {'actividad': m[1].strip(), 'responsable': m[2].strip()}


def referencia_reunion(mensaje, normal, entidades):
    """«La segunda», «esa» o «la última» sobre la lista de reuniones del turno anterior."""
    if (entidades or {}).get('tipo') != 'reunion' or not (ids := (entidades or {}).get('ids')):
        return None
    if (i := campos.posicion(normal, len(ids))) is not None:
        return 'consultar_reunion', {'reunion': ids[i]}
    if REFERENCIA.fullmatch(normal) and len(ids) == 1:
        return 'consultar_reunion', {'reunion': ids[0]}
    return None


def aviso(original):
    texto = original.strip().rstrip('.!')
    if not (m := AVISA.match(texto)):
        return None
    argumentos = {'destinatario': m['persona'].strip(' ,')}
    if m['mensaje']:
        mensaje = m['mensaje'].strip()
        argumentos['mensaje'] = mensaje[0].upper() + mensaje[1:]
    canal = campos.valor_de_lista('canal', normalizar(m['canal'])) if m['canal'] else None
    if not canal and m['medio'] and normalizar(m['medio']) in ('correo', 'email'):
        canal = 'correo'
    if canal:
        argumentos['canal'] = canal
    return 'preparar_aviso', argumentos


def consulta(usuario, normal):
    """Consultas con una persona o un día concretos."""
    if (m := ACTIVIDADES_DE.match(normal)) and not re.search(r'\b(?:proyecto|equipo|yo|mi)\b', m['persona']):
        personas, nombre = buscar_personas(m['persona'], proyectos_abiertos(usuario))
        if personas:
            # Una sola persona: su id; varias con ese nombre: el nombre, y la tool pregunta cuál
            return 'consultar_actividades', {'miembro': personas[0].pk if len(personas) == 1 else nombre}
    generico = re.match(r'^(?:y )?(?:que tengo|tengo algo)\b', normal)
    if generico and re.search(r'\b(?:hoy|pendientes?|entregar|hacer|terminar)\b', normal):
        # «¿qué tengo hoy?» es el resumen del día y «¿qué tengo pendiente…?», actividades: no solo reuniones
        return None
    if (m := REUNIONES_DIA.match(normal)) and (fecha := campos.fecha_en(normal, timezone.localdate())):
        # «¿qué tengo el jueves?» sí; «¿qué tengo que hacer mañana?» no (eso son actividades)
        resto = [p for p in normal[m.end():].split() if p not in {'para', 'el', 'este', 'esta', 'la', 'de', 'del'}]
        if len(resto) <= 2:
            # «la próxima semana» sin un día es toda esa semana, de lunes a domingo
            semana = SEMANA_SIGUIENTE.search(normal) and not any(re.search(rf'\b{d}\b', normal) for d in DIAS)
            hasta = fecha + timedelta(days=6) if semana else fecha
            return 'consultar_reuniones', {'desde': fecha.isoformat(), 'hasta': hasta.isoformat()}
    return None


def peticion(usuario, original, normal, sidebar=None, entidades=None):
    """Primera lectura sin IA de una petición completa. Regresa (tool, argumentos) o None."""
    return (estado(normal, entidades) or reasignar(normal) or aviso(original)
            or reunion(usuario, original, normal, sidebar) or consulta(usuario, normal))
