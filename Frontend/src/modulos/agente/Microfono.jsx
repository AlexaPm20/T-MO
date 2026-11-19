import { useEffect, useRef, useState } from 'react'
import { LoaderCircle, Mic, Square } from 'lucide-react'

const MAX_GRABACION = 20000

// Dictado con el reconocimiento de voz del navegador: al servidor solo llega el texto que la persona decide enviar.
export default function Microfono({ bloqueo, onTexto, onOcupado }) {
  const [estado, setEstado] = useState('')
  const [error, setError] = useState('')
  const sesion = useRef(null)
  // El dictado termina varios renders después de iniciar: siempre se avisa a la versión más reciente
  const avisarTexto = useRef(onTexto)
  useEffect(() => { avisarTexto.current = onTexto })
  const Dictado = window.SpeechRecognition || window.webkitSpeechRecognition
  const disponible = Boolean(window.isSecureContext && Dictado)

  useEffect(() => () => {
    const actual = sesion.current
    sesion.current = null
    clearTimeout(actual?.tiempo)
    actual?.dictado?.abort()
  }, [])

  function terminar(actual, mensaje = '', texto = '') {
    if (sesion.current !== actual) return
    sesion.current = null
    clearTimeout(actual.tiempo)
    setEstado('')
    setError(mensaje)
    onOcupado(false)
    if (texto) avisarTexto.current(texto)
  }

  function iniciar() {
    if (sesion.current) return
    const actual = {}
    sesion.current = actual
    setError('')
    setEstado('permiso')
    onOcupado(true)
    try {
      const dictado = new Dictado()
      actual.dictado = dictado
      dictado.lang = 'es-MX'
      dictado.onstart = () => {
        if (sesion.current !== actual) return
        setEstado('grabando')
        actual.tiempo = setTimeout(() => dictado.stop(), MAX_GRABACION)
      }
      dictado.onresult = (evento) => {
        const texto = evento.results[0]?.[0]?.transcript?.trim()
        terminar(actual, texto ? '' : 'No se detectó voz. Intenta de nuevo.', texto)
      }
      dictado.onerror = (evento) => terminar(actual, evento.error === 'not-allowed'
        ? 'Permite el micrófono en los permisos del sitio e intenta de nuevo.'
        : 'El dictado no pudo reconocer tu voz. Intenta de nuevo o escribe tu petición.')
      dictado.onend = () => terminar(actual, 'No se detectó voz. Intenta de nuevo.')
      dictado.start()
    } catch {
      terminar(actual, 'No se pudo iniciar el micrófono. Comprueba que esté disponible.')
    }
  }

  const grabando = estado === 'grabando'
  const esperando = estado === 'permiso'
  const etiqueta = grabando ? 'Detener dictado' : 'Dictar petición'
  const motivo = bloqueo || (!window.isSecureContext ? 'Abre T-MO por HTTPS o desde localhost para usar el micrófono.'
    : !disponible ? 'Este navegador no ofrece dictado por voz. Prueba con Chrome o Edge.' : '')
  const ayuda = motivo || (esperando ? 'Esperando permiso del micrófono…' : grabando ? 'Escuchando…' : '')

  return (
    <div className="agente-microfono" title={motivo || undefined}>
      <button type="button" className={`btn ghost${grabando ? ' peligro' : ''}`}
        title={ayuda || etiqueta} aria-label={etiqueta} aria-pressed={grabando} aria-busy={esperando}
        disabled={esperando} aria-disabled={Boolean(motivo) || undefined}
        onClick={() => {
          if (motivo && !grabando) setError(motivo)
          else if (grabando) sesion.current?.dictado?.stop()
          else iniciar()
        }}>
        {grabando ? <Square size={16} aria-hidden="true" /> : esperando
          ? <LoaderCircle className="giro" size={18} aria-hidden="true" /> : <Mic size={18} aria-hidden="true" />}
      </button>
      {(error || (disponible && ayuda)) &&
        <span className="agente-voz-mensaje" role={error ? 'alert' : 'status'}>{error || ayuda}</span>}
    </div>
  )
}
