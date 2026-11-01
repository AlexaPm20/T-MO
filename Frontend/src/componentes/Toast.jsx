import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'

export default function Toast() {
  const [avisos, setAvisos] = useState([])
  const cerrar = useCallback((id) => setAvisos((prev) => prev.filter((a) => a.id !== id)), [])
  useEffect(() => {
    const mostrar = (e) => {
      const aviso = typeof e.detail === 'string' ? { id: crypto.randomUUID(), texto: e.detail, tipo: 'success', duracion: 4500 } : e.detail
      setAvisos((prev) => [...prev, aviso].slice(-4))
    }
    window.addEventListener('aviso', mostrar)
    return () => window.removeEventListener('aviso', mostrar)
  }, [])
  return <div className="toast-pila" aria-label="Notificaciones">{avisos.map((aviso) => <Mensaje key={aviso.id} aviso={aviso} onCerrar={cerrar} />)}</div>
}

function Mensaje({ aviso, onCerrar }) {
  const [pausado, setPausado] = useState(false)
  useEffect(() => {
    if (pausado) return
    const temporizador = setTimeout(() => onCerrar(aviso.id), aviso.duracion || 4500)
    return () => clearTimeout(temporizador)
  }, [aviso.id, aviso.duracion, onCerrar, pausado])
  const Icono = aviso.tipo === 'error' ? AlertCircle : aviso.tipo === 'info' ? Info : CheckCircle2
  return <div className={`toast toast-${aviso.tipo}`} role={aviso.tipo === 'error' ? 'alert' : 'status'} aria-live={aviso.tipo === 'error' ? 'assertive' : 'polite'}
    onMouseEnter={() => setPausado(true)} onMouseLeave={() => setPausado(false)} onFocus={() => setPausado(true)} onBlur={() => setPausado(false)}>
    <Icono size={22} aria-hidden="true" /><div><b>{aviso.tipo === 'error' ? 'Revisa lo siguiente' : aviso.tipo === 'info' ? 'Información' : 'Listo'}</b><p>{aviso.texto}</p></div>
    <button type="button" onClick={() => onCerrar(aviso.id)} aria-label="Cerrar aviso"><X size={16} /></button>
  </div>
}
