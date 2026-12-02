"""Lectura sin IA de lo que responde la persona a una pregunta del agente.

- Confirmar o negar: «sí», «sí, adelante», «no gracias» solo cuentan si el mensaje entero es la confirmación o la
  negación. «sí, pero mejor el martes» o «no, mejor a las 5» son correcciones, no respuestas de sí o no.
- Correcciones de una acción preparada: «mejor el martes», «que sea alta», «cámbiala a las 5», «está mal la hora».
- Datos sueltos: «el viernes», «a las 4», «virtual», «alta», «todo el equipo», «el segundo», «el otro proyecto».

Las tools siguen validando todo: aquí solo se reconoce qué dato dijo la persona y se le pasa a la tool tal como lo
haría la IA (fechas y horas en español, nombres de personas o actividades, valores de una lista).
"""
import re

from . import banco
from .interprete import DIAS, MESES, _fecha, _hora, normalizar

# ===================== Sí y no =====================

# Confirmaciones fuertes: solo estas ejecutan una acción. «ok», «listo», «va» o «gracias» preguntan antes.
CONFIRMA = ['si', 'sip', 'sipi', 'claro', 'confirmo', 'confirma', 'confirmas', 'confirmado', 'confirmar', 'confirmalo',
            'confirmala', 'claro que si', 'si confirmo', 'si quedo listo', 'quedo listo', 'hazlo', 'hazla', 'envialo',
            'mandalo', 'agendala', 'agendalo', 'asignala', 'reasignala', 'registralo', 'guardalo', 'proponla',
            'proponlo', 'adelante', 'dale', 'procede', 'correcto', 'de acuerdo', 'por supuesto', 'si claro',
            'si por favor', 'si hazlo']
# Confirmaciones débiles: se aceptan como «quiero confirmar», pero piden un «sí» explícito.
DEBILES = ['ok', 'okay', 'okey', 'oki', 'va', 'sale', 'listo', 'hecho', 'perfecto', 'esta bien', 'vale', 'exacto',
           'eso es', 'asi es', 'por favor', 'porfa', 'gracias', 'andale', 'orale', 'aja', 'arre', 'chido', 'excelente',
           'jalo', 'obvio', 'simon', 'simona', 'sobres', 'ya estas', 'eso mero']
# Del banco de modismos solo estos cuentan como fuertes; el resto pide confirmación.
MODISMOS_FUERTES = {'afirmativo', 'asi es', 'confirmado', 'por supuesto', 'procede', 'sipi', 'de una'}
NIEGA = ['no', 'nop', 'nel', 'nopi', 'mejor no', 'no gracias', 'para nada', 'negativo', 'todavia no', 'aun no',
         'ahorita no', 'cancela', 'cancelar', 'cancelalo', 'cancelala', 'olvidalo', 'dejalo', 'mejor olvidalo']
CORTESIA = ['gracias', 'muchas gracias', 'por favor', 'porfa', 'oye', 'ya', 'quedo']


def _modismos(clave):
    return [normalizar(p) for p in banco.banco().get('modismos', {}).get(clave, []) if p]


def _solo(normal, permitidas):
    """El mensaje está hecho solo de frases de la lista (en cualquier orden). Regresa las frases que usó o None."""
    resto, usadas = f' {normal} ', []
    for frase in sorted(set(permitidas), key=len, reverse=True):
        patron = f' {frase} '
        while patron in resto:
            resto = resto.replace(patron, ' ', 1)
            usadas.append(frase)
    return usadas if usadas and not resto.strip() else None


def es_confirmacion(normal):
    """Solo una confirmación fuerte ejecuta una acción."""
    usadas = _solo(normal, CONFIRMA + [m for m in _modismos('confirmar') if m in MODISMOS_FUERTES] + CORTESIA)
    return bool(usadas) and not set(usadas) <= set(CORTESIA)


def es_confirmacion_debil(normal):
    """«Ok», «listo», «va»…: no ejecutan, pero el agente pregunta «¿Confirmas?» en vez de tratarlos como un dato."""
    debiles = [m for m in _modismos('confirmar') if m not in MODISMOS_FUERTES]
    usadas = _solo(normal, DEBILES + debiles + CORTESIA)
    return bool(usadas) and not set(usadas) <= set(CORTESIA)


def es_negacion(normal):
    usadas = _solo(normal, NIEGA + _modismos('negar') + _modismos('cancelar') + CORTESIA)
    return bool(usadas) and not set(usadas) <= set(CORTESIA)


def booleano(normal):
    """Respuesta de sí o no a una pregunta que pide justo eso («¿Aviso también al líder?»)."""
    if es_confirmacion(normal) or re.fullmatch(r'(?:si )?(?:avisale|avisa|mandalo|envialo|si avisale)', normal):
        return True
    if es_negacion(normal) or re.fullmatch(r'no (?:le )?(?:avises|lo avises|aviso|hace falta|es necesario)', normal):
        return False
    return None


# ===================== Valores de una lista =====================

SINONIMOS = {
    'prioridad': {'baja': ['baja', 'poca', 'bajita', 'prioridad baja', 'la baja', 'no es urgente'],
                  'media': ['media', 'normal', 'regular', 'prioridad media', 'la media', 'intermedia'],
                  'alta': ['alta', 'prioridad alta', 'la alta', 'importante', 'alta prioridad'],
                  'urgente': ['urgente', 'prioridad urgente', 'muy urgente', 'la urgente', 'critica', 'urgentisima']},
    'modalidad': {'presencial': ['presencial', 'en persona', 'en la oficina', 'cara a cara', 'presencialmente'],
                  'virtual': ['virtual', 'en linea', 'online', 'videollamada', 'por meet', 'por zoom', 'por teams',
                              'remota', 'remoto', 'a distancia', 'virtualmente', 'llamada']},
    'canal': {'aviso': ['aviso', 'como aviso', 'en la aplicacion', 'en la app', 'por la app', 'notificacion',
                        'aviso en la aplicacion', 'solo aviso', 'por aviso', 'en la aplicacion nada mas'],
              'correo': ['correo', 'por correo', 'email', 'por email', 'mail', 'solo correo', 'correo electronico',
                         'por correo electronico'],
              'ambos': ['ambos', 'los dos', 'las dos', 'correo y aviso', 'aviso y correo', 'por los dos medios',
                        'por ambos', 'de las dos formas', 'las dos cosas']},
    'tipo': {'reporte': ['reporte', 'reportes', 'de reporte', 'de reportes', 'las de reporte'],
             'minuta': ['minuta', 'minutas', 'de minuta', 'de minutas', 'las de minuta']},
    'estado_actividad': {'pendiente': ['pendiente', 'sin empezar', 'por hacer', 'sin iniciar'],
                         'en_proceso': ['en proceso', 'en progreso', 'empezada', 'iniciada', 'en curso', 'trabajando'],
                         'terminada': ['terminada', 'terminado', 'completada', 'hecha', 'lista', 'finalizada',
                                       'acabada', 'cerrada']},
    'estado_incidente': {'abierto': ['abierto', 'abierta', 'reabierto', 'pendiente'],
                         'en_atencion': ['en atencion', 'atendiendo', 'en revision', 'en proceso'],
                         'resuelto': ['resuelto', 'resuelta', 'solucionado', 'arreglado', 'cerrado']},
    'alcance': {'mias': ['mias', 'las mias', 'solo las mias', 'mios'],
                'proyecto': ['proyecto', 'todo el proyecto', 'las del proyecto', 'de todos', 'todas']},
}
# Campo de cada tool → lista de sinónimos que lo lee
LISTA_DE = {'prioridad': 'prioridad', 'modalidad': 'modalidad', 'canal': 'canal', 'tipo': 'tipo', 'alcance': 'alcance'}
RELLENO_VALOR = re.compile(r'^(?:(?:mejor|pues|este|ah|eh|que sea|ponle|ponla|ponlo|de|la|el|con|es|seria|sera)\s+)+')


def lista_de(tool, campo):
    if campo == 'estado':
        return 'estado_incidente' if tool == 'preparar_estado_incidente' else 'estado_actividad'
    return LISTA_DE.get(campo)


def valor_de_lista(nombre, normal):
    """Valor de la lista (p. ej. «virtual») si el mensaje es uno de sus sinónimos, o None."""
    limpio = RELLENO_VALOR.sub('', normal).strip()
    for valor, frases in SINONIMOS[nombre].items():
        if normal in frases or limpio in frases or limpio == valor.replace('_', ' '):
            return valor
    return None


# ===================== Fechas y horas =====================

FECHA_EXPLICITA = re.compile(
    r'\b(?:hoy|(?<!la )manana|pasado manana|' + '|'.join(DIAS) + r'|\d{1,2}/\d{1,2}(?:/\d{2,4})?|'
    r'(?:el|para el|este) \d{1,2}(?: de (?:' + '|'.join(MESES) + r'))?|fin de mes|'
    r'(?:en|dentro de) (?:\d+|una?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|quince) (?:dias?|semanas?)|'
    r'(?:la )?(?:otra|proxima|siguiente) semana|la semana que viene|semana entrante)\b')


def fecha_en(normal, hoy):
    """Fecha dicha en el mensaje (quitando antes la hora, para que «de la mañana» no sea mañana), o None."""
    _, sin_hora = _hora(normal)
    if not FECHA_EXPLICITA.search(sin_hora):
        return None
    return _fecha(sin_hora, hoy)


def hora_en(normal):
    hora, _ = _hora(normal)
    if hora is None and (m := re.fullmatch(r'(?:a )?(?:las? )?(\d{1,2})(?::(\d{2}))?(?: ?(am|pm))?', normal)):
        hora, _ = _hora(f'a las {m[1]}' + (f':{m[2]}' if m[2] else '') + (f' {m[3]}' if m[3] else ''))
    return hora


# ===================== Lo que dice un mensaje, por tool =====================

PRIORIDAD_DICHA = re.compile(r'\b(?:prioridad|urgencia) (baja|media|alta|urgente)\b|\b(baja|media|alta) prioridad\b|'
                             r'\bque sea (baja|media|alta|urgente)\b|\b(urgente)\b')
TODOS_DICHO = re.compile(r'\bcon (?:todo el equipo|todos|todo el proyecto|el equipo|todos los integrantes)\b')


def _modalidad_en(normal):
    for valor, frases in SINONIMOS['modalidad'].items():
        if any(re.search(rf'\b{re.escape(f)}\b', normal) for f in frases if len(f) > 4 or f == 'virtual'):
            return valor
    return None


def _canal_en(normal):
    correo = re.search(r'\b(?:correo|email|mail)\b', normal)
    aviso = re.search(r'\b(?:aviso en la (?:aplicacion|app)|por aviso|como aviso|en la app|en la aplicacion)\b', normal)
    if re.search(r'\b(?:ambos|los dos medios|correo y aviso|aviso y correo)\b', normal) or (correo and aviso):
        return 'ambos'
    return 'correo' if correo else 'aviso' if aviso else None


def extraer(tool, normal, hoy, propiedades):
    """Datos que el mensaje dice explícitamente y que la tool admite: fecha, hora, prioridad, modalidad, canal y
    «con todo el equipo». No adivina: lo que no está dicho no aparece."""
    datos = {}
    hora = hora_en(normal) if re.search(r'\b(?:a las?|a medio ?dia|al medio ?dia|mediodia)\b', normal) else None
    fecha = fecha_en(normal, hoy)
    campo_fecha = next((c for c in ('fecha', 'fecha_limite') if c in propiedades), None)
    if fecha and campo_fecha:
        datos[campo_fecha] = fecha.isoformat()
    if hora and 'hora' in propiedades:
        datos['hora'] = hora.strftime('%H:%M')
    if 'prioridad' in propiedades and (m := PRIORIDAD_DICHA.search(normal)):
        datos['prioridad'] = next(g for g in m.groups() if g)
    if 'modalidad' in propiedades and (modalidad := _modalidad_en(normal)):
        datos['modalidad'] = modalidad
    if 'canal' in propiedades and (canal := _canal_en(normal)):
        datos['canal'] = canal
    if 'participantes' in propiedades and TODOS_DICHO.search(normal):
        datos['participantes'] = 'todos'
    if 'estado' in propiedades:
        nombre = 'estado_incidente' if tool == 'preparar_estado_incidente' else 'estado_actividad'
        for valor, frases in SINONIMOS[nombre].items():
            # Al final del mensaje y como estado («… como terminada», «…, en proceso»), no dentro de un título
            if any(re.search(rf'\b(?:como|a|en) {re.escape(f)}$' if not f.startswith('en ') else rf'\b{re.escape(f)}$',
                             normal) for f in frases):
                datos['estado'] = valor
                break
    return datos


# ===================== Correcciones de una acción preparada =====================

CORRIGE = re.compile(r'^(?:(?:si|no|ok|va|sale|listo|bueno|oye|perdon|espera|ah|por favor|porfa)\s+)*'
                     r'(?:pero\s+)?(?:mejor|cambia\w*|cambiale|pon\w*|que sea|corrige\w*|modifica\w*|mueve\w*|'
                     r'pasa\w*|en vez de eso|mas bien|no era|era|esta mal|estan mal|equivocad\w*|para)\b')
# Palabra con la que se nombra cada campo al corregirlo («cambia la hora», «está mal el título»)
NOMBRES_CAMPO = [
    (r'\bfecha(?: limite)?\b|\bdia\b', ('fecha', 'fecha_limite')),
    (r'\bhora(?:rio)?\b', ('hora',)),
    (r'\bprioridad\b', ('prioridad',)),
    (r'\bmodalidad\b', ('modalidad',)),
    (r'\b(?:titulo|nombre)\b', ('titulo', 'nombre')),
    (r'\bresponsable\b', ('responsable',)),
    (r'\b(?:participantes|invitados|asistentes)\b', ('participantes',)),
    (r'\b(?:mensaje|texto)\b', ('mensaje',)),
    (r'\bcanal\b', ('canal',)),
    (r'\bdescripcion\b', ('descripcion',)),
]
TITULO_NUEVO = re.compile(r'\b(?:que se llame|el (?:titulo|nombre) (?:es|sera|a)|cambia(?:le)? el (?:titulo|nombre) a|'
                          r'ponle de (?:titulo|nombre)|llamala|llamalo)\s+(.+)$')


def correccion(tool, normal, hoy, propiedades):
    """Qué corrige el mensaje de una acción preparada. Regresa ({campo: valor}, campo_sin_valor): los datos nuevos
    que dijo («mejor el martes» → fecha), o el campo que quiere cambiar sin decir a qué («cambia la hora» → hora).
    ({}, None) si no es una corrección."""
    datos = extraer(tool, normal, hoy, propiedades)
    es_correccion = bool(CORRIGE.match(normal)) or bool(re.match(r'^(?:si|no)\b', normal) and datos)
    if not es_correccion:
        return {}, None
    if (m := TITULO_NUEVO.search(normal)) and (campo := next((c for c in ('titulo', 'nombre') if c in propiedades), None)):
        return {campo: m[1].strip()}, None
    if not datos:
        # «que sea alta», «mejor virtual»: el valor solo, sin palabra que lo acompañe
        cola = CORRIGE.sub('', normal).strip()
        cola = re.sub(r'^(?:la|el|a|en|por|con|de)\s+', '', cola)
        for campo in ('prioridad', 'modalidad', 'canal'):
            if campo in propiedades and (valor := valor_de_lista(lista_de(tool, campo), cola)):
                return {campo: valor}, None
        for patron, campos in NOMBRES_CAMPO:
            if re.search(patron, normal) and (campo := next((c for c in campos if c in propiedades), None)):
                return {}, campo
        return {}, None
    return datos, None


# ===================== Elegir una de las opciones ofrecidas =====================

ORDINALES = [{'1', 'uno', 'una', 'primera', 'primero', 'primer'}, {'2', 'dos', 'segunda', 'segundo'},
             {'3', 'tres', 'tercera', 'tercero'}, {'4', 'cuatro', 'cuarta', 'cuarto'}, {'5', 'cinco', 'quinta', 'quinto'}]
ULTIMO = {'ultima', 'ultimo'}
OTRO = re.compile(r'^(?:el|la|en el|en la|del|de la)?\s*(?:otro|otra)(?: proyecto| opcion| persona| actividad)?$')


def posicion(normal, total):
    """Índice que nombra un ordinal («la segunda», «el 2», «la última») en un mensaje corto, o None."""
    palabras = set(normal.split())
    if len(palabras) > 4:
        return None
    if palabras & ULTIMO:
        return total - 1 if total else None
    return next((i for i, ordinal in enumerate(ORDINALES[:total]) if ordinal & palabras), None)


def elegir_opcion(normal, opciones, actual=None):
    """Opción ofrecida que eligió: por su texto, su número, «la última» o «el otro» (con dos opciones y una ya en uso).
    Regresa la opción o None."""
    if not opciones:
        return None
    for opcion in opciones:
        if normalizar(opcion['texto']) == normal:
            return opcion
    if (i := posicion(normal, len(opciones))) is not None:
        return opciones[i]
    if OTRO.match(normal) and len(opciones) == 2 and actual in {o['id'] for o in opciones}:
        return next(o for o in opciones if o['id'] != actual)
    limpio = re.sub(r'^(?:(?:a|el|la|al|con|de|del|para|en|proyecto|equipo|plantilla)\s+)+', '', normal)
    palabras = limpio.split()
    if not palabras:
        return None
    contienen = [o for o in opciones
                 if all(any(t.startswith(p) for t in normalizar(o['texto']).split()) for p in palabras)]
    return contienen[0] if len(contienen) == 1 else None
