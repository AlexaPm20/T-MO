"""Banco de memoria de Tmo-T AI (banco_memoria.yaml): se consulta por intención o por palabras clave, sin modelo."""
from functools import cache
from pathlib import Path

import yaml

from .canal import es_voz
from .interprete import normalizar

ARCHIVO = Path(__file__).with_name('banco_memoria.yaml')
# Formas coloquiales de pedir lo mismo (modismos, voz transcrita): se suman al banco al cargarlo
MODISMOS = Path(__file__).with_name('banco_modismos.yaml')
SECCIONES = ['reglas', 'valores', 'intenciones', 'preguntas_frecuentes', 'permisos', 'errores', 'atajos', 'dinamicas',
             'siguientes']
# Palabras que no ayudan a distinguir una intención
VACIAS = {'el', 'la', 'los', 'las', 'de', 'del', 'a', 'al', 'que', 'me', 'mi', 'mis', 'un', 'una', 'y', 'o', 'en',
          'con', 'por', 'para', 'es', 'hay', 'tengo', 'tiene', 'se', 'lo', 'le', 'x', 'y'}


@cache
def banco():
    datos = yaml.safe_load(ARCHIVO.read_text(encoding='utf-8'))
    if MODISMOS.exists():
        _sumar_modismos(datos, yaml.safe_load(MODISMOS.read_text(encoding='utf-8')) or {})
    return datos


def _sumar_modismos(datos, extra):
    """Agrega las frases coloquiales a los atajos e intenciones existentes, los atajos nuevos y las palabras de
    confirmación, negación y cancelación (en datos['modismos'])."""
    atajos = {a['id']: a for a in datos['atajos']}
    for id_, frases in (extra.get('atajos_frases') or {}).items():
        if id_ in atajos:
            actuales = atajos[id_].setdefault('frases', [])
            actuales.extend(f for f in frases if f not in actuales)
    for nuevo in extra.get('atajos_nuevos') or []:
        if nuevo['id'] not in atajos:
            datos['atajos'].append(nuevo)
            atajos[nuevo['id']] = nuevo
    for nombre, frases in (extra.get('intenciones_frases') or {}).items():
        if nombre in datos['intenciones']:
            actuales = datos['intenciones'][nombre].setdefault('frases', [])
            actuales.extend(f for f in frases if f not in actuales)
    datos['modismos'] = {clave: list(extra.get(clave) or []) for clave in ('confirmar', 'negar', 'cancelar')}


def intencion_de_tool(tool):
    """Nombre de la intención que atiende la tool (p. ej. preparar_reunion → agendar_reunion)."""
    return next((n for n, i in banco()['intenciones'].items() if i.get('tool') == tool), tool)


def pregunta(tool, campo, /, **formato):
    """Pregunta exacta que hace el agente cuando falta el campo de la tool."""
    intencion = banco()['intenciones'].get(intencion_de_tool(tool), {})
    dato = {**intencion.get('opcionales', {}), **intencion.get('obligatorios', {})}.get(campo)
    texto = dato['pregunta'] if dato else f'¿Cuál es {campo.replace("_", " ")}?'
    return texto.format(**formato) if formato else texto


def error(codigo, /, **formato):
    errores = banco().get('errores_voz' if es_voz() else 'errores') or banco()['errores']
    texto = errores.get(codigo) or banco()['errores'].get(codigo, codigo)
    try:
        return texto.format(**formato)
    except (KeyError, IndexError):
        return texto


def respuesta_fija(intencion, rol=None):
    """Respuesta predefinida de la pregunta frecuente de esa intención (p. ej. cancelar, ayuda), tal cual."""
    faq = next((f for f in banco()['preguntas_frecuentes'] if f['intencion'] == intencion and f.get('respuesta_fija')),
               None)
    return _faq_para(faq, rol or 'miembro')['respuesta_fija'] if faq else None


def _palabras(texto):
    return {p for p in normalizar(texto).split() if p not in VACIAS and len(p) > 1}


def _puntaje(buscadas, texto):
    palabras = _palabras(texto)
    # Coincidencia por palabra completa o por raíz (vence / vencen / vencimientos)
    return sum(1 for b in buscadas if any(p == b or p[:5] == b[:5] and len(b) >= 5 for p in palabras))


def consultar(intencion=None, palabras=None, seccion=None, rol=None):
    """Regresa la parte del banco que se pide. Con palabras, las intenciones y preguntas frecuentes que más se
    parecen (máximo 3). Las respuestas fijas que dependen del rol se filtran al rol del usuario."""
    datos = banco()
    if intencion:
        if intencion not in datos['intenciones']:
            return None
        return {'intencion': intencion, **datos['intenciones'][intencion]}
    if palabras:
        buscadas = _palabras(palabras)
        candidatas = []
        for nombre, dato in datos['intenciones'].items():
            texto = ' '.join([nombre.replace('_', ' '), dato['descripcion'], *dato.get('frases', [])])
            candidatas.append((_puntaje(buscadas, texto), 'intencion', {'intencion': nombre, 'tool': dato['tool'],
                                                                         'descripcion': dato['descripcion']}))
        for faq in datos['preguntas_frecuentes']:
            candidatas.append((_puntaje(buscadas, faq['pregunta']) * 2, 'faq', _faq_para(faq, rol)))
        candidatas = sorted((c for c in candidatas if c[0] > 0), key=lambda c: -c[0])[:3]
        return {'coincidencias': [{'tipo': tipo, 'puntaje': puntaje, **dato} for puntaje, tipo, dato in candidatas]}
    if seccion:
        if seccion not in SECCIONES:
            return None
        valor = datos[seccion]
        if seccion == 'preguntas_frecuentes':
            valor = [_faq_para(f, rol) for f in valor]
        return {seccion: valor}
    return {'version': datos['version'], 'secciones': SECCIONES, 'intenciones': list(datos['intenciones'])}


def _faq_para(faq, rol):
    fija = faq.get('respuesta_fija')
    if isinstance(fija, dict) and rol:
        return {**faq, 'respuesta_fija': fija.get(rol, fija.get('miembro'))}
    return faq
