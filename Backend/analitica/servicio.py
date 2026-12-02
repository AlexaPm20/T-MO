"""Extracción de conocimiento a partir de las preguntas que recibe Tmo-T AI.

La fuente es PREGUNTA_AGENTE. El modelo supervisado predice si una pregunta necesitará la IA y el no
supervisado agrupa los temas de los que pregunta la gente. Todo el texto y los comentarios van en español.
"""
import csv
import io
import re
from datetime import date, timedelta

import numpy as np
from django.core.files.base import ContentFile
from django.db import transaction
from django.db.models import Count
from django.utils import timezone
from rest_framework.exceptions import ValidationError
from sklearn.cluster import KMeans
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, precision_score, recall_score, silhouette_score
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.tree import DecisionTreeClassifier

from agente.interprete import normalizar
from agente.models import CanalPregunta, PreguntaAgente
from comun.archivos import leer, subir

from .models import ConjuntoDatos, Extraccion, ModeloAnalisis

FUENTE = 'PREGUNTA_AGENTE'
OBJETIVO = 'requirio_ia'
MINIMO_REGISTROS = 20
SEMILLA = 42
VIAS_CON_IA = {'ia', 'fuera', 'sin_ia'}
VIAS_DESCARTADAS = {'inactivo'}

# Grupos de vías para el reporte, en el orden en que se muestran.
GRUPOS_RESOLUCION = [
    ('sin_ia_guardada', 'Automatizada, respuesta guardada', {'banco', 'fija', 'aprendida'}),
    ('sin_ia_consulta', 'Automatizada, consulta o atajo', {'atajo', 'herramienta', 'accion', 'pregunta'}),
    ('con_ia', 'Con IA', {'ia'}),
    ('no_entendida', 'No entendida', {'fuera'}),
    ('ia_no_disponible', 'IA no disponible', {'sin_ia', 'inactivo'}),
]
VIAS_SIN_IA = {'banco', 'fija', 'aprendida', 'atajo', 'herramienta', 'accion', 'pregunta'}
VIAS_SIN_RESPUESTA = {'fuera', 'sin_ia', 'inactivo'}
DIAS_SEMANA = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']

# Palabras que delatan una orden o una consulta (normalizadas: sin acentos y en minúsculas).
VERBOS_ACCION = {'crea', 'crear', 'agenda', 'agendar', 'asigna', 'asignar', 'reasigna', 'marca', 'pon', 'registra',
                 'avisa', 'avisale', 'cambia', 'mueve', 'programa', 'termina', 'termine'}
PALABRAS_CONSULTA = {'que', 'cuales', 'cuantas', 'cuantos', 'cuando', 'quien', 'muestra', 'lista', 'dime', 'ver'}
PALABRAS_FECHA = {'hoy', 'manana', 'ayer', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo',
                  'semana', 'mes'}

# Variables numéricas del árbol, en el orden en que se escriben en los CSV.
VARIABLES = {
    'longitud': 'Largo del mensaje (letras)',
    'palabras': 'Número de palabras',
    'esPregunta': 'Es pregunta (¿?)',
    'tieneNumero': 'Trae un número',
    'mencionaFecha': 'Menciona una fecha o día',
    'verboAccion': 'Pide una acción (crear, agendar…)',
    'palabraConsulta': 'Pide información (qué, cuáles…)',
    'contestaAlAgente': 'Contesta una pregunta del agente',
    'esAclaracion': 'Aclara un «no me gusta»',
    'hora': 'Hora del día',
    'finDeSemana': 'Fin de semana',
    'canalWeb': 'Canal: chat web',
    'canalConsola': 'Canal: consola',
    'canalVoz': 'Canal: voz del Stick',
}

ALGORITMOS = {
    'arbol_decision': ('supervisado', 'Árbol de decisión', {'max_depth': (int, 2, 8, 4)}),
    'kmeans': ('no_supervisado', 'K-means', {'n_clusters': (int, 2, 8, 4)}),
}

PALABRAS_VACIAS = ['el', 'la', 'los', 'las', 'un', 'una', 'de', 'del', 'a', 'al', 'en', 'y', 'o', 'que', 'por', 'para',
                   'con', 'me', 'mi', 'mis', 'tu', 'se', 'es', 'lo', 'le', 'les', 'hay', 'tengo', 'como', 'esta',
                   'este', 'eso', 'si', 'no', 'ya', 'hola', 'porfa', 'favor', 'tus', 'mis', 'quiero', 'dame',
                   'puedes', 'gracias', 'ok', 'oye', 'porfavor', 'bien', 'buenas', 'buenos', 'dias', 'tardes']


def _fila(p):
    """Convierte una PreguntaAgente en una fila preparada.

    Solo usa lo que se sabe antes de responder (mensaje, canal y hora). Nada de tokens, tool ni tiempos de IA:
    esos datos delatarían el objetivo.
    """
    texto = normalizar(p.mensaje or '')
    palabras = re.findall(r'[a-zñ]+', texto)
    conjunto = set(palabras)
    fecha = timezone.localtime(p.fecha_registro)
    return {
        'preguntaId': p.id,
        'mensaje': (p.mensaje or '').strip().replace('\n', ' ')[:300],
        'longitud': len(p.mensaje or ''),
        'palabras': len(palabras),
        'esPregunta': int('?' in (p.mensaje or '') or '¿' in (p.mensaje or '')),
        'tieneNumero': int(bool(re.search(r'\d', p.mensaje or ''))),
        'mencionaFecha': int(bool(conjunto & PALABRAS_FECHA)),
        'verboAccion': int(bool(conjunto & VERBOS_ACCION)),
        'palabraConsulta': int(bool(conjunto & PALABRAS_CONSULTA)),
        'contestaAlAgente': int(bool(p.pendiente_tool)),
        'esAclaracion': int(p.aclara_id is not None),
        'hora': fecha.hour,
        'finDeSemana': int(fecha.weekday() >= 5),
        'canalWeb': int(p.canal == 'web'),
        'canalConsola': int(p.canal == 'consola'),
        'canalVoz': int(p.canal == 'voz'),
        OBJETIVO: int(p.via in VIAS_CON_IA),
    }


def _csv(filas, columnas):
    salida = io.StringIO()
    escritor = csv.DictWriter(salida, fieldnames=columnas, extrasaction='ignore')
    escritor.writeheader()
    escritor.writerows(filas)
    return salida.getvalue().encode('utf-8')


def leer_csv(url):
    return list(csv.DictReader(io.StringIO(leer(url).decode('utf-8'))))


@transaction.atomic
def extraer(usuario, periodo_inicio, periodo_fin, porcentaje_prueba=30):
    """Extrae las preguntas del periodo y genera los conjuntos de datos y el reporte descriptivo.

    Con menos de MINIMO_REGISTROS preguntas útiles no se entrena: el reporte sale solo con los conteos y las
    gráficas descriptivas, y la extracción queda marcada con «sin_modelos».
    """
    if periodo_fin < periodo_inicio:
        raise ValidationError({'periodo_fin': 'El fin del periodo no puede ser anterior al inicio.'})

    preguntas = (PreguntaAgente.objects
                 .filter(fecha_registro__date__range=(periodo_inicio, periodo_fin))
                 .order_by('id'))
    total = preguntas.count()
    filas, descartadas = [], 0
    for pregunta in preguntas:
        if pregunta.via in VIAS_DESCARTADAS or not (pregunta.mensaje or '').strip():
            descartadas += 1
            continue
        filas.append(_fila(pregunta))

    y = [fila[OBJETIVO] for fila in filas]
    clases = {'con_ia': sum(y), 'sin_ia': len(y) - sum(y)}
    tipos_datos = {
        'mensaje': 'texto (cualitativo)',
        **{c: 'entero' for c in ('longitud', 'palabras', 'hora')},
        **{c: 'binario' for c in VARIABLES if c not in ('longitud', 'palabras', 'hora')},
        OBJETIVO: 'booleano (objetivo)',
    }
    preparacion = [
        'Preguntas hechas al agente dentro del periodo',
        'Se quitan las que llegaron con el agente apagado y las vacías',
        'Del texto se sacan variables: largo, palabras, si pide una acción, una consulta o una fecha',
        'El canal se convierte en columnas binarias',
        'No se usan tokens, tool ni tiempos de IA: delatarían el objetivo',
        f'Se descartaron {descartadas} preguntas',
    ]
    estructura = {
        'formato': 'csv', 'filas': 'una por pregunta al agente', 'llave': 'preguntaId', 'objetivo': OBJETIVO,
        'columnas': list(VARIABLES), 'texto': 'mensaje', 'porcentaje_prueba': porcentaje_prueba,
        'registros_utiles': len(filas), 'descartados': descartadas, 'clases': clases,
        'sin_modelos': len(filas) < MINIMO_REGISTROS,
        'preparacion': preparacion,
    }

    if len(filas) < MINIMO_REGISTROS:
        estructura['estratificado'] = False
        estructura['motivo'] = (f'El periodo tiene {len(filas)} preguntas útiles; se necesitan al menos '
                                f'{MINIMO_REGISTROS} para entrenar. El reporte muestra solo los conteos.')
        estructura['preparacion'].append('No se entrenaron modelos: hay menos de 20 preguntas útiles')
        extraccion = Extraccion.objects.create(
            fuente=FUENTE, usuario=usuario, periodo_inicio=periodo_inicio, periodo_fin=periodo_fin,
            cantidad_registros=total, tipos_datos=tipos_datos, estructura=estructura)
        _guardar_reporte(extraccion)
        return extraccion

    estratificar = y if min(clases.values()) >= 2 else None
    try:
        entrenamiento, prueba = train_test_split(filas, test_size=porcentaje_prueba / 100,
                                                 random_state=SEMILLA, stratify=estratificar)
    except ValueError:
        estratificar = None
        entrenamiento, prueba = train_test_split(filas, test_size=porcentaje_prueba / 100, random_state=SEMILLA)

    estructura['estratificado'] = estratificar is not None
    estructura['preparacion'].append(
        f'División {100 - porcentaje_prueba}/{porcentaje_prueba} entre entrenamiento y prueba'
        + (' estratificada' if estratificar is not None else ''))
    extraccion = Extraccion.objects.create(
        fuente=FUENTE, usuario=usuario, periodo_inicio=periodo_inicio, periodo_fin=periodo_fin,
        cantidad_registros=total, tipos_datos=tipos_datos, estructura=estructura)

    todas = ['preguntaId', 'mensaje', *VARIABLES, OBJETIVO]
    for tipo, datos, columnas in (
            ('objetivo', filas, ['preguntaId', OBJETIVO]),
            ('entrenamiento', entrenamiento, todas),
            ('prueba', prueba, todas)):
        nombre = f'{tipo}_{extraccion.pk}.csv'
        url = subir(ContentFile(_csv(datos, columnas), name=nombre), 'analitica')
        ConjuntoDatos.objects.create(nombre=nombre, tipo=tipo, url=url, cantidad_registros=len(datos),
                                     extraccion=extraccion)
    _guardar_reporte(extraccion)
    return extraccion


def validar_parametros(algoritmo, parametros):
    if algoritmo not in ALGORITMOS:
        raise ValidationError({'algoritmo': f'Elige uno de: {", ".join(ALGORITMOS)}.'})
    permitidos = ALGORITMOS[algoritmo][2]
    limpios = {}
    for nombre, (tipo, minimo, maximo, defecto) in permitidos.items():
        valor = (parametros or {}).get(nombre, defecto)
        try:
            valor = tipo(valor)
        except (TypeError, ValueError):
            raise ValidationError({'parametros': f'{nombre} debe ser numérico.'})
        if not minimo <= valor <= maximo:
            raise ValidationError({'parametros': f'{nombre} debe estar entre {minimo} y {maximo}.'})
        limpios[nombre] = valor
    return limpios


def _matriz(filas):
    x = np.array([[float(fila[columna]) for columna in VARIABLES] for fila in filas])
    y = np.array([int(fila[OBJETIVO]) for fila in filas])
    ids = [int(fila['preguntaId']) for fila in filas]
    return x, y, ids


def _supervisado(parametros, entrenamiento, prueba):
    x_tr, y_tr, _ = _matriz(entrenamiento)
    x_te, y_te, ids_te = _matriz(prueba)
    if len(set(y_tr)) < 2:
        raise ValidationError({'detail': 'Todas las preguntas del periodo se resolvieron igual (todas con IA o '
                                         'todas automatizadas). Amplía el periodo.'})
    modelo = DecisionTreeClassifier(random_state=SEMILLA, class_weight='balanced',
                                         max_depth=parametros['max_depth']).fit(x_tr, y_tr)
    predichos = modelo.predict(x_te)
    probabilidades = modelo.predict_proba(x_te)[:, list(modelo.classes_).index(1)]
    tn, fp, fn, tp = confusion_matrix(y_te, predichos, labels=[0, 1]).ravel()
    exactitud_entrenamiento = accuracy_score(y_tr, modelo.predict(x_tr))
    exactitud = accuracy_score(y_te, predichos)
    importancia = sorted(({'variable': columna, 'etiqueta': VARIABLES[columna], 'peso': round(float(peso), 4)}
                          for columna, peso in zip(VARIABLES, modelo.feature_importances_)), key=lambda v: -v['peso'])
    mensajes = {int(fila['preguntaId']): fila['mensaje'] for fila in prueba}
    ejemplos = [{'pregunta_id': int(pregunta_id), 'mensaje': mensajes.get(int(pregunta_id), ''),
                 'real': int(real), 'predicho': int(predicho), 'probabilidad': round(float(probabilidad), 4)}
                for pregunta_id, real, predicho, probabilidad in zip(ids_te, y_te, predichos, probabilidades)]
    ejemplos.sort(key=lambda ejemplo: -ejemplo['probabilidad'])
    return {
        'objetivo': OBJETIVO,
        'registros_entrenamiento': len(entrenamiento), 'registros_prueba': len(prueba),
        'exactitud': round(float(exactitud), 4),
        'precision': round(float(precision_score(y_te, predichos, zero_division=0)), 4),
        'recall': round(float(recall_score(y_te, predichos, zero_division=0)), 4),
        'f1': round(float(f1_score(y_te, predichos, zero_division=0)), 4),
        'exactitud_entrenamiento': round(float(exactitud_entrenamiento), 4),
        'matriz_confusion': {'verdaderos_negativos': int(tn), 'falsos_positivos': int(fp),
                             'falsos_negativos': int(fn), 'verdaderos_positivos': int(tp)},
        'importancia': importancia,
        'ejemplos': ejemplos[:8],
        'indicadores': {
            'porcentaje_con_ia': round(float(y_te.mean()), 4) if len(y_te) else 0,
            'sobreajuste': round(float(exactitud_entrenamiento - exactitud), 4),
            'factor_principal': importancia[0]['etiqueta'] if importancia else None,
        },
    }


def _no_supervisado(parametros, filas):
    k = parametros['n_clusters']
    utiles, textos, sin_tema = [], [], 0
    for fila in filas:
        palabras = [p for p in normalizar(fila['mensaje']).split()
                    if len(p) >= 3 and p not in PALABRAS_VACIAS]
        if len(palabras) < 2:
            sin_tema += 1
            continue
        utiles.append(fila)
        textos.append(normalizar(fila['mensaje']))
    if k >= len(utiles):
        raise ValidationError({'parametros': f'Con {len(utiles)} preguntas útiles usa a lo más {len(utiles) - 1} temas.'})
    try:
        vectorizador = TfidfVectorizer(stop_words=PALABRAS_VACIAS, min_df=1, max_features=300,
                                       token_pattern=r'(?u)\b[a-zñ]{3,}\b')  # noqa: S106 (patrón de palabras, no un token)
        x = vectorizador.fit_transform(textos)
    except ValueError:
        raise ValidationError({'detail': 'Los mensajes no tienen palabras suficientes para agrupar.'})
    if x.shape[1] == 0:
        raise ValidationError({'detail': 'Los mensajes no tienen palabras suficientes para agrupar.'})
    modelo = KMeans(n_clusters=k, n_init=10, random_state=SEMILLA).fit(x)
    etiquetas = modelo.labels_
    silueta = silhouette_score(x, etiquetas) if 1 < len(set(etiquetas)) < len(utiles) else None
    terminos = vectorizador.get_feature_names_out()
    y = [int(fila[OBJETIVO]) for fila in utiles]
    grupos = []
    for grupo in range(k):
        miembros = [i for i, etiqueta in enumerate(etiquetas) if etiqueta == grupo]
        if not miembros:
            continue
        centros = modelo.cluster_centers_[grupo]
        palabras = list(terminos[np.argsort(-centros)[:5]])
        ejemplos, vistos = [], set()
        for i in miembros:
            clave = normalizar(utiles[i]['mensaje'])
            if clave in vistos:
                continue
            vistos.add(clave)
            ejemplos.append(utiles[i]['mensaje'])
            if len(ejemplos) == 3:
                break
        grupos.append({
            'grupo': grupo + 1,
            'tamano': len(miembros),
            'palabras_clave': palabras,
            'porcentaje_con_ia': round(float(np.mean([y[i] for i in miembros])), 4),
            'ejemplos': ejemplos,
        })
    mas_frecuente = max(grupos, key=lambda g: g['tamano'])['grupo'] if grupos else None
    mas_ia = max(grupos, key=lambda g: g['porcentaje_con_ia']) if grupos else None
    return {
        'registros': len(utiles), 'grupos': grupos, 'sin_tema': sin_tema,
        'silueta': round(float(silueta), 4) if silueta is not None else None,
        'inercia': round(float(modelo.inertia_), 4),
        'indicadores': {
            'tema_mas_frecuente': mas_frecuente,
            'tema_mas_ia': mas_ia['grupo'] if mas_ia else None,
            'porcentaje_tema_mas_ia': mas_ia['porcentaje_con_ia'] if mas_ia else None,
        },
    }


def _una_de_cada(parte):
    if not parte:
        return 'Ninguna de las'
    return f'1 de cada {max(1, round(1 / parte))}'


def _confiabilidad(supervisado):
    if not supervisado:
        return None
    f1 = (supervisado.metricas or {}).get('f1', 0)
    return 'buena' if f1 >= 0.6 else 'regular' if f1 >= 0.35 else 'baja'


def _conclusiones(supervisado, no_supervisado):
    frases = []
    if supervisado:
        m = supervisado.metricas
        parte = m['indicadores']['porcentaje_con_ia']
        frases.append(f'{_una_de_cada(parte)} preguntas termina en la IA ({round(parte * 100)} %).')
        principales = [v['etiqueta'].lower() for v in m['importancia'][:2] if v['peso'] > 0]
        if principales:
            frases.append(f'Lo que más delata que irá a la IA: {" y ".join(principales)}.')
        if _confiabilidad(supervisado) == 'baja':
            frases.append('La predicción todavía es poco confiable: hacen falta más preguntas.')
    if no_supervisado:
        grupos = no_supervisado.metricas.get('grupos', [])
        if grupos:
            grande = max(grupos, key=lambda g: g['tamano'])
            frases.append(f'De lo que más pregunta la gente: {", ".join(grande["palabras_clave"][:3])} '
                          f'({grande["tamano"]} preguntas).')
            ia = max(grupos, key=lambda g: g['porcentaje_con_ia'])
            if ia['porcentaje_con_ia'] > 0:
                frases.append(f'El tema que más cae a la IA es {", ".join(ia["palabras_clave"][:3])} '
                              f'({round(ia["porcentaje_con_ia"] * 100)} %). Conviene agregarlo al banco de respuestas.')
    return frases


@transaction.atomic
def entrenar(extraccion, algoritmo, parametros=None):
    tipo, nombre_algoritmo, _ = ALGORITMOS.get(algoritmo, (None, None, None))
    parametros = validar_parametros(algoritmo, parametros)
    if extraccion.fuente != FUENTE:
        raise ValidationError({'extraccion': 'Esa extracción es del módulo anterior. Haz una extracción nueva.'})
    conjuntos = {conjunto.tipo: conjunto for conjunto in extraccion.conjuntos.all()}
    if not {'entrenamiento', 'prueba'} <= conjuntos.keys():
        raise ValidationError({'extraccion': 'La extracción no tiene conjuntos de entrenamiento y prueba.'})
    try:
        entrenamiento = leer_csv(conjuntos['entrenamiento'].url)
        prueba = leer_csv(conjuntos['prueba'].url)
    except (OSError, ValueError):
        raise ValidationError({'extraccion': 'No se pudieron leer los conjuntos de esa extracción. '
                                             'Haz una extracción nueva.'})
    if tipo == 'supervisado':
        metricas = _supervisado(parametros, entrenamiento, prueba)
    else:
        metricas = _no_supervisado(parametros, entrenamiento + prueba)
    metricas['extraccion'] = extraccion.pk
    nombre = ('¿Necesita IA? · Árbol de decisión' if tipo == 'supervisado'
              else 'Temas de preguntas · K-means')
    version = ModeloAnalisis.objects.filter(nombre=nombre).count() + 1
    return ModeloAnalisis.objects.create(
        nombre=nombre, tipo=tipo, algoritmo=algoritmo, parametros=parametros, metricas=metricas,
        version=str(version), conjunto_datos=conjuntos['entrenamiento'])


def _reporte_cifras(qs):
    """Cifras principales de un periodo: preguntas, automatizadas, sin respuesta y personas."""
    total = qs.count()
    sin_ia = qs.filter(via__in=VIAS_SIN_IA).count()
    sin_respuesta = qs.filter(via__in=VIAS_SIN_RESPUESTA).count()
    return {
        'preguntas': total,
        'sin_ia_pct': round(sin_ia / total * 100, 1) if total else 0,
        'sin_respuesta_pct': round(sin_respuesta / total * 100, 1) if total else 0,
        'usuarios': qs.values('usuario_id').distinct().count(),
    }


def _reporte_resolucion(qs):
    """Conteo por los cinco grupos de vías del reporte."""
    conteo = {fila['via']: fila['total'] for fila in qs.values('via').annotate(total=Count('id'))}
    total = sum(conteo.values())
    return [{
        'grupo': grupo, 'etiqueta': etiqueta,
        'preguntas': sum(conteo.get(via, 0) for via in vias),
        'pct': round(sum(conteo.get(via, 0) for via in vias) / total * 100, 1) if total else 0,
    } for grupo, etiqueta, vias in GRUPOS_RESOLUCION]


def _reporte_canales(qs):
    """Conteo por canal, con los tres canales aunque alguno tenga cero."""
    conteo = {fila['canal']: fila['total'] for fila in qs.values('canal').annotate(total=Count('id'))}
    total = sum(conteo.values())
    etiquetas = dict(CanalPregunta.choices)
    return [{
        'canal': canal, 'etiqueta': etiquetas.get(canal, canal), 'preguntas': conteo.get(canal, 0),
        'pct': round(conteo.get(canal, 0) / total * 100, 1) if total else 0,
    } for canal in etiquetas]


def _reporte_por_dia(qs, inicio, fin):
    """Un punto por cada día del periodo, con cero si no hubo preguntas."""
    conteo = {fila['fecha_registro__date']: fila['total']
              for fila in qs.values('fecha_registro__date').annotate(total=Count('id'))}
    dias = []
    fecha = inicio
    while fecha <= fin:
        dias.append({'fecha': fecha.isoformat(), 'preguntas': conteo.get(fecha, 0)})
        fecha += timedelta(days=1)
    return dias


def _reporte_horas(qs):
    """Mapa de calor por día de la semana y hora local, de 7:00 a 22:00."""
    matriz = {(dia, hora): 0 for dia in range(7) for hora in range(7, 23)}
    for fecha in qs.values_list('fecha_registro', flat=True):
        local = timezone.localtime(fecha)
        hora = min(22, max(7, local.hour))
        matriz[(local.weekday(), hora)] += 1
    return [{'dia_semana': dia, 'hora': hora, 'preguntas': matriz[(dia, hora)]}
            for dia in range(7) for hora in range(7, 23)]


def _reporte_temas(qs, no_supervisado=None):
    """Temas del modelo no supervisado o, si no se entrenó, un ranking simple por palabras clave."""
    grupos = ((no_supervisado.metricas or {}).get('grupos') if no_supervisado else None) or []
    if grupos:
        return [{
            'nombre': ', '.join((grupo.get('palabras_clave') or [])[:3]),
            'preguntas': grupo.get('tamano', 0),
            'ejemplo': (grupo.get('ejemplos') or [''])[0],
        } for grupo in sorted(grupos, key=lambda grupo: -grupo.get('tamano', 0))[:6]]

    conteo, ejemplos = {}, {}
    for mensaje in qs.exclude(via='inactivo').values_list('mensaje', flat=True):
        texto = normalizar(mensaje or '')
        palabras = {palabra for palabra in re.findall(r'[a-zñ]+', texto)
                    if len(palabra) >= 3 and palabra not in PALABRAS_VACIAS}
        for palabra in palabras:
            conteo[palabra] = conteo.get(palabra, 0) + 1
            ejemplos.setdefault(palabra, (mensaje or '').strip())
    return [{'nombre': palabra, 'preguntas': veces, 'ejemplo': ejemplos.get(palabra, '')}
            for palabra, veces in sorted(conteo.items(), key=lambda item: -item[1])[:6]]


def _reporte_sin_respuesta(qs):
    """Las preguntas no entendidas, agrupadas por mensaje normalizado, con su última fecha."""
    grupos = {}
    for mensaje, fecha in qs.filter(via='fuera').values_list('mensaje', 'fecha_registro'):
        texto = (mensaje or '').strip()
        if not texto:
            continue
        clave = normalizar(texto)
        grupo = grupos.get(clave)
        if grupo:
            grupo['veces'] += 1
            grupo['ultima'] = max(grupo['ultima'], fecha)
        else:
            grupos[clave] = {'mensaje': texto, 'veces': 1, 'ultima': fecha}
    return [{'mensaje': grupo['mensaje'], 'veces': grupo['veces'], 'ultima': grupo['ultima'].isoformat()}
            for grupo in sorted(grupos.values(), key=lambda grupo: (-grupo['veces'], -grupo['ultima'].timestamp()))[:10]]


def _reporte_conclusiones(dias, cifras, por_dia, canales, temas):
    """Frases simples para la portada y la primera hoja del reporte."""
    total = cifras['preguntas']
    if not total:
        return ['No se recibieron preguntas en este periodo.']
    frases = [f'Se recibieron {total} preguntas de {cifras["usuarios"]} '
              f'{"persona" if cifras["usuarios"] == 1 else "personas"}.']
    frases.append(f'{cifras["sin_ia_pct"]} % se resolvió de forma automatizada y {cifras["sin_respuesta_pct"]} % quedó sin respuesta.')
    if total < MINIMO_REGISTROS:
        frases.append('Hubo pocas preguntas para encontrar patrones; el reporte muestra solo los conteos.')
    pico = max(por_dia, key=lambda dia: dia['preguntas'])
    if pico['preguntas']:
        fecha = date.fromisoformat(pico['fecha'])
        frases.append(f'El {DIAS_SEMANA[fecha.weekday()]} {fecha.day} fue el día con más preguntas ({pico["preguntas"]}).')
    canal = max(canales, key=lambda item: item['preguntas'])
    if canal['preguntas']:
        frases.append(f'El canal más usado fue {canal["etiqueta"]} ({canal["pct"]} %).')
    if temas:
        tema = temas[0]
        frases.append(f'El tema principal fue {tema["nombre"]} ({tema["preguntas"]} preguntas).')
    anterior = cifras['anteriores']['preguntas']
    if anterior:
        cambio = round((total - anterior) / anterior * 100)
        if cambio > 0:
            frases.append(f'Las preguntas subieron {cambio} % frente a los {dias} días anteriores.')
        elif cambio < 0:
            frases.append(f'Las preguntas bajaron {abs(cambio)} % frente a los {dias} días anteriores.')
        else:
            frases.append(f'Las preguntas se mantuvieron igual que en los {dias} días anteriores.')
    return frases[:5]


def construir_reporte(extraccion, no_supervisado=None):
    """Reporte descriptivo de una extracción; se guarda en estructura para que no cambie con el tiempo."""
    inicio, fin = extraccion.periodo_inicio, extraccion.periodo_fin
    dias = (fin - inicio).days + 1
    qs = PreguntaAgente.objects.filter(fecha_registro__date__range=(inicio, fin))
    anterior_inicio = inicio - timedelta(days=dias)
    anterior_fin = inicio - timedelta(days=1)
    anteriores = PreguntaAgente.objects.filter(fecha_registro__date__range=(anterior_inicio, anterior_fin))
    cifras = _reporte_cifras(qs)
    cifras['anteriores'] = _reporte_cifras(anteriores)
    por_dia = _reporte_por_dia(qs, inicio, fin)
    canales = _reporte_canales(qs)
    resolucion = _reporte_resolucion(qs)
    temas = _reporte_temas(qs, no_supervisado)
    return {
        'dias': dias,
        'periodo_inicio': inicio.isoformat(),
        'periodo_fin': fin.isoformat(),
        'generado': timezone.now().isoformat(),
        'cifras': cifras,
        'por_dia': por_dia,
        'promedio_anterior': round(anteriores.count() / dias, 1) if dias else 0,
        'resolucion': resolucion,
        'canales': canales,
        'horas': _reporte_horas(qs),
        'temas': temas,
        'sin_respuesta': _reporte_sin_respuesta(qs),
        'conclusiones': _reporte_conclusiones(dias, cifras, por_dia, canales, temas),
    }


def _guardar_reporte(extraccion, no_supervisado=None):
    reporte = construir_reporte(extraccion, no_supervisado=no_supervisado)
    estructura = dict(extraccion.estructura or {})
    estructura['reporte'] = reporte
    extraccion.estructura = estructura
    extraccion.save(update_fields=['estructura'])
    return reporte


def reporte_de(extraccion):
    """Reporte guardado; si es una extracción vieja sin reporte, se calcula al vuelo."""
    if not extraccion:
        return None
    guardado = (extraccion.estructura or {}).get('reporte')
    if guardado:
        return guardado
    modelos = ModeloAnalisis.objects.filter(conjunto_datos__extraccion=extraccion)
    no_supervisado = modelos.filter(tipo='no_supervisado').order_by('-fecha_entrenamiento', '-id').first()
    return construir_reporte(extraccion, no_supervisado=no_supervisado)


def _leer_entrenamiento(extraccion):
    """Conjuntos de entrenamiento y prueba de una extracción, o None si no se generaron."""
    conjuntos = {conjunto.tipo: conjunto for conjunto in extraccion.conjuntos.all()}
    if not {'entrenamiento', 'prueba'} <= conjuntos.keys():
        return None, None
    try:
        return leer_csv(conjuntos['entrenamiento'].url), leer_csv(conjuntos['prueba'].url)
    except (OSError, ValueError):
        raise ValidationError({'extraccion': 'No se pudieron leer los conjuntos de esa extracción. '
                                             'Haz una extracción nueva.'})


def elegir_max_depth(entrenamiento):
    """Prueba profundidades 2 a 6 con validación cruzada y se queda con la mejor exactitud balanceada."""
    x, y, _ = _matriz(entrenamiento)
    conteo = np.bincount(y)
    clases = conteo[conteo > 0]
    if len(clases) < 2 or clases.min() < 2:
        return None
    pliegues = min(5, int(clases.min()))
    cv = StratifiedKFold(n_splits=pliegues, shuffle=True, random_state=SEMILLA)
    mejor, puntaje = None, -1.0
    for profundidad in range(2, 7):
        modelo = DecisionTreeClassifier(random_state=SEMILLA, class_weight='balanced', max_depth=profundidad)
        try:
            promedio = float(cross_val_score(modelo, x, y, cv=cv, scoring='balanced_accuracy').mean())
        except ValueError:
            continue
        if promedio > puntaje + 1e-9:
            mejor, puntaje = profundidad, promedio
    return mejor


def elegir_n_clusters(filas):
    """Prueba k de 2 a 8 (sin pasar de registros/5) y se queda con la mejor silueta.

    Regresa (mejor_k, puntajes) para que el anexo pueda mostrar la curva de silueta.
    """
    utiles, textos = [], []
    for fila in filas:
        palabras = [palabra for palabra in normalizar(fila['mensaje']).split()
                    if len(palabra) >= 3 and palabra not in PALABRAS_VACIAS]
        if len(palabras) >= 2:
            utiles.append(fila)
            textos.append(normalizar(fila['mensaje']))
    maximo = min(8, len(utiles) // 5, len(utiles) - 1)
    if maximo < 2:
        return None, []
    try:
        vectorizador = TfidfVectorizer(stop_words=PALABRAS_VACIAS, min_df=1, max_features=300,
                                       token_pattern=r'(?u)\b[a-zñ]{3,}\b')  # noqa: S106 (patrón de palabras, no un token)
        x = vectorizador.fit_transform(textos)
    except ValueError:
        return None, []
    if x.shape[1] == 0:
        return None, []
    mejor, puntaje, puntajes = None, -2.0, []
    for k in range(2, maximo + 1):
        modelo = KMeans(n_clusters=k, n_init=10, random_state=SEMILLA).fit(x)
        etiquetas = modelo.labels_
        if len(set(etiquetas)) < 2:
            continue
        silueta = round(float(silhouette_score(x, etiquetas)), 4)
        puntajes.append({'k': k, 'silueta': silueta})
        if silueta > puntaje:
            mejor, puntaje = k, silueta
    return mejor, puntajes


def confiabilidad_de(extraccion):
    """Confiabilidad del último modelo supervisado de una extracción (None si aún no tiene)."""
    modelos = [modelo for conjunto in extraccion.conjuntos.all() for modelo in conjunto.modelos.all()
               if modelo.tipo == 'supervisado']
    ultimo = max(modelos, key=lambda modelo: (modelo.fecha_entrenamiento, modelo.id), default=None)
    return _confiabilidad(ultimo)


def resumen(extraccion=None):
    """Resumen del conocimiento; con una extracción, solo sus modelos y sus conclusiones."""
    extracciones = Extraccion.objects.filter(fuente=FUENTE)
    todos = ModeloAnalisis.objects.filter(conjunto_datos__extraccion__fuente=FUENTE)
    if extraccion is None:
        extraccion = extracciones.order_by('-fecha_extraccion', '-id').first()
        modelos = todos
    else:
        modelos = todos.filter(conjunto_datos__extraccion=extraccion)
    def ultimo(tipo):
        return modelos.filter(tipo=tipo).order_by('-fecha_entrenamiento', '-id').first()
    supervisado, no_supervisado = ultimo('supervisado'), ultimo('no_supervisado')
    return {
        'extracciones': extracciones.count(),
        'modelos': todos.count(),
        'ultima_extraccion': extraccion,
        'supervisado': supervisado,
        'no_supervisado': no_supervisado,
        'conclusiones': _conclusiones(supervisado, no_supervisado),
        'confiabilidad': _confiabilidad(supervisado),
        'reporte': reporte_de(extraccion),
    }


@transaction.atomic
def analizar(usuario, dias):
    """Genera el reporte de los últimos días y, si hay datos, entrena los modelos con parámetros automáticos."""
    if dias not in (7, 15, 30):
        raise ValidationError({'dias': 'Elige 7, 15 o 30 días.'})
    hoy = timezone.localdate()
    inicio = hoy - timedelta(days=dias - 1)
    extraccion = extraer(usuario, inicio, hoy, porcentaje_prueba=30)
    entrenamiento, prueba = _leer_entrenamiento(extraccion)
    if entrenamiento is not None:
        max_depth = elegir_max_depth(entrenamiento)
        if max_depth is not None:
            try:
                entrenar(extraccion, 'arbol_decision', {'max_depth': max_depth})
            except ValidationError:
                pass
        n_clusters, siluetas = elegir_n_clusters(entrenamiento + prueba)
        if n_clusters is not None:
            try:
                modelo = entrenar(extraccion, 'kmeans', {'n_clusters': n_clusters})
                metricas = dict(modelo.metricas or {})
                metricas['siluetas'] = siluetas
                modelo.metricas = metricas
                modelo.save(update_fields=['metricas'])
            except ValidationError:
                pass
        no_supervisado = (ModeloAnalisis.objects.filter(conjunto_datos__extraccion=extraccion, tipo='no_supervisado')
                          .order_by('-fecha_entrenamiento', '-id').first())
        _guardar_reporte(extraccion, no_supervisado=no_supervisado)
    return resumen(extraccion)


def datos_origen(limite=200):
    """Las últimas preguntas ya preparadas, para la tabla «Datos de origen»."""
    preguntas = (PreguntaAgente.objects.exclude(via__in=VIAS_DESCARTADAS)
                 .order_by('-fecha_registro')[:limite])
    return [{**_fila(pregunta), 'via': pregunta.via} for pregunta in preguntas]


def csv_extraccion(extraccion):
    """Preguntas preparadas en que se basó una extracción, con las columnas de DatoOrigenSerializer."""
    conjuntos = {conjunto.tipo: conjunto for conjunto in extraccion.conjuntos.all()}
    filas = []
    try:
        for tipo in ('entrenamiento', 'prueba'):
            if conjunto := conjuntos.get(tipo):
                filas.extend(leer_csv(conjunto.url))
    except (OSError, ValueError):
        raise ValidationError({'detail': 'No se pudieron leer los conjuntos de esa extracción. '
                                         'Haz una extracción nueva.'})
    if filas:
        vias = dict(PreguntaAgente.objects.filter(id__in=[int(fila['preguntaId']) for fila in filas])
                    .values_list('id', 'via'))
        for fila in filas:
            fila['via'] = vias.get(int(fila['preguntaId']), '')
    else:
        # Reportes sin modelos (pocas preguntas): las preguntas se sacan directo del periodo.
        preguntas = (PreguntaAgente.objects.filter(fecha_registro__date__range=(extraccion.periodo_inicio,
                                                                               extraccion.periodo_fin))
                     .exclude(via__in=VIAS_DESCARTADAS).order_by('id'))
        filas = [{**_fila(pregunta), 'via': pregunta.via} for pregunta in preguntas
                 if (pregunta.mensaje or '').strip()]
    filas.sort(key=lambda fila: int(fila['preguntaId']))
    return _csv(filas, ['preguntaId', 'mensaje', 'via', *VARIABLES, OBJETIVO])
