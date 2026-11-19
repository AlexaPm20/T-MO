import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { BookOpen, Download } from 'lucide-react'
import { descargar } from '../../conexion/cliente'
import { aviso } from '../../componentes/aviso'
import Modal from '../../componentes/Modal'
import './dispositivo-guia.css'

export default function GuiaM5() {
  const [abierta, setAbierta] = useState(false)
  const descarga = useMutation({
    mutationFn: () => descargar('agente/m5/firmware/', 'TmoStickS3-Arduino.zip'),
    onError: (e) => aviso(e.message),
  })
  return (
    <section className="m5-preparacion" aria-label="Configurar M5StickS3">
      <h3>Prepara tu M5StickS3</h3>
      <p className="sub">Instala el firmware una vez y vincula tu cuenta con el código del dispositivo.</p>
      <div className="row envuelve">
        <button type="button" className="btn ghost" disabled={descarga.isPending} onClick={() => descarga.mutate()}>
          <Download size={16} />{descarga.isPending ? 'Descargando…' : 'Descargar firmware para Arduino'}
        </button>
        <button type="button" className="btn ghost" onClick={() => setAbierta(true)}><BookOpen size={16} /> Ver instrucciones</button>
      </div>
      {abierta && <Modal titulo="Configura tu M5StickS3" ancho={740} onCerrar={() => setAbierta(false)} className="m5-guia">
        <p className="sub">Necesitas tu M5StickS3, un cable USB de datos y una computadora. Prepara las descargas con internet antes de una exposición sin conexión.</p>
        <ol className="m5-pasos">
          <li><h3>Instala Arduino IDE</h3><p>Descarga e instala Arduino IDE desde su sitio oficial.</p>
            <a href="https://www.arduino.cc/en/software" target="_blank" rel="noreferrer">Descargar Arduino IDE</a></li>
          <li><h3>Descarga y extrae el firmware</h3><p>Usa el botón de esta pantalla y extrae el ZIP. Abre <code>TmoStickS3/TmoStickS3.ino</code> en Arduino IDE. Conserva <code>Certificado.h</code> en esa misma carpeta.</p></li>
          <li><h3>Agrega las placas M5Stack</h3><p>En Arduino IDE entra a Archivo → Preferencias y agrega esta dirección en «URLs adicionales del gestor de placas».</p>
            <code className="m5-url">https://static-cdn.m5stack.com/resource/arduino/package_m5stack_index.json</code>
            <p>Guarda, abre el Gestor de placas y busca M5Stack. Instala el paquete. La versión verificada para este firmware es 3.3.10.</p></li>
          <li><h3>Instala las bibliotecas</h3><p>En el Gestor de bibliotecas instala M5Unified 0.3.0, M5GFX 0.3.0, ArduinoJson 7.4.3 y WiFiManager 2.0.17. Son las versiones con las que se compiló este firmware.</p></li>
          <li><h3>Conecta el M5 y sube el programa</h3><p>Conecta el dispositivo por USB. En Herramientas selecciona M5StickS3, el puerto que aparece al conectarlo y PSRAM → QSPI PSRAM. Pulsa Subir y espera a que termine la escritura y verificación.</p>
            <p>El botón Verificar solo compila. Si la pantalla conserva el programa anterior, comprueba el puerto y vuelve a pulsar Subir. Si el puerto no aparece, revisa el cable de datos y la conexión USB.</p></li>
          <li><h3>Configura el Wi-Fi y la dirección de T-MO</h3><p>En el primer inicio el M5 muestra una red TMO-… y su contraseña temporal. Conecta tu computadora o celular a esa red y abre <code>http://192.168.4.1</code>. Elige tu Wi-Fi y escribe la dirección de T-MO.</p>
            <p>Usa la URL HTTPS del sitio público. En la exposición, usa la IP privada de la computadora que corre Django, por ejemplo <code>http://192.168.50.10:8000</code>, con el modo local habilitado por el administrador. Omite rutas como <code>/api</code>. Mantén B presionado para reabrir la configuración.</p>
            <p>Después de guardar, vuelve a tu Wi-Fi habitual y abre la misma instalación de T-MO que configuraste en el dispositivo.</p></li>
          <li><h3>Vincula tu cuenta</h3><p>En el M5 pulsa A para generar el código de ocho dígitos. En Agente inteligente → Mis dispositivos pulsa Vincular M5StickS3, introduce el código y elige un nombre. Vence a los cinco minutos. Espera la confirmación en el M5.</p></li>
          <li><h3>Selecciona el proyecto y habla</h3><p>Selecciona un proyecto en Proyectos. Mantén A mientras haces la pregunta y suelta para enviarla. Escucha la respuesta o léela en pantalla. B muestra la siguiente página y A detiene la lectura.</p>
            <p>Para ceder el M5 a otra persona, pulsa Desvincular. La nueva persona podrá generar otro código y vincular su cuenta.</p></li>
        </ol>
        <p className="nota">Para usarlo sin internet, el M5 y el servidor deben compartir una red local. Quien prepara la exposición debe descargar previamente los modelos de voz e IA y mantener el servidor encendido.</p>
        <a href="https://docs.m5stack.com/en/arduino/arduino_ide" target="_blank" rel="noreferrer">Consultar la guía oficial de M5Stack</a>
      </Modal>}
    </section>
  )
}
