"""Intérprete por reglas de lo que el usuario le pide al agente (sin IA externa).

Reconoce tres tipos de petición en español:
- asignar_actividad: «Asigna conectar correo con el agente a Mauricio»
- agendar_reunion: «Agenda reunión de seguimiento el viernes a las diez»
- consultar: «¿Qué actividades tengo?», «¿Qué vence esta semana?», «¿Cuándo es la próxima reunión?», «¿Cómo va el proyecto?»
"""
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from difflib import SequenceMatcher

from django.utils import timezone

from actividades.models import Actividad
from proyectos.models import Proyecto, ProyectoMiembro
from reuniones.models import Reunion

ASIGNAR_ACTIVIDAD = 'asignar_actividad'
AGENDAR_REUNION = 'agendar_reunion'
CONSULTAR = 'consultar'

MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre',
         'noviembre', 'diciembre']
MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
DIAS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo']
NUMEROS = {'una': 1, 'uno': 1, 'dos': 2, 'tres': 3, 'cuatro': 4, 'cinco': 5, 'seis': 6, 'siete': 7, 'ocho': 8,
           'nueve': 9, 'diez': 10, 'once': 11, 'doce': 12}
AYUDA = ('Puedes pedirme: «asigna <actividad> a <persona>», «agenda reunión de <tema> el <día> a las <hora>», '
         '«¿qué actividades tengo?», «¿qué vence esta semana?», «¿cuándo es la próxima reunión?» o «¿cómo va el proyecto?».')
PROYECTOS_CERRADOS = ['completado', 'cancelado']


@dataclass
class Interpretacion:
    """Resultado de interpretar un comando. Sin tipo, el comando no se entendió o le falta algo (ver respuesta)."""
    tipo: str | None = None
    accion: str | None = None
    respuesta: str = ''
    actividad: Actividad | None = None
    responsable: object = None
    proyecto: Proyecto | None = None
    titulo: str = ''
    fecha: date | None = None
    hora: time | None = None
    modalidad: str = 'presencial'
    participantes: list = field(default_factory=list)


# ===================== Texto =====================

def normalizar(texto):
    """Minúsculas, sin acentos ni signos, con espacios simples."""
    texto = ''.join(c for c in unicodedata.normalize('NFD', texto.lower()) if unicodedata.category(c) != 'Mn')
    texto = re.sub(r'[¿?¡!.,;«»"“”]', ' ', texto)
    return re.sub(r'\s+', ' ', texto).strip()


def fecha_corta(valor):
    return f'{valor.day} {MESES_CORTOS[valor.month - 1]}'


def hora_texto(valor):
    return valor.strftime('%H:%M')


def lista(nombres):
    nombres = list(nombres)
    return nombres[0] if len(nombres) == 1 else f'{", ".join(nombres[:-1])} y {nombres[-1]}'


# ===================== Personas, actividades y proyectos =====================

def proyectos_abiertos(usuario):
    return Proyecto.objects.filter(miembros__usuario=usuario).exclude(estado__in=PROYECTOS_CERRADOS).distinct()


def _nombres_de(usuario):
    return {normalizar(usuario.nombre_completo), normalizar(usuario.nombre_pila)}


def buscar_personas(texto, proyectos):
    """Personas de los proyectos cuyo nombre aparece en el texto; si varias coinciden, gana el nombre más largo.
    Regresa (personas, nombre que coincidió)."""
    texto = f' {normalizar(texto)} '
    mejores, elegido = {}, ''
    for pm in ProyectoMiembro.objects.filter(proyecto__in=proyectos).select_related('usuario'):
        for nombre in _nombres_de(pm.usuario):
            if f' {nombre} ' not in texto or len(nombre) < len(elegido):
                continue
            if len(nombre) > len(elegido):
                mejores, elegido = {}, nombre
            mejores[pm.usuario.pk] = pm.usuario
    return list(mejores.values()), elegido


def buscar_actividad(texto, proyectos):
    """Actividad sin terminar cuyo título se parece más al texto. Regresa (actividad, candidatas empatadas)."""
    buscado = normalizar(texto)
    puntajes = []
    for actividad in Actividad.objects.filter(proyecto__in=proyectos).exclude(estado='terminada'):
        titulo = normalizar(actividad.titulo)
        if titulo == buscado:
            puntaje = 2
        elif buscado and (buscado in titulo or titulo in buscado):
            puntaje = 1.5
        else:
            puntaje = SequenceMatcher(None, buscado, titulo).ratio()
        if puntaje >= 0.6:
            puntajes.append((puntaje, actividad))
    if not puntajes:
        return None, []
    mejor = max(p for p, _ in puntajes)
    empatadas = [a for p, a in puntajes if p == mejor]
    return (empatadas[0], []) if len(empatadas) == 1 else (None, empatadas)


# Relleno que suele anteceder al nombre al responder «¿De cuál proyecto?»: «de inventario», «el proyecto Manual»
RELLENO_PROYECTO = re.compile(r'^(?:(?:de|del|el|la|los|las|en|para|al|a|proyecto)\s+)+')
# Palabras que no distinguen un nombre de proyecto de otro
VACIAS_PROYECTO = {'de', 'del', 'el', 'la', 'los', 'las', 'y', 'en', 'para', 'al', 'a', 'proyecto', 'un', 'una'}
UMBRAL_PROYECTO = 0.72  # parecido mínimo del nombre completo (sin palabras vacías)
UMBRAL_PALABRA = 0.7    # parecido mínimo de cada palabra significativa con alguna del nombre
MARGEN_EMPATE = 0.05    # candidatos a menos de esto del mejor se consideran empatados


def _sin_relleno(texto):
    return RELLENO_PROYECTO.sub('', normalizar(texto) + ' ').strip()


def _significativas(texto):
    return [p for p in texto.split() if p not in VACIAS_PROYECTO]


def proyectos_aproximados(texto, proyectos):
    """Proyectos cuyo nombre se parece al texto cuando no hubo coincidencia exacta ni por contención (p. ej. una
    respuesta dictada por voz). Quita el relleno inicial («de», «el proyecto»…) y prueba, en orden:
    1. nombre igual al texto limpio;
    2. nombres que contienen todas sus palabras significativas («inventario» → «App de inventario»);
    3. parecido aproximado: el nombre sin palabras vacías ≥ UMBRAL_PROYECTO y cada palabra significativa
       ≥ UMBRAL_PALABRA con alguna del nombre («app alimentario» → «App de inventario», pero no «app ventas»).
    Regresa la lista de candidatos: uno si es claro, varios si quedan empatados (quien llama pregunta cuál)."""
    proyectos = list(proyectos)
    limpio = _sin_relleno(texto)
    palabras = _significativas(limpio)
    if not palabras:
        return []
    nombres = [(p, normalizar(p.nombre)) for p in proyectos]
    exactos = [p for p, n in nombres if n == limpio]
    if exactos:
        return exactos

    def tiene(palabra, tokens):
        return any(t == palabra or len(palabra) >= 4 and t.startswith(palabra) for t in tokens)

    por_palabras = [p for p, n in nombres if all(tiene(w, n.split()) for w in palabras)]
    if por_palabras:
        return por_palabras

    compacto = ' '.join(palabras)
    puntajes = []
    for p, n in nombres:
        tokens = _significativas(n)
        if not tokens:
            continue
        if not all(max(SequenceMatcher(None, w, t).ratio() for t in tokens) >= UMBRAL_PALABRA for w in palabras):
            continue
        puntaje = SequenceMatcher(None, compacto, ' '.join(tokens)).ratio()
        if puntaje >= UMBRAL_PROYECTO:
            puntajes.append((puntaje, p))
    mejor = max((s for s, _ in puntajes), default=0)
    return [p for s, p in sorted(puntajes, key=lambda x: -x[0]) if s >= mejor - MARGEN_EMPATE]


def elegir_proyecto(texto, usuario):
    """Proyecto abierto del usuario nombrado en el texto, o el único que tiene. Regresa (proyecto, mensaje de error)."""
    proyectos = list(proyectos_abiertos(usuario))
    if not proyectos:
        return None, 'No participas en ningún proyecto abierto.'
    normal = f' {normalizar(texto)} '
    nombrados = [p for p in proyectos if f' {normalizar(p.nombre)} ' in normal]
    if not nombrados and (m := re.search(r'\b(?:en|del|para) (?:el )?proyecto (.+)$', normal.strip())):
        nombrados = proyectos_aproximados(m.group(1), proyectos)  # «en el proyecto app alimentario»
    if len(nombrados) == 1:
        return nombrados[0], ''
    if len(proyectos) == 1:
        return proyectos[0], ''
    return None, f'¿De qué proyecto? Menciona uno: {lista(p.nombre for p in proyectos)}.'


# ===================== Fechas y horas =====================

def _hora(texto):
    """Hora de frases como «a las diez», «a las 4:30 de la tarde», «a mediodía». Regresa (hora, texto sin la hora)."""
    if m := re.search(r'\b(?:a(?:l)? )?medio ?dia\b', texto):
        return time(12, 0), texto.replace(m.group(0), ' ')
    numero = r'(\d{1,2}|' + '|'.join(NUMEROS) + r')'
    sufijo = r'(am|pm|a m|p m|de la manana|de la tarde|de la noche|hrs|horas)'
    patron = (rf'\ba (?:las|la) {numero}(?:(?::| y )(\d{{2}}|media|cuarto))?'
              rf'(?: ?{sufijo})?\b')
    m = re.search(patron, texto)
    if not m:
        # «4 de la tarde» sin «a las»: el sufijo deja claro que es una hora, no el día de una fecha
        m = re.search(rf'\b{numero}(?:(?::| y )(\d{{2}}|media|cuarto))? ?{sufijo}\b', texto)
    if not m:
        return None, texto
    horas = int(m.group(1)) if m.group(1).isdigit() else NUMEROS[m.group(1)]
    minutos = {'media': 30, 'cuarto': 15, None: 0}.get(m.group(2), None)
    minutos = int(m.group(2)) if minutos is None else minutos
    sufijo = (m.group(3) or '').replace(' ', '')
    if sufijo in ('pm', 'delatarde', 'delanoche') and horas < 12 or not sufijo and 1 <= horas <= 7:
        horas += 12  # sin indicar, de 1 a 7 se entiende por la tarde (horario de trabajo)
    if sufijo in ('am', 'delamanana') and horas == 12:
        horas = 0
    if horas > 23 or minutos > 59:
        return None, texto
    return time(horas, minutos), texto.replace(m.group(0), ' ')


CANTIDADES = {**NUMEROS, 'un': 1, 'quince': 15}
SEMANA_SIGUIENTE = re.compile(r'\b(?:la )?(?:otra|proxima|siguiente) semana\b|\bla semana que viene\b|\bsemana entrante\b')


def _fecha(texto, hoy):
    """Fecha de «hoy», «mañana», «el viernes», «el 15», «el 15 de noviembre», «15/11», «en dos días», «dentro de una
    semana», «fin de mes» o «la próxima semana» (su lunes; con un día, ese día de la semana siguiente). «De la mañana»
    o «en la mañana» no son mañana."""
    if re.search(r'\bpasado manana\b', texto):
        return hoy + timedelta(days=2)
    if re.search(r'(?<!la )\bmanana\b', texto):
        return hoy + timedelta(days=1)
    if re.search(r'\bhoy\b', texto):
        return hoy
    if re.search(r'\bayer\b', texto):
        return hoy - timedelta(days=1)
    if m := re.search(r'\b(?:en|dentro de) (\d+|' + '|'.join(CANTIDADES) + r') (dias?|semanas?)\b', texto):
        cantidad = int(m[1]) if m[1].isdigit() else CANTIDADES[m[1]]
        return hoy + timedelta(days=cantidad * (7 if m[2].startswith('semana') else 1))
    if re.search(r'\b(?:a )?(?:fin|final|finales) de(?:l)? mes\b', texto):
        siguiente = (hoy.replace(day=28) + timedelta(days=4)).replace(day=1)
        return siguiente - timedelta(days=1)
    if SEMANA_SIGUIENTE.search(texto):
        lunes = hoy + timedelta(days=7 - hoy.weekday())
        dia = next((i for i, d in enumerate(DIAS) if re.search(rf'\b{d}\b', texto)), 0)
        return lunes + timedelta(days=dia)
    for i, dia in enumerate(DIAS):
        if re.search(rf'\b{dia}\b', texto):
            return hoy + timedelta(days=(i - hoy.weekday() - 1) % 7 + 1)
    if m := re.search(r'\b(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?\b', texto):
        anio = int(m.group(3)) if m.group(3) else hoy.year
        return _fecha_valida(int(m.group(1)), int(m.group(2)), anio + 2000 if anio < 100 else anio, hoy, not m.group(3))
    if m := re.search(r'\b(?:(?:el|para el|este) )?(\d{1,2})(?: de (' + '|'.join(MESES) + r'))?\b', texto):
        if m.group(2) and (anio := re.match(r'\s+(?:de el |del |de )?(\d{4})\b', texto[m.end():])):
            return _fecha_valida(int(m.group(1)), MESES.index(m.group(2)) + 1, int(anio[1]), hoy, False)
        mes = MESES.index(m.group(2)) + 1 if m.group(2) else hoy.month
        dia = int(m.group(1))
        if not m.group(2) and dia < hoy.day:
            mes = mes % 12 + 1  # «el 3» cuando ya pasó el 3 de este mes: el del siguiente
        return _fecha_valida(dia, mes, hoy.year + (mes < hoy.month), hoy, True)
    return None


def _fecha_valida(dia, mes, anio, hoy, ajustar_anio):
    try:
        valor = date(anio, mes, dia)
    except ValueError:
        return None
    if ajustar_anio and valor < hoy:
        try:
            valor = valor.replace(year=valor.year + 1)
        except ValueError:
            return None
    return valor


def _titulo_reunion(original):
    """Tema de «reunión de/para/sobre <tema>» hasta donde empieza la fecha, la hora o los participantes."""
    corte = (r'(?=\s+(?:el|este|esta|para el|hoy|ma[ñn]ana|pasado|a las?|a medio|al medio|con|virtual|presencial|'
             r'en(?: el| la)? proyecto|del proyecto|' + '|'.join(DIAS) + r'|mi[ée]rcoles|s[áa]bado)\b|[.,?!]|$)')
    m = re.search(r'reuni[oó]n\s+((?:de|para|sobre)\s+.+?)' + corte, original, re.IGNORECASE)
    return f'Reunión {m.group(1).strip()}'[:200] if m else 'Reunión del equipo'


# ===================== Tipos de petición =====================

def _asignar(normal, usuario):
    m = re.match(r'(?:por favor )?(?:re)?(?:asigna|asignale|asignar|pasale|dale)\b(.*)', normal)
    resto = re.sub(r'^\s*(?:la actividad|la tarea|el pendiente|la|el)\s+', ' ', m.group(1)).strip()
    resto = re.sub(r'^(?:de|que)\s+', '', resto)
    proyectos = proyectos_abiertos(usuario)
    if resto.startswith('a '):  # «asigna a Mauricio la actividad X»
        personas, nombre = buscar_personas(resto, proyectos)
        texto_actividad = resto[2:].replace(nombre, '', 1) if nombre else ''
    elif ' a ' in resto:  # «asigna X a Mauricio»
        texto_actividad, texto_persona = resto.rsplit(' a ', 1)
        personas, _ = buscar_personas(texto_persona, proyectos)
    else:
        return Interpretacion(respuesta='¿A quién se la asigno? Di «asigna <actividad> a <persona>».')
    texto_actividad = re.sub(r'^\s*(?:la actividad|la tarea|la|el)\s+', '', f' {texto_actividad.strip()}').strip()

    if not personas:
        return Interpretacion(respuesta='No encontré a esa persona en tus proyectos.')
    if len(personas) > 1:
        return Interpretacion(respuesta=f'Hay varias personas con ese nombre: {lista(p.nombre_completo for p in personas)}. '
                                        'Di también el apellido.')
    actividad, empatadas = buscar_actividad(texto_actividad, proyectos)
    if empatadas:
        return Interpretacion(respuesta=f'¿Cuál actividad? {lista(f"«{a.titulo}»" for a in empatadas[:4])}.')
    if not actividad:
        return Interpretacion(respuesta=f'No encontré una actividad sin terminar llamada «{texto_actividad.strip()}».')
    responsable = personas[0]
    if not ProyectoMiembro.objects.filter(proyecto=actividad.proyecto, usuario=responsable).exists():
        return Interpretacion(respuesta=f'{responsable.nombre_completo} no participa en «{actividad.proyecto.nombre}».')
    if actividad.responsable_id == responsable.pk:
        return Interpretacion(respuesta=f'«{actividad.titulo}» ya es de {responsable.nombre_completo}.')
    return Interpretacion(tipo=ASIGNAR_ACTIVIDAD, accion='reasignar_actividad', actividad=actividad,
                          responsable=responsable, proyecto=actividad.proyecto,
                          respuesta=f'Asignar «{actividad.titulo}» a {responsable.nombre_completo}.')


def _agendar(original, normal, usuario, ahora):
    hora, sin_hora = _hora(normal)
    fecha = _fecha(sin_hora, ahora.date())
    if not fecha:
        return Interpretacion(respuesta='¿Para qué día es la reunión? Por ejemplo «el viernes» o «el 15 de noviembre».')
    if not hora:
        return Interpretacion(respuesta='¿A qué hora es la reunión? Por ejemplo «a las diez».')
    if datetime.combine(fecha, hora) < ahora.replace(tzinfo=None):
        return Interpretacion(respuesta='Esa fecha ya pasó; dime un día y hora próximos.')
    proyecto, error = elegir_proyecto(normal, usuario)
    if not proyecto:
        return Interpretacion(respuesta=error)
    con = normal.split(' con ', 1)[1] if ' con ' in normal else ''
    participantes = buscar_personas(con, [proyecto])[0] if con else []
    if not participantes:  # sin nombres: todo el proyecto
        participantes = [pm.usuario for pm in ProyectoMiembro.objects.filter(proyecto=proyecto).select_related('usuario')]
    titulo = _titulo_reunion(original)
    modalidad = 'virtual' if re.search(r'\b(virtual|en linea|videollamada|meet|zoom|teams)\b', normal) else 'presencial'
    return Interpretacion(tipo=AGENDAR_REUNION, accion='crear_reunion', proyecto=proyecto, titulo=titulo, fecha=fecha,
                          hora=hora, modalidad=modalidad, participantes=participantes,
                          respuesta=f'Agendar «{titulo}» ({modalidad}) el {fecha_corta(fecha)} a las {hora_texto(hora)} '
                                    f'en «{proyecto.nombre}».')


def _consultar(normal, usuario, ahora):
    hoy = ahora.date()
    pendientes = (Actividad.objects.filter(responsable=usuario, proyecto__in=proyectos_abiertos(usuario))
                  .exclude(estado='terminada').order_by('fecha_limite'))

    if re.search(r'\breunion(es)?\b', normal):
        reuniones = (Reunion.objects.filter(participantes__usuario=usuario, estado='aprobada', fecha__gte=hoy)
                     .order_by('fecha', 'hora')[:3])
        if not reuniones:
            texto = 'No tienes reuniones próximas.'
        else:
            texto = 'Tus próximas reuniones: ' + '; '.join(
                f'«{r.titulo}» el {fecha_corta(r.fecha)} a las {hora_texto(r.hora)}' for r in reuniones) + '.'
        return Interpretacion(tipo=CONSULTAR, accion='listar_reuniones', respuesta=texto)

    if re.search(r'\b(vence|vencen|vencer|vencida|vencidas|atrasad\w*|retrasad\w*|limite|entregar)\b', normal):
        atrasadas = [a for a in pendientes if a.fecha_limite < hoy]
        proximas = [a for a in pendientes if hoy <= a.fecha_limite <= hoy + timedelta(days=7)]
        partes = []
        if atrasadas:
            partes.append(f'Atrasadas: {lista(f"«{a.titulo}» ({fecha_corta(a.fecha_limite)})" for a in atrasadas[:4])}.')
        if proximas:
            partes.append(f'Vencen esta semana: {lista(f"«{a.titulo}» ({fecha_corta(a.fecha_limite)})" for a in proximas[:4])}.')
        return Interpretacion(tipo=CONSULTAR, accion='listar_vencimientos',
                              respuesta=' '.join(partes) or 'No tienes actividades atrasadas ni por vencer esta semana.')

    if re.search(r'\b(avance|progreso|como va|como vamos|estado del proyecto|resumen)\b', normal):
        partes = []
        for proyecto in proyectos_abiertos(usuario):
            actividades = Actividad.objects.filter(proyecto=proyecto)
            total = actividades.count()
            terminadas = actividades.filter(estado='terminada').count()
            atrasadas = actividades.exclude(estado='terminada').filter(fecha_limite__lt=hoy).count()
            if total:
                partes.append(f'«{proyecto.nombre}»: {terminadas} de {total} actividades terminadas '
                              f'({round(terminadas * 100 / total)} %)' + (f', {atrasadas} atrasadas' if atrasadas else ''))
        return Interpretacion(tipo=CONSULTAR, accion='resumen_proyectos',
                              respuesta=('; '.join(partes) + '.') if partes else 'Tus proyectos aún no tienen actividades.')

    if re.search(r'\b(actividad(es)?|tarea(s)?|pendiente(s)?|que tengo|me toca|asignad\w*)\b', normal):
        if not pendientes:
            return Interpretacion(tipo=CONSULTAR, accion='listar_actividades', respuesta='No tienes actividades pendientes.')
        primeras = list(pendientes[:5])
        texto = (f'Tienes {len(pendientes)} sin terminar: '
                 + '; '.join(f'«{a.titulo}» ({fecha_corta(a.fecha_limite)})' for a in primeras)
                 + ('…' if len(pendientes) > 5 else '.'))
        return Interpretacion(tipo=CONSULTAR, accion='listar_actividades', respuesta=texto)

    return None


def interpretar(texto, usuario, ahora=None):
    """Interpreta el comando con la fecha de referencia ahora (por defecto, la hora local actual)."""
    ahora = timezone.localtime(ahora or timezone.now())
    normal = normalizar(texto)
    if not normal:
        return Interpretacion(respuesta='No escuché nada. ' + AYUDA)
    if re.match(r'(?:por favor )?(?:re)?(?:asigna|asignale|asignar|pasale|dale)\b', normal):
        return _asignar(normal, usuario)
    if re.search(r'\b(agenda|agendar|agendame|programa|programar|organiza|convoca|crea|crear|pon|haz)\b.*\breunion\b', normal):
        return _agendar(texto, normal, usuario, ahora)
    return _consultar(normal, usuario, ahora) or Interpretacion(respuesta='No entendí la petición. ' + AYUDA)
