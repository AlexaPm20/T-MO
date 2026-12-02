// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BookOpenText, Copy, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'

// Conexión con el backend (API)
import { api } from '../conexion/cliente'

// Variables de la API (rutas del backend)
import { CONSOLA_GUIA, CONSOLA_GUIA_OPCIONES, CONSOLA_GUIAS, CONSOLA_GUIAS_INCLUIDAS } from '../modulos/api'

// Componentes
import BarraFiltros, { Busqueda, Interruptor } from '../componentes/BarraFiltros'
import Encabezado from '../componentes/Encabezado'
import Esqueleto from '../componentes/Esqueleto'
import EstadoContenido from '../componentes/EstadoContenido'
import ErrorCampo from '../componentes/ErrorCampo'
import Modal from '../componentes/Modal'
import Selector from '../componentes/Selector'
import { aviso } from '../componentes/aviso'
import { confirmar } from '../componentes/confirmar'
import TextoAviso from '../modulos/TextoAviso'
import TabsRegistro from './TabsRegistro'

// Utilidades
import { fechaCorta } from '../utilidades/formato'
import { invalido, useErrores } from '../utilidades/validacion'
import { obligatorio } from '../utilidades/reglas'

// Guías del sistema y frases personalizadas que llevan a una guía.
export default function GuiaConsola() {
  const cliente = useQueryClient()
  const [busqueda, setBusqueda] = useState('')
  const [vista, setVista] = useState('incluidas')
  const [editando, setEditando] = useState(null)
  const { data: filas = [], isLoading, error } = useQuery({
    queryKey: ['consola', 'guias'], queryFn: () => api(CONSOLA_GUIAS),
  })
  const { data: opciones = [] } = useQuery({
    queryKey: ['consola', 'guias', 'opciones'], queryFn: () => api(CONSOLA_GUIA_OPCIONES), staleTime: Infinity,
  })
  const { data: incluidas = [], isLoading: cargandoIncluidas } = useQuery({
    queryKey: ['consola', 'guias', 'incluidas'], queryFn: () => api(CONSOLA_GUIAS_INCLUIDAS), staleTime: Infinity,
  })

  const cambiar = useMutation({
    mutationFn: ({ id, ...datos }) => api(CONSOLA_GUIA(id), { metodo: 'PATCH', datos }),
    onSuccess: () => cliente.invalidateQueries({ queryKey: ['consola', 'guias'] }),
    onError: (e) => aviso(e.message),
  })
  const borrar = useMutation({
    mutationFn: (a) => api(CONSOLA_GUIA(a.id), { metodo: 'DELETE' }),
    onSuccess: () => { cliente.invalidateQueries({ queryKey: ['consola', 'guias'] }); aviso('Frase eliminada') },
    onError: (e) => aviso(e.message),
  })
  const pedirBorrar = async (a) => {
    if (await confirmar({ titulo: 'Eliminar frase', mensaje: `¿Eliminar «${a.frase}» de la guía «${a.guia_titulo}»?`,
      aceptar: 'Eliminar', peligro: true })) borrar.mutate(a)
  }

  const q = busqueda.trim().toLowerCase()
  const visibles = filas.filter((a) => !q || `${a.frase} ${a.guia_titulo}`.toLowerCase().includes(q))
  const incluidasVisibles = incluidas.filter((g) => !q
    || `${g.titulo} ${g.comando} ${g.ejemplo}`.toLowerCase().includes(q))

  const copiar = async (g) => {
    try {
      await navigator.clipboard.writeText(g.comando)
      aviso('Comando copiado')
    } catch {
      aviso('No se pudo copiar; selecciona el comando y cópialo a mano.')
    }
  }

  return (
    <>
      <Encabezado titulo="Guías" sub="Comandos para recibir el paso a paso y frases que llevan a una guía; las guías del sistema siempre ganan">
        <button className="btn" onClick={() => setEditando({})}><Plus size={16} /> Nueva frase</button>
      </Encabezado>
      <TabsRegistro />

      <BarraFiltros etiqueta="Filtros de guías" derecha={
        <Busqueda valor={busqueda} onCambio={setBusqueda} placeholder="Buscar guía, comando o frase…" />
      }>
        <Interruptor etiqueta="Tipo de guía" valor={vista} onCambio={setVista} opciones={[
          { valor: 'incluidas', etiqueta: 'Guías incluidas', cuenta: cargandoIncluidas ? null : incluidas.length },
          { valor: 'personalizadas', etiqueta: 'Frases personalizadas', cuenta: isLoading ? null : filas.length },
        ]} />
      </BarraFiltros>

      {vista === 'incluidas' ? (
        <section className="card columna llena">
          <p className="sub consola-cuenta">
            {cargandoIncluidas ? 'Cargando guías…' : `${incluidasVisibles.length} ${incluidasVisibles.length === 1 ? 'guía' : 'guías'} · di o escribe el comando para recibir el paso a paso`}
          </p>
          {cargandoIncluidas ? <Esqueleto forma="lista" etiqueta="Cargando guías incluidas" />
            : incluidasVisibles.length ? (
              <ul className="guias-grid">
                {incluidasVisibles.map((g) => (
                  <li className="guia-card" key={g.id}>
                    <div className="guia-card-cab">
                      <BookOpenText size={17} aria-hidden="true" />
                      <b>{g.titulo}</b>
                    </div>
                    <p className="guia-comando"><code>{g.comando}</code></p>
                    {g.ejemplo !== g.comando && <small className="sub">También: «{g.ejemplo}»</small>}
                    <button className="btn ghost chico" onClick={() => copiar(g)}>
                      <Copy size={15} /> Copiar comando
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <EstadoContenido compacto icono={BookOpenText} className="aparece"
                titulo="Ninguna guía coincide con la búsqueda." descripcion="Prueba con otras palabras." />
            )}
        </section>
      ) : (
        <section className="card columna llena">
          <p className="sub consola-cuenta">
            {isLoading ? 'Cargando frases…' : `${visibles.length} ${visibles.length === 1 ? 'frase personalizada' : 'frases personalizadas'}`}
          </p>
          {error ? <EstadoContenido error compacto titulo="No se pudieron cargar las guías"
            descripcion="Revisa tu conexión y vuelve a intentarlo." />
            : isLoading ? <Esqueleto forma="lista" etiqueta="Cargando frases de guías" />
              : visibles.length ? (
                <ul className="consola-lista desplaza escalonada">
                  {visibles.map((a) => (
                    <li key={a.id} className={a.activa ? undefined : 'apagada'}>
                      <div className="flex1">
                        <b>{a.frase}</b>
                        <p>{a.guia_titulo}</p>
                        <small className="sub">
                          {a.usos} {a.usos === 1 ? 'uso' : 'usos'} · {a.creada_por_nombre ?? 'Sin autor'} · {fechaCorta(a.fecha_registro)}
                        </small>
                      </div>
                      <label className="interruptor" title={a.activa ? 'Activa' : 'Apagada'}>
                        <input type="checkbox" checked={a.activa} disabled={cambiar.isPending}
                          onChange={(e) => cambiar.mutate({ id: a.id, activa: e.target.checked })} />
                        <span>{a.activa ? 'Activa' : 'Apagada'}</span>
                      </label>
                      <span className="acciones-fila">
                        <button className="btn ghost chico" aria-label={`Editar ${a.frase}`} onClick={() => setEditando(a)}><Pencil size={16} /></button>
                        <button className="btn ghost chico" aria-label={`Eliminar ${a.frase}`} disabled={borrar.isPending}
                          aria-busy={borrar.isPending} onClick={() => pedirBorrar(a)}><Trash2 size={16} /></button>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <EstadoContenido compacto icono={BookOpenText} className="aparece"
                  titulo={q ? 'Ninguna frase coincide con la búsqueda.' : 'Aún no hay frases personalizadas.'}
                  descripcion={q ? 'Prueba con otras palabras.' : 'Agrega una frase que pida una guía, por ejemplo «paso a paso para lo mío».'} />
              )}
        </section>
      )}

      {editando && <FormAlias alias={editando.id ? editando : undefined} opciones={opciones}
        onCerrar={() => setEditando(null)} />}
    </>
  )
}

export function FormAlias({ alias, opciones, onCerrar }) {
  const cliente = useQueryClient()
  const [v, setV] = useState(() => ({ frase: '', guia: '', activa: true, ...alias }))
  const revisar = () => ({
    frase: obligatorio(v.frase, 'Escribe la frase.'),
    guia: obligatorio(v.guia, 'Elige una guía.'),
  })
  const { errores, validar, limpiar, deApi, formulario } = useErrores(revisar)
  const cambiar = (campo) => (e) => {
    setV({ ...v, [campo]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
    limpiar(campo)
  }

  const guardar = useMutation({
    mutationFn: () => {
      const datos = { frase: v.frase.trim(), guia: v.guia, activa: v.activa }
      return alias?.id ? api(CONSOLA_GUIA(alias.id), { metodo: 'PATCH', datos }) : api(CONSOLA_GUIAS, { metodo: 'POST', datos })
    },
    onSuccess: () => {
      cliente.invalidateQueries({ queryKey: ['consola', 'guias'] })
      aviso(alias?.id ? 'Frase actualizada' : 'Frase agregada a la guía')
      onCerrar()
    },
    onError: (e) => deApi(e, { frase: 'frase', guia: 'guia' }),
  })
  const enviar = (e) => {
    e.preventDefault()
    if (!validar(revisar())) return
    guardar.mutate()
  }

  return (
    <Modal titulo={alias?.id ? 'Editar frase de guía' : 'Nueva frase de guía'} ancho={600} onCerrar={onCerrar}>
      <form onSubmit={enviar} noValidate {...formulario}>
        <div className="frm">
          <label className="w">Frase *
            <input value={v.frase} maxLength={300} autoFocus placeholder="Ej. paso a paso para lo mío" onChange={cambiar('frase')} {...invalido(errores, 'frase')} />
            <ErrorCampo campo="frase" errores={errores} />
          </label>
          <label className="w">Guía *
            <Selector value={v.guia} onChange={cambiar('guia')}>
              <option value="" disabled>Elige una guía…</option>
              {opciones.map((o) => <option key={o.id} value={o.id}>{o.titulo}</option>)}
            </Selector>
            <ErrorCampo campo="guia" errores={errores} />
          </label>
          <label className="w chk-linea"><input type="checkbox" checked={v.activa} onChange={cambiar('activa')} /> Activa</label>
          <p className="w nota" style={{ margin: 0 }}>
            La frase debe pedir una guía: usa «cómo», «paso a paso», «guía», «tutorial» o «instrucciones». Si el sistema ya
            la entiende, no se puede agregar para no contradecirlo.
          </p>
        </div>
        <p className="error" role="alert"><TextoAviso texto={errores.general} /></p>
        <div className="acciones">
          <button type="button" className="btn ghost" onClick={onCerrar}>Cancelar</button>
          <button className="btn" disabled={guardar.isPending} aria-busy={guardar.isPending}>
            {guardar.isPending ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
