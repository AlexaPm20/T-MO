// PDF del reporte de conocimiento, armado con los mismos datos que DocumentoConocimiento (resumen y extracción) en la
// plantilla única de utilidades/pdf.js. Las gráficas son SVG con colores fijos del tema claro o tablas sencillas.
// Las secciones fluyen: solo pasan a la hoja siguiente si no caben, y las tablas largas repiten su encabezado.
import { fechaCorta, porcentaje } from '../../utilidades/formato'
import { ANCHO_UTIL, COLORES_PDF as C, descargarPdf, junto, seccion, tabla } from '../../utilidades/pdf'
import { automatizado, cambio, fechaDe, numero, periodoDe } from './comun'

const COLORES_RESOLUCION = {
  sin_ia_guardada: C.ok,
  sin_ia_consulta: C.principal,
  con_ia: C.acento,
  no_entendida: C.warn,
  ia_no_disponible: C.tenue,
}

// La fuente del PDF no trae ▲▼■
const FLECHAS = '↑↓='

const escapar = (texto) => String(texto).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const texto = (x, y, contenido, extra = '', color = C.tenue) =>
  `<text x="${x}" y="${y}" font-family="Jakarta" font-size="8" fill="${color}" ${extra}>${escapar(contenido)}</text>`

// Mezcla dos colores hex (t = 0 → a, t = 1 → b), para el mapa de calor
function mezclar(a, b, t) {
  const canal = (hex, i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)
  return `#${[0, 1, 2].map((i) => Math.round(canal(a, i) + (canal(b, i) - canal(a, i)) * t).toString(16).padStart(2, '0')).join('')}`
}

// Pista de barra horizontal (fondo y relleno) como dibujo de pdfmake
const barra = (fraccion, ancho, color = C.principal, alto = 7) => ({
  canvas: [
    { type: 'rect', x: 0, y: 0, w: ancho, h: alto, r: alto / 2, color: C.lineaSuave },
    { type: 'rect', x: 0, y: 0, w: Math.max(alto, Math.min(1, fraccion) * ancho), h: alto, r: alto / 2, color },
  ],
  margin: [0, 3, 0, 0],
})

// Tabla sin líneas para leyendas y barras
const SIN_LINEAS = { hLineWidth: () => 0, vLineWidth: () => 0, paddingLeft: () => 0, paddingRight: () => 8, paddingTop: () => 3, paddingBottom: () => 3 }

// Cifras principales en cuatro recuadros
function indicadores(cifras, previas, dias) {
  const datos = [
    ['Preguntas recibidas', numero(cifras.preguntas), cambio(cifras.preguntas, previas.preguntas, false, dias, FLECHAS)],
    ['Automatizadas', `${cifras.sin_ia_pct ?? 0} %`, cambio(cifras.sin_ia_pct, previas.sin_ia_pct, true, dias, FLECHAS)],
    ['Sin respuesta', `${cifras.sin_respuesta_pct ?? 0} %`, cambio(cifras.sin_respuesta_pct, previas.sin_respuesta_pct, true, dias, FLECHAS)],
    ['Personas que usaron el agente', numero(cifras.usuarios), cambio(cifras.usuarios, previas.usuarios, false, dias, FLECHAS)],
  ]
  return {
    table: {
      widths: ['*', '*', '*', '*'],
      body: [datos.map(([titulo, valor, nota]) => ({
        fillColor: C.fondo,
        stack: [
          { text: titulo, fontSize: 8.5, color: C.tenue },
          { text: valor, fontSize: 17, bold: true, color: C.texto, margin: [0, 2, 0, 2] },
          { text: nota || ' ', fontSize: 7.5, color: C.tenue },
        ],
      }))],
    },
    layout: {
      hLineWidth: () => 0, vLineWidth: (i) => (i === 0 || i === 4 ? 0 : 6), vLineColor: () => '#ffffff',
      paddingLeft: () => 9, paddingRight: () => 9, paddingTop: () => 8, paddingBottom: () => 8,
    },
    margin: [0, 4, 0, 4],
  }
}

// Preguntas por día: línea con área, promedio del periodo anterior punteado y el día pico marcado
function lineaDias(filas = [], promedio = 0) {
  if (!filas.length) return [{ text: 'Sin preguntas en este periodo.', style: 'nota' }]
  const ancho = Math.floor(ANCHO_UTIL)
  const alto = 190
  const m = { izq: 30, der: 14, arr: 18, aba: 24 }
  const maximo = Math.max(1, ...filas.map((f) => f.preguntas))
  const utilAncho = ancho - m.izq - m.der
  const utilAlto = alto - m.arr - m.aba
  const x = (i) => m.izq + (filas.length === 1 ? utilAncho / 2 : (i / (filas.length - 1)) * utilAncho)
  const y = (v) => m.arr + utilAlto - (v / maximo) * utilAlto
  const puntos = filas.map((f, i) => ({ ...f, x: x(i), y: y(f.preguntas) }))
  const linea = puntos.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('')
  const base = m.arr + utilAlto
  const area = `${linea}L${puntos.at(-1).x.toFixed(1)},${base}L${puntos[0].x.toFixed(1)},${base}Z`
  const pico = puntos.reduce((a, p) => (p.preguntas > a.preguntas ? p : a), puntos[0])
  const paso = Math.max(1, Math.ceil((filas.length - 1) / 5))
  const marcas = puntos.filter((_, i) => i === 0 || i === puntos.length - 1 || i % paso === 0)
  const guias = [...new Set([0, 0.5, 1].map((parte) => Math.round(maximo * parte)))]
  const partes = [
    ...guias.map((v) => `<line x1="${m.izq}" x2="${ancho - m.der}" y1="${y(v)}" y2="${y(v)}" stroke="${C.linea}" stroke-width="0.8"/>${texto(m.izq - 6, y(v) + 3, v, 'text-anchor="end"')}`),
    promedio > 0 ? `<line x1="${m.izq}" x2="${ancho - m.der}" y1="${y(Math.min(promedio, maximo))}" y2="${y(Math.min(promedio, maximo))}" stroke="${C.tenue}" stroke-width="1.2" stroke-dasharray="5 4"/>` : '',
    `<path d="${area}" fill="${C.principal}" fill-opacity="0.12" stroke="none"/>`,
    `<path d="${linea}" fill="none" stroke="${C.principal}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`,
    ...puntos.filter((p) => p.preguntas > 0).map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.6" fill="${C.principal}"/>`),
    pico.preguntas > 0 ? texto(pico.x, Math.max(10, pico.y - 8), pico.preguntas, 'text-anchor="middle" font-weight="bold"', C.principal) : '',
    ...marcas.map((p) => texto(p.x, alto - 6, fechaCorta(p.fecha), 'text-anchor="middle"')),
  ]
  const svg = { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}">${partes.join('')}</svg>`, width: ancho, font: 'Jakarta' }
  return [svg, promedio > 0 ? { text: `Promedio del periodo anterior: ${promedio} preguntas por día.`, style: 'nota', margin: [0, 2, 0, 0] } : null].filter(Boolean)
}

// Cómo se resolvieron: barra 100 % apilada y su leyenda
function barraApilada(datos = []) {
  const total = datos.reduce((s, d) => s + (d.preguntas || 0), 0)
  if (!total) return [{ text: 'Sin preguntas en este periodo.', style: 'nota' }]
  const ancho = Math.floor(ANCHO_UTIL)
  const alto = 24
  let x = 0
  const tramos = datos.filter((d) => d.preguntas).map((d) => {
    const w = (d.pct / 100) * ancho
    const parte = `<rect x="${x.toFixed(1)}" y="0" width="${w.toFixed(1)}" height="${alto}" fill="${d.color}"/>${d.pct >= 8
      ? `<text x="${(x + w / 2).toFixed(1)}" y="${alto / 2 + 3}" font-family="Jakarta" font-size="8" font-weight="bold" fill="#ffffff" text-anchor="middle">${Math.round(d.pct)} %</text>` : ''}`
    x += w
    return parte
  })
  return [
    { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}">${tramos.join('')}</svg>`, width: ancho, font: 'Jakarta' },
    {
      table: {
        widths: [8, '*', 'auto'],
        body: datos.map((d) => [
          { canvas: [{ type: 'rect', x: 0, y: 0, w: 8, h: 8, r: 2, color: d.color }], margin: [0, 2, 0, 0] },
          { text: d.etiqueta },
          { text: `${d.pct} %`, bold: true, alignment: 'right' },
        ]),
      },
      layout: SIN_LINEAS, fontSize: 9, margin: [0, 8, 0, 0],
    },
  ]
}

// Barras horizontales de 0 a 100 %: etiqueta, pista, porcentaje y un dato extra opcional
function barrasH(datos = [], conExtra = false) {
  if (!datos.length) return [{ text: 'Sin datos para este periodo.', style: 'nota' }]
  const pista = 190
  return [{
    table: {
      widths: [120, pista, 36, ...(conExtra ? ['*'] : [])],
      body: datos.map((d) => [
        { text: d.etiqueta },
        barra(d.valor, pista),
        { text: porcentaje(d.valor, 0), bold: true, alignment: 'right' },
        ...(conExtra ? [{ text: d.extra ?? '', color: C.tenue, alignment: 'right' }] : []),
      ]),
      dontBreakRows: true,
    },
    layout: SIN_LINEAS, fontSize: 9,
  }]
}

// Horas pico: 7 días por 16 horas (7:00 a 22:00), una sola escala de color
function mapaCalor(filas = []) {
  const horas = Array.from({ length: 16 }, (_, i) => i + 7)
  const dias = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
  const porCelda = new Map(filas.map((f) => [`${f.dia_semana}-${f.hora}`, f.preguntas]))
  const maximo = Math.max(1, ...filas.map((f) => f.preguntas))
  const celda = (valor) => ({ text: ' ', fontSize: 9, fillColor: valor ? mezclar(C.principalSuave, C.principal, valor / maximo) : C.lineaSuave })
  const escala = [0, 0.25, 0.5, 0.75, 1].map((t) => ({ text: ' ', fontSize: 6, fillColor: mezclar(C.principalSuave, C.principal, t) }))
  return [
    {
      table: {
        widths: [26, ...horas.map(() => '*')],
        body: [
          [{ text: '' }, ...horas.map((h) => ({ text: h % 3 === 1 ? `${h} h` : '', fontSize: 7, color: C.tenue, alignment: 'center' }))],
          ...dias.map((dia, i) => [{ text: dia, fontSize: 8, bold: true }, ...horas.map((h) => celda(porCelda.get(`${i}-${h}`) ?? 0))]),
        ],
      },
      layout: {
        hLineWidth: () => 2, vLineWidth: () => 2, hLineColor: () => '#ffffff', vLineColor: () => '#ffffff',
        paddingLeft: () => 1, paddingRight: () => 1, paddingTop: () => 2, paddingBottom: () => 2,
      },
    },
    {
      columns: [
        { width: '*', text: '' },
        { width: 'auto', text: 'Menos', fontSize: 7.5, color: C.tenue, margin: [0, 1, 4, 0] },
        { width: 80, table: { widths: ['*', '*', '*', '*', '*'], body: [escala] },
          layout: { hLineWidth: () => 0, vLineWidth: (i) => (i === 0 || i === 5 ? 0 : 2), vLineColor: () => '#ffffff', paddingTop: () => 0, paddingBottom: () => 0 } },
        { width: 'auto', text: 'Más', fontSize: 7.5, color: C.tenue, margin: [4, 1, 0, 0] },
      ],
      margin: [0, 6, 0, 0],
    },
  ]
}

// Matriz de confusión: aciertos en azul, errores en rojo
function matriz(m) {
  const valor = (n, acierto) => ({ text: numero(n), bold: true, fontSize: 13, alignment: 'center', margin: [0, 8, 0, 8],
    color: acierto ? C.principal : C.bad, fillColor: acierto ? C.principalSuave : C.badSuave })
  const cab = (t) => ({ text: t, fontSize: 8.5, color: C.tenue, bold: true, alignment: 'center', margin: [0, 4, 0, 4] })
  return {
    table: {
      widths: [120, '*', '*'],
      body: [
        [cab(''), cab('Predijo: Automatizada'), cab('Predijo: Fue a la IA')],
        [{ ...cab('Real: Automatizada'), alignment: 'left', margin: [0, 10, 0, 0] }, valor(m.verdaderos_negativos, true), valor(m.falsos_positivos, false)],
        [{ ...cab('Real: Fue a la IA'), alignment: 'left', margin: [0, 10, 0, 0] }, valor(m.falsos_negativos, false), valor(m.verdaderos_positivos, true)],
      ],
    },
    layout: { hLineWidth: () => 3, vLineWidth: () => 3, hLineColor: () => '#ffffff', vLineColor: () => '#ffffff' },
    margin: [0, 4, 0, 6],
  }
}

// Silueta de cada número de temas probado, con el elegido señalado
function lineaSilueta(valores = [], elegido = null) {
  if (!valores.length) return []
  const ancho = Math.floor(ANCHO_UTIL)
  const alto = 180
  const m = { izq: 48, der: 20, arr: 24, aba: 38 }
  const xs = valores.map((v) => v.k)
  const tope = Math.ceil(Math.max(0.05, ...valores.map((v) => v.silueta)) * 20) / 20
  const minimo = Math.min(0, ...valores.map((v) => v.silueta))
  const x = (k) => m.izq + ((k - xs[0]) / Math.max(1, xs.at(-1) - xs[0])) * (ancho - m.izq - m.der)
  const y = (v) => m.arr + (1 - (v - minimo) / (tope - minimo)) * (alto - m.arr - m.aba)
  const decimal = (n) => n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const linea = valores.map((v, i) => `${i ? 'L' : 'M'}${x(v.k).toFixed(1)},${y(v.silueta).toFixed(1)}`).join('')
  const punto = valores.find((v) => v.k === elegido)
  const medio = (m.arr + alto - m.aba) / 2
  const partes = [
    ...[minimo, (minimo + tope) / 2, tope].map((v) => `<line x1="${m.izq}" x2="${ancho - m.der}" y1="${y(v)}" y2="${y(v)}" stroke="${C.linea}" stroke-width="0.8"/>${texto(m.izq - 6, y(v) + 3, decimal(v), 'text-anchor="end"')}`),
    texto(12, medio, 'Separación', `text-anchor="middle" transform="rotate(-90 12 ${medio})"`),
    `<path d="${linea}" fill="none" stroke="${C.principal}" stroke-width="2" stroke-linejoin="round"/>`,
    ...valores.map((v) => `<circle cx="${x(v.k).toFixed(1)}" cy="${y(v.silueta).toFixed(1)}" r="${v.k === elegido ? 5 : 3}" fill="${C.principal}"/>${texto(x(v.k), alto - 22, v.k, 'text-anchor="middle"')}`),
    punto ? texto(x(punto.k), y(punto.silueta) - 10, `Elegido: ${punto.k} temas (${decimal(punto.silueta)})`,
      `font-weight="bold" text-anchor="${x(punto.k) > ancho - 120 ? 'end' : 'middle'}"`, C.principal) : '',
    texto((m.izq + ancho - m.der) / 2, alto - 4, 'Número de temas probados', 'text-anchor="middle"'),
  ]
  return [
    { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}">${partes.join('')}</svg>`, width: ancho, font: 'Jakarta' },
    { text: 'Se probó agrupar las preguntas en distintos números de temas. La separación va de -1 a 1: entre más alta, más distintos quedan los temas entre sí. Se eligió el número con la separación más alta.', style: 'nota', margin: [0, 2, 0, 0] },
  ]
}

// Un tema con su barra; nunca se parte entre hojas
const tema = (nombre, detalle, fraccion, ejemplo) => junto(
  { columns: [{ text: nombre, bold: true, color: C.texto, width: '*' }, { text: detalle, color: C.tenue, width: 'auto', fontSize: 9 }] },
  barra(fraccion, ANCHO_UTIL, C.principal, 6),
  ejemplo ? { text: ejemplo, style: 'nota', margin: [0, 3, 0, 0] } : null,
  { text: '', margin: [0, 0, 0, 7] },
)

// Contenido completo del reporte
export function contenidoConocimiento(resumen, extraccion) {
  const reporte = resumen?.reporte
  if (!reporte) return [{ text: 'Sin reporte para este análisis.', style: 'nota' }]
  const supervisado = resumen?.supervisado
  const noSupervisado = resumen?.no_supervisado
  const cifras = reporte.cifras ?? {}
  const estructura = extraccion?.estructura ?? {}
  const temas = reporte.temas ?? []
  const sinRespuesta = reporte.sin_respuesta ?? []

  const bloques = [
    { text: `Reporte de conocimiento · Últimos ${reporte.dias} días`, style: 'titulo' },
    { text: `${periodoDe(extraccion)} · generado el ${fechaDe(reporte.generado)}`, style: 'subtitulo' },
    junto(indicadores(cifras, cifras.anteriores ?? {}, reporte.dias)),

    seccion('Conclusiones'),
    (reporte.conclusiones ?? []).length
      ? { ul: reporte.conclusiones.map((frase) => ({ text: automatizado(frase), margin: [0, 0, 0, 4] })), markerColor: C.principal }
      : { text: 'Sin conclusiones para este periodo.', style: 'nota' },

    junto(seccion('Preguntas por día'), lineaDias(reporte.por_dia, reporte.promedio_anterior)),

    junto(seccion('Cómo se resolvieron'), barraApilada((reporte.resolucion ?? []).map((item) => ({
      ...item, etiqueta: automatizado(item.etiqueta), color: COLORES_RESOLUCION[item.grupo] ?? C.principal,
    })))),

    junto(seccion('Canales'), barrasH([...(reporte.canales ?? [])].sort((a, b) => b.preguntas - a.preguntas)
      .map((canal) => ({ etiqueta: canal.etiqueta, valor: canal.pct / 100, extra: `${numero(canal.preguntas)} preguntas` })), true)),

    junto(seccion('Horas pico'), mapaCalor(reporte.horas)),

    seccion('Temas más preguntados'),
    ...(temas.length
      ? temas.map((t) => tema(t.nombre, `${numero(t.preguntas)} preguntas`, t.preguntas / Math.max(1, temas[0].preguntas), t.ejemplo))
      : [{ text: 'Sin temas para este periodo.', style: 'nota' }]),

    seccion('Preguntas sin respuesta'),
    sinRespuesta.length
      ? tabla(['Pregunta', { titulo: 'Veces', ancho: 40, alinear: 'right' }, { titulo: 'Última vez', ancho: 72 }],
        sinRespuesta.map((fila) => [fila.mensaje, fila.veces, fechaDe(fila.ultima)]))
      : { text: 'No hubo preguntas sin respuesta en este periodo.', style: 'nota' },

    seccion('Anexo técnico: modelos usados'),
  ]

  if (!supervisado && !noSupervisado) {
    bloques.push({ text: estructura.motivo ?? 'No se entrenaron modelos para este reporte.', style: 'nota' })
  } else {
    bloques.push(seccion('Árbol de decisión · ¿qué preguntas terminan en la IA?', 'subseccion'))
    if (supervisado) {
      const met = supervisado.metricas ?? {}
      const importancia = (met.importancia ?? []).filter((v) => v.peso > 0).slice(0, 5)
      bloques.push(
        { text: `Parámetros: profundidad máxima ${supervisado.parametros?.max_depth ?? '—'}, elegida por validación cruzada; prueba del ${estructura.porcentaje_prueba ?? 30} %.`, style: 'nota' },
        { text: `Exactitud ${porcentaje(met.exactitud)} · precisión ${porcentaje(met.precision)} · sensibilidad ${porcentaje(met.recall)} · F1 ${porcentaje(met.f1)}.`, style: 'nota', margin: [0, 2, 0, 4] },
        met.matriz_confusion ? junto(matriz(met.matriz_confusion)) : null,
        junto(seccion('Variables que más influyen', 'subseccion'), barrasH(importancia.map((v) => ({ etiqueta: v.etiqueta, valor: v.peso })))),
      )
    } else bloques.push({ text: 'No se entrenó el modelo supervisado.', style: 'nota' })

    bloques.push(seccion('K-means · temas', 'subseccion'))
    if (noSupervisado) {
      const met = noSupervisado.metricas ?? {}
      const grupos = [...(met.grupos ?? [])].sort((a, b) => b.tamano - a.tamano)
      const total = grupos.reduce((s, g) => s + g.tamano, 0) || 1
      bloques.push(
        { text: `Agrupa las preguntas parecidas en temas, sin que nadie las etiquete. Se eligieron ${noSupervisado.parametros?.n_clusters ?? '—'} temas (separación ${met.silueta != null ? Number(met.silueta).toFixed(2) : '—'}).`, style: 'nota', margin: [0, 0, 0, 4] },
        met.siluetas ? junto(lineaSilueta(met.siluetas, noSupervisado.parametros?.n_clusters)) : null,
        seccion('Temas encontrados', 'subseccion'),
        ...grupos.map((g) => tema((g.palabras_clave ?? []).slice(0, 3).join(', ') || `Tema ${g.grupo + 1}`,
          `${numero(g.tamano)} preguntas · ${Math.round((g.tamano / total) * 100)} %`, g.tamano / Math.max(1, grupos[0].tamano))),
      )
    } else bloques.push({ text: 'No se entrenó el modelo de temas.', style: 'nota' })

    bloques.push(
      seccion('Datos', 'subseccion'),
      { text: `${numero(estructura.registros_utiles)} preguntas útiles; ${numero(estructura.descartados)} descartadas.`, style: 'nota', margin: [0, 0, 0, 4] },
      // Copia: pdfmake muta el arreglo y React Query lo reutiliza para renderizar la lista en pantalla
      (estructura.preparacion ?? []).length ? { ol: [...(estructura.preparacion ?? [])], fontSize: 9.5 } : null,
    )
  }
  bloques.push({ text: 'Los detalles técnicos completos están en el anexo para quien necesite revisar el modelo; el resto del reporte se lee sin conocimientos técnicos.', style: 'nota', margin: [0, 14, 0, 0] })
  return bloques.filter(Boolean)
}

// Descarga el reporte como PDF
export function descargarConocimiento(resumen, extraccion) {
  const reporte = resumen?.reporte
  const nombre = `Analisis-conocimiento-${String(extraccion?.fecha_extraccion ?? '').slice(0, 10)}`
  return descargarPdf(nombre, contenidoConocimiento(resumen, extraccion), {
    tipo: 'Reporte de conocimiento',
    titulo: reporte?.dias ? `Últimos ${reporte.dias} días · ${periodoDe(extraccion)}` : periodoDe(extraccion),
  })
}
