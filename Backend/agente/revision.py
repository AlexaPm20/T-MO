"""Medición y revisión de lo que aprende Tmo-T AI (comandos medir_agente y revisar_aprendizaje).

- medir: cuántas preguntas se resolvieron sin IA en un periodo, por vía y por canal, y cuánto se usó lo aprendido.
- revisar: lo aprendido o guardado en el banco que parece mal (fechas fijas, errores de transcripción repetidos,
  respuestas fijas con datos que caducan, preguntas con signos sueltos). Solo lista: nunca borra ni cambia nada.
"""
import re
from datetime import timedelta
from difflib import SequenceMatcher

from django.db.models import Count, Sum
from django.utils import timezone

from .models import AprendizajeAgente, PreguntaAgente, RespuestaBanco

Via = PreguntaAgente.Via
# Vías que necesitaron la IA o no pudieron responder
CON_IA = {Via.IA}
SIN_RESPUESTA = {Via.FUERA, Via.SIN_IA, Via.INACTIVO}

FECHA_ISO = re.compile(r'^\d{4}-\d{2}-\d{2}$')
# Respuestas fijas que mencionan datos que cambian con el tiempo (además de llevar un número)
DATOS_QUE_CAMBIAN = re.compile(r'\b(tienes|hay|quedan?|llevas|vencen?|sin terminar|pendientes?|presupuesto|restante)\b', re.I)
# Signos que nadie escribe a propósito en una pregunta
SIGNOS_SUELTOS = re.compile(r'[_#@~^`|\\<>\[\]{}]')
PALABRA_PARECIDA = 0.7
FRASE_PARECIDA = 0.88


def parece_error_de(a, b):
    """Las dos frases son la misma con una palabra deformada («amanda un aviso» / «manda un aviso») o con las palabras
    pegadas distinto («en via un aviso» / «envia un aviso»). Dos formas distintas de pedir lo mismo no cuentan."""
    pa, pb = a.split(), b.split()
    if len(pa) == len(pb):
        distintas = [(x, y) for x, y in zip(pa, pb) if x != y]
        if len(distintas) == 1 and SequenceMatcher(None, *distintas[0]).ratio() >= PALABRA_PARECIDA:
            return True
    ca, cb = a.replace(' ', ''), b.replace(' ', '')
    return ca != cb and abs(len(ca) - len(cb)) <= 3 and SequenceMatcher(None, ca, cb).ratio() >= FRASE_PARECIDA


def medir(dias=30):
    """{periodo, total, sin_ia, con_ia, sin_respuesta, porcentaje_sin_ia, por_via, por_canal, aprendidas}."""
    desde = timezone.now() - timedelta(days=dias)
    preguntas = PreguntaAgente.objects.filter(fecha_registro__gte=desde)
    por_via = dict(preguntas.values_list('via').annotate(n=Count('id')))
    total = sum(por_via.values())
    con_ia = sum(n for v, n in por_via.items() if v in CON_IA)
    sin_respuesta = sum(n for v, n in por_via.items() if v in SIN_RESPUESTA)
    sin_ia = total - con_ia - sin_respuesta
    por_canal = {}
    for canal, via, n in preguntas.values_list('canal', 'via').annotate(n=Count('id')):
        fila = por_canal.setdefault(canal, {'total': 0, 'sin_ia': 0})
        fila['total'] += n
        if via not in CON_IA and via not in SIN_RESPUESTA:
            fila['sin_ia'] += n
    activas = AprendizajeAgente.objects.filter(activa=True)
    return {
        'periodo': dias, 'total': total, 'sin_ia': sin_ia, 'con_ia': con_ia, 'sin_respuesta': sin_respuesta,
        'porcentaje_sin_ia': round(100 * sin_ia / total, 1) if total else 0,
        'por_via': {etiqueta: por_via.get(v, 0) for v, etiqueta in Via.choices},
        'por_canal': por_canal,
        'aprendidas': {'activas': activas.count(), 'usos': activas.aggregate(s=Sum('usos'))['s'] or 0,
                       'por_revisar': AprendizajeAgente.objects.filter(activa=False).count()},
    }


def revisar():
    """Lista de hallazgos: [{tipo, id, texto, detalle}]. «tipo»: fecha_fija, duplicado, banco_caduca, banco_signos."""
    hallazgos = []
    aprendidas = list(AprendizajeAgente.objects.filter(madre__isnull=True).order_by('id'))
    for a in aprendidas:
        fechas = [f'{k}={v}' for k, v in (a.argumentos or {}).items() if isinstance(v, str) and FECHA_ISO.match(v)]
        if fechas:
            hallazgos.append({'tipo': 'fecha_fija', 'id': a.pk, 'texto': a.frase,
                              'detalle': f'Guardó una fecha fija ({", ".join(fechas)}): se vuelve vieja.'})
    # Frases distintas para la misma función muy parecidas entre sí: suelen ser errores de transcripción
    for i, a in enumerate(aprendidas):
        for b in aprendidas[i + 1:]:
            if a.tool != b.tool:
                continue
            if parece_error_de(a.frase_normal, b.frase_normal):
                hallazgos.append({'tipo': 'duplicado', 'id': b.pk, 'texto': b.frase,
                                  'detalle': f'Muy parecida a «{a.frase}» (#{a.pk}, {a.tool}): ¿error de transcripción?'})
    for r in RespuestaBanco.objects.order_by('id'):
        if DATOS_QUE_CAMBIAN.search(r.respuesta or '') and re.search(r'\d', r.respuesta or ''):
            hallazgos.append({'tipo': 'banco_caduca', 'id': r.pk, 'texto': r.pregunta,
                              'detalle': 'La respuesta fija tiene datos que cambian (números o pendientes): '
                                         'mejor enséñala como frase desde el registro.'})
        if SIGNOS_SUELTOS.search(r.pregunta or ''):
            hallazgos.append({'tipo': 'banco_signos', 'id': r.pk, 'texto': r.pregunta,
                              'detalle': 'La pregunta tiene signos sueltos (por ejemplo «_»): revísala.'})
    return hallazgos
