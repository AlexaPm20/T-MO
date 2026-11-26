// Librerías
import { useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Cpu, LoaderCircle, Usb } from 'lucide-react'
import { useRef, useState } from 'react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { AGENTE_FIRMWARE, AGENTE_INSTALAR } from '../api'

// Componentes
import Modal from '../../componentes/Modal'

// Instalador del StickS3 desde el navegador (Web Serial, solo Chrome y Edge): borra el Stick, instala MicroPython,
// copia el firmware de T-MO, lo liga a la cuenta de quien instala y lo reinicia. La red Wi-Fi es opcional: si no se pone
// aquí, la recibe al conectarlo por USB a una computadora con el programa de T-MO.

const ESPRESSIF = 0x303a
const MICROPYTHON = '/firmware/micropython-esp32s3-spiram-oct-v1.29.0.bin'
const TROZO = 1536 // bytes por escritura al copiar archivos: cabe holgado en la memoria del Stick
const dormir = (ms) => new Promise((r) => setTimeout(r, ms))

const elegirPuerto = () => navigator.serial.requestPort({ filters: [{ usbVendorId: ESPRESSIF }] })

// 1. MicroPython con esptool-js (se carga solo al instalar para no pesar en el resto de la app)
async function instalarMicroPython(puerto, { avance, registro }) {
  const { ESPLoader, Transport } = await import('esptool-js')
  const transporte = new Transport(puerto, false)
  const terminal = { clean() {}, writeLine: (t) => registro(t), write: () => {} }
  const cargador = new ESPLoader({ transport: transporte, baudrate: 460800, terminal })
  try {
    const chip = await cargador.main()
    if (!/ESP32-S3/i.test(chip)) throw new Error(`Este dispositivo es ${chip}, no un StickS3 (ESP32-S3).`)
    const respuesta = await fetch(MICROPYTHON)
    if (!respuesta.ok) throw new Error('No se pudo descargar MicroPython del servidor.')
    const imagen = new Uint8Array(await respuesta.arrayBuffer())
    registro('Borrando el Stick…')
    await cargador.eraseFlash()
    registro('Instalando MicroPython 1.29…')
    await cargador.writeFlash({
      fileArray: [{ data: imagen, address: 0 }], flashMode: 'keep', flashFreq: 'keep', flashSize: 'keep',
      eraseAll: false, compress: true, reportProgress: (_, hecho, total) => avance(hecho / total),
    })
    await cargador.after('hard_reset')
  } finally {
    await transporte.disconnect().catch(() => {})
  }
}

// 2. Consola «raw» de MicroPython por el puerto serie: ejecuta código y regresa lo que imprime
class ConsolaMicroPython {
  constructor(puerto) {
    this.puerto = puerto
    this.recibido = ''
  }

  async abrir() {
    await this.puerto.open({ baudRate: 115200 })
    this.escritor = this.puerto.writable.getWriter()
    this.lector = this.puerto.readable.getReader()
    this.lectura = (async () => {
      const decodificador = new TextDecoder()
      try {
        for (;;) {
          const { value, done } = await this.lector.read()
          if (done) break
          this.recibido += decodificador.decode(value, { stream: true })
        }
      } catch { /* puerto cerrado: el Stick se reinició */ }
    })()
  }

  async cerrar() {
    await this.lector?.cancel().catch(() => {})
    this.lector?.releaseLock()
    this.escritor?.releaseLock()
    await this.puerto.close().catch(() => {})
  }

  escribir(texto) {
    return this.escritor.write(new TextEncoder().encode(texto))
  }

  async esperar(marca, ms = 15000) {
    const fin = Date.now() + ms
    while (!this.recibido.includes(marca)) {
      if (Date.now() > fin) throw new Error('El Stick dejó de responder. Desconéctalo, vuelve a conectarlo e intenta de nuevo.')
      await dormir(20)
    }
    const corte = this.recibido.indexOf(marca)
    const antes = this.recibido.slice(0, corte)
    this.recibido = this.recibido.slice(corte + marca.length)
    return antes
  }

  async entrar() {
    for (let intento = 0; intento < 5; intento++) {
      await this.escribir('\r\x03\x03') // detiene lo que esté corriendo
      await dormir(400)
      this.recibido = ''
      await this.escribir('\r\x01')
      try {
        await this.esperar('raw REPL; CTRL-B to exit\r\n>', 3000)
        return
      } catch { await dormir(800) }
    }
    throw new Error('MicroPython no respondió. Desconecta el Stick, vuelve a conectarlo e intenta de nuevo.')
  }

  async ejecutar(codigo, ms) {
    const bytes = new TextEncoder().encode(codigo)
    for (let i = 0; i < bytes.length; i += 256) {
      await this.escritor.write(bytes.slice(i, i + 256))
      await dormir(5)
    }
    await this.escribir('\x04')
    await this.esperar('OK', ms)
    const salida = await this.esperar('\x04', ms)
    const error = await this.esperar('\x04', ms)
    await this.esperar('>', ms)
    if (error.trim()) throw new Error(`El Stick reportó un error: ${error.trim().split('\n').at(-1)}`)
    return salida.trim()
  }

  async escribirArchivo(ruta, base64) {
    for (let i = 0, primera = true; i < base64.length || primera; i += TROZO * 4 / 3, primera = false) {
      const trozo = base64.slice(i, i + TROZO * 4 / 3)
      await this.ejecutar(`import binascii\nwith open(${JSON.stringify(ruta)},${JSON.stringify(primera ? 'wb' : 'ab')}) as f:\n f.write(binascii.a2b_base64(${JSON.stringify(trozo)}))`)
    }
  }
}

const base64Texto = (texto) => btoa(String.fromCharCode(...new TextEncoder().encode(texto)))

// 3. Firmware de T-MO, identidad y clave
async function copiarFirmware(puerto, wifi, { avance, registro }) {
  const consola = new ConsolaMicroPython(puerto)
  await consola.abrir()
  try {
    registro('Conectando con MicroPython…')
    await dormir(1500) // el primer arranque formatea el sistema de archivos
    await consola.entrar()
    const chip = await consola.ejecutar('import machine,binascii\nprint(binascii.hexlify(machine.unique_id()).decode().upper()[-8:])')
    const identificador = `M5S3-${chip.slice(-8)}`
    registro(`Stick ${identificador}. Ligándolo a tu cuenta…`)
    const { clave, ajustes } = await api(AGENTE_INSTALAR, { metodo: 'POST', datos: { identificador } })
    const { archivos, version } = await api(AGENTE_FIRMWARE)
    registro(`Copiando el firmware de T-MO (versión ${version})…`)
    await consola.ejecutar("import os\ntry:\n os.mkdir('tmo')\nexcept OSError:\n pass")
    const extra = [
      { ruta: 'secrets.py', contenido: base64Texto(`# Escrito por el instalador de T-MO. Las redes Wi-Fi viven en /wifi_usb.json.\nPUENTE_HOST = ${JSON.stringify(window.location.hostname)}\n`) },
      { ruta: 'dispositivo.json', contenido: base64Texto(JSON.stringify({ identificador, clave })) },
      { ruta: 'ajustes.json', contenido: base64Texto(JSON.stringify(ajustes)) },
      { ruta: 'version.txt', contenido: base64Texto(version) },
      ...(wifi.ssid.trim() ? [{ ruta: 'wifi_usb.json', contenido: base64Texto(JSON.stringify({ redes: [{ ssid: wifi.ssid, clave: wifi.clave }] })) }] : []),
    ]
    const todos = [...archivos, ...extra]
    for (const [i, archivo] of todos.entries()) {
      await consola.escribirArchivo(archivo.ruta, archivo.contenido)
      avance((i + 1) / todos.length)
    }
    registro('Reiniciando el Stick…')
    await consola.escribir('import machine\r\nmachine.reset()\r\n\x04').catch(() => {})
    return identificador
  } finally {
    await consola.cerrar()
  }
}

const PASOS = [
  { id: 'micropython', texto: 'Instalar MicroPython' },
  { id: 'reconectar', texto: 'Volver a elegir el Stick' },
  { id: 'firmware', texto: 'Copiar T-MO y ligarlo a tu cuenta' },
]

export default function InstalarStick({ onCerrar }) {
  const cliente = useQueryClient()
  const [paso, setPaso] = useState('inicio') // inicio · micropython · reconectar · firmware · listo
  const [avance, setAvance] = useState(0)
  const [lineas, setLineas] = useState([])
  const [error, setError] = useState('')
  const [identificador, setIdentificador] = useState('')
  const [wifi, setWifi] = useState({ ssid: '', clave: '' })
  const wifiValido = !wifi.ssid.trim() || !wifi.clave || wifi.clave.length >= 8
  const ocupado = useRef(false)
  const registro = (t) => setLineas((l) => [...l.slice(-40), t])
  const ayuda = { avance: setAvance, registro }

  const fallo = (e) => {
    ocupado.current = false
    if (e?.name === 'NotFoundError') { setError(''); return } // se cerró la ventana de elegir puerto
    setError(e?.message || 'No se pudo instalar.')
  }

  const empezar = async () => {
    if (ocupado.current) return
    setError('')
    try {
      const puerto = await elegirPuerto()
      ocupado.current = true
      setPaso('micropython'); setAvance(0); setLineas([])
      await instalarMicroPython(puerto, ayuda)
      // MicroPython usa otro USB que el modo de descarga: el navegador pide elegir el puerto de nuevo
      await dormir(2500)
      ocupado.current = false
      setPaso('reconectar')
    } catch (e) { fallo(e) }
  }

  const continuar = async () => {
    if (ocupado.current) return
    setError('')
    try {
      const puerto = await elegirPuerto()
      ocupado.current = true
      setPaso('firmware'); setAvance(0)
      const id = await copiarFirmware(puerto, wifi, ayuda)
      setIdentificador(id)
      await cliente.invalidateQueries({ queryKey: ['mi-agente'] })
      ocupado.current = false
      setPaso('listo')
    } catch (e) { fallo(e) }
  }

  const indice = PASOS.findIndex((p) => p.id === paso)
  const cerrar = () => { if (!ocupado.current) onCerrar() }

  return (
    <Modal titulo="Instalar en un Stick nuevo" ancho={560} onCerrar={cerrar}>
      {paso === 'inicio' && (
        <>
          <p>Conecta el StickS3 a esta computadora con un cable USB de datos. El instalador:</p>
          <ol className="vincular-pasos">
            <li>Borra el Stick e instala MicroPython.</li>
            <li>Copia el firmware de T-MO y lo liga a tu cuenta, sin código.</li>
            <li>Le pone una red Wi-Fi si la escribes (opcional) y lo reinicia.</li>
          </ol>
          <p className="nota">Se borra todo lo que tenga el Stick. Tarda unos 2 minutos; no lo desconectes mientras tanto.</p>
        </>
      )}

      {paso !== 'inicio' && paso !== 'listo' && (
        <ol className="instalar-pasos aparece">
          {PASOS.map((p, i) => (
            <li key={p.id} className={i < indice ? 'hecho' : i === indice ? 'actual' : ''}>
              {i < indice ? <CheckCircle2 size={16} /> : i === indice && paso !== 'reconectar'
                ? <LoaderCircle className="giro" size={16} /> : <span className="num">{i + 1}</span>}
              {p.texto}
            </li>
          ))}
        </ol>
      )}

      {(paso === 'micropython' || paso === 'firmware') && (
        <div className="instalar-avance aparece" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(avance * 100)}>
          <span style={{ '--ancho': `${Math.round(avance * 100)}%` }} />
        </div>
      )}

      {paso === 'reconectar' && (
        <>
          <p className="aparece">MicroPython quedó instalado y el Stick se reinició. Si quieres, escribe una red Wi-Fi para que se conecte al terminar; después pulsa <b>Continuar</b> y vuelve a elegirlo en la lista: ahora aparece con otro nombre.</p>
          <div className="frm aparece">
            <label className="w">Red Wi-Fi (opcional)
              <input value={wifi.ssid} maxLength={32} placeholder="Nombre de la red de 2.4 GHz" onChange={(e) => setWifi({ ...wifi, ssid: e.target.value })} />
            </label>
            {wifi.ssid.trim() && (
              <label className="w aparece-arriba">Contraseña
                <input type="password" value={wifi.clave} maxLength={63} autoComplete="new-password" placeholder="Vacía si la red es abierta"
                  onChange={(e) => setWifi({ ...wifi, clave: e.target.value })} />
              </label>
            )}
          </div>
          <p className="sub">Solo redes de 2.4 GHz. Si la dejas vacía, recibirá las redes de la computadora al conectarlo por USB a una que tenga el programa de T-MO, o puedes agregarlas en «Mis dispositivos».</p>
          {!wifiValido && <p className="nota red-aviso error">La contraseña de una red Wi-Fi tiene al menos 8 caracteres.</p>}
        </>
      )}

      {paso === 'listo' && (
        <div className="instalar-listo escala-entrada">
          <CheckCircle2 size={36} />
          <p><b>Stick {identificador} instalado y ligado a tu cuenta.</b></p>
          <p className="sub">{wifi.ssid.trim()
            ? `Se conectará a «${wifi.ssid}» en unos segundos y aparecerá conectado aquí.`
            : 'Le falta una red Wi-Fi: conéctalo por USB a una computadora con el programa de T-MO para que reciba sus redes.'}</p>
        </div>
      )}

      {lineas.length > 0 && paso !== 'listo' && <p className="sub instalar-linea" role="status">{lineas.at(-1)}</p>}
      {error && <p className="nota red-aviso error" role="alert">{error}</p>}

      <div className="acciones">
        {paso === 'inicio' && <>
          <button type="button" className="btn ghost" onClick={cerrar}>Cancelar</button>
          <button type="button" className="btn" onClick={empezar}><Usb size={16} /> Conectar e instalar</button>
        </>}
        {paso === 'micropython' && error && <button type="button" className="btn" onClick={empezar}>Intentar de nuevo</button>}
        {(paso === 'reconectar' || (paso === 'firmware' && error)) &&
          <button type="button" className="btn" disabled={!wifiValido} onClick={continuar}><Cpu size={16} /> {error ? 'Intentar de nuevo' : 'Continuar'}</button>}
        {paso === 'listo' && <button type="button" className="btn" onClick={onCerrar}>Listo</button>}
      </div>
    </Modal>
  )
}
