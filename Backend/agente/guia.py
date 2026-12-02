import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from django.db.models import F

from .interprete import normalizar


ARCHIVO = Path(__file__).with_name('instructions.md')
# Preguntas que piden una explicación o pasos, no un dato. Se aceptan formas naturales además de «cómo».
PIDE_GUIA = re.compile(
    r'^(?:por favor )?(?:'
    r'como|de que (?:forma|manera)|'
    r'donde|en donde|'
    r'quien (?:puede|pueden|debe|deben|tiene permiso|tienen permiso)|'
    r'que pasos|que es|que son|que significa|que significan|'
    r'para que (?:sirve|sirven|se usa|se usan)|'
    r'dime (?:como|donde|los pasos|las instrucciones)|'
    r'explicame|ensename|'
    r'dame (?:los pasos|las instrucciones|una guia|la guia)|'
    r'quiero (?:una )?guia|necesito (?:una )?guia|necesito los pasos|'
    r'guia(?:me)?|tutorial|instrucciones|paso a paso|'
    r'como le hago|como se hace|'
    r'que debo hacer para|cual es el proceso|'
    r'me (?:ensenas|ayudas) (?:a|con|para)|'
    r'ayudame (?:a|con)|(?:me )?ayudas (?:a|con)|me puedes ayudar (?:a|con)|'
    r'(?:quiero|quisiera|necesito) (?:saber|aprender|entender|conocer|hacer|crear|invitar|reportar|registrar|'
    r'subir|adjuntar|enviar|eliminar|editar|cambiar|configurar|personalizar|vincular|desvincular|programar|'
    r'agendar|proponer|aprobar|rechazar|retirar|quitar|salir|comentar|descargar|archivar|marcar|terminar|'
    r'anular|reenviar|cancelar|ver como|pedir|solicitar|agregar|sumar)|'
    r'(?:quiero|quisiera|necesito) (?:ayuda|una guia|los pasos|las instrucciones)|'
    r'(?:me )?(?:puedes|podrias) (?:decir|explicar|dar|darme)|'
    r'podrias (?:decirme|explicarme|darme)|'
    r'(?:quiero|quisiera|necesito) que me (?:explicas|expliques|digas|cuentes|informes)|'
    r'que me (?:explicas|expliques|digas|cuentes)'
    r')\b'
)
# «paso a paso», «guía» o «tutorial» en cualquier parte de la frase: si aparece, es una petición de guía.
PIDE_GUIA_LIBRE = re.compile(r'\b(?:paso a paso|guia|tutorial|instrucciones)\b')

ACLARA_PREGUNTA = re.compile(r'^(?:yo )?no (?:pedi|pregunte|dije|solicite)\b.*?\b(?:yo )?(?:pregunte|quiero saber)\s+(.+)$')
PIDE_ESTADO = re.compile(r'^como (?:va|vamos|quedo|esta)\b')
# Consultas de datos que empiezan como una pregunta abierta. No deben responderse con una guía manual.
CONSULTA_DATOS = re.compile(
    r'^(?:'
    r'(?:que|cuales|cuantos|cuantas|cuando|a que hora)\b(?! (?:es|son|significa|significan|pasos)\b)|'
    r'(?:dime|muestrame|listame|ensename)\b(?! (?:como|donde|los pasos|las instrucciones)\b)|'
    r'(?:quiero|quisiera|necesito|ayudame a)\s+(?:ver|consultar|revisar|mostrar|listar)\b(?! (?:como|donde)\b)|'
    r'(?:quiero|quisiera|necesito)\s+saber\s+(?:que|cuales|cuantos|cuantas|cuando)\b|'
    r'(?:quiero|quisiera|necesito)\s+saber\s+quien\s+(?:es|son|esta|estan|tiene|tienen)\b'
    r')'
)


@dataclass(frozen=True)
class Tema:
    id: str
    titulo: str
    patron: re.Pattern
    guia: str
    miembro: str | None
    permiso_miembro: bool


@lru_cache(maxsize=1)
def repositorio():
    secciones = re.split(r'^## (.+)$', ARCHIVO.read_text(encoding='utf-8'), flags=re.M)
    titulos = dict(zip(secciones[1::2], secciones[2::2]))
    temas = []
    for titulo, contenido in titulos.items():
        if not titulo.startswith('['):
            continue
        encabezado = re.match(r'\[([^\]]+)\]\s*(.+)', titulo)
        if not encabezado:
            continue
        bloques = re.split(r'^### (.+)$', contenido, flags=re.M)
        patron = re.search(r'^Coincidencia: (.+)$', bloques[0], flags=re.M)
        respuestas = {k: v.strip() for k, v in zip(bloques[1::2], bloques[2::2])}
        temas.append(Tema(encabezado[1].strip(), encabezado[2].strip(), re.compile(patron[1]),
                          respuestas['Guía'],
                          respuestas.get('Miembro sin permiso') or respuestas.get('Miembro'),
                          'Miembro sin permiso' not in respuestas))
    return titulos['Comportamiento'].strip(), temas


# Guías que se ofrecen primero cuando la persona solo dice «paso a paso» o «dame una guía».
TEMAS_COMUNES = ('actividad', 'ver_actividades', 'calendario', 'reporte', 'minuta', 'invitar', 'incidente',
                 'presupuesto', 'archivos')


def _por_id_o_titulo(texto):
    """«Guía: Crear una actividad» o «guia actividad» → el tema que corresponde."""
    buscado = normalizar(texto)
    if not buscado:
        return None
    for tema in repositorio()[1]:
        if buscado in (normalizar(tema.id), normalizar(tema.titulo)):
            return tema
    return next((tema for tema in repositorio()[1] if buscado in normalizar(tema.titulo)), None)


def es_peticion(normal):
    """La frase pide una explicación o pasos, no una consulta de datos."""
    if PIDE_ESTADO.search(normal):
        return False
    return bool(PIDE_GUIA.search(normal) or PIDE_GUIA_LIBRE.search(normal))


# Frases que piden explícitamente un paso a paso o una guía, aunque no digan el tema. No incluye «qué es» ni «cómo
# estás»: esos pueden ser una respuesta fija o un saludo.
PIDE_TEMAS = re.compile(
    r'\b(?:paso a paso|guia|tutorial|instrucciones)\b'
    r'|^(?:por favor )?(?:dame|quiero|necesito) (?:la |una )?(?:guia|los pasos|las instrucciones)\b'
    r'|^(?:me )?(?:ensenas|ayudas) (?:a|con|para)\b|^ensename\b'
    r'|^que debo hacer para\b|^cual es el proceso\b|^como le hago\b|^como se hace\b'
)


def pide_temas(normal):
    """Pide un paso a paso sin decir el tema: hay que ofrecerle las guías."""
    return bool(PIDE_TEMAS.search(normal)) and not PIDE_ESTADO.search(normal)


def _alias(normal):
    """Alias activo para la frase, exacto o sin espacios; None si no hay."""
    from .models import AliasGuia

    if exacta := AliasGuia.objects.filter(activa=True, frase_normal=normal[:300]).first():
        return exacta
    compacto = normal.replace(' ', '')
    if not compacto:
        return None
    return next((a for a in AliasGuia.objects.filter(activa=True)
                 if a.frase_normal.replace(' ', '') == compacto), None)


def _tema_por_id(id_):
    return next((tema for tema in repositorio()[1] if tema.id == id_), None)


def buscar(normal, contar=False):
    if aclaracion := ACLARA_PREGUNTA.match(normal):
        normal = aclaracion[1]
    if not es_peticion(normal):
        return None
    if CONSULTA_DATOS.search(normal) and not PIDE_GUIA_LIBRE.search(normal):
        return None
    # «Guía: Título» es la opción que se ofrece cuando no se dijo el tema.
    if (m := re.match(r'^guia\s*:?\s*(.+)$', normal)) and (tema := _por_id_o_titulo(m[1])):
        return tema
    if tema := next((tema for tema in repositorio()[1] if tema.patron.search(normal)), None):
        return tema
    if alias := _alias(normal):
        tema = _tema_por_id(alias.guia)
        if tema:
            if contar:
                from .models import AliasGuia
                AliasGuia.objects.filter(pk=alias.pk).update(usos=F('usos') + 1)
            return tema
    return None


def opciones():
    """Temas para elegir cuando la persona solo dijo «paso a paso» o «dame una guía»."""
    temas = {tema.id: tema for tema in repositorio()[1]}
    elegidos = [temas[i] for i in TEMAS_COMUNES if i in temas]
    return [{'id': f'guia:{tema.id}', 'texto': f'Guía: {tema.titulo}'} for tema in elegidos]


# Ejemplos naturales para las guías más usadas. El comando «Guía: <título>» funciona para todas y es el que se muestra
# como respaldo, así la consola no inventa frases que el patrón no reconozca.
EJEMPLOS = {
    'actividad': '¿Cómo creo una actividad?',
    'ver_actividades': '¿Cómo veo mis actividades?',
    'calendario': '¿Cómo agendo una reunión?',
    'reporte': '¿Cómo creo un reporte?',
    'minuta': '¿Cómo creo una minuta?',
    'invitar': '¿Cómo invito a alguien al proyecto?',
    'incidente': '¿Cómo reporto un incidente?',
    'presupuesto': '¿Cómo consulto el presupuesto?',
    'archivos': '¿Cómo subo un archivo?',
    'perfil': '¿Cómo cambio mi contraseña?',
    'dispositivo': '¿Cómo configuro mi Stick?',
    'consola': '¿Cómo entro a la consola?',
    'microfono': '¿Cómo dicto una petición?',
    'historial': '¿Cómo retomo una conversación?',
    'dashboard': '¿Cómo reviso el avance?',
    'proyecto': '¿Cómo creo un proyecto?',
    'oficina': '¿Cómo personalizo mi oficina?',
    'pdf': '¿Cómo descargo el PDF de un reporte?',
    'plantillas': '¿Cómo creo una plantilla?',
    'entregables': '¿Cómo entrego una actividad?',
}


def incluidas():
    """Guías del código con el comando que las activa, para mostrarlas en la consola."""
    return [{'id': tema.id, 'titulo': tema.titulo, 'comando': f'Guía: {tema.titulo}',
             'ejemplo': EJEMPLOS.get(tema.id, f'Guía: {tema.titulo}')}
            for tema in repositorio()[1]]



@lru_cache(maxsize=1)
def mapa_consultas():
    texto = ARCHIVO.with_name('endpoints.md').read_text(encoding='utf-8')
    return texto.split('## Mapa para el agente', 1)[1].split('\n## ', 1)[0].strip()
