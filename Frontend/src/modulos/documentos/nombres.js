// Nombre visible de una plantilla: los registros viejos pueden traer prefijos largos
// («Plantilla de minuta - App de inventario», «Plantilla de reporte · T'MO»).
// El nombre guardado no se modifica; solo se acorta lo que se muestra en listas y campos.
export function nombreCortoPlantilla(nombre = '') {
  const texto = String(nombre).trim()
  if (!texto) return 'Plantilla'

  const conTipo = texto.match(/^Plantilla de (minuta|reporte)\s*[·:]\s*(.+)$/i)
  if (conTipo) return `${conTipo[1][0].toUpperCase()}${conTipo[1].slice(1).toLowerCase()} ${conTipo[2].trim()}`

  const conDe = texto.match(/^Plantilla de (minuta|reporte)\s+de\s+(.+)$/i)
  if (conDe) return `${conDe[1][0].toUpperCase()}${conDe[1].slice(1).toLowerCase()} de ${conDe[2].trim()}`

  const conSeparador = texto.replace(/^Plantilla de (?:minuta|reporte)\s*[-–]\s*/i, '').trim()
  if (conSeparador !== texto && conSeparador) return conSeparador

  const generico = texto.match(/^Plantilla de (minuta|reporte)$/i)
  if (generico) return generico[1][0].toUpperCase() + generico[1].slice(1).toLowerCase()

  return texto
}
