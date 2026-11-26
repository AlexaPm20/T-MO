import { useEffect, useRef, useState } from 'react'
import { LoaderCircle, Mic, Square } from 'lucide-react'
import { api } from '../../conexion/cliente'
import { AGENTE_ESCUCHANDO, AGENTE_TRANSCRIBIR } from '../api'

const MAX_GRABACION = 20000
const FORMATOS = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm', 'audio/mp4']

// Dictado de peticiones. Graba el audio y el servidor lo transcribe con Whisper, así funciona en cualquier navegador
// moderno (también Firefox). Si el navegador no puede grabar, o la transcripción del servidor no está disponible, usa
// el reconocimiento de voz del navegador cuando existe. En ambos casos el texto queda en el campo para revisarlo.
export default function Microfono({ bloqueo, onTexto, onOcupado }) {
  const [estado, setEstado] = useState('')
  const [error, setError] = useState('')
  const [usarDictado, setUsarDictado] = useState(false)
  const sesion = useRef(null)
  // El texto llega varios renders después de iniciar: siempre se avisa a la versión más reciente
  const avisarTexto = useRef(onTexto)
  useEffect(() => { avisarTexto.current = onTexto })
  const Dictado = window.SpeechRecognition || window.webkitSpeechRecognition
  const formato = !usarDictado && navigator.mediaDevices?.getUserMedia &&
    FORMATOS.find((tipo) => window.MediaRecorder?.isTypeSupported(tipo))
  const disponible = Boolean(window.isSecureContext && (formato || Dictado))

  useEffect(() => () => {
    const actual = sesion.current
    sesion.current = null
    clearTimeout(actual?.tiempo)
    actual?.dictado?.abort()
    actual?.flujo?.getTracks().forEach((pista) => pista.stop())
  }, [])

  function terminar(actual, mensaje = '', texto = '') {
    if (sesion.current !== actual) return
    sesion.current = null
    clearTimeout(actual.tiempo)
    actual.flujo?.getTracks().forEach((pista) => pista.stop())
    api(AGENTE_ESCUCHANDO, { metodo: 'POST', datos: { activo: false } }).catch(() => {})
    setEstado('')
    setError(mensaje)
    onOcupado(false)
    if (texto) avisarTexto.current(texto)
  }

  function detener(actual) {
    if (actual?.grabacion?.state === 'recording') actual.grabacion.stop()
    else actual?.dictado?.stop()
  }

  function dictar(actual) {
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
  }

  async function transcribir(actual, partes) {
    const tipo = formato.split(';')[0]
    const audio = new Blob(partes, { type: tipo })
    if (!audio.size) { terminar(actual, 'No se detectó audio. Intenta de nuevo.'); return }
    setEstado('transcribiendo')
    const datos = new FormData()
    datos.append('audio', audio, `peticion.${tipo.split('/')[1]}`)
    try {
      const { texto } = await api(AGENTE_TRANSCRIBIR, { metodo: 'POST', datos })
      terminar(actual, texto ? '' : 'No se detectó voz. Intenta de nuevo.', texto)
    } catch (e) {
      // Sin transcripción en el servidor (no instalada, en pausa u ocupada): se ofrece el dictado del navegador
      if (Dictado && e.status === 503 && e.datos?.codigo !== 'voz_ocupada') {
        setUsarDictado(true)
        terminar(actual, `${e.message} Pulsa el micrófono otra vez para usar el dictado del navegador.`)
      } else {
        terminar(actual, e.message)
      }
    }
  }

  async function grabar(actual) {
    const flujo = await navigator.mediaDevices.getUserMedia({ audio: true })
    if (sesion.current !== actual) {
      flujo.getTracks().forEach((pista) => pista.stop())
      return
    }
    actual.flujo = flujo
    const grabacion = new MediaRecorder(flujo, { mimeType: formato })
    actual.grabacion = grabacion
    const partes = []
    grabacion.ondataavailable = (evento) => { if (evento.data.size) partes.push(evento.data) }
    grabacion.onerror = () => terminar(actual, 'No se pudo grabar el audio.')
    grabacion.onstop = () => {
      flujo.getTracks().forEach((pista) => pista.stop())
      clearTimeout(actual.tiempo)
      api(AGENTE_ESCUCHANDO, { metodo: 'POST', datos: { activo: false } }).catch(() => {})
      if (sesion.current === actual) transcribir(actual, partes)
    }
    grabacion.start()
    setEstado('grabando')
    actual.tiempo = setTimeout(() => detener(actual), MAX_GRABACION)
  }

  async function iniciar() {
    if (sesion.current) return
    const actual = {}
    sesion.current = actual
    setError('')
    setEstado('permiso')
    onOcupado(true)
    api(AGENTE_ESCUCHANDO, { metodo: 'POST', datos: { activo: true } }).catch(() => {})
    try {
      if (formato) await grabar(actual)
      else dictar(actual)
    } catch (e) {
      terminar(actual, e?.name === 'NotAllowedError'
        ? 'Permite el micrófono en los permisos del sitio e intenta de nuevo.'
        : 'No se pudo iniciar el micrófono. Comprueba que esté disponible.')
    }
  }

  const grabando = estado === 'grabando'
  const esperando = estado === 'permiso' || estado === 'transcribiendo'
  const etiqueta = grabando ? 'Detener dictado' : 'Dictar petición'
  const motivo = bloqueo || (!window.isSecureContext ? 'Abre T-MO por HTTPS o desde localhost para usar el micrófono.'
    : !disponible ? 'Este navegador no puede grabar audio. Prueba con una versión reciente de Firefox, Chrome o Edge.' : '')
  const ayuda = motivo || (estado === 'permiso' ? 'Esperando permiso del micrófono…'
    : grabando ? 'Escuchando…' : estado === 'transcribiendo' ? 'Transcribiendo…' : '')

  return (
    <div className="agente-microfono" title={motivo || undefined}>
      <button type="button" className={`btn ghost${grabando ? ' peligro' : ''}`}
        title={ayuda || etiqueta} aria-label={etiqueta} aria-pressed={grabando} aria-busy={esperando}
        disabled={esperando} aria-disabled={Boolean(motivo) || undefined}
        onClick={() => {
          if (motivo && !grabando) setError(motivo)
          else if (grabando) detener(sesion.current)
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
