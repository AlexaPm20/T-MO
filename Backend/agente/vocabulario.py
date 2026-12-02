"""Corrección de la voz transcrita con el vocabulario de la cuenta, antes de atenderla. Sin IA: solo texto.

El transcriptor confunde palabras poco comunes o propias del equipo («App Dimentario» por «App de inventario»,
«¿Cuánta lena nos queda?» por «lana»). `corregir` revisa el texto en tres pasos y solo cambia lo que tiene una
coincidencia clara:

1. Frases conocidas por contexto: «que encala / tienes halas … en el proyecto» → «quién jala»; «nena» → «lana»
   después de «cuánta», o de «la»/«de» si la frase habla de cantidades («queda», «hay», «presupuesto»…).
2. Nombres de proyectos visibles: la secuencia de palabras más parecida (SequenceMatcher sobre texto normalizado)
   se reemplaza por el nombre exacto si la similitud es ≥ UMBRAL_PROYECTO y ningún otro proyecto empata.
3. Palabras sueltas: una palabra de 4 letras o más pasa a una del vocabulario (dominio, integrantes y palabras de los
   proyectos) si está a una edición (dos si tiene 8 letras o más), es la única candidata a la menor distancia, no es una palabra común
   protegida y no parece otra forma de la misma palabra («junto» no se vuelve «junta»).
"""
import re
from difflib import SequenceMatcher
from os.path import commonprefix

from django.db.models import F

from comun.api import proyectos_visibles
from proyectos.models import ProyectoMiembro

from .interprete import normalizar
from .models import CorreccionVoz
from .palabras_clave import CONOCIDAS

UMBRAL_PROYECTO = 0.75
UMBRAL_PROYECTO_UNA_PALABRA = 0.85  # una sola palabra transcrita para un nombre de varias exige más parecido
EMPATE = 0.05
MIN_LETRAS = 4
LARGA = 8  # desde aquí se admiten dos ediciones

PALABRA = re.compile(r'[^\W\d_]+')

# Palabras del dominio y modismos que el transcriptor suele confundir, con su forma escrita
DOMINIO = '''
lana jala chamba chambas junta juntas bronca broncas pendiente pendientes presupuesto presupuestos minuta minutas
reporte reportes incidente incidentes aviso avisos integrante integrantes tarea tareas actividad actividades
entregar entrega entregas entregable entregables vencer vencida vencidas proyecto proyectos equipo equipos
reunión reuniones gasto gastos
'''.split()

# Palabras comunes del español que tienen sentido por sí mismas y no se corrigen aunque se parezcan a una del vocabulario
PROTEGIDAS = set('''
nena llena lleno gala hola tienes tiene sala bala mala malo pala cala vale valla halla haya hala alas gana ganas cana
canas rana sana sano nana lata latas luna lama llama llana llano lado lago lino lima lisa lista misma mismo
junto juntos punta puntas yunta tare area areas tardes tarta gusto gustos gasta gaste gasté gastó rasgo
avion aviones avisa aviso avisan avisar avise deporte deportes soporte reparte repartes porte vender venden vende
vence vencen veces entera entero entrada entradas entrego entregó entregue entregué entregado entregada
equipa minuto minutos minutas cinta cintas junio julio pinta pinto bronce fianza tienda tiendas pieza piezas
mesa mesas misa casa casas cosa cosas caja cajas cara caro raro rato ratos jale jalo jalan jalas
porque aunque cuando donde quien quienes cuanto cuanta cuantos cuantas tengo tenga tenemos tienen hacer hecho
ellos ellas nosotros usted ustedes cliente clientes usuario usuarios manual sitio
'''.split())

CUANTO = {'cuanto', 'cuanta', 'mucha', 'poca', 'tanta'}
ANTES_DE_LANA = {'la', 'de', 'sin', 'nuestra', 'mi'}
# Tras «la» o «de», «nena» solo es «lana» si la frase habla de cantidades o dinero
PISTAS_LANA = CUANTO | {'cuantos', 'cuantas', 'queda', 'quedan', 'sobra', 'falta', 'hay', 'tenemos', 'llevamos',
                        'gastado', 'gastamos', 'presupuesto', 'dinero', 'alcanza'}
JALA_MAL = {'encala', 'enjala', 'halla', 'hala', 'halas', 'jalas', 'chala', 'alas', 'jale'}
DESPUES_DE_JALA = re.compile(r'\ben (?:el|este|mi|nuestro|tu) (?:proyecto|equipo)\b')
FUNCION = {'de', 'del', 'el', 'la', 'los', 'las', 'en', 'y', 'a', 'al', 'un', 'una', 'para', 'por', 'con', 'que',
           'mi', 'mis', 'su', 'sus', 'lo'}


def distancia(a, b, maximo):
    """Distancia de edición de Levenshtein; si pasa de `maximo` regresa maximo + 1."""
    if abs(len(a) - len(b)) > maximo:
        return maximo + 1
    previa = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        actual = [i]
        for j, cb in enumerate(b, 1):
            actual.append(min(previa[j] + 1, actual[j - 1] + 1, previa[j - 1] + (ca != cb)))
        if min(actual) > maximo:
            return maximo + 1
        previa = actual
    return min(previa[-1], maximo + 1)


def _como(original, nuevo):
    """Copia el estilo de mayúsculas de la palabra original, salvo en nombres propios, que ya traen el suyo."""
    if any(c.isupper() for c in nuevo):
        return nuevo
    if len(original) > 1 and original.isupper():
        return nuevo.upper()
    if original[:1].isupper():
        return nuevo[:1].upper() + nuevo[1:]
    return nuevo


def _sin_funcion(palabras):
    return ' '.join(p for p in palabras if p not in FUNCION)


class Vocabulario:
    """Vocabulario de una cuenta: nombres de proyectos y palabras sueltas (normalizada → forma escrita)."""

    def __init__(self, proyectos=(), personas=()):
        self.proyectos = []
        self.palabras = {normalizar(p): p for p in DOMINIO}
        self.nombres = set()
        for nombre in dict.fromkeys(proyectos):
            normal = normalizar(nombre).split()
            if not normal:
                continue
            self.proyectos.append((nombre, normal))
            for escrita in PALABRA.findall(nombre):
                if len(escrita) >= 5 and normalizar(escrita) not in FUNCION:
                    self.palabras.setdefault(normalizar(escrita), escrita.lower())
        for persona in personas:
            for escrita in PALABRA.findall(persona):
                if len(escrita) >= MIN_LETRAS:
                    self.palabras[normalizar(escrita)] = escrita
                    self.nombres.add(normalizar(escrita))

    @classmethod
    def de_usuario(cls, usuario):
        visibles = proyectos_visibles(usuario).distinct()
        proyectos = list(visibles.values_list('nombre', flat=True))
        personas = {f'{m.usuario.nombre_pila} {m.usuario.pri_ape}'
                    for m in ProyectoMiembro.objects.filter(proyecto__in=visibles).select_related('usuario')}
        return cls(proyectos, sorted(personas))


def con_correcciones(texto, correcciones=None):
    """Aplica las correcciones de voz activas: cada frase («en via») se busca palabra por palabra, sin acentos ni
    mayúsculas, y se reemplaza por lo que debe decir («envía»). Las de más palabras van primero. «correcciones»:
    [(id, dice_normal, debe_decir)]; si no se da, se leen de la base y se cuentan sus usos."""
    if not texto:
        return texto
    de_la_base = correcciones is None
    if de_la_base:
        correcciones = list(CorreccionVoz.objects.filter(activa=True).values_list('pk', 'dice_normal', 'debe_decir'))
    usadas = set()
    for pk, dice, debe_decir in sorted(correcciones, key=lambda c: -len(c[1].split())):
        palabras = dice.split()
        if not palabras:
            continue
        fichas = [(m.start(), m.end(), normalizar(m.group())) for m in PALABRA.finditer(texto)]
        normales = [f[2] for f in fichas]
        partes, cursor, i = [], 0, 0
        while i <= len(normales) - len(palabras):
            if normales[i:i + len(palabras)] == palabras:
                inicio, fin = fichas[i][0], fichas[i + len(palabras) - 1][1]
                partes += [texto[cursor:inicio], _como(texto[inicio:fin], debe_decir)]
                cursor = fin
                i += len(palabras)
                usadas.add(pk)
            else:
                i += 1
        if partes:
            texto = ''.join(partes) + texto[cursor:]
    if de_la_base and usadas:
        CorreccionVoz.objects.filter(pk__in=usadas).update(usos=F('usos') + 1)
    return texto


def corregir(texto, usuario):
    """Texto transcrito corregido con las correcciones de voz, el vocabulario de la cuenta y el del dominio."""
    if not texto or not texto.strip():
        return texto
    return corregir_con(con_correcciones(texto), Vocabulario.de_usuario(usuario))


def corregir_con(texto, vocabulario):
    fichas = [(m.start(), m.end(), m.group(), normalizar(m.group())) for m in PALABRA.finditer(texto)]
    normales = [f[3] for f in fichas]
    cambios = {}  # índice de la primera ficha → (índice de la última, texto nuevo)
    usadas = set()

    def cambiar(desde, hasta, nuevo):
        cambios[desde] = (hasta, nuevo)
        usadas.update(range(desde, hasta + 1))

    _frases(fichas, normales, cambiar)
    _proyectos(fichas, normales, vocabulario, usadas, cambiar)
    for i, (_, _, original, normal) in enumerate(fichas):
        if i not in usadas and (nueva := _palabra(normal, vocabulario)):
            cambiar(i, i, _como(original, nueva))

    if not cambios:
        return texto
    partes, cursor = [], 0
    for desde in sorted(cambios):
        hasta, nuevo = cambios[desde]
        partes += [texto[cursor:fichas[desde][0]], nuevo]
        cursor = fichas[hasta][1]
    return ''.join(partes) + texto[cursor:]


def _frases(fichas, normales, cambiar):
    for i, normal in enumerate(normales):
        anterior = normales[i - 1] if i else ''
        siguiente = normales[i + 1] if i + 1 < len(normales) else ''
        # «que encala en el proyecto», «tienes halas en el equipo» → «quién jala …»
        if normal in {'que', 'quien', 'tienes', 'tiene'} and siguiente in JALA_MAL \
                and DESPUES_DE_JALA.search(' '.join(normales[i + 2:])):
            quien = 'quién' if 'é' in fichas[i][2].lower() else 'quien'
            cambiar(i, i + 1, _como(fichas[i][2], quien) + ' jala')
        elif (normal in {'nena', 'llena'} and anterior in CUANTO) or \
                (normal == 'nena' and anterior in ANTES_DE_LANA and PISTAS_LANA & set(normales)):
            cambiar(i, i, _como(fichas[i][2], 'lana'))
        # «EME una nueva reunión» / «gíndame una reunión»: el transcriptor se come el verbo «agenda»
        elif normal in {'eme', 'gindame', 'giendame', 'gindeme'} and \
                any(p in {'reunion', 'junta'} for p in normales[i + 1:i + 5]):
            cambiar(i, i, _como(fichas[i][2], 'agenda'))


def _proyectos(fichas, normales, vocabulario, usadas, cambiar):
    """Busca cada nombre de proyecto en las secuencias de palabras del texto y reemplaza las coincidencias claras."""
    hallazgos = []  # (similitud, desde, hasta, nombre)
    for nombre, partes in vocabulario.proyectos:
        largo = len(partes)
        completo, esencial = ' '.join(partes), _sin_funcion(partes)
        mejor = None
        for n in range(max(1, largo - 2), largo + 2):
            for desde in range(len(normales) - n + 1):
                hasta = desde + n - 1
                ventana = normales[desde:hasta + 1]
                # Una ventana no empieza ni termina en palabras de función o del dominio ajenas al nombre
                if any(p not in partes and (p in FUNCION or p in vocabulario.palabras) for p in (ventana[0], ventana[-1])):
                    continue
                texto = ' '.join(ventana)
                if texto == completo or len(texto) < 5:
                    continue
                similitud = max(SequenceMatcher(None, texto, completo).ratio(),
                                SequenceMatcher(None, _sin_funcion(ventana), esencial).ratio() if esencial else 0)
                minimo = UMBRAL_PROYECTO_UNA_PALABRA if n == 1 and largo > 1 else UMBRAL_PROYECTO
                if similitud >= minimo and (mejor is None or similitud > mejor[0]):
                    mejor = (similitud, desde, hasta, nombre)
        if mejor:
            hallazgos.append(mejor)
    hallazgos.sort(reverse=True)
    for k, (similitud, desde, hasta, nombre) in enumerate(hallazgos):
        rango = set(range(desde, hasta + 1))
        if rango & usadas:
            continue
        rivales = [h for h in hallazgos[:k] + hallazgos[k + 1:]
                   if h[3] != nombre and set(range(h[1], h[2] + 1)) & rango and similitud - h[0] < EMPATE]
        if not rivales:
            cambiar(desde, hasta, nombre)


def _palabra(normal, vocabulario):
    """Única palabra del vocabulario a una edición (dos en palabras largas), o None."""
    if len(normal) < MIN_LETRAS or normal in vocabulario.palabras or normal in PROTEGIDAS or normal in CONOCIDAS:
        return None
    maximo = 2 if len(normal) >= LARGA else 1
    candidatas = {}  # forma escrita → distancia
    for clave, escrita in vocabulario.palabras.items():
        d = distancia(normal, clave, maximo)
        if d > maximo:
            continue
        # Otra forma de la misma palabra («junto»/«junta», «entregado»/«entregar»): no es un error de transcripción
        if clave not in vocabulario.nombres and len(commonprefix([normal, clave])) >= min(len(normal), len(clave)) - d:
            continue
        candidatas[escrita] = min(d, candidatas.get(escrita, d))
    if not candidatas:
        return None
    cercanas = [p for p, d in candidatas.items() if d == min(candidatas.values())]
    return cercanas[0] if len(cercanas) == 1 else None
