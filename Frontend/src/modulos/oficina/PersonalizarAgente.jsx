import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { RotateCcw, Save } from 'lucide-react'

import { useSesion } from '../../auth/contexto'
import { api } from '../../conexion/cliente'
import { AUTH_APARIENCIA } from '../api'
import { aviso } from '../../componentes/aviso'
import Modal from '../../componentes/Modal'
import Retrato3D from './Retrato3D'
import {
  ACCESORIOS_CABEZA, ACCESORIOS_EXTRA, aparienciaDe, CABELLOS, COLORES, ESTILOS_LENTES, normalizarApariencia, PANTALONES, PEINADOS, PIELES, PRENDAS,
  TIPOS_PANTALON,
} from './datos'

const NOMBRES_PEINADO = { corto: 'Corto', largo: 'Largo', chongo: 'Chongo', rapado: 'Rapado', cola: 'Cola',
  pelon: 'Pelón', flequillo: 'Flequillo', afro: 'Afro', trenzas: 'Trenzas' }
const NOMBRES_PRENDA = { camisa: 'Camisa', playera: 'Playera', sudadera: 'Sudadera', polo: 'Polo' }
const NOMBRES_PANTALON = { largo: 'Largo', short: 'Short' }
const NOMBRES_LENTES = { ninguno: 'Sin lentes', redondos: 'Redondos', cuadrados: 'Cuadrados', armazon: 'Solo armazón',
  sol: 'De sol', deportivos: 'Deportivos' }
const NOMBRES_ACCESORIO = { audifonos: 'Audífonos', bufanda: 'Bufanda', gorra: 'Gorra', navidad: 'Navideño',
  cumpleanos: 'Cumpleaños', chistoso: 'Chistoso', mochila: 'Mochila' }
const CABEZAS = new Set(ACCESORIOS_CABEZA)

// Modal para elegir la apariencia del monito propio; se ve en todos los proyectos donde aparece la persona.
export default function PersonalizarAgente({ onCerrar }) {
  const { usuario } = useSesion()
  const cliente = useQueryClient()
  const [borrador, setBorrador] = useState(() => normalizarApariencia(
    usuario.apariencia ?? aparienciaDe(usuario.id, COLORES[usuario.id % COLORES.length])))
  const [guardando, setGuardando] = useState(false)

  const cambiar = (campo, valor) => setBorrador((previo) => ({ ...previo, [campo]: valor }))
  const elegirCabeza = (valor) => setBorrador((previo) => ({
    ...previo,
    accesorios: [
      ...(previo.accesorios ?? []).filter((a) => !CABEZAS.has(a)),
      ...(valor === 'ninguno' ? [] : [valor]),
    ],
  }))
  const alternarExtra = (accesorio) => setBorrador((previo) => {
    const actuales = previo.accesorios ?? []
    return { ...previo, accesorios: actuales.includes(accesorio)
      ? actuales.filter((a) => a !== accesorio)
      : [...actuales, accesorio] }
  })
  const cabeza = (borrador.accesorios ?? []).find((a) => CABEZAS.has(a)) ?? 'ninguno'

  const guardar = async (datos) => {
    if (guardando) return
    setGuardando(true)
    try {
      await api(AUTH_APARIENCIA, { metodo: 'PATCH', datos })
      aviso('Tu agente se actualizó')
      cliente.invalidateQueries({ queryKey: ['agente', 'oficina'] })
      cliente.invalidateQueries({ queryKey: ['yo'] })
      onCerrar()
    } catch (e) {
      aviso(e.message)
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Modal titulo="Personaliza tu agente" ancho={1040} className="dlg-personalizar" onCerrar={onCerrar}>
      <div className="personalizar">
        <div className="personalizar-preview">
          <div className="personalizar-monito">
            <Retrato3D actor={{ tipo: 'persona', apariencia: borrador }} estado="" grande />
          </div>
          <p className="sub">Así te verán en la oficina. Arrastra el monito para girarlo y ver la espalda.</p>
        </div>

        <div className="personalizar-panel">
          <div className="personalizar-opciones-panel">
            <div className="personalizar-columna">
              <div className="personalizar-grupo">
                <span className="personalizar-etiqueta">Peinado</span>
                <OpcionesBoton etiqueta="Peinado" valor={borrador.peinado}
                  onCambio={(peinado) => cambiar('peinado', peinado)}
                  opciones={PEINADOS.map((valor) => ({ valor, etiqueta: NOMBRES_PEINADO[valor] ?? valor }))} />
              </div>

              <Muestras etiqueta="Color de pelo" colores={CABELLOS} valor={borrador.cabello}
                onElegir={(cabello) => cambiar('cabello', cabello)} />
              <Muestras etiqueta="Piel" colores={PIELES} valor={borrador.piel}
                onElegir={(piel) => cambiar('piel', piel)} />
              <div className="personalizar-grupo">
                <span className="personalizar-etiqueta">Prenda</span>
                <OpcionesBoton etiqueta="Prenda" valor={borrador.prenda}
                  onCambio={(prenda) => cambiar('prenda', prenda)}
                  opciones={PRENDAS.map((valor) => ({ valor, etiqueta: NOMBRES_PRENDA[valor] ?? valor }))} />
              </div>
              <Muestras etiqueta="Color de prenda" colores={COLORES} valor={borrador.camisa}
                onElegir={(camisa) => cambiar('camisa', camisa)} />
            </div>

            <div className="personalizar-columna">
              <div className="personalizar-grupo">
                <span className="personalizar-etiqueta">Parte inferior</span>
                <OpcionesBoton etiqueta="Parte inferior" valor={borrador.tipo_pantalon}
                  onCambio={(tipo_pantalon) => cambiar('tipo_pantalon', tipo_pantalon)}
                  opciones={TIPOS_PANTALON.map((valor) => ({ valor, etiqueta: NOMBRES_PANTALON[valor] ?? valor }))} />
              </div>
              <Muestras etiqueta="Color de pantalón" colores={PANTALONES} valor={borrador.pantalon}
                onElegir={(pantalon) => cambiar('pantalon', pantalon)} />

              <div className="personalizar-grupo">
                <span className="personalizar-etiqueta">Lentes</span>
                <OpcionesBoton etiqueta="Lentes"
                  valor={borrador.estilo_lentes ?? (borrador.lentes ? 'cuadrados' : 'ninguno')}
                  onCambio={(estilo_lentes) => setBorrador((previo) => ({ ...previo, estilo_lentes, lentes: estilo_lentes !== 'ninguno' }))}
                  opciones={ESTILOS_LENTES.map((valor) => ({ valor, etiqueta: NOMBRES_LENTES[valor] ?? valor }))} />
              </div>

              <div className="personalizar-grupo">
                <span className="personalizar-etiqueta">Cabeza</span>
                <OpcionesBoton etiqueta="Accesorio de cabeza" valor={cabeza} onCambio={elegirCabeza}
                  opciones={[{ valor: 'ninguno', etiqueta: 'Ninguno' }, ...ACCESORIOS_CABEZA.map((valor) => ({ valor, etiqueta: NOMBRES_ACCESORIO[valor] ?? valor }))]} />
              </div>
              <div className="personalizar-grupo">
                <span className="personalizar-etiqueta">Extras</span>
                <div className="personalizar-accesorios" role="group" aria-label="Accesorios extra">
                  {ACCESORIOS_EXTRA.map((accesorio) => (
                    <button key={accesorio} type="button" className="personalizar-accesorio"
                      aria-pressed={(borrador.accesorios ?? []).includes(accesorio)}
                      onClick={() => alternarExtra(accesorio)}>
                      {NOMBRES_ACCESORIO[accesorio] ?? accesorio}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="personalizar-pie">
            <button type="button" className="btn ghost" disabled={guardando} onClick={() => guardar({ apariencia: null })}>
              <RotateCcw size={16} aria-hidden="true" /> Restablecer
            </button>
            <button type="button" className="btn" disabled={guardando} onClick={() => guardar(borrador)}>
              <Save size={16} aria-hidden="true" /> {guardando ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  )
}

function OpcionesBoton({ etiqueta, valor, opciones, onCambio }) {
  return (
    <div className="personalizar-botones" role="group" aria-label={etiqueta}>
      {opciones.map((opcion) => (
        <button key={opcion.valor} type="button" className="personalizar-boton"
          aria-pressed={valor === opcion.valor} onClick={() => onCambio(opcion.valor)}>
          {opcion.etiqueta}
        </button>
      ))}
    </div>
  )
}

function Muestras({ etiqueta, colores, valor, onElegir }) {
  return (
    <div className="personalizar-grupo">
      <span className="personalizar-etiqueta">{etiqueta}</span>
      <div className="personalizar-colores" role="group" aria-label={etiqueta}>
        {colores.map((color, i) => (
          <button key={color} type="button" className="personalizar-color" style={{ background: color }}
            aria-label={`${etiqueta} ${i + 1}`} aria-pressed={valor === color} title={color}
            onClick={() => onElegir(color)} />
        ))}
      </div>
    </div>
  )
}
