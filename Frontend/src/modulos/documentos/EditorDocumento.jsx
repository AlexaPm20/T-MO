// Librerías
import { useMutation, useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { MINUTAS_DEL_PROYECTO, REUNIONES_DEL_PROYECTO } from '../api'

// Componentes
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
import { subirDocx } from '../../utilidades/word'

// Archivos del módulo
import Documento from './Documento'
import { TIPOS } from './tipos'
import Selector from '../../componentes/Selector'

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
  const [pestana, setPestana] = useState('redactar')
  const { errores, validar, limpiar, deApi } = useErrores()
  const word = useRef(null)
  const plantilla = plantillas.find((p) => p.id === v.plantilla)
  const equipo = equipos.find((e) => e.id === v.equipo)
  const meta = [proyecto.nombre, equipo?.nombre, fechaLarga(documento?.fecha_registro ?? hoyIso()), autor,
    v.fechaInicio && `Reunión: ${fechaHora(deLocal(v.fechaInicio))}`].filter(Boolean).join(' · ')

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
    onSuccess: () => {
      aviso(documento ? t.actualizado : t.publicado)
      onGuardado()
    },
    onError: (e) => deApi(e, { nombre: 'nombre', equipo: 'equipo', fecha_inicio: 'fechaInicio', contenido: 'contenido' }),
  })

  const publicar = () => {
    if (!validar({
      nombre: !v.nombre.trim() ? 'Escribe un título para publicar.' : '',
      equipo: !v.equipo ? 'Este proyecto aún no tiene equipos.' : '',
      fechaInicio: tipo === 'minuta' && !v.fechaInicio ? 'Elige la reunión de la minuta.' : '',
      contenido: !plantilla.archivo && !plantilla.campos.some((c) => textoDe(v.contenido[c.clave]))
        ? 'Escribe al menos uno de los campos del documento.' : '',
    })) return
    guardar.mutate()
  }

  return (
    <>
      <Encabezado titulo={documento ? t.editar : t.nuevo} sub="Elige una plantilla, redacta cada campo y revisa cómo quedará">
        <button className="btn ghost" onClick={onSalir}>Cancelar</button>
      </Encabezado>

      <div className="grid editor llena">
        <div className="card columna editor-form">
          <div className="frm c1" style={{ marginTop: 0 }}>
            <label>Plantilla
              <Selector value={v.plantilla ?? ''} onChange={(e) => elegirPlantilla(plantillas.find((p) => p.id === Number(e.target.value)))}>
                {plantillas.map((p) => (
                  <option key={p.id} value={p.id}>{p.nombre} · {p.archivo ? 'Documento Word' : `${p.campos.length} campos`}</option>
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
            <button className="btn" style={{ width: '100%' }} disabled={guardar.isPending} onClick={publicar}>
              {guardar.isPending ? 'Guardando…' : documento ? 'Guardar cambios' : 'Publicar para el equipo'}
            </button>
            <p className="error" role="alert">{errores.general ?? errores.contenido}</p>
          </div>
        </div>

        {documentoWord ? <EditorWord documento={documentoWord} ref={word} /> : (
          <div className="card columna">
            <div className="chips">
              <button className="chip" aria-pressed={pestana === 'redactar'} onClick={() => setPestana('redactar')}>Redactar</button>
              <button className="chip" aria-pressed={pestana === 'final'} onClick={() => setPestana('final')}>Vista previa</button>
            </div>
            <div className="desplaza">
              {pestana === 'redactar' ? plantilla?.campos.map((c) => (
                <div key={`${v.plantilla}-${c.clave}`} style={{ marginBottom: 16 }}>
                  <p style={{ fontWeight: 600 }}>{c.etiqueta}</p>
                  <EditorConFormato etiqueta={c.etiqueta} valor={v.contenido[c.clave] ?? ''}
                    onChange={(html) => cambiar('contenido', { ...v.contenido, [c.clave]: html })} />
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
    </>
  )
}

// Reunión de la minuta: solo de reuniones aprobadas; verde si ya tiene minuta, gris si está disponible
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
  const clave = (r) => `${r.fecha}T${hora(r.hora)}`
  const ocupadas = new Set(minutas.filter((m) => m.id !== minutaId && m.fecha_inicio).map((m) => aLocal(m.fecha_inicio)))
  // Día inicial: el de la minuta o el de la reunión más reciente que aún no tiene minuta
  const pendiente = [...aprobadas].filter((r) => r.fecha <= hoyIso() && !ocupadas.has(clave(r))).sort((a, b) => clave(b).localeCompare(clave(a)))[0]
  const [dia, setDia] = useState(valor ? valor.slice(0, 10) : '')
  const diaVisible = dia || pendiente?.fecha || hoyIso()
  const delDia = aprobadas.filter((r) => r.fecha === diaVisible).sort((a, b) => a.hora.localeCompare(b.hora))
  // Días más cercanos al elegido que tienen reuniones sin minuta
  const distancia = (d) => Math.abs(new Date(d) - new Date(diaVisible))
  const cercanos = [...new Set(aprobadas.filter((r) => !ocupadas.has(clave(r))).map((r) => r.fecha))]
    .sort((a, b) => distancia(a) - distancia(b)).slice(0, 4).sort()
  // Color de cada día con reuniones: gris si alguna falta de minuta, verde si todas la tienen
  const estados = {}
  for (const r of aprobadas) {
    if (!ocupadas.has(clave(r))) estados[r.fecha] = 'sin-minuta'
    else estados[r.fecha] ??= 'con-minuta'
  }

  return (
    <div>
      <span className="lbl">Fecha de la reunión *</span>
      <SelectorFecha valor={diaVisible} estados={estados} onCambio={setDia} etiqueta="Elegir fecha de la reunión"
        leyenda={[['sin-minuta', 'Sin minuta'], ['con-minuta', 'Con minuta']]}
        titulos={{ 'con-minuta': 'Sus reuniones ya tienen minuta', 'sin-minuta': 'Hay reuniones sin minuta', ninguno: 'Sin reuniones aprobadas' }} />
      <div className="reuniones-dia" role="radiogroup" aria-label="Reuniones del día">
        {delDia.length ? delDia.map((r) => {
          const tiene = ocupadas.has(clave(r))
          return (
            <button key={r.id} type="button" role="radio" aria-checked={valor === clave(r)} disabled={tiene}
              className={`reunion-op ${tiene ? 'con-minuta' : 'sin-minuta'}`} onClick={() => onElegir(clave(r))}
              title={tiene ? 'Esta reunión ya tiene minuta' : 'Sin minuta: elígela para crearla'}>
              <b>{hora(r.hora)}</b> {r.titulo}
              <span>{tiene ? 'Con minuta' : 'Sin minuta'}</span>
            </button>
          )
        }) : (
          <>
            <p className="sub">Sin reuniones aprobadas ese día; las minutas solo se crean de reuniones.</p>
            {cercanos.length > 0 && (
              <div className="row envuelve" style={{ gap: 6 }}>
                <span className="sub">Días disponibles:</span>
                {cercanos.map((d) => <button key={d} type="button" className="chip chico" onClick={() => setDia(d)}>{fechaCorta(d)}</button>)}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
