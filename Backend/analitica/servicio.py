"""Extracción de conocimiento a partir de las preguntas que recibe Tmo-T AI.

La fuente es PREGUNTA_AGENTE. El modelo supervisado predice si una pregunta necesitará la IA y el no
supervisado agrupa los temas de los que pregunta la gente. Todo el texto y los comentarios van en español.
"""
import csv
import io
import re

import numpy as np
from django.core.files.base import ContentFile
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError
from sklearn.cluster import KMeans
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, precision_score, recall_score, silhouette_score
from sklearn.model_selection import train_test_split
from sklearn.tree import DecisionTreeClassifier

from agente.interprete import normalizar
from agente.models import PreguntaAgente
from comun.archivos import leer, subir

from .models import ConjuntoDatos, Extraccion, ModeloAnalisis

FUENTE = 'PREGUNTA_AGENTE'
OBJETIVO = 'requirio_ia'
MINIMO_REGISTROS = 20
SEMILLA = 42
VIAS_CON_IA = {'ia', 'fuera', 'sin_ia'}
VIAS_DESCARTADAS = {'inactivo'}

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
    """Extrae las preguntas del periodo y genera los tres conjuntos de datos."""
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

    if len(filas) < MINIMO_REGISTROS:
        raise ValidationError({'detail': f'El periodo tiene {len(filas)} preguntas útiles; se necesitan al menos '
                                         f'{MINIMO_REGISTROS}. Amplía el periodo.'})

    y = [fila[OBJETIVO] for fila in filas]
    clases = {'con_ia': sum(y), 'sin_ia': len(y) - sum(y)}
    estratificar = y if min(clases.values()) >= 2 else None
    try:
        entrenamiento, prueba = train_test_split(filas, test_size=porcentaje_prueba / 100,
                                                 random_state=SEMILLA, stratify=estratificar)
    except ValueError:
        estratificar = None
        entrenamiento, prueba = train_test_split(filas, test_size=porcentaje_prueba / 100, random_state=SEMILLA)

    extraccion = Extraccion.objects.create(
        fuente=FUENTE, usuario=usuario, periodo_inicio=periodo_inicio, periodo_fin=periodo_fin,
        cantidad_registros=total,
        tipos_datos={
            'mensaje': 'texto (cualitativo)',
            **{c: 'entero' for c in ('longitud', 'palabras', 'hora')},
            **{c: 'binario' for c in VARIABLES if c not in ('longitud', 'palabras', 'hora')},
            OBJETIVO: 'booleano (objetivo)',
        },
        estructura={
            'formato': 'csv', 'filas': 'una por pregunta al agente', 'llave': 'preguntaId', 'objetivo': OBJETIVO,
            'columnas': list(VARIABLES), 'texto': 'mensaje', 'porcentaje_prueba': porcentaje_prueba,
            'registros_utiles': len(filas), 'descartados': descartadas, 'clases': clases,
            'estratificado': estratificar is not None,
            'preparacion': [
                'Preguntas hechas al agente dentro del periodo',
                'Se quitan las que llegaron con el agente apagado y las vacías',
                'Del texto se sacan variables: largo, palabras, si pide una acción, una consulta o una fecha',
                'El canal se convierte en columnas binarias',
                'No se usan tokens, tool ni tiempos de IA: delatarían el objetivo',
                f'Se descartaron {descartadas} preguntas',
                f'División {100 - porcentaje_prueba}/{porcentaje_prueba} entre entrenamiento y prueba'
                + (' estratificada' if estratificar is not None else ''),
            ],
        },
    )

    todas = ['preguntaId', 'mensaje', *VARIABLES, OBJETIVO]
    for tipo, datos, columnas in (
            ('objetivo', filas, ['preguntaId', OBJETIVO]),
            ('entrenamiento', entrenamiento, todas),
            ('prueba', prueba, todas)):
        nombre = f'conocimiento{extraccion.pk}_{tipo}.csv'
        url = subir(ContentFile(_csv(datos, columnas), name=nombre), 'analitica')
        ConjuntoDatos.objects.create(nombre=nombre, tipo=tipo, url=url, cantidad_registros=len(datos),
                                     extraccion=extraccion)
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
                                         'todas sin IA). Amplía el periodo.'})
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
                                       token_pattern=r'(?u)\b[a-zñ]{3,}\b')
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
    ultimo = lambda tipo: modelos.filter(tipo=tipo).order_by('-fecha_entrenamiento', '-id').first()
    supervisado, no_supervisado = ultimo('supervisado'), ultimo('no_supervisado')
    return {
        'extracciones': extracciones.count(),
        'modelos': todos.count(),
        'ultima_extraccion': extraccion,
        'supervisado': supervisado,
        'no_supervisado': no_supervisado,
        'conclusiones': _conclusiones(supervisado, no_supervisado),
        'confiabilidad': _confiabilidad(supervisado),
    }


@transaction.atomic
def analizar(usuario, periodo_inicio, periodo_fin, porcentaje_prueba=30, max_depth=4, n_clusters=4):
    """Extrae y entrena los dos modelos en un paso. Regresa el resumen con sus conclusiones."""
    extraccion = extraer(usuario, periodo_inicio, periodo_fin, porcentaje_prueba)
    entrenar(extraccion, 'arbol_decision', {'max_depth': max_depth})
    entrenar(extraccion, 'kmeans', {'n_clusters': n_clusters})
    return resumen()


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
    filas.sort(key=lambda fila: int(fila['preguntaId']))
    vias = dict(PreguntaAgente.objects.filter(id__in=[int(fila['preguntaId']) for fila in filas])
                .values_list('id', 'via'))
    for fila in filas:
        fila['via'] = vias.get(int(fila['preguntaId']), '')
    return _csv(filas, ['preguntaId', 'mensaje', 'via', *VARIABLES, OBJETIVO])
