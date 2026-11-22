import { useState } from 'react'
import Encabezado from '../../componentes/Encabezado'
import DatosOrigen from './DatosOrigen'
import Extracciones from './Extracciones'
import Modelos from './Modelos'
import ResumenAnalitico from './ResumenAnalitico'
import { Interruptor } from '../../componentes/BarraFiltros'

const PESTANAS = [
  ['resumen', 'Dashboard analítico'],
  ['extracciones', 'Extracciones y conjuntos'],
  ['modelos', 'Modelos'],
  ['datos', 'Datos de origen'],
]

// Módulo analítico del líder
export default function AnaliticaPage() {
  const [pestana, setPestana] = useState('resumen')
  const [entrenar, setEntrenar] = useState(null) // valores iniciales del formulario de entrenamiento

  const irAEntrenar = (valores) => {
    setEntrenar({ ...valores, clave: Date.now() })
    setPestana('modelos')
  }

  return (
    <>
      <Encabezado titulo="Extracción de conocimientos"
        sub="Riesgo de vencimiento de actividades y grupos de actividades parecidas · datos de todos los proyectos" />
      <Interruptor pestanas className="analitica-pestanas" etiqueta="Secciones del módulo analítico" valor={pestana} onCambio={setPestana}
        opciones={PESTANAS.map(([clave, etiqueta]) => ({ valor: clave, etiqueta }))} />
      {pestana === 'resumen' && <ResumenAnalitico onIr={setPestana} />}
      {pestana === 'extracciones' && <Extracciones onEntrenar={(extraccion) => irAEntrenar({ extraccion })} />}
      {pestana === 'modelos' && <Modelos key={entrenar?.clave} inicial={entrenar} onReentrenar={irAEntrenar} />}
      {pestana === 'datos' && <DatosOrigen />}
    </>
  )
}
