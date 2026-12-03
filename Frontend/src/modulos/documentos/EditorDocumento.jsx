// Librerías
import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { CalendarPlus, Download, LoaderCircle, Save, Send } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { MINUTAS_DEL_PROYECTO, REUNIONES_DEL_PROYECTO } from '../api'

// Componentes
import TextoAviso from '../TextoAviso'
import { useCruce } from '../presenciaLista'
import { aviso } from '../../componentes/aviso'
import EditorConFormato from '../../componentes/EditorConFormato'
import EditorWord from '../../componentes/EditorWord'
import Encabezado from '../../componentes/Encabezado'
import ErrorCampo from '../../componentes/ErrorCampo'
import SelectorFecha from '../../componentes/SelectorFecha'

// Utilidades
import { aLocal, deLocal, fechaCorta, fechaHora, fechaLarga, hora, hoyIso } from '../../utilidades/formato'
import { limpiarHtml, textoDe } from '../../utilidades/html'
import { invalido, useErrores } from '../../utilidades/validacion'
import { obligatorio } from '../../utilidades/reglas'
import { precargarWord, subirDocx } from '../../utilidades/word'

// Archivos del módulo
import Documento from './Documento'
import { TIPOS } from './tipos'
import { descargarPdf, descargarPdfBorrador } from './descargas'
import Selector from '../../componentes/Selector'
import { Interruptor } from '../../componentes/BarraFiltros'
import FormReunion from '../calendario/FormReunion'
import { useMiembros } from '../../conexion/consultas'
import { useRol } from '../../layout/proyectoActivo'

// Campo de la plantilla de minuta donde se anota la próxima reunión: junto a él se puede agendar en el calendario
const PROXIMA = /pr[oó]xima\s+reuni[oó]n/i
const claveReunion = (r) => `${r.fecha}T${hora(r.hora)}`

// Valores iniciales del formulario
const inicialDe = (plantilla) =>
  Object.fromEntries((plantilla?.campos ?? []).filter((c) => c.contenido).map((c) => [c.clave, c.contenido]))

// Crea o edita un reporte o minuta
export default function EditorDocumento({ tipo, documento, plantillas, equipos, proyecto, autor, onSalir, onGuardado }) {
  const t = TIPOS[tipo]
  const [v, setV] = useState(() => ({
    fechaInicio: aLocal(documento?.fecha_inicio),
    plantilla: documento?.plantilla_documento ?? plantillas[0]?.id,
    nombre: documento?.nombre ?? '',
    descripcion: documento?.descripcion ?? '',
    equipo: documento?.equipo ?? equipos[0]?.id,
    contenido: documento?.contenido ?? inicialDe(plantillas[0]),
  }))
  // Si hay plantillas Word, el motor y sus .docx se cargan en reposo: elegir una ya no espera la descarga
  useEffect(() => {
    const words = plantillas.filter((p) => p.archivo).map((p) => p.archivo)
    if (!words.length) return undefined
    const cargar = () => precargarWord(words)
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(cargar, { timeout: 1500 })
      return () => window.cancelIdleCallback?.(id)
    }
    const id = setTimeout(cargar, 300)
    return () => clearTimeout(id)
  }, [plantillas])
  const [pestana, setPestana] = useState('redactar')
  const [descargando, setDescargando] = useState('') // '' | 'borrador' | 'guardado'
  const cruce = useCruce(`${pestana}-${v.plantilla}`) // redactar ↔ vista previa, u otra plantilla: cruce suave
  const [agendando, setAgendando] = useState(null) // datos iniciales de la próxima reunión
  const esLider = useRol() === 'lider'
  const miembros = useMiembros(proyecto.id)
  const { data: reuniones = [] } = useQuery({
    queryKey: ['reuniones', proyecto.id], queryFn: () => api(REUNIONES_DEL_PROYECTO(proyecto.id)), enabled: tipo === 'minuta',
  })
  // Próxima reunión: una semana después de la elegida (o de hoy), con su mismo título, hora y participantes
  const agendarProxima = (campo) => {
    const actual = reuniones.find((r) => claveReunion(r) === v.fechaInicio)
    const base = new Date(`${actual?.fecha ?? hoyIso()}T12:00:00`)
    base.setDate(base.getDate() + 7)
    const fecha = [base.toISOString().slice(0, 10), hoyIso()].sort().at(-1)
    setAgendando({
      fecha,
      inicial: {
        titulo: actual ? `Seguimiento: ${actual.titulo}`.slice(0, 150) : v.nombre.trim() ? `Seguimiento: ${v.nombre.trim()}` : '',
        hora: actual ? hora(actual.hora) : '10:00', modalidad: actual?.modalidad ?? 'presencial',
        notas: textoDe(v.contenido[campo.clave] ?? ''), participantes: actual?.participantes ?? [],
      },
    })
  }
  const word = useRef(null)
  const plantilla = plantillas.find((p) => p.id === v.plantilla)
  // Se revisa al salir de cada campo y en vivo después del primer error
  const revisar = () => ({
    nombre: obligatorio(v.nombre, 'Escribe un título para el documento.'),
    equipo: !v.equipo ? 'Este proyecto aún no tiene equipos.' : '',
    fechaInicio: tipo === 'minuta' && !v.fechaInicio ? 'Elige la reunión de la minuta.' : '',
    contenido: plantilla && !plantilla.archivo && !plantilla.campos.some((c) => textoDe(v.contenido[c.clave]))
      ? 'Escribe al menos uno de los campos del documento.' : '',
  })
  // Descargar no guarda nada: solo se revisa lo que necesita el archivo (título y equipo)
  const revisarDescarga = () => {
    const { nombre, equipo } = revisar()
    return { nombre, equipo }
  }
  const { errores, validar, limpiar, deApi, formulario } = useErrores(revisar)
  const equipo = equipos.find((e) => e.id === v.equipo)
  const meta = [proyecto.nombre, equipo?.nombre, fechaLarga(documento?.fecha_registro ?? hoyIso()), autor,
    v.fechaInicio && `Reunión: ${fechaHora(deLocal(v.fechaInicio))}`].filter(Boolean).join(', ')

  const cambiar = (campo, valor) => {
    setV((previo) => ({ ...previo, [campo]: valor }))
    limpiar(campo)
  }

  // Al cambiar de plantilla, los campos vacíos toman el contenido inicial de la nueva
  const elegirPlantilla = (p) => {
    setV((previo) => {
      const contenido = { ...inicialDe(p) }
      for (const [clave, valor] of Object.entries(previo.contenido)) if (textoDe(valor)) contenido[clave] = valor
      return { ...previo, plantilla: p.id, contenido }
    })
  }

  // El .docx que se edita: el del documento si ya es de esa plantilla; si no, una copia del de la plantilla
  const documentoWord = plantilla?.archivo
    && (documento?.archivo && documento.plantilla_documento === plantilla.id ? documento.archivo : plantilla.archivo)

  const guardar = useMutation({
    mutationFn: async () => {
      // Solo se guardan los campos de la plantilla elegida, con el HTML ya limpio
      const contenido = Object.fromEntries(plantilla.campos
        .filter((c) => textoDe(v.contenido[c.clave]))
        .map((c) => [c.clave, limpiarHtml(v.contenido[c.clave])]))
      const archivo = plantilla.archivo ? await subirDocx(await word.current.exportar(), v.nombre) : null
      const datos = { nombre: v.nombre.trim(), descripcion: v.descripcion.trim() || null, equipo: v.equipo,
        plantilla_documento: v.plantilla, contenido, archivo,
        ...(tipo === 'minuta' ? { fecha_inicio: deLocal(v.fechaInicio) } : {}) }
      return documento ? api(t.api.detalle(documento.id), { metodo: 'PATCH', datos }) : api(t.api.crear, { metodo: 'POST', datos })
    },
    onError: (e) => deApi(e, { nombre: 'nombre', equipo: 'equipo', fecha_inicio: 'fechaInicio', contenido: 'contenido' }),
  })

  // Guardar y salir: lo de siempre. El aviso y la salida van aquí para que «Guardar y descargar PDF» pueda esperar al PDF.
  const publicar = async () => {
    if (!validar(revisar())) return
    try {
      await guardar.mutateAsync()
    } catch {
      return // deApi ya marcó el campo que falló
    }
    aviso(documento ? t.actualizado : t.publicado)
    onGuardado()
  }

  // Descargar el PDF sin guardar: con Word se convierte el borrador que se ve; sin Word se arma con los datos del formulario
  const descargarBorrador = async () => {
    if (!validar(revisarDescarga())) return
    setDescargando('borrador')
    try {
      if (plantilla?.archivo) await descargarPdfBorrador(await word.current.exportar(), v.nombre.trim(), v.equipo)
      else await descargarPdf(tipo, { nombre: v.nombre.trim(), contenido: v.contenido }, { meta, campos: plantilla?.campos })
    } catch (e) {
      aviso(e.message)
    } finally {
      setDescargando('')
    }
  }

  // Guardar como siempre y, ya guardado, descargar su PDF: el del servidor con Word o el del navegador con campos
  const guardarYDescargar = async () => {
    if (!validar(revisar())) return
    let guardado
    try {
      guardado = await guardar.mutateAsync()
    } catch {
      return // deApi ya marcó el campo que falló
    }
    aviso(documento ? t.actualizado : t.publicado)
    setDescargando('guardado')
    try {
      await descargarPdf(tipo, guardado, { meta, campos: plantilla?.campos })
    } catch (e) {
      aviso(`Se guardó el documento, pero no se pudo descargar el PDF: ${e.message}`)
    } finally {
      setDescargando('')
    }
    onGuardado()
  }
  const ocupado = guardar.isPending || !!descargando

  return (
    <>
      <Encabezado titulo={documento ? t.editar : t.nuevo} sub="Elige una plantilla, redacta cada campo y revisa cómo quedará">
        <button className="btn ghost" onClick={onSalir}>Cancelar</button>
      </Encabezado>

      <div className="grid editor llena aparece">
        <div className="card columna editor-form" {...formulario}>
          <div className="frm c1 doc-sin-margen">
            <label>Plantilla
              <Selector value={v.plantilla ?? ''} onChange={(e) => elegirPlantilla(plantillas.find((p) => p.id === Number(e.target.value)))}>
                {plantillas.map((p) => (
                  <option key={p.id} value={p.id}>{p.nombre}, {p.archivo ? 'Documento Word' : `${p.campos.length} campos`}</option>
                ))}
              </Selector>
            </label>
            <label>Título *
              <input value={v.nombre} maxLength={150} placeholder={t.ejemplo}
                onChange={(e) => cambiar('nombre', e.target.value)} {...invalido(errores, 'nombre')} />
              <ErrorCampo campo="nombre" errores={errores} />
            </label>
            <label>Descripción corta
              <input value={v.descripcion} onChange={(e) => cambiar('descripcion', e.target.value)} />
            </label>
            <label>Equipo *
              <Selector value={v.equipo ?? ''} onChange={(e) => cambiar('equipo', Number(e.target.value))}>
                {equipos.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
              </Selector>
              <ErrorCampo campo="equipo" errores={errores} />
            </label>
            {tipo === 'minuta' && (
              <ReunionDeMinuta proyecto={proyecto} minutaId={documento?.id} valor={v.fechaInicio}
                onElegir={(valor) => cambiar('fechaInicio', valor)} />
            )}
            <ErrorCampo campo="fechaInicio" errores={errores} />
          </div>

          <div className="pie-form">
            <button className="btn doc-ancho" disabled={ocupado} aria-busy={guardar.isPending} onClick={publicar}>
              {documento ? <Save size={16} aria-hidden="true" /> : <Send size={16} aria-hidden="true" />}
              {guardar.isPending ? 'Guardando…' : documento ? 'Guardar cambios' : 'Publicar para el equipo'}
            </button>
            <button className="btn sec doc-ancho" disabled={ocupado} aria-busy={descargando === 'borrador'} onClick={descargarBorrador}>
              {descargando === 'borrador' ? <LoaderCircle className="giro" size={16} aria-hidden="true" />
                : <Download size={16} aria-hidden="true" />}
              {descargando === 'borrador' ? 'Preparando el PDF…' : 'Descargar PDF'}
            </button>
            <button className="btn ghost doc-ancho" disabled={ocupado} aria-busy={descargando === 'guardado'} onClick={guardarYDescargar}>
              {descargando === 'guardado' ? <LoaderCircle className="giro" size={16} aria-hidden="true" />
                : <Download size={16} aria-hidden="true" />}
              {descargando === 'guardado' ? 'Preparando el PDF…' : 'Guardar y descargar PDF'}
            </button>
            <p className="error" role="alert"><TextoAviso texto={errores.general ?? errores.contenido} /></p>
          </div>
        </div>

        {documentoWord ? <EditorWord documento={documentoWord} ref={word} /> : (
          <div className="card columna">
            <div className="chips">
              <Interruptor className="interruptor-blanco chico" pestanas etiqueta="Vista del documento" valor={pestana} onCambio={setPestana}
                opciones={[{ valor: 'redactar', etiqueta: 'Redactar' }, { valor: 'final', etiqueta: 'Vista previa' }]} />
            </div>
            <div className={`desplaza ${cruce}`}>
              {pestana === 'redactar' ? plantilla?.campos.map((c) => (
                <div key={`${v.plantilla}-${c.clave}`} className="doc-bloque">
                  <p className="doc-etiqueta">{c.etiqueta}</p>
                  <EditorConFormato etiqueta={c.etiqueta} valor={v.contenido[c.clave] ?? ''}
                    onChange={(html) => cambiar('contenido', { ...v.contenido, [c.clave]: html })} />
                  {tipo === 'minuta' && PROXIMA.test(c.etiqueta) && (
                    <button type="button" className="btn ghost chico agendar-proxima" onClick={() => agendarProxima(c)}>
                      <CalendarPlus size={15} /> {esLider ? 'Agendar en el calendario' : 'Proponer en el calendario'}
                    </button>
                  )}
                </div>
              )) : (
                <div className="paper">
                  <Documento plantilla={plantilla} nombre={v.nombre} meta={meta} contenido={v.contenido} />
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      {agendando && (
        <FormReunion fechaInicial={agendando.fecha} inicial={agendando.inicial} proyectoId={proyecto.id} miembros={miembros.lista}
          esLider={esLider} onCerrar={() => setAgendando(null)} />
      )}
    </>
  )
}

// Reunión de la minuta, en su propia sección: se elige el día y luego la reunión en un select (solo aprobadas; las que
// ya tienen minuta aparecen deshabilitadas). Si ese día hay una sola reunión disponible, se elige sola.
function ReunionDeMinuta({ proyecto, minutaId, valor, onElegir }) {
  const { data: reuniones = [] } = useQuery({
    queryKey: ['reuniones', proyecto.id],
    queryFn: () => api(REUNIONES_DEL_PROYECTO(proyecto.id)),
  })
  const { data: minutas = [] } = useQuery({
    queryKey: ['documentos', 'minuta', proyecto.id, false],
    queryFn: () => api(MINUTAS_DEL_PROYECTO(proyecto.id, false)),
  })
  const aprobadas = reuniones.filter((r) => r.estado === 'aprobada')
  const ocupadas = new Set(minutas.filter((m) => m.id !== minutaId && m.fecha_inicio).map((m) => aLocal(m.fecha_inicio)))
  // Día inicial: el de la minuta o el de la reunión más reciente que aún no tiene minuta
  const pendiente = [...aprobadas].filter((r) => r.fecha <= hoyIso() && !ocupadas.has(claveReunion(r)))
    .sort((a, b) => claveReunion(b).localeCompare(claveReunion(a)))[0]
  const [dia, setDia] = useState(valor ? valor.slice(0, 10) : '')
  const diaVisible = dia || pendiente?.fecha || hoyIso()
  const delDia = aprobadas.filter((r) => r.fecha === diaVisible).sort((a, b) => a.hora.localeCompare(b.hora))
  const libres = delDia.filter((r) => !ocupadas.has(claveReunion(r)))
  const unica = libres.length === 1 ? claveReunion(libres[0]) : ''
  // Al cambiar de día: si solo hay una reunión libre se elige; si no, se limpia la de otro día
  useEffect(() => {
    if (valor?.startsWith(diaVisible)) return
    if (unica || valor) onElegir(unica)
  }, [diaVisible, unica, valor, onElegir])
  // Días más cercanos al elegido que tienen reuniones sin minuta
  const distancia = (d) => Math.abs(new Date(d) - new Date(diaVisible))
  const cercanos = [...new Set(aprobadas.filter((r) => !ocupadas.has(claveReunion(r))).map((r) => r.fecha))]
    .sort((a, b) => distancia(a) - distancia(b)).slice(0, 4).sort()
  // Color de cada día con reuniones: gris si alguna falta de minuta, verde si todas la tienen
  const estados = {}
  for (const r of aprobadas) {
    if (!ocupadas.has(claveReunion(r))) estados[r.fecha] = 'sin-minuta'
    else estados[r.fecha] ??= 'con-minuta'
  }

  return (
    <fieldset className="seccion-form">
      <legend>Reunión</legend>
      <span className="lbl">Fecha de la reunión *</span>
      <SelectorFecha valor={diaVisible} estados={estados} onCambio={setDia} etiqueta="Elegir fecha de la reunión"
        leyenda={[['sin-minuta', 'Sin minuta'], ['con-minuta', 'Con minuta']]}
        titulos={{ 'con-minuta': 'Sus reuniones ya tienen minuta', 'sin-minuta': 'Hay reuniones sin minuta', ninguno: 'Sin reuniones aprobadas' }} />
      <label className="doc-mt-12">Reunión *
        <Selector value={valor?.startsWith(diaVisible) ? valor : ''} disabled={!delDia.length} onChange={(e) => onElegir(e.target.value)}>
          <option value="" disabled>{delDia.length ? 'Elige la reunión…' : 'Sin reuniones aprobadas ese día'}</option>
          {delDia.map((r) => {
            const tiene = ocupadas.has(claveReunion(r))
            return <option key={r.id} value={claveReunion(r)} disabled={tiene} data-detalle={tiene ? 'Ya tiene minuta' : 'Sin minuta'}>{hora(r.hora)}, {r.titulo}</option>
          })}
        </Selector>
      </label>
      {!delDia.length && cercanos.length > 0 && (
        <div className="row envuelve doc-gap-6 doc-mt-8">
          <span className="sub">Días con reuniones sin minuta:</span>
          {cercanos.map((d) => <button key={d} type="button" className="chip chico" onClick={() => setDia(d)}>{fechaCorta(d)}</button>)}
        </div>
      )}
    </fieldset>
  )
}
