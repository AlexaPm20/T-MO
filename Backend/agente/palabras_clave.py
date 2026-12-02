"""Consultas por palabras clave, sin IA, antes de recurrir al modelo pequeño.

El texto ya normalizado (interprete.normalizar) pasa por tres limpiezas pensadas para la voz transcrita y el habla
coloquial: se quitan muletillas («este», «pues», «oye», «a ver»…), se corrigen palabras con un error de una letra
(distancia de edición ≤ 1 en palabras de 5 letras o más: «fengo» → «tengo», «opendientes» → «pendientes») y se
separan palabras pegadas que forman dos palabras conocidas («chambatengo» → «chamba tengo»).

Después se buscan conceptos (actividades, reuniones, presupuesto…) y modificadores (tiempo, retraso, estado, alcance y
urgencia). `interpretar` regresa:

- (tool, argumentos) si hay un solo concepto claro;
- {'pregunta', 'opciones': [{texto, tool, argumentos, claves}]} si hay dos lecturas razonables;
- None si no hay palabras clave suficientes, si el mensaje pide una acción, ayuda o permisos, si menciona algo
  concreto (una persona, una actividad, una fecha exacta) o si pide filtros que conviene dejar a otros flujos.

Nunca inventa ids ni nombres: el proyecto lo pone chat.py con el proyecto activo.
"""
import re
from datetime import timedelta

from django.utils import timezone

from comun.api import proyectos_liderados

from .banco import banco
from .interprete import buscar_personas, normalizar, proyectos_abiertos

MAX_PALABRAS = 25

# ===================== Vocabulario =====================

MULETILLAS = {'pues', 'pos', 'oye', 'oiga', 'eh', 'ehh', 'em', 'emm', 'ah', 'bueno', 'osea', 'digo', 'ey', 'hey',
              'wey', 'guey', 'porfa', 'porfis', 'plis', 'tmo', 'ai', 'mira', 'fijate', 'ahi'}
MULETILLAS_FRASE = re.compile(r'\b(?:a ver|haber|o sea|por favor|tmo t)\b')
# «este» solo es muletilla si no acompaña a un sustantivo («este proyecto», «este mes»)
ESTE_SUSTANTIVO = {'proyecto', 'mes', 'ano', 'equipo', 'dia', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes',
                   'sabado', 'domingo', 'fin'}

# Verbos de acción: esos mensajes los atienden los flujos de preparar y confirmar
ACCIONES = set('''
asigna asignale asignar asignarle asignala asignalo asignaselo asignasela asignales reasigna reasignar reasignale
reasignala pasale pasarle crea crear creame creala crealo agrega agregar agregale anade anadir genera generar
agendar agendame agendala agendalo agendemos programa programar programame programala programalo
avisa avisale avisales avisar avisarle manda mandale mandales mandar envia enviale enviales enviar
marca marcala marcalo marcalos marcar termina terminar terminala terminalo cambia cambiar cambiale cambiala
borra borrar borrala borralo elimina eliminar eliminala quita quitar quitale registra registrar registrame registralo
reporta reportar reportale cancela cancelar cancelala cancelalo haz hazme hacerme sube subir subele
actualiza actualizar edita editar mueve mover muevela reprograma reprogramar aprueba aprobar apruebala rechaza
rechazar propon proponer proponla convoca convocar invita invitar invitale cierra cerrar resuelve resolver
empieza inicia iniciar arranca pon ponle redacta redactar escribe escribir llena llenar notifica notificar
mandame enviame avisame mandarme enviarme avisarme mandarte enviarte avisarte mandarle enviarle avisarle
mandarles enviarles avisarles mandes envies avises manden envien avisen mandamelo enviemelo avisamelo
reserva reservar reservame organiza organizar organizame gestiona gestionar
'''.split())
NUEVA_REUNION = re.compile(r'\b(?:nueva|nuevo) (?:reunion|junta)\b')
NUEVA_ACTIVIDAD = re.compile(r'\b(?:nueva|nuevo|otra) (?:actividad|tarea)\b')
CONSULTA_INICIO = re.compile(r'^(?:que|cual|cuales|cuantos|cuantas|cuando|hay|tengo|tenemos|mis|dime|muestrame|lista|ver)\b')
AGENDA_ACCION = re.compile(r'(?:^|\b(?:me|nos|le|les|tu|y|luego|ahora|porfa)\s)agenda\b|\bagenda (?:un|una|la|el|me|nos|para|junta|reunion)\b')
UN_PROBLEMA = re.compile(r'\b(?:un|una|otro|otra) (?:problema|bronca|falla|fallo|error|incidente|bug)\b')
AYUDA = re.compile(r'\b(?:puedo|podria|podemos|permiso|permisos|rol|ayuda|ayudame|como (?:hago|le hago|se hace|se puede|'
                   r'creo|registro|subo|agrego|cambio|marco|apruebo|uso)|para que sirve|que es|que significa|'
                   r'donde (?:veo|esta|encuentro|se ve)|explica|explicame|atorad\w*|atascad\w*|bloquead\w*|'
                   r'no se como|no me sale|consejo\w*|sugerencia\w*|idea\w*|estresad\w*|motiva\w*)\b')
CONCRETO = re.compile(r'\b(?:la|el|esa|ese|esta|aquella) (?:actividad|tarea|reunion|junta|incidente|minuta|reporte|'
                      r'entrega|bronca|falla|problema) (?:de|del|para|sobre|llamad[ao]|que se llama|con)\b')
COMPLEJO = re.compile(r'\b(?:agrupa\w*|por (?:estado|categoria|prioridad|proyecto|persona|mes)|compara\w*|antes de|'
                      r'despues de|desde (?:el|la)|hasta (?:el|la)|entre (?:el|la)|lunes|martes|miercoles|jueves|viernes|'
                      r'sabado|domingo|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|'
                      r'noviembre|diciembre|objetivos?|descripcion|proposito)\b|\d')

# Conceptos: (fuertes, débiles). Un concepto débil solo cuenta si no hay uno fuerte.
CONCEPTOS = {
    'actividades': (r'actividad|actividades|tarea|tareas|chamba|chambas|jale|jales|quehacer|quehaceres|deberes|'
                    r'entrega|entregas|entregable|entregables|asignada|asignadas|asignado|asignados',
                    r'pendiente|pendientes|trabajo|trabajos|que hacer'),
    'reuniones': (r'reunion|reuniones|junta|juntas|meet|meets|llamada|llamadas|videollamada|videollamadas|sesion|'
                  r'sesiones|juntamos|reunimos|juntarnos|reunirnos|calendario|evento|eventos|(?:la|mi|mis|en) agenda',
                  None),
    'presupuesto': (r'presupuesto|presupuestos|lana|dinero|varo|feria|plata|billete|fondos', None),
    'gastos': (r'gasto|gastos|gastado|gastamos|gastaron|gastando', None),
    'avisos': (r'aviso|avisos|notificacion|notificaciones|mensaje|mensajes|recado|recados|avisaron', None),
    'incidentes': (r'incidente|incidentes|problema|problemas|bronca|broncas|falla|fallas|fallo|fallos|error|errores|'
                   r'bug|bugs', None),
    'proyectos': (None, r'proyectos|(?:que|cual|cuales) proyectos?|en que proyecto'),
    'integrantes': (r'integrante|integrantes|miembro|miembros|companero|companeros|companera|companeras|compas|colegas',
                    r'equipo|quien|quienes|gente'),
    'avance': (r'avance|avances|progreso|porcentaje|dashboard|tablero|indicadores|carga',
               r'como (?:vamos|va|voy|vas|van|andamos|ando|anda)|que tal vamos'),
    'minutas': (r'minuta|minutas|acta|actas', None),
    'reportes': (r'reporte|reportes|informe|informes', None),
    'plantillas': (r'plantilla|plantillas|formato|formatos', None),
    'invitaciones': (r'invitacion|invitaciones|invitado|invitada|invitaron', None),
    'resumen': (r'resumen|novedades|que hay de nuevo|ponme al (?:dia|tanto)|al tanto', None),
}
CONCEPTOS_RE = {c: tuple(re.compile(rf'\b(?:{p})\b') if p else None for p in par) for c, par in CONCEPTOS.items()}

HOY = re.compile(r'\bhoy\b')
PASADO = re.compile(r'\bpasado manana\b')
MANANA = re.compile(r'\bmanana\b')
PROXIMA = re.compile(r'\b(?:proxima semana|siguiente semana|semana que viene|otra semana|semana entrante)\b')
SEMANA = re.compile(r'\bsemana\b')
RETRASO = re.compile(r'\b(?:atrasad[ao]s?|atrasos?|retrasad[ao]s?|retrasos?|vencid[ao]s?|vencio|vencieron|'
                     r'se me (?:paso|pasaron|fue|fueron)|ya (?:paso|pasaron)|voy tarde|vamos tarde|ando tarde)\b')
VENCE = re.compile(r'\b(?:vence|vencen|vencer|vencimiento|vencimientos|limite|por entregar|entregar)\b')
TERMINADA = re.compile(r'\b(?:termine|terminamos|termino|terminada|terminadas|terminado|terminados|hechas|hechos|'
                       r'hecho|hice|listos|listas|listo|acabe|acabada|acabadas|acabado|acabados|completada|'
                       r'completadas|completado|completados|cerrada|cerradas|resuelto|resueltos|resueltas)\b')
EN_PROCESO = re.compile(r'\b(?:a medias|en proceso|en curso|avanzando|trabajando|haciendo|empece|empezadas|'
                        r'empezados|iniciadas)\b')
SIN_EMPEZAR = re.compile(r'\b(?:sin empezar|sin iniciar|sin arrancar|sin comenzar|no empiezo|'
                         r'no (?:he|hemos) (?:empezado|iniciado|comenzado|arrancado))\b')
MIAS = re.compile(r'\b(?:mio|mios|mia|mias|mis|mi|tengo|yo|traigo|debo|a mi|me toca|me tocan|me falta|me faltan|'
                  r'me queda|me quedan)\b')
EQUIPO = re.compile(r'\b(?:equipo|todos|todas|los demas|del proyecto|en el proyecto|chavos|tenemos|llevamos|nos)\b')
URGENTE = re.compile(r'\b(?:urgente|urgentes|alta|altas|prioritari[ao]s?|importante|importantes)\b')

# Palabras comunes que no deben "corregirse" hacia una palabra clave parecida
NEUTRAS = set('''
lista listas listame muestra muestrame ensename dime saber quiero necesito tienes tiene tienen cuales cuantos cuantas
cuanto cuanta quienes puedes ahora ahorita todavia siguen sigue estan estoy andamos vamos hacer proyecto favor
gracias entonces nada algo alguna alguno algunas algunos quedan queda faltan sobra alcanza semana proxima siguiente
pasado manana tarde tardes noche noches nuestro nuestra nuestros nuestras cosas donde cuando porque sobre mismo otra
otro estas ellos todas todos minutos minuto llamado llamada gusto tengan tenga tenia junto juntos hasta desde
buenas buenos dias hola puede pueden podemos ultimo ultima ultimos ultimas tambien primero primera segundo segunda
'''.split())
# Palabras de función que ayudan a separar palabras pegadas («quehay», «mistareas»)
FUNCION = set('''
que hay mis mi me de del la las el los pa para hoy nos queda falta toca ya no en un una y o a yo es son esta este
cuanta cuanto quien como tengo tienes tiene tenemos ver dime
'''.split())


def _vocabulario():
    palabras = set()
    for patron in [p for par in CONCEPTOS.values() for p in par if p] + [
            r.pattern for r in (HOY, PASADO, MANANA, PROXIMA, SEMANA, RETRASO, VENCE, TERMINADA, EN_PROCESO,
                                SIN_EMPEZAR, MIAS, EQUIPO, URGENTE)]:
        # Expande los sufijos opcionales sencillos ([ao]s?) y toma las palabras sueltas
        for base in re.findall(r'[a-z]+(?:\[ao\]s\?|\[ao\]|s\?)?', patron.replace('\\b', ' ')):
            raiz = re.sub(r'\[ao\]s\?|\[ao\]|s\?', '', base)
            variantes = {raiz}
            if '[ao]' in base:
                variantes = {raiz + 'a', raiz + 'o'}
                if base.endswith('s?'):
                    variantes |= {raiz + 'as', raiz + 'os'}
            elif base.endswith('s?'):
                variantes |= {raiz + 's'}
            palabras |= {v for v in variantes if len(v) >= 2}
    return palabras - {'ao', 'b'}


VOCABULARIO = _vocabulario()
CONOCIDAS = VOCABULARIO | NEUTRAS | FUNCION | ACCIONES
LARGAS = sorted(p for p in VOCABULARIO if len(p) >= 5)


# ===================== Limpieza tolerante =====================

def distancia_maxima_uno(a, b):
    """True si a y b difieren en a lo más una edición (Levenshtein ≤ 1)."""
    if a == b:
        return True
    if abs(len(a) - len(b)) > 1:
        return False
    if len(a) > len(b):
        a, b = b, a
    i = 0
    while i < len(a) and a[i] == b[i]:
        i += 1
    if len(a) == len(b):
        return a[i + 1:] == b[i + 1:]
    return a[i:] == b[i + 1:]


def _corregir(palabra):
    """Palabra clave a una edición de distancia (solo si hay una sola candidata)."""
    if len(palabra) < 5:
        return None
    candidatas = {p for p in LARGAS if abs(len(p) - len(palabra)) <= 1 and distancia_maxima_uno(palabra, p)}
    return candidatas.pop() if len(candidatas) == 1 else None


def _separar(palabra):
    """«chambatengo» → ['chamba', 'tengo'] si ambas partes son conocidas (gana el corte más parejo)."""
    if len(palabra) < 5:
        return None
    cortes = [(palabra[:i], palabra[i:]) for i in range(2, len(palabra) - 1)
              if palabra[:i] in VOCABULARIO | FUNCION and palabra[i:] in VOCABULARIO | FUNCION]
    if not cortes:
        return None
    return list(max(cortes, key=lambda c: min(len(c[0]), len(c[1]))))


def limpiar(normal):
    """Texto normalizado → palabras sin muletillas, corregidas y separadas."""
    texto = MULETILLAS_FRASE.sub(' ', re.sub(r'[^a-z0-9 ]', ' ', normal or ''))
    crudas = [p for p in texto.split() if p not in MULETILLAS and not re.fullmatch(r'm{2,}|e{2,}|a{2,}h*|h?m+', p)]
    palabras = []
    for i, p in enumerate(crudas):
        if p == 'este' and (i + 1 >= len(crudas) or crudas[i + 1] not in ESTE_SUSTANTIVO):
            continue
        if p in CONOCIDAS or p.isdigit():
            palabras.append(p)
        elif corregida := _corregir(p):
            palabras.append(corregida)
        elif partes := _separar(p):
            palabras.extend(partes)
        else:
            palabras.append(p)
    return palabras


# ===================== Interpretación =====================

def _es_lider(usuario, proyecto):
    if proyecto:
        return proyectos_liderados(usuario).filter(pk=proyecto).exists()
    return proyectos_liderados(usuario).filter(archivado=False).exists()


def _conceptos(texto):
    fuertes = [c for c, (f, _) in CONCEPTOS_RE.items() if f and f.search(texto)]
    debiles = [c for c, (_, d) in CONCEPTOS_RE.items() if d and d.search(texto) and c not in fuertes]
    # Fusiones: el presupuesto ya trae los gastos por categoría; las plantillas se piden por tipo
    for lista_ in (fuertes, debiles):
        if 'presupuesto' in lista_ and 'gastos' in lista_:
            lista_.remove('gastos')
        if 'plantillas' in lista_:
            for tipo in ('minutas', 'reportes'):
                if tipo in lista_:
                    lista_.remove(tipo)
        if 'avance' in fuertes:
            for otro in ('actividades', 'proyectos'):
                if otro in lista_:
                    lista_.remove(otro)
    if fuertes:
        return fuertes
    # «equipo» solo nombra a los integrantes si nada más lo explica («pendientes del equipo» es alcance)
    if 'integrantes' in debiles and len(debiles) > 1 and not re.search(r'\b(?:quien|quienes|gente)\b', texto):
        debiles.remove('integrantes')
    if 'avance' in debiles and len(debiles) > 1:
        debiles.remove('avance')
    return debiles


def _semana(hoy, proxima):
    if proxima:
        lunes = hoy + timedelta(days=7 - hoy.weekday())
        return lunes, lunes + timedelta(days=6)
    return hoy, hoy + timedelta(days=6 - hoy.weekday())


def _alcance(texto):
    if EQUIPO.search(texto):
        return 'equipo'
    if MIAS.search(texto):
        return 'mias'
    return None


def _actividades(texto, lider, alcance):
    """(tool, argumentos) de actividades para un alcance ya decidido ('mias' o 'equipo')."""
    hoy = timezone.localdate()
    estado = ('terminada' if TERMINADA.search(texto) else 'pendiente' if SIN_EMPEZAR.search(texto)
              else 'en_proceso' if EN_PROCESO.search(texto) else None)
    proxima = bool(PROXIMA.search(texto))
    tiempo = proxima or bool(HOY.search(texto) or MANANA.search(texto) or SEMANA.search(texto))
    if URGENTE.search(texto) or (proxima and estado != 'terminada'):
        argumentos = {'recurso': 'actividades', 'operacion': 'listar',
                      'estados': [estado] if estado else ['pendiente', 'en_proceso']}
        if URGENTE.search(texto):
            argumentos['prioridades'] = ['alta', 'urgente']
        if proxima:
            desde, hasta = _semana(hoy, True)
            argumentos.update(desde=desde.isoformat(), hasta=hasta.isoformat())
        if alcance == 'mias':
            argumentos['solo_mias'] = True
        return 'consultar_datos', argumentos
    if estado != 'terminada' and (tiempo or RETRASO.search(texto) or VENCE.search(texto)):
        argumentos = {}
        if PASADO.search(texto):
            argumentos['dias'] = 2
        elif MANANA.search(texto):
            argumentos['dias'] = 1
        elif HOY.search(texto):
            argumentos['dias'] = 0
        elif SEMANA.search(texto):
            argumentos['semana'] = True
        if alcance == 'equipo':
            argumentos['alcance'] = 'liderados' if lider else 'proyecto'
        return 'consultar_vencimientos', argumentos
    argumentos = {'estado': estado} if estado else {}
    if alcance == 'equipo':
        if not lider:
            return 'consultar_datos', {'recurso': 'actividades', 'operacion': 'listar',
                                       'estados': [estado] if estado else ['pendiente', 'en_proceso']}
        argumentos['alcance'] = 'liderados'
    return 'consultar_actividades', argumentos


def _reuniones(texto):
    hoy = timezone.localdate()
    if PASADO.search(texto):
        return 'consultar_reuniones', {'desde': 'pasado manana'}
    if MANANA.search(texto):
        return 'consultar_reuniones', {'desde': 'manana'}
    if HOY.search(texto):
        return 'consultar_reuniones', {'desde': 'hoy'}
    if PROXIMA.search(texto) or SEMANA.search(texto):
        desde, hasta = _semana(hoy, bool(PROXIMA.search(texto)))
        return 'consultar_reuniones', {'desde': desde.isoformat(), 'hasta': hasta.isoformat()}
    return 'consultar_reuniones', {}


def _incidentes(texto):
    argumentos = {'recurso': 'incidentes', 'operacion': 'listar',
                  'estados': ['resuelto'] if TERMINADA.search(texto) else ['abierto', 'en_atencion']}
    if URGENTE.search(texto):
        argumentos['prioridades'] = ['alta', 'urgente']
    return 'consultar_datos', argumentos


def _plantillas(texto):
    if CONCEPTOS_RE['minutas'][0].search(texto):
        return 'listar_plantillas', {'tipo': 'minuta'}
    if CONCEPTOS_RE['reportes'][0].search(texto):
        return 'listar_plantillas', {'tipo': 'reporte'}
    return {'pregunta': '¿Plantillas de reporte o de minuta?', 'opciones': [
        _opcion('Plantillas de reporte', 'listar_plantillas', {'tipo': 'reporte'}, ['reporte', 'reportes']),
        _opcion('Plantillas de minuta', 'listar_plantillas', {'tipo': 'minuta'}, ['minuta', 'minutas']),
    ]}


FIJAS = {
    'presupuesto': ('consultar_presupuesto', {}),
    'gastos': ('consultar_datos', {'recurso': 'gastos', 'operacion': 'listar'}),
    'avisos': ('leer_avisos', {}),
    'proyectos': ('listar_mis_proyectos', {}),
    'integrantes': ('listar_integrantes', {}),
    'avance': ('consultar_dashboard', {}),
    'minutas': ('consultar_datos', {'recurso': 'minutas', 'operacion': 'listar'}),
    'reportes': ('consultar_datos', {'recurso': 'reportes', 'operacion': 'listar'}),
    'invitaciones': ('listar_mis_invitaciones', {}),
    'resumen': ('resumen_inicio', {}),
}
# Texto de cada concepto cuando se ofrece como opción, y palabras que lo eligen al responder
OPCION_CONCEPTO = {
    'actividades': ('Mis actividades', ['actividades', 'tareas', 'pendientes', 'chamba']),
    'reuniones': ('Mis reuniones', ['reunion', 'reuniones', 'junta', 'juntas', 'meet']),
    'presupuesto': ('El presupuesto', ['presupuesto', 'lana', 'dinero']),
    'gastos': ('Los gastos', ['gastos', 'gasto']),
    'avisos': ('Mis avisos', ['avisos', 'aviso', 'notificaciones', 'mensajes']),
    'incidentes': ('Los incidentes abiertos', ['incidentes', 'problemas', 'broncas', 'fallas']),
    'proyectos': ('Mis proyectos', ['proyectos']),
    'integrantes': ('Los integrantes del proyecto', ['integrantes', 'miembros', 'equipo', 'quien', 'quienes']),
    'avance': ('El avance del proyecto', ['avance', 'progreso', 'dashboard']),
    'minutas': ('Las minutas', ['minutas', 'minuta']),
    'reportes': ('Los reportes', ['reportes', 'reporte']),
    'plantillas': ('Las plantillas de reporte', ['plantillas']),
    'invitaciones': ('Mis invitaciones', ['invitaciones']),
    'resumen': ('Mi resumen', ['resumen']),
}


def _opcion(texto, tool, argumentos, claves):
    return {'texto': texto, 'tool': tool, 'argumentos': argumentos, 'claves': claves}


def _resolver(concepto, texto, usuario, proyecto, alcance=None):
    """(tool, argumentos) o pregunta para un concepto. Con alcance sin decidir y si es líder, pregunta cuál."""
    if concepto == 'actividades':
        lider = _es_lider(usuario, proyecto)
        alcance = alcance or _alcance(texto) or (None if lider else 'mias')
        if alcance is None:
            mias, equipo = _actividades(texto, lider, 'mias'), _actividades(texto, lider, 'equipo')
            vencen = mias[0] == 'consultar_vencimientos'
            return {'pregunta': '¿Quieres ver ' + ('lo tuyo o lo de tu equipo?' if vencen else
                                                  'tus actividades o las de tu equipo?'),
                    'opciones': [_opcion('Lo mío' if vencen else 'Mis actividades', *mias,
                                         ['mio', 'mios', 'mia', 'mias', 'mis', 'mi', 'yo', 'tuyas', 'tuyo', 'tuyos']),
                                 _opcion('Lo del equipo' if vencen else 'Actividades del equipo', *equipo,
                                         ['equipo', 'todos', 'todas', 'demas'])]}
        return _actividades(texto, lider, alcance)
    if concepto == 'reuniones':
        return _reuniones(texto)
    if concepto == 'incidentes':
        return _incidentes(texto)
    if concepto == 'plantillas':
        return _plantillas(texto)
    tool, argumentos = FIJAS[concepto]
    return tool, dict(argumentos)


def interpretar(normal, usuario, proyecto=None):
    """Consulta reconocida por palabras clave (ver el docstring del módulo). «proyecto»: id del proyecto activo, solo
    para decidir si es líder; los argumentos nunca lo incluyen."""
    palabras = limpiar(normal)
    if not palabras or len(palabras) > MAX_PALABRAS:
        return None
    texto = ' '.join(palabras)
    # «nueva reunión» sin verbo claro: es una acción de agendar, no una consulta de reuniones
    if NUEVA_REUNION.search(texto) and not re.search(
            r'\b(?:que|cual|cuales|hay|tengo|tenemos|mis|proximas?|agendadas?)\b', texto):
        return 'preparar_reunion', {}
    if NUEVA_ACTIVIDAD.search(texto) and not CONSULTA_INICIO.search(texto):
        return None
    if (ACCIONES & set(palabras) or AGENDA_ACCION.search(texto) or UN_PROBLEMA.search(texto) or AYUDA.search(texto)
            or CONCRETO.search(texto) or COMPLEJO.search(texto)):
        return None
    conceptos = _conceptos(texto)
    if not conceptos and (RETRASO.search(texto) or SIN_EMPEZAR.search(texto) or EN_PROCESO.search(texto)
                          or VENCE.search(texto) or re.search(r'\b(?:me|nos) (?:toca|tocan|falta|faltan)\b', texto)
                          or (TERMINADA.search(texto) and MIAS.search(texto))):
        conceptos = ['actividades']
    if not conceptos or len(conceptos) > 3:
        return None
    # Una persona del proyecto mencionada por nombre: es una consulta sobre alguien en particular
    personas, _ = buscar_personas(texto, proyectos_abiertos(usuario))
    if any(p.pk != usuario.pk for p in personas):
        return None
    if len(conceptos) == 1:
        return _resolver(conceptos[0], texto, usuario, proyecto)
    opciones = []
    for concepto in conceptos:
        resultado = _resolver(concepto, texto, usuario, proyecto, alcance='mias' if concepto == 'actividades' else None)
        if isinstance(resultado, dict):
            resultado = (resultado['opciones'][0]['tool'], resultado['opciones'][0]['argumentos'])
        texto_opcion, claves = OPCION_CONCEPTO[concepto]
        opciones.append(_opcion(texto_opcion, *resultado, claves))
    nombres = [o['texto'][0].lower() + o['texto'][1:] for o in opciones]
    return {'pregunta': f'¿Qué quieres consultar: {", ".join(nombres[:-1])} o {nombres[-1]}?', 'opciones': opciones}


ORDINALES = [{'1', 'uno', 'una', 'primera', 'primero', 'primer'}, {'2', 'dos', 'segunda', 'segundo'},
             {'3', 'tres', 'tercera', 'tercero'}]


def elegir(normal, opciones):
    """Opción que el usuario eligió al responder la pregunta (por su texto, su número o sus palabras), o None."""
    if not opciones:
        return None
    palabras = limpiar(normal)
    texto = ' '.join(palabras)
    for opcion in opciones:
        if ' '.join(limpiar(normalizar(opcion.get('texto', '')))) == texto:
            return opcion
    for i, ordinal in enumerate(ORDINALES[:len(opciones)]):
        if ordinal & set(palabras) and len(palabras) <= 3:
            return opciones[i]
    elegidas = [o for o in opciones if set(o.get('claves') or []) & set(palabras)]
    return elegidas[0] if len(elegidas) == 1 else None


def atajo_de(usuario, tool, argumentos):
    """Id del atajo del banco con la misma tool y argumentos (para registrar la vía y las sugerencias), o None."""
    rol = 'lider' if usuario.es_lider else 'miembro'
    for atajo in banco()['atajos']:
        if (atajo.get('tool') == tool and dict(atajo.get('argumentos') or {}) == argumentos
                and rol in atajo.get('roles', ['lider', 'miembro'])):
            return atajo['id']
    return None
