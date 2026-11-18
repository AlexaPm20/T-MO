// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BookOpenText, CircleCheck, Library, Pencil, Plus, Repeat, Trash2 } from 'lucide-react'
import { useState } from 'react'

// Conexión con el backend (API)
import { api } from '../conexion/cliente'

// Variables de la API (rutas del backend)
import { CONSOLA_BANCO, CONSOLA_INCLUIDAS, CONSOLA_RESPUESTA } from '../modulos/api'

// Componentes
import { aviso } from '../componentes/aviso'
import { confirmar } from '../componentes/confirmar'
import Encabezado from '../componentes/Encabezado'
import Indicador from '../layout/Indicador'
import FormRespuesta from './FormRespuesta'

// Utilidades
import { fechaCorta } from '../utilidades/formato'

// Banco de respuestas: las personalizadas (se editan) y las incluidas en el agente (solo lectura)
export default function BancoConsola() {
  const cliente = useQueryClient()
  const [pestana, setPestana] = useState('personalizadas')
  const [busqueda, setBusqueda] = useState('')
  const [editando, setEditando] = useState(null) // {} nueva o la respuesta
  const { data: banco = [], isLoading, error } = useQuery({ queryKey: ['consola', 'banco'], queryFn: () => api(CONSOLA_BANCO) })
  const { data: incluidas = [] } = useQuery({ queryKey: ['consola', 'incluidas'], queryFn: () => api(CONSOLA_INCLUIDAS), staleTime: Infinity })

  const cambiar = useMutation({
    mutationFn: ({ id, ...datos }) => api(CONSOLA_RESPUESTA(id), { metodo: 'PATCH', datos }),
    onSuccess: () => cliente.invalidateQueries({ queryKey: ['consola'] }),
    onError: (e) => aviso(e.message),
  })
  const borrar = useMutation({
    mutationFn: (r) => api(CONSOLA_RESPUESTA(r.id), { metodo: 'DELETE' }),
    onSuccess: () => { cliente.invalidateQueries({ queryKey: ['consola'] }); aviso('Respuesta eliminada') },
    onError: (e) => aviso(e.message),
  })
  const pedirBorrar = async (r) => {
    if (await confirmar({ titulo: 'Eliminar respuesta', mensaje: `¿Eliminar la respuesta a «${r.pregunta}»? Tmo-T AI dejará de usarla.`,
      aceptar: 'Eliminar', peligro: true })) borrar.mutate(r)
  }

  const q = busqueda.trim().toLowerCase()
  const coincide = (r) => !q || `${r.pregunta} ${r.respuesta}`.toLowerCase().includes(q)
  const personalizadas = banco.filter(coincide)
  const delCodigo = incluidas.filter(coincide)

  return (
    <>
      <Encabezado titulo="Banco de respuestas" sub="Respuestas fijas que Tmo-T AI devuelve tal cual, al instante y sin IA">
        <button className="btn" onClick={() => setEditando({})}><Plus size={16} /> Nueva respuesta</button>
      </Encabezado>

      <div className="sis-bento kpis-compactas">
        <Indicador className="s-3" acento icono={BookOpenText} titulo="Personalizadas" valor={banco.length} />
        <Indicador className="s-3" icono={CircleCheck} titulo="Activas" valor={banco.filter((r) => r.activa).length} />
        <Indicador className="s-3" icono={Library} titulo="Incluidas" valor={incluidas.length} />
        <Indicador className="s-3" icono={Repeat} titulo="Usos" valor={banco.reduce((s, r) => s + r.usos, 0)} />
      </div>

      <section className="card columna llena sis-tabla-mosaico">
        <div className="row entre envuelve" style={{ gap: 10 }}>
          <div className="chips" role="tablist">
            <button className="chip" role="tab" aria-selected={pestana === 'personalizadas'} aria-pressed={pestana === 'personalizadas'}
              onClick={() => setPestana('personalizadas')}>Personalizadas · {banco.length}</button>
            <button className="chip" role="tab" aria-selected={pestana === 'incluidas'} aria-pressed={pestana === 'incluidas'}
              onClick={() => setPestana('incluidas')}>Incluidas en Tmo-T AI · {incluidas.length}</button>
          </div>
          <input className="campo consola-buscar" type="search" value={busqueda} placeholder="Buscar en preguntas y respuestas…"
            aria-label="Buscar" onChange={(e) => setBusqueda(e.target.value)} />
        </div>

        {pestana === 'personalizadas' ? (
          error ? <p className="error">{error.message}</p> : isLoading ? <p className="sub">Cargando…</p> : personalizadas.length ? (
            <ul className="consola-lista desplaza">
              {personalizadas.map((r) => (
                <li key={r.id} className={r.activa ? '' : 'apagada'}>
                  <div className="flex1">
                    <b>{r.pregunta}</b>
                    <p>{r.respuesta}</p>
                    <small className="sub">
                      {r.usos} {r.usos === 1 ? 'uso' : 'usos'} · {r.creada_por_nombre ?? 'Sin autor'} · {fechaCorta(r.fecha_registro)}
                      {r.reemplaza && <span className="tag warn" style={{ marginLeft: 8 }}>Reemplaza una incluida</span>}
                    </small>
                  </div>
                  <label className="interruptor" title={r.activa ? 'Activa' : 'Apagada'}>
                    <input type="checkbox" checked={r.activa} disabled={cambiar.isPending}
                      onChange={(e) => cambiar.mutate({ id: r.id, activa: e.target.checked })} />
                    <span>{r.activa ? 'Activa' : 'Apagada'}</span>
                  </label>
                  <span className="acciones-fila">
                    <button className="btn ghost chico" aria-label={`Editar ${r.pregunta}`} onClick={() => setEditando(r)}><Pencil size={15} /></button>
                    <button className="btn ghost chico" aria-label={`Eliminar ${r.pregunta}`} disabled={borrar.isPending} onClick={() => pedirBorrar(r)}><Trash2 size={15} /></button>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="vacio sub" style={{ padding: '40px 0' }}>
              {q ? 'Ninguna respuesta coincide con la búsqueda.' : 'Aún no hay respuestas personalizadas. Agrega una o enséñala desde el registro de preguntas.'}
            </p>
          )
        ) : (
          <ul className="consola-lista desplaza">
            {delCodigo.map((r) => (
              <li key={r.pregunta}>
                <div className="flex1">
                  <b>{r.pregunta}</b>
                  <p>{typeof r.respuesta === 'string' ? r.respuesta : Object.entries(r.respuesta ?? {}).map(([rol, t]) => `${rol}: ${t}`).join(' · ')}</p>
                  <small className="sub">{r.fija ? 'Respuesta fija' : 'Lo resuelve con datos del proyecto'} · intención {r.intencion}</small>
                </div>
                {r.fija && (
                  <button className="btn ghost chico" onClick={() => setEditando({ inicial: { pregunta: r.pregunta,
                    respuesta: typeof r.respuesta === 'string' ? r.respuesta : r.respuesta?.lider ?? '' } })}>Personalizar</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {editando && <FormRespuesta respuesta={editando.id ? editando : undefined} inicial={editando.inicial} onCerrar={() => setEditando(null)} />}
    </>
  )
}
