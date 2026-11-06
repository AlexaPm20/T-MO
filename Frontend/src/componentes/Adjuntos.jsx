import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../conexion/cliente'
import { useSesion } from '../auth/contexto'

function urlSegura(url) {
  try { return ['http:', 'https:'].includes(new URL(url).protocol) } catch { return false }
}

// Compartido por archivos y entregables; la autorización final corresponde a la API.
export default function Adjuntos({ clave, rutaLista, rutaCrear, rutaBorrar, contexto = {}, carpeta, registros, puedeAdjuntar = true, alCambiar }) {
  const cliente = useQueryClient()
  const { usuario } = useSesion()
  const [nombre, setNombre] = useState('')
  const [url, setUrl] = useState('')
  const [archivo, setArchivo] = useState(null)
  const [version, setVersion] = useState(0)
  const lista = useQuery({ queryKey: clave, queryFn: () => api(rutaLista), enabled: Boolean(rutaLista) })
  const refrescar = () => { cliente.invalidateQueries({ queryKey: clave }); alCambiar?.() }
  const guardar = useMutation({
    mutationFn: async () => {
      let destino = url.trim()
      if (archivo) {
        if (archivo.size > 10 * 1024 * 1024) throw new Error('El archivo no puede pesar más de 10 MB.')
        const datos = new FormData()
        datos.append('archivo', archivo)
        datos.append('carpeta', carpeta)
        destino = (await api('archivos/', { metodo: 'POST', datos })).url
      }
      if (!urlSegura(destino)) throw new Error('Usa un enlace http:// o https://.')
      return api(rutaCrear, { metodo: 'POST', datos: { ...contexto, nombre: nombre.trim() || archivo?.name, url: destino, ...(carpeta === 'entregables' ? { tipo: archivo ? 'archivo' : 'enlace' } : {}) } })
    },
    onSuccess: () => { setNombre(''); setUrl(''); setArchivo(null); setVersion((v) => v + 1); refrescar() },
  })
  const borrar = useMutation({ mutationFn: (id) => api(rutaBorrar(id), { metodo: 'DELETE' }), onSuccess: refrescar })
  const elementos = registros ?? lista.data ?? []
  return <section aria-label="Adjuntos">
    {lista.isLoading && <p role="status">Cargando archivos…</p>}
    {lista.isError && <p role="alert" className="error">{lista.error.message}</p>}
    {!lista.isLoading && !lista.isError && !elementos.length && <p className="sub">Aún no hay adjuntos.</p>}
    {elementos.map((a) => <div className="row envuelve" key={a.id} style={{ gap: 12, marginBlock: 12 }}>
      {urlSegura(a.url) ? <a href={a.url} target="_blank" rel="noopener noreferrer">{a.nombre}</a> : <span>{a.nombre} (enlace inválido)</span>}
      {rutaBorrar && (usuario.rol === 'lider' || a.usuario === usuario.id) && <button type="button" className="btn ghost" disabled={borrar.isPending} onClick={() => { if (window.confirm(`¿Eliminar la referencia a «${a.nombre}»?`)) borrar.mutate(a.id) }}>Eliminar referencia</button>}
    </div>)}
    {puedeAdjuntar && <form onSubmit={(e) => { e.preventDefault(); guardar.mutate() }}>
      <fieldset disabled={guardar.isPending} style={{ border: 0, padding: 0 }}><div className="frm">
        <label className="w">Nombre<input maxLength={200} required={!archivo} value={nombre} onChange={(e) => setNombre(e.target.value)} /></label>
        <label className="w">Archivo (máximo 10 MB)<input key={version} type="file" onChange={(e) => { setArchivo(e.target.files[0] ?? null); setUrl('') }} /></label>
        <label className="w">O enlace externo<input type="url" disabled={Boolean(archivo)} required={!archivo} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" /></label>
      </div><button className="btn" style={{ marginBlock: 12 }}>{guardar.isPending ? 'Adjuntando…' : 'Adjuntar'}</button></fieldset>
    </form>}
    {(guardar.error || borrar.error) && <p className="error" role="alert">{(guardar.error || borrar.error).message}</p>}
  </section>
}
