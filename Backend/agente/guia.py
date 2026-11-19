import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path


ARCHIVO = Path(__file__).with_name('instructions.md')
PIDE_PASOS = re.compile(r'^(?:por favor )?(?:como|donde|quien puede|que pasos|que es|para que (?:sirve|se usa)|dime como|explicame como)\b')
ACLARA_PREGUNTA = re.compile(r'^(?:yo )?no (?:pedi|pregunte|dije|solicite)\b.*?\b(?:yo )?(?:pregunte|quiero saber)\s+(.+)$')
PIDE_ESTADO = re.compile(r'^como (?:va|vamos|quedo|esta)\b')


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
    if not PIDE_PASOS.search(normal) or PIDE_ESTADO.search(normal):
        return None
    return next((tema for tema in repositorio()[1] if tema.patron.search(normal)), None)


@lru_cache(maxsize=1)
def mapa_consultas():
    texto = ARCHIVO.with_name('endpoints.md').read_text(encoding='utf-8')
    return texto.split('## Mapa para el agente', 1)[1].split('\n## ', 1)[0].strip()
