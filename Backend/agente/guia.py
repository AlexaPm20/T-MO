import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path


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
    r'explicame|'
    r'dame (?:los pasos|las instrucciones|una guia)|'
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
        bloques = re.split(r'^### (.+)$', contenido, flags=re.M)
        patron = re.search(r'^Coincidencia: (.+)$', bloques[0], flags=re.M)
        respuestas = {k: v.strip() for k, v in zip(bloques[1::2], bloques[2::2])}
        temas.append(Tema(re.compile(patron[1]), respuestas['Guía'],
                          respuestas.get('Miembro sin permiso') or respuestas.get('Miembro'),
                          'Miembro sin permiso' not in respuestas))
    return titulos['Comportamiento'].strip(), temas


def buscar(normal):
    if aclaracion := ACLARA_PREGUNTA.match(normal):
        normal = aclaracion[1]
    if (not PIDE_GUIA.search(normal) or PIDE_ESTADO.search(normal) or CONSULTA_DATOS.search(normal)):
        return None
    return next((tema for tema in repositorio()[1] if tema.patron.search(normal)), None)


@lru_cache(maxsize=1)
def mapa_consultas():
    texto = ARCHIVO.with_name('endpoints.md').read_text(encoding='utf-8')
    return texto.split('## Mapa para el agente', 1)[1].split('\n## ', 1)[0].strip()
