// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BookOpen, LockKeyhole, Pencil, Plus, Trash2 } from 'lucide-react'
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

// Utilidades
import { fechaCorta } from '../utilidades/formato'
import Esqueleto from '../componentes/Esqueleto'
import BarraFiltros, { Busqueda, Interruptor } from '../componentes/BarraFiltros'
import EstadoContenido from '../componentes/EstadoContenido'
import { clasePresencia, useListaPresente } from '../modulos/presenciaLista'

const respuestaTexto = (r) => (typeof r.respuesta === 'string' ? r.respuesta
  : Object.entries(r.respuesta ?? {}).map(([rol, texto]) => `${rol}: ${texto}`).join(' · '))

// Banco de respuestas: las personalizadas y las incluidas en el agente aparecen juntas, sin separar por origen.
export default function BancoConsola() {
  const cliente = useQueryClient()
  const [parametros] = useSearchParams()
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState('todas')
  // Desde «Enseñar» del reporte de conocimiento llega ?pregunta=: abre la respuesta nueva con el texto puesto.
  const [editando, setEditando] = useState(() => {
    const pregunta = parametros.get('pregunta')
    return pregunta ? { inicial: { pregunta } } : null
  })
  const { data: banco = [], isLoading, error } = useQuery({ queryKey: ['consola', 'banco'], queryFn: () => api(CONSOLA_BANCO) })
  const { data: incluidas = [], isLoading: cargandoIncluidas } = useQuery({
    queryKey: ['consola', 'incluidas'], queryFn: () => api(CONSOLA_INCLUIDAS), staleTime: Infinity,
  })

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
  const coincide = (r) => !q || `${r.pregunta} ${respuestaTexto(r)}`.toLowerCase().includes(q)
  // Una respuesta personalizada tapa la incluida con la misma pregunta: no se muestran dos veces.
  const reemplazadas = new Set(banco.map((r) => r.reemplaza).filter(Boolean))
  const personalizadas = banco.filter(coincide).map((r) => ({ ...r, tipo: 'personalizada', clave: `b-${r.id}` }))
  const incluidasVisibles = incluidas
    .filter((r) => !reemplazadas.has(r.pregunta) && coincide(r))
    .map((r) => ({ ...r, tipo: 'incluida', clave: `i-${r.pregunta}` }))
  const totalPersonalizadas = banco.length
  const totalPorDefecto = incluidas.filter((r) => !reemplazadas.has(r.pregunta)).length
  const seleccionadas = filtro === 'personalizadas' ? personalizadas
    : filtro === 'por_defecto' ? incluidasVisibles : [...personalizadas, ...incluidasVisibles]
  const todas = seleccionadas.sort((a, b) => a.pregunta.localeCompare(b.pregunta, 'es'))
  const filas = useListaPresente(todas, (r) => r.clave)
  const cargando = isLoading || cargandoIncluidas

  return (
    <>
      <Encabezado titulo="Banco de respuestas" sub="Respuestas fijas que Tmo-T AI devuelve tal cual, al instante y de forma automatizada">
        <button className="btn" onClick={() => setEditando({})}><Plus size={16} /> Nueva respuesta</button>
      </Encabezado>

      <BarraFiltros etiqueta="Filtros del banco" derecha={
        <Busqueda valor={busqueda} onCambio={setBusqueda} placeholder="Buscar en preguntas y respuestas…" />
      }>
        <Interruptor etiqueta="Origen de las respuestas" valor={filtro} onCambio={setFiltro} opciones={[
          { valor: 'todas', etiqueta: 'Todas', cuenta: cargando ? null : totalPersonalizadas + totalPorDefecto },
          { valor: 'personalizadas', etiqueta: 'Personalizadas', cuenta: cargando ? null : totalPersonalizadas },
          { valor: 'por_defecto', etiqueta: 'Por defecto', cuenta: cargando ? null : totalPorDefecto },
        ]} />
      </BarraFiltros>

      <section className="card columna llena sis-tabla-mosaico">
        <p className="sub consola-cuenta">
          {cargando ? 'Cargando respuestas…' : `${todas.length} ${todas.length === 1 ? 'respuesta' : 'respuestas'}`}
        </p>

        {error ? <EstadoContenido error compacto titulo="No se pudo cargar el banco de respuestas"
          descripcion="Revisa tu conexión y vuelve a intentarlo." /> : cargando ? <Esqueleto forma="lista" etiqueta="Cargando respuestas" /> : filas.length ? (
          <ul className="consola-lista desplaza escalonada">
            {filas.map(({ item: r, clave, ...p }) => (
              <li key={clave} className={`${r.tipo === 'personalizada' && !r.activa ? 'apagada' : ''}${clasePresencia(p)}`.trim() || undefined}>
                <div className="flex1">
                  <b>{r.pregunta}</b>
                  <p>{respuestaTexto(r)}</p>
                  {r.advertencia && <small className="banco-advertencia">{r.advertencia}</small>}
                  <small className="sub">
                    {r.tipo === 'personalizada'
                      ? `${r.usos} ${r.usos === 1 ? 'uso' : 'usos'} · ${r.creada_por_nombre ?? 'Sin autor'} · ${fechaCorta(r.fecha_registro)}`
                      : <><span className="tag" title="Respuesta predeterminada: no se elimina; puedes personalizarla">
                        <LockKeyhole size={12} aria-hidden="true" /> Predeterminada
                      </span> · intención {r.intencion}</>}
                    {r.reemplaza && <span className="tag warn" style={{ marginLeft: 8 }}>Reemplaza una incluida</span>}
                  </small>
                </div>
                {r.tipo === 'personalizada' ? (
                  <>
                    <label className="interruptor" title={r.activa ? 'Activa' : 'Apagada'}>
                      <input type="checkbox" checked={r.activa} disabled={cambiar.isPending}
                        onChange={(e) => cambiar.mutate({ id: r.id, activa: e.target.checked })} />
                      <span>{r.activa ? 'Activa' : 'Apagada'}</span>
                    </label>
                    <span className="acciones-fila">
                      <button className="btn ghost chico" aria-label={`Editar ${r.pregunta}`} onClick={() => setEditando(r)}><Pencil size={16} /></button>
                      <button className="btn ghost chico" aria-label={`Eliminar ${r.pregunta}`} disabled={borrar.isPending}
                        aria-busy={borrar.isPending} onClick={() => pedirBorrar(r)}><Trash2 size={16} /></button>
                    </span>
                  </>
                ) : r.fija ? (
                  <button className="btn ghost chico" onClick={() => setEditando({ inicial: { pregunta: r.pregunta,
                    respuesta: typeof r.respuesta === 'string' ? r.respuesta : r.respuesta?.lider ?? '' } })}>Personalizar</button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <EstadoContenido compacto icono={BookOpen} className="aparece"
            titulo={q ? 'Ninguna respuesta coincide con la búsqueda.' : 'Aún no hay respuestas.'}
            descripcion={q ? 'Prueba con otras palabras.' : 'Agrega una o enséñala desde el registro de preguntas.'} />
        )}
      </section>

      {editando && <FormRespuesta respuesta={editando.id ? editando : undefined} inicial={editando.inicial} onCerrar={() => setEditando(null)} />}
    </>
  )
}
