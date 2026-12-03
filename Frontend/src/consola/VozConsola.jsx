// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Mic, Pencil, Plus, Trash2, Wand2 } from 'lucide-react'
import { useState } from 'react'

// Conexión con el backend (API)
import { api } from '../conexion/cliente'

// Variables de la API (rutas del backend)
import { CONSOLA_CORRECCION, CONSOLA_CORRECCIONES, CONSOLA_VOZ_MUESTRA, CONSOLA_VOZ_MUESTRAS, CONSOLA_VOZ_PROBAR } from '../modulos/api'

// Componentes
import BarraFiltros, { Busqueda, Interruptor } from '../componentes/BarraFiltros'
import Encabezado from '../componentes/Encabezado'
import ErrorCampo from '../componentes/ErrorCampo'
import Esqueleto from '../componentes/Esqueleto'
import EstadoContenido from '../componentes/EstadoContenido'
import Modal from '../componentes/Modal'
import { aviso } from '../componentes/aviso'
import { confirmar } from '../componentes/confirmar'
import TextoAviso from '../modulos/TextoAviso'

// Utilidades
import { fechaCorta } from '../utilidades/formato'
import { invalido, useErrores } from '../utilidades/validacion'
import { obligatorio } from '../utilidades/reglas'

// Voz: correcciones de lo que el transcriptor oye mal, prueba de frases y muestras de calibración.
export default function VozConsola() {
  const cliente = useQueryClient()
  const [busqueda, setBusqueda] = useState('')
  const [vista, setVista] = useState('correcciones')
  const [editando, setEditando] = useState(null)
  const [prueba, setPrueba] = useState('')
  const [resultado, setResultado] = useState(null)
  const [modoMuestras, setModoMuestras] = useState('audio')
  const { data: filas = [], isLoading, error } = useQuery({
    queryKey: ['consola', 'correcciones'], queryFn: () => api(CONSOLA_CORRECCIONES),
  })
  const { data: muestras = [], isLoading: cargandoMuestras } = useQuery({
    queryKey: ['consola', 'voz', 'muestras'], queryFn: () => api(CONSOLA_VOZ_MUESTRAS),
  })

  const cambiar = useMutation({
    mutationFn: ({ id, ...datos }) => api(CONSOLA_CORRECCION(id), { metodo: 'PATCH', datos }),
    onSuccess: () => cliente.invalidateQueries({ queryKey: ['consola', 'correcciones'] }),
    onError: (e) => aviso(e.message),
  })
  const borrar = useMutation({
    mutationFn: (c) => api(CONSOLA_CORRECCION(c.id), { metodo: 'DELETE' }),
    onSuccess: () => { cliente.invalidateQueries({ queryKey: ['consola', 'correcciones'] }); aviso('Corrección eliminada') },
    onError: (e) => aviso(e.message),
  })
  const pedirBorrar = async (c) => {
    if (await confirmar({ titulo: 'Eliminar corrección', mensaje: `¿Eliminar «${c.dice}» → «${c.debe_decir}»?`,
      aceptar: 'Eliminar', peligro: true })) borrar.mutate(c)
  }
  const probar = useMutation({
    mutationFn: () => api(CONSOLA_VOZ_PROBAR, { metodo: 'POST', datos: { texto: prueba.trim() } }),
    onSuccess: (r) => setResultado(r),
    onError: (e) => aviso(e.message),
  })
  const borrarMuestra = useMutation({
    mutationFn: (m) => api(CONSOLA_VOZ_MUESTRA(m.nombre), { metodo: 'DELETE' }),
    onSuccess: () => { cliente.invalidateQueries({ queryKey: ['consola', 'voz', 'muestras'] }); aviso('Muestra eliminada') },
    onError: (e) => aviso(e.message),
  })
  const borrarMuestras = useMutation({
    mutationFn: () => api(CONSOLA_VOZ_MUESTRAS, { metodo: 'DELETE' }),
    onSuccess: () => { cliente.invalidateQueries({ queryKey: ['consola', 'voz', 'muestras'] }); aviso('Muestras eliminadas') },
    onError: (e) => aviso(e.message),
  })
  const pedirBorrarMuestra = async (m) => {
    if (await confirmar({ titulo: 'Eliminar muestra', mensaje: `¿Eliminar la muestra «${m.texto || 'sin texto'}» y su audio?`,
      aceptar: 'Eliminar', peligro: true })) borrarMuestra.mutate(m)
  }
  const pedirBorrarMuestras = async () => {
    if (await confirmar({ titulo: 'Borrar todas las muestras', mensaje: '¿Eliminar todos los audios y textos de calibración guardados?',
      aceptar: 'Borrar todas', peligro: true })) borrarMuestras.mutate()
  }

  const q = busqueda.trim().toLowerCase()
  const visibles = filas.filter((c) => !q || `${c.dice} ${c.debe_decir}`.toLowerCase().includes(q))
  const muestrasVisibles = muestras.filter((m) => !q || `${m.texto} ${m.original}`.toLowerCase().includes(q))

  return (
    <>
      <Encabezado titulo="Voz" sub="Correcciones de lo que el micrófono entiende mal, prueba de frases y muestras de calibración">
        <button className="btn" onClick={() => setEditando({})}><Plus size={16} /> Nueva corrección</button>
      </Encabezado>

      <BarraFiltros etiqueta="Filtros de voz" derecha={
        <Busqueda valor={busqueda} onCambio={setBusqueda}
          placeholder={vista === 'correcciones' ? 'Buscar lo que se oye o lo que debe decir…' : 'Buscar en las muestras…'} />
      }>
        <Interruptor etiqueta="Sección de voz" valor={vista} onCambio={setVista} opciones={[
          { valor: 'correcciones', etiqueta: 'Correcciones', cuenta: isLoading ? null : filas.length },
          { valor: 'muestras', etiqueta: 'Muestras de voz', cuenta: cargandoMuestras ? null : muestras.length },
        ]} />
      </BarraFiltros>

      <section className="card columna llena voz-panel" aria-busy={isLoading || cargandoMuestras || undefined}>
        <div className="voz-prueba">
          <label className="flex1">Probar una frase
            <input value={prueba} maxLength={500} placeholder="Ej. Amanda un aviso en via uno"
              onChange={(e) => { setPrueba(e.target.value); setResultado(null) }} />
          </label>
          <button className="btn" disabled={!prueba.trim() || probar.isPending} aria-busy={probar.isPending}
            onClick={() => probar.mutate()}><Wand2 size={16} /> Probar</button>
        </div>
        {resultado && (
          <p className="sub voz-resultado" role="status">
            <b>Entendido:</b> {resultado.texto}<br />
            <b>Corregido:</b> {resultado.corregido}
          </p>
        )}

        {vista === 'correcciones' ? (
          <>
            <p className="sub consola-cuenta">
              {isLoading ? 'Cargando correcciones…' : `${visibles.length} ${visibles.length === 1 ? 'corrección' : 'correcciones'}`}
            </p>
            {error ? <EstadoContenido error compacto titulo="No se pudieron cargar las correcciones"
              descripcion="Revisa tu conexión y vuelve a intentarlo." />
              : isLoading ? <Esqueleto forma="consola-lista" etiqueta="Cargando correcciones" />
                : visibles.length ? (
                  <ul className="consola-lista desplaza escalonada">
                    {visibles.map((c) => (
                      <li key={c.id} className={c.activa ? undefined : 'apagada'}>
                        <div className="flex1">
                          <b>{c.dice} <span aria-hidden="true">→</span> {c.debe_decir}</b>
                          <small className="sub">
                            {c.usos} {c.usos === 1 ? 'uso' : 'usos'} · {c.creada_por_nombre ?? 'Sin autor'} · {fechaCorta(c.fecha_registro)}
                          </small>
                        </div>
                        <label className="interruptor" title={c.activa ? 'Activa' : 'Apagada'}>
                          <input type="checkbox" checked={c.activa} disabled={cambiar.isPending}
                            onChange={(e) => cambiar.mutate({ id: c.id, activa: e.target.checked })} />
                          <span>{c.activa ? 'Activa' : 'Apagada'}</span>
                        </label>
                        <span className="acciones-fila">
                          <button className="btn ghost chico" aria-label={`Editar ${c.dice}`} onClick={() => setEditando(c)}><Pencil size={16} /></button>
                          <button className="btn ghost chico" aria-label={`Eliminar ${c.dice}`} disabled={borrar.isPending}
                            aria-busy={borrar.isPending} onClick={() => pedirBorrar(c)}><Trash2 size={16} /></button>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EstadoContenido compacto icono={Mic} className="aparece"
                    titulo={q ? 'Ninguna corrección coincide.' : 'Aún no hay correcciones de voz.'}
                    descripcion={q ? 'Prueba con otras palabras.' : 'Agrega lo que el micrófono oye mal y cómo debe quedar.'} />
                )}
          </>
        ) : (
          <>
            <div className="voz-muestras-cab">
              <p className="sub consola-cuenta">
                {cargandoMuestras ? 'Cargando muestras…' : `${muestrasVisibles.length} ${muestrasVisibles.length === 1 ? 'muestra' : 'muestras'} de calibración`}
              </p>
              <div className="voz-muestras-acciones">
                <Interruptor etiqueta="Vista de muestras" valor={modoMuestras} onCambio={setModoMuestras} opciones={[
                  { valor: 'audio', etiqueta: 'Con audio' },
                  { valor: 'texto', etiqueta: 'Solo texto' }]} />
                <button className="btn ghost chico peligro-suave" disabled={!muestras.length || borrarMuestras.isPending}
                  aria-busy={borrarMuestras.isPending} onClick={pedirBorrarMuestras}>
                  <Trash2 size={16} /> Borrar todas
                </button>
              </div>
            </div>
            {cargandoMuestras ? <Esqueleto forma="consola-lista" etiqueta="Cargando muestras" /> : muestrasVisibles.length ? (
              <ul className="consola-lista desplaza">
                {muestrasVisibles.map((m) => (
                  <li key={m.nombre} className="voz-muestra">
                    <div className="flex1">
                      <b>{m.texto || '(sin texto)'}</b>
                      {m.original && m.original !== m.texto && <small className="sub" style={{ display: 'block' }}>Se oyó: {m.original}</small>}
                      <small className="sub">
                        {m.usuario_nombre ?? 'Sin usuario'} · {fechaCorta(m.fecha)} · {m.ms_transcripcion ?? 0} ms
                      </small>
                      {m.audio_b64 && modoMuestras === 'audio' && (
                        <audio controls preload="none" src={`data:audio/wav;base64,${m.audio_b64}`} />
                      )}
                    </div>
                    <button className="btn ghost chico" aria-label={`Eliminar muestra ${m.texto || m.nombre}`}
                      title="Eliminar esta muestra y su audio" disabled={borrarMuestra.isPending}
                      onClick={() => pedirBorrarMuestra(m)}><Trash2 size={16} /></button>
                  </li>
                ))}
              </ul>
            ) : (
              <EstadoContenido compacto icono={Mic} className="aparece" titulo={q ? 'Ninguna muestra coincide.' : 'No hay muestras guardadas.'}
                descripcion={q ? 'Prueba con otras palabras.' : 'Activa VOZ_GUARDAR_MUESTRAS=1 en el servidor, graba con el Stick y vuelve a cargar esta página.'} />
            )}
          </>
        )}
      </section>

      {editando && <FormCorreccion correccion={editando.id ? editando : undefined} onCerrar={() => setEditando(null)} />}
    </>
  )
}

function FormCorreccion({ correccion, onCerrar }) {
  const cliente = useQueryClient()
  const [v, setV] = useState(() => ({ dice: '', debe_decir: '', activa: true, ...correccion }))
  const revisar = () => ({
    dice: obligatorio(v.dice, 'Escribe lo que entiende mal.'),
    debe_decir: obligatorio(v.debe_decir, 'Escribe lo que debería decir.'),
  })
  const { errores, validar, limpiar, deApi, formulario } = useErrores(revisar)
  const cambiar = (campo) => (e) => {
    setV({ ...v, [campo]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
    limpiar(campo)
  }
  const guardar = useMutation({
    mutationFn: () => {
      const datos = { dice: v.dice.trim(), debe_decir: v.debe_decir.trim(), activa: v.activa }
      return correccion?.id ? api(CONSOLA_CORRECCION(correccion.id), { metodo: 'PATCH', datos })
        : api(CONSOLA_CORRECCIONES, { metodo: 'POST', datos })
    },
    onSuccess: () => {
      cliente.invalidateQueries({ queryKey: ['consola', 'correcciones'] })
      aviso(correccion?.id ? 'Corrección actualizada' : 'Corrección agregada')
      onCerrar()
    },
    onError: (e) => deApi(e, { dice: 'dice', debe_decir: 'debe_decir' }),
  })
  const enviar = (e) => {
    e.preventDefault()
    if (!validar(revisar())) return
    guardar.mutate()
  }

  return (
    <Modal titulo={correccion?.id ? 'Editar corrección de voz' : 'Nueva corrección de voz'} ancho={560} onCerrar={onCerrar}>
      <form onSubmit={enviar} noValidate {...formulario}>
        <div className="frm">
          <label className="w">Se oye *
            <input value={v.dice} maxLength={120} autoFocus placeholder="Ej. amanda un aviso" onChange={cambiar('dice')} {...invalido(errores, 'dice')} />
            <ErrorCampo campo="dice" errores={errores} />
          </label>
          <label className="w">Debe decir *
            <input value={v.debe_decir} maxLength={120} placeholder="Ej. manda un aviso" onChange={cambiar('debe_decir')} {...invalido(errores, 'debe_decir')} />
            <ErrorCampo campo="debe_decir" errores={errores} />
          </label>
          <label className="w chk-linea"><input type="checkbox" checked={v.activa} onChange={cambiar('activa')} /> Activa</label>
          <p className="w nota" style={{ margin: 0 }}>
            Se aplica a la voz del Stick y del navegador antes de atenderla. Busca la frase completa, sin acentos ni mayúsculas.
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
