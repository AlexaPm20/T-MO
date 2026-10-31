// Nombres visibles de algoritmos, parámetros y tipos de modelo

export const NOMBRES_ALGORITMO = {
  arbol_decision: 'Árbol de decisión',
  regresion_logistica: 'Regresión logística',
  kmeans: 'K-means',
}

export const PARAMETROS = {
  max_depth: 'Profundidad máxima del árbol',
  min_samples_leaf: 'Mínimo de actividades por hoja',
  C: 'Regularización (C)',
  n_clusters: 'Número de grupos',
}

export const TIPOS_MODELO = { supervisado: 'Supervisado', no_supervisado: 'No supervisado' }

// Parámetros del modelo como texto
export const textoParametros = (parametros = {}) =>
  Object.entries(parametros).map(([p, v]) => `${PARAMETROS[p] ?? p}: ${v}`).join(' · ')
