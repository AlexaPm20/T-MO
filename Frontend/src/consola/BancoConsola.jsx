// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BookOpen, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'

// Conexión con el backend (API)
import { api } from '../conexion/cliente'

// Variables de la API (rutas del backend)
import { CONSOLA_BANCO, CONSOLA_INCLUIDAS, CONSOLA_RESPUESTA } from '../modulos/api'

// Componentes
import { aviso } from '../componentes/aviso'
import { confirmar } from '../componentes/confirmar'
import Encabezado from '../componentes/Encabezado'
import FormRespuesta from './FormRespuesta'
import TabsRegistro from './TabsRegistro'

// Utilidades
import { fechaCorta } from '../utilidades/formato'
import Esqueleto from '../componentes/Esqueleto'
import BarraFiltros, { Busqueda, Interruptor } from '../componentes/BarraFiltros'
import EstadoContenido from '../componentes/EstadoContenido'
import { clasePresencia, useListaPresente } from '../modulos/presenciaLista'

// Banco de respuestas: las personalizadas (se editan) y las incluidas en el agente (solo lectura)
export default function BancoConsola() {
  const cliente = useQueryClient()
  const [parametros] = useSearchParams()
  const [pestana, setPestana] = useState('personalizadas')
  const [busqueda, setBusqueda] = useState('')
  // Desde «Enseñar» del reporte de conocimiento llega ?pregunta=: abre la respuesta nueva con el texto puesto.
  const [editando, setEditando] = useState(() => {
    const pregunta = parametros.get('pregunta')
    return pregunta ? { inicial: { pregunta } } : null
  })
  const { data: banco = [], isLoading, error } = useQuery({ queryKey: ['consola', 'banco'], queryFn: () => api(CONSOLA_BANCO) })
  const { data: incluidas = [], isLoading: cargandoIncluidas } = useQuery({ queryKey: ['consola', 'incluidas'], queryFn: () => api(CONSOLA_INCLUIDAS), staleTime: Infinity })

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
  const filas = useListaPresente(personalizadas) // la respuesta nueva entra; la eliminada o la que deja de coincidir sale
  const delCodigo = incluidas.filter(coincide)

  return (
    <>
      <Encabezado titulo="Banco de respuestas" sub="Respuestas fijas que Tmo-T AI devuelve tal cual, al instante y de forma automatizada">
        <button className="btn" onClick={() => setEditando({})}><Plus size={16} /> Nueva respuesta</button>
      </Encabezado>
      <TabsRegistro />

      <BarraFiltros etiqueta="Filtros del banco" derecha={
        <Busqueda valor={busqueda} onCambio={setBusqueda} placeholder="Buscar en preguntas y respuestas…" />
      }>
        <Interruptor pestanas etiqueta="Respuestas del banco" valor={pestana} onCambio={setPestana} opciones={[
          { valor: 'personalizadas', etiqueta: 'Personalizadas', cuenta: isLoading ? null : banco.length },
          { valor: 'incluidas', etiqueta: 'Incluidas en Tmo-T AI', cuenta: cargandoIncluidas ? null : incluidas.length }]} />
      </BarraFiltros>

      <section className="card columna llena sis-tabla-mosaico">
        <p className="sub consola-cuenta">
          {isLoading || cargandoIncluidas ? 'Cargando respuestas…' : pestana === 'personalizadas'
            ? `${personalizadas.length} ${personalizadas.length === 1 ? 'respuesta' : 'respuestas'}`
            : `${delCodigo.length} ${delCodigo.length === 1 ? 'respuesta incluida' : 'respuestas incluidas'}`}
        </p>

        {pestana === 'personalizadas' ? (
          error ? <EstadoContenido error compacto titulo="No se pudo cargar el banco de respuestas"
            descripcion="Revisa tu conexión y vuelve a intentarlo." /> : isLoading ? <Esqueleto forma="lista" etiqueta="Cargando respuestas" /> : filas.length ? (
            <ul className="consola-lista desplaza escalonada">
              {filas.map(({ item: r, clave, ...p }) => (
                <li key={clave} className={`${r.activa ? '' : 'apagada'}${clasePresencia(p)}`.trim() || undefined}>
                  <div className="flex1">
                    <b>{r.pregunta}</b>
                    <p>{r.respuesta}</p>
                    {r.advertencia && <small className="banco-advertencia">{r.advertencia}</small>}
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
                    <button className="btn ghost chico" aria-label={`Editar ${r.pregunta}`} onClick={() => setEditando(r)}><Pencil size={16} /></button>
                    <button className="btn ghost chico" aria-label={`Eliminar ${r.pregunta}`} disabled={borrar.isPending} aria-busy={borrar.isPending} onClick={() => pedirBorrar(r)}><Trash2 size={16} /></button>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EstadoContenido compacto icono={BookOpen} className="aparece"
              titulo={q ? 'Ninguna respuesta coincide con la búsqueda.' : 'Aún no hay respuestas personalizadas.'}
              descripcion={q ? 'Prueba con otras palabras.' : 'Agrega una o enséñala desde el registro de preguntas.'} />
          )
        ) : cargandoIncluidas ? <Esqueleto forma="lista" etiqueta="Cargando respuestas incluidas" /> : (
          <ul className="consola-lista desplaza escalonada">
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
