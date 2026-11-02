import csv
import io

import numpy as np
from django.core.files.base import ContentFile
from django.db import transaction
from rest_framework.exceptions import ValidationError
from sklearn.cluster import KMeans
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, precision_score, recall_score, silhouette_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeClassifier

from actividades.models import Actividad
from basedatos.models import VistaDatasetActividad
from comun.api import proyectos_liderados
from comun.archivos import leer, subir

from .models import ConjuntoDatos, Extraccion, ModeloAnalisis

FUENTE = 'vw_dataset_actividades'
OBJETIVO = 'vencida'
MINIMO_REGISTROS = 6
SEMILLA = 42
ORDEN_PRIORIDAD = {'baja': 0, 'media': 1, 'alta': 2, 'urgente': 3}

NUMERICAS = {
    'duracionPlaneadaDias': 'duracion_planeada_dias',
    'diaDelProyecto': 'dia_del_proyecto',
    'comentarios': 'comentarios',
    'entregables': 'entregables',
    'incidentes': 'incidentes',
    'cargaResponsable': 'carga_responsable',
}

ETIQUETAS = {
    'duracionPlaneadaDias': 'Duración planeada (días)',
    'diaDelProyecto': 'Día del proyecto en que se creó',
    'comentarios': 'Comentarios',
    'entregables': 'Entregables',
    'incidentes': 'Incidentes',
    'cargaResponsable': 'Carga del responsable',
    'prioridad': 'Prioridad',
    'prioridadProyecto': 'Prioridad del proyecto',
}

ALGORITMOS = {
    'arbol_decision': ('supervisado', 'Árbol de decisión', {
        'max_depth': (int, 1, 20, 3), 'min_samples_leaf': (int, 1, 20, 1)}),
    'regresion_logistica': ('supervisado', 'Regresión logística', {
        'C': (float, 0.001, 100.0, 1.0)}),
    'kmeans': ('no_supervisado', 'K-means', {
        'n_clusters': (int, 2, 10, 3)}),
}


def etiqueta(columna):
    if columna.startswith('funcion_'):
        return f'Función: {columna.removeprefix("funcion_")}'
    return ETIQUETAS.get(columna, columna)


# ===================== Extracción y preparación =====================

def _filas_de_la_vista(usuario, periodo_inicio, periodo_fin, proyecto):
    # Sin proyecto, se toman todos los que lidera quien extrae
    actividades = Actividad.objects.filter(fecha_inicio__range=(periodo_inicio, periodo_fin),
                                           proyecto__in=proyectos_liderados(usuario))
    if proyecto is not None:
        actividades = actividades.filter(proyecto=proyecto)
    return list(VistaDatasetActividad.objects.filter(actividad_id__in=actividades.values('id'))
                .order_by('actividad_id').values())


def _preparar(filas):
    funciones = sorted({f['funcion'] for f in filas if f['funcion']})
    columnas = [*NUMERICAS, 'prioridad', 'prioridadProyecto', *[f'funcion_{f}' for f in funciones]]
    preparadas, descartadas = [], 0
    for f in filas:
        valores = [f[campo] for campo in NUMERICAS.values()]
        if any(v is None for v in valores) or f['prioridad'] not in ORDEN_PRIORIDAD or f['vencida'] is None:
            descartadas += 1
            continue
        fila = {'actividadId': f['actividad_id'], **dict(zip(NUMERICAS, (int(v) for v in valores))),
                'prioridad': ORDEN_PRIORIDAD[f['prioridad']],
                'prioridadProyecto': ORDEN_PRIORIDAD.get(f['prioridad_proyecto'], 1),
                **{f'funcion_{fn}': int(f['funcion'] == fn) for fn in funciones},
                OBJETIVO: int(bool(f['vencida']))}
        preparadas.append(fila)
    return columnas, preparadas, descartadas


def _csv(filas, columnas):
    salida = io.StringIO()
    escritor = csv.DictWriter(salida, fieldnames=columnas, extrasaction='ignore')
    escritor.writeheader()
    escritor.writerows(filas)
    return salida.getvalue().encode('utf-8')


@transaction.atomic
def extraer(usuario, periodo_inicio, periodo_fin, proyecto=None, porcentaje_prueba=30):
    if periodo_fin < periodo_inicio:
        raise ValidationError({'periodo_fin': 'El fin del periodo no puede ser anterior al inicio.'})
    filas = _filas_de_la_vista(usuario, periodo_inicio, periodo_fin, proyecto)
    columnas, preparadas, descartadas = _preparar(filas)
    if len(preparadas) < MINIMO_REGISTROS:
        raise ValidationError({'detail': f'El periodo tiene {len(preparadas)} actividades utilizables; '
                                         f'se necesitan al menos {MINIMO_REGISTROS}. Amplía el periodo.'})

    y = [f[OBJETIVO] for f in preparadas]
    clases = {'vencidas': sum(y), 'no_vencidas': len(y) - sum(y)}
    estratificar = y if min(clases.values()) >= 2 else None
    try:
        entrenamiento, prueba = train_test_split(preparadas, test_size=porcentaje_prueba / 100,
                                                 random_state=SEMILLA, stratify=estratificar)
    except ValueError:
        estratificar = None
        entrenamiento, prueba = train_test_split(preparadas, test_size=porcentaje_prueba / 100,
                                                 random_state=SEMILLA)

    extraccion = Extraccion.objects.create(
        fuente=FUENTE,
        usuario=usuario,
        periodo_inicio=periodo_inicio,
        periodo_fin=periodo_fin,
        cantidad_registros=len(filas),
        tipos_datos={**{c: 'entero' for c in NUMERICAS}, 'prioridad': 'ordinal (0 baja – 3 urgente)',
                     'prioridadProyecto': 'ordinal (0 baja – 3 urgente)',
                     **{c: 'binario (one-hot)' for c in columnas if c.startswith('funcion_')},
                     OBJETIVO: 'booleano (objetivo)'},
        estructura={
            'formato': 'csv', 'filas': 'una por actividad', 'llave': 'actividadId', 'objetivo': OBJETIVO,
            'columnas': columnas,
            'proyecto': proyecto.pk if proyecto else None,
            'proyecto_nombre': proyecto.nombre if proyecto else 'Todos los proyectos',
            'porcentaje_prueba': porcentaje_prueba,
            'registros_utiles': len(preparadas),
            'descartados': descartadas,
            'clases': clases,
            'estratificado': estratificar is not None,
            'preparacion': [
                'Filtrado por fecha de inicio de la actividad dentro del periodo',
                'Se quitan estado y estadoProyecto: delatan si la actividad vence',
                'Prioridades convertidas a escala ordinal 0–3',
                'Función codificada en columnas binarias (one-hot)',
                f'Se descartaron {descartadas} filas incompletas',
                f'División {100 - porcentaje_prueba}/{porcentaje_prueba} entre entrenamiento y prueba'
                + (' estratificada' if estratificar is not None else ''),
            ],
        },
    )

    # ===================== Conjuntos de datos =====================
    todas = ['actividadId', *columnas, OBJETIVO]
    for tipo, datos, cols in [('objetivo', preparadas, ['actividadId', OBJETIVO]),
                              ('entrenamiento', entrenamiento, todas),
                              ('prueba', prueba, todas)]:
        nombre = f'extraccion{extraccion.pk}_{tipo}.csv'
        url = subir(ContentFile(_csv(datos, cols), name=nombre), 'analitica')
        ConjuntoDatos.objects.create(nombre=nombre, tipo=tipo, url=url, cantidad_registros=len(datos),
                                     extraccion=extraccion)
    return extraccion


def leer_csv(url):
    return list(csv.DictReader(io.StringIO(leer(url).decode('utf-8'))))


def _matriz(filas, columnas):
    x = np.array([[float(f[c]) for c in columnas] for f in filas])
    y = np.array([int(f[OBJETIVO]) for f in filas])
    ids = [int(f['actividadId']) for f in filas]
    return x, y, ids


# ===================== Modelos y evaluación =====================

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


def _supervisado(algoritmo, parametros, columnas, entrenamiento, prueba):
    x_tr, y_tr, _ = _matriz(entrenamiento, columnas)
    x_te, y_te, ids_te = _matriz(prueba, columnas)
    if len(set(y_tr)) < 2:
        raise ValidationError({'detail': 'El conjunto de entrenamiento solo tiene actividades de una clase '
                                         '(todas vencidas o ninguna). Haz una extracción con un periodo más amplio.'})
    if algoritmo == 'arbol_decision':
        modelo = DecisionTreeClassifier(random_state=SEMILLA, **parametros).fit(x_tr, y_tr)
        pesos = modelo.feature_importances_
    else:
        escala = StandardScaler().fit(x_tr)
        modelo = LogisticRegression(max_iter=1000, **parametros).fit(escala.transform(x_tr), y_tr)
        x_tr, x_te = escala.transform(x_tr), escala.transform(x_te)
        pesos = np.abs(modelo.coef_[0])
        pesos = pesos / pesos.sum() if pesos.sum() else pesos

    predichos = modelo.predict(x_te)
    probabilidades = modelo.predict_proba(x_te)[:, list(modelo.classes_).index(1)]
    tn, fp, fn, tp = confusion_matrix(y_te, predichos, labels=[0, 1]).ravel()
    exactitud_entrenamiento = accuracy_score(y_tr, modelo.predict(x_tr))
    exactitud = accuracy_score(y_te, predichos)
    importancia = sorted(({'variable': c, 'etiqueta': etiqueta(c), 'peso': round(float(p), 4)}
                          for c, p in zip(columnas, pesos)), key=lambda v: -v['peso'])
    return {
        'objetivo': OBJETIVO,
        'registros_entrenamiento': len(entrenamiento),
        'registros_prueba': len(prueba),
        'exactitud': round(float(exactitud), 4),
        'precision': round(float(precision_score(y_te, predichos, zero_division=0)), 4),
        'recall': round(float(recall_score(y_te, predichos, zero_division=0)), 4),
        'f1': round(float(f1_score(y_te, predichos, zero_division=0)), 4),
        'exactitud_entrenamiento': round(float(exactitud_entrenamiento), 4),
        'matriz_confusion': {'verdaderos_negativos': int(tn), 'falsos_positivos': int(fp),
                             'falsos_negativos': int(fn), 'verdaderos_positivos': int(tp)},
        'importancia': importancia,
        'predicciones': [{'actividad_id': i, 'real': int(r), 'predicho': int(p), 'probabilidad': round(float(pr), 4)}
                         for i, r, p, pr in zip(ids_te, y_te, predichos, probabilidades)],
        'indicadores': {
            'riesgo_predicho': round(float(predichos.mean()), 4) if len(predichos) else 0,
            'sobreajuste': round(float(exactitud_entrenamiento - exactitud), 4),
            'factor_principal': importancia[0]['etiqueta'] if importancia else None,
        },
    }


def _no_supervisado(parametros, columnas, filas):
    x, y, ids = _matriz(filas, columnas)
    k = parametros['n_clusters']
    if k >= len(filas):
        raise ValidationError({'parametros': f'Con {len(filas)} registros usa a lo más {len(filas) - 1} grupos.'})
    escala = StandardScaler().fit(x)
    x_esc = escala.transform(x)
    modelo = KMeans(n_clusters=k, n_init=10, random_state=SEMILLA).fit(x_esc)
    etiquetas = modelo.labels_
    silueta = silhouette_score(x_esc, etiquetas) if 1 < len(set(etiquetas)) < len(filas) else None
    centroides = escala.inverse_transform(modelo.cluster_centers_)
    medias = x.mean(axis=0)
    grupos = []
    for g in range(k):
        miembros = etiquetas == g
        centro = centroides[g]
        desvio = (centro - medias) / np.where(escala.scale_ == 0, 1, escala.scale_)
        rasgos = [f'{"más" if desvio[i] > 0 else "menos"} {etiqueta(columnas[i]).lower()}'
                  for i in np.argsort(-np.abs(desvio))[:2] if abs(desvio[i]) >= 0.5]
        grupos.append({
            'grupo': g + 1,
            'tamano': int(miembros.sum()),
            'porcentaje_vencidas': round(float(y[miembros].mean()), 4) if miembros.any() else 0,
            'centroide': {c: round(float(v), 2) for c, v in zip(columnas, centro)},
            'rasgos': rasgos,
            'actividades': [i for i, m in zip(ids, miembros) if m],
        })
    riesgo = max(grupos, key=lambda gr: gr['porcentaje_vencidas'])
    return {
        'registros': len(filas),
        'grupos': grupos,
        'silueta': round(float(silueta), 4) if silueta is not None else None,
        'inercia': round(float(modelo.inertia_), 4),
        'variables': [{'variable': c, 'etiqueta': etiqueta(c)} for c in columnas],
        'indicadores': {
            'grupo_mayor_riesgo': riesgo['grupo'],
            'riesgo_grupo': riesgo['porcentaje_vencidas'],
            'grupo_mas_grande': max(grupos, key=lambda gr: gr['tamano'])['grupo'],
        },
    }


def _agregar_titulos(metricas):
    ids = {p['actividad_id'] for p in metricas.get('predicciones', [])}
    ids |= {i for g in metricas.get('grupos', []) for i in g['actividades']}
    titulos = dict(Actividad.objects.filter(id__in=ids).values_list('id', 'titulo'))
    for p in metricas.get('predicciones', []):
        p['titulo'] = titulos.get(p['actividad_id'], f'Actividad {p["actividad_id"]}')
    for g in metricas.get('grupos', []):
        g['titulos'] = [titulos.get(i, f'Actividad {i}') for i in g['actividades']]


@transaction.atomic
def entrenar(extraccion, algoritmo, parametros=None, nombre=None):
    tipo, nombre_algoritmo, _ = ALGORITMOS.get(algoritmo, (None, None, None))
    parametros = validar_parametros(algoritmo, parametros)
    conjuntos = {c.tipo: c for c in extraccion.conjuntos.all()}
    if not {'entrenamiento', 'prueba'} <= conjuntos.keys():
        raise ValidationError({'extraccion': 'La extracción no tiene conjuntos de entrenamiento y prueba.'})
    columnas = (extraccion.estructura or {}).get('columnas')
    if not columnas:
        raise ValidationError({'extraccion': 'Esa extracción no la preparó el sistema. Haz una extracción nueva.'})
    try:
        entrenamiento = leer_csv(conjuntos['entrenamiento'].url)
        prueba = leer_csv(conjuntos['prueba'].url)
    except (OSError, ValueError):
        raise ValidationError({'extraccion': 'No se pudieron leer los conjuntos de esa extracción. Haz una extracción nueva.'})

    if tipo == 'supervisado':
        metricas = _supervisado(algoritmo, parametros, columnas, entrenamiento, prueba)
    else:
        metricas = _no_supervisado(parametros, columnas, entrenamiento + prueba)
    metricas['extraccion'] = extraccion.pk
    _agregar_titulos(metricas)

    nombre = (nombre or '').strip() or (
        f'{nombre_algoritmo} · riesgo de vencimiento' if tipo == 'supervisado'
        else f'{nombre_algoritmo} · grupos de actividades')
    version = ModeloAnalisis.objects.filter(nombre=nombre).count() + 1
    return ModeloAnalisis.objects.create(
        nombre=nombre, tipo=tipo, algoritmo=algoritmo, parametros=parametros, metricas=metricas,
        version=str(version), conjunto_datos=conjuntos['entrenamiento'])


# ===================== Resumen para el dashboard =====================

def resumen(usuario):
    modelos = ModeloAnalisis.objects.filter(conjunto_datos__extraccion__usuario=usuario)
    extracciones = Extraccion.objects.filter(usuario=usuario)
    ultimo = lambda tipo: modelos.filter(tipo=tipo).order_by('-fecha_entrenamiento', '-id').first()
    ultima = extracciones.order_by('-fecha_extraccion', '-id').first()
    return {
        'extracciones': extracciones.count(),
        'modelos': modelos.count(),
        'ultima_extraccion': ultima,
        'supervisado': ultimo('supervisado'),
        'no_supervisado': ultimo('no_supervisado'),
    }
