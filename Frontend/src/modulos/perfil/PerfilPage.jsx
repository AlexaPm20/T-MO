// Librerías
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BadgeCheck, Camera, FolderKanban, KeyRound, LoaderCircle, Monitor, Moon, Sun, Trash2, UserRound } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { ARCHIVOS, PERFIL, PERFIL_CAMBIAR_PASSWORD } from '../api'

// Sesión y proyecto activo
import { useSesion } from '../../auth/contexto'
import { useProyectoActivo } from '../../layout/proyectoActivo'

// Componentes
import TextoAviso from '../TextoAviso'
import { useCruce } from '../presenciaLista'
import { aviso } from '../../componentes/aviso'
import { confirmar } from '../../componentes/confirmar'
import Encabezado from '../../componentes/Encabezado'
import ErrorCampo from '../../componentes/ErrorCampo'
import { Interruptor } from '../../componentes/BarraFiltros'

// Utilidades
import { ESTADOS_PROYECTO, iniciales, ROLES_PROYECTO } from '../../utilidades/formato'
import { invalido, useErrores } from '../../utilidades/validacion'
import { contrasena, obligatorio } from '../../utilidades/reglas'
import ReglasContrasena from '../../componentes/ReglasContrasena'
import { useTema } from '../../tema/contexto'

const TAMANO_FOTO = 5 * 1024 * 1024

// Mi perfil: foto, datos personales, mis proyectos con mi rol y cambio de contraseña
export default function PerfilPage() {
  const { usuario } = useSesion()

  return (
    <>
      <Encabezado className="perfil-encabezado" titulo="Mi perfil" sub="Tus datos, tus proyectos y la seguridad de tu cuenta">
        <Apariencia />
      </Encabezado>
      {/* En escritorio la rejilla llena el alto bajo la cabecera y solo «Mis proyectos» se desplaza por dentro */}
      <div className="perfil-pagina perfil-bento llena">
        <TarjetaPerfil usuario={usuario} />
        <DatosPersonales usuario={usuario} />
        <Contrasena />
        <MisProyectos />
      </div>
    </>
  )
}

// Guarda cambios del perfil y actualiza la sesión (la cabecera y el menú muestran el nombre y la foto al momento)
function useGuardarPerfil() {
  const cliente = useQueryClient()
  return useMutation({
    mutationFn: (datos) => api(PERFIL, { metodo: 'PATCH', datos }),
    onSuccess: (yo) => cliente.setQueryData(['yo'], yo),
  })
}

// Foto (se sube y se guarda al elegirla), nombre, correo y cuenta verificada
function TarjetaPerfil({ usuario }) {
  const guardar = useGuardarPerfil()
  const selector = useRef(null)
  const [subiendo, setSubiendo] = useState(false)
  const cruceFoto = useCruce(usuario.foto ?? '') // la foto nueva (o las iniciales) aparece con un desvanecido

  const cambiarFoto = async (archivo) => {
    if (!archivo) return
    if (!archivo.type.startsWith('image/')) return aviso('Elige una imagen (JPG, PNG o WebP).')
    if (archivo.size > TAMANO_FOTO) return aviso('La foto no puede pesar más de 5 MB.')
    setSubiendo(true)
    try {
      const datos = new FormData()
      datos.append('archivo', archivo); datos.append('carpeta', 'perfiles')
      const { url } = await api(ARCHIVOS, { metodo: 'POST', datos })
      await guardar.mutateAsync({ foto: url })
      aviso('Foto actualizada')
    } catch (e) {
      aviso(e.message)
    } finally {
      setSubiendo(false)
    }
  }
  const quitarFoto = async () => {
    if (await confirmar({ titulo: 'Quitar foto', mensaje: 'Se mostrarán tus iniciales en lugar de la foto.', aceptar: 'Quitar foto' })) {
      guardar.mutate({ foto: null }, { onSuccess: () => aviso('Foto quitada'), onError: (e) => aviso(e.message) })
    }
  }

  return (
    <section className="card perfil-tarjeta">
      <div className="perfil-foto">
        <span className={`av perfil-av ${cruceFoto}`} style={usuario.foto ? { backgroundImage: `url(${usuario.foto})` } : undefined} aria-hidden="true">
          {usuario.foto ? '' : iniciales(usuario.nombre_completo)}
        </span>
        <button type="button" className="perfil-camara" aria-label="Cambiar foto" title="Cambiar foto" disabled={subiendo}
          onClick={() => selector.current?.click()}>
          {subiendo ? <LoaderCircle className="gira" size={16} /> : <Camera size={16} />}
        </button>
        <input ref={selector} type="file" accept="image/*" hidden onChange={(e) => { cambiarFoto(e.target.files[0]); e.target.value = '' }} />
      </div>
      <div className="perfil-identidad">
        <h2>{usuario.nombre_completo}</h2>
        <p className="sub">{usuario.correo}</p>
        <div className="row envuelve" style={{ gap: 6 }}>
          {usuario.correo_verificado && <span className="tag ok"><BadgeCheck size={13} /> Correo verificado</span>}
          <span className="tag">Cuenta {usuario.estado}</span>
        </div>
      </div>
      {usuario.foto && (
        <button className="btn ghost chico peligro-suave escala-entrada" onClick={quitarFoto} disabled={guardar.isPending} aria-busy={guardar.isPending}><Trash2 size={16} /> Quitar foto</button>
      )}
    </section>
  )
}

// Nombre y apellidos; el correo es el usuario de acceso y no se cambia aquí
function DatosPersonales({ usuario }) {
  const guardar = useGuardarPerfil()
  const inicial = { nombre_pila: usuario.nombre_pila, pri_ape: usuario.pri_ape, seg_ape: usuario.seg_ape ?? '' }
  const [v, setV] = useState(inicial)
  const { errores, validar, limpiar, deApi } = useErrores()
  const cambiar = (campo) => (e) => { setV({ ...v, [campo]: e.target.value }); limpiar(campo) }
  const cambiado = Object.keys(inicial).some((k) => v[k].trim() !== (inicial[k] ?? ''))

  const enviar = (e) => {
    e.preventDefault()
    if (!validar({
      nombre_pila: !v.nombre_pila.trim() ? 'Escribe tu nombre.' : '',
      pri_ape: !v.pri_ape.trim() ? 'Escribe tu primer apellido.' : '',
    })) return
    guardar.mutate({ nombre_pila: v.nombre_pila.trim(), pri_ape: v.pri_ape.trim(), seg_ape: v.seg_ape.trim() || null }, {
      onSuccess: (yo) => { setV({ nombre_pila: yo.nombre_pila, pri_ape: yo.pri_ape, seg_ape: yo.seg_ape ?? '' }); aviso('Datos actualizados') },
      onError: (e) => deApi(e, { nombre_pila: 'nombre_pila', pri_ape: 'pri_ape', seg_ape: 'seg_ape' }),
    })
  }

  return (
    <section className="card perfil-datos">
      <h3 className="perfil-titulo"><UserRound size={18} /> Datos personales</h3>
      <form onSubmit={enviar} noValidate>
        <div className="frm">
          <label className="w">Nombre(s) *<input value={v.nombre_pila} maxLength={80} onChange={cambiar('nombre_pila')} {...invalido(errores, 'nombre_pila')} />
            <ErrorCampo campo="nombre_pila" errores={errores} /></label>
          <label>Primer apellido *<input value={v.pri_ape} maxLength={80} onChange={cambiar('pri_ape')} {...invalido(errores, 'pri_ape')} />
            <ErrorCampo campo="pri_ape" errores={errores} /></label>
          <label>Segundo apellido<input value={v.seg_ape} maxLength={80} onChange={cambiar('seg_ape')} placeholder="Opcional" />
            <ErrorCampo campo="seg_ape" errores={errores} /></label>
          <label className="w">Correo<input value={usuario.correo} disabled />
            <span className="sub-campo">Es tu usuario para entrar; no se puede cambiar.</span></label>
        </div>
        <p className="error" role="alert"><TextoAviso texto={errores.general} /></p>
        <div className="acciones">
          {cambiado && <button type="button" className="btn ghost escala-entrada" onClick={() => setV(inicial)}>Descartar</button>}
          <button className="btn" disabled={!cambiado || guardar.isPending}>{guardar.isPending ? 'Guardando…' : 'Guardar cambios'}</button>
        </div>
      </form>
    </section>
  )
}

// Apariencia: tema claro, oscuro o el del sistema; la preferencia se guarda en este navegador
function Apariencia() {
  const { preferencia, tema, cambiarTema } = useTema()
  return (
    <div className="perfil-tema-cabecera">
      <span className="perfil-tema-etiqueta"><Sun size={16} aria-hidden="true" /> Apariencia</span>
      <Interruptor etiqueta="Tema de la interfaz" valor={preferencia} onCambio={cambiarTema} className="interruptor-tema"
        opciones={[
          { valor: 'claro', etiqueta: 'Claro', icono: Sun },
          { valor: 'oscuro', etiqueta: 'Oscuro', icono: Moon },
          { valor: 'sistema', etiqueta: 'Sistema', icono: Monitor },
        ]} />
      <span className="oculto" aria-live="polite">
        {preferencia === 'sistema' ? `Sigue el tema del sistema (ahora ${tema}).` : 'Se guarda en este navegador.'}
      </span>
    </div>
  )
}

// Cambio de contraseña: la actual y la nueva dos veces
function Contrasena() {
  const cliente = useQueryClient()
  const vacio = { actual: '', nueva: '', confirmar: '' }
  const [v, setV] = useState(vacio)
  const { usuario } = useSesion()
  const datosPersona = { nombre: usuario?.nombre_pila, apellido: usuario?.pri_ape, correo: usuario?.correo }
  // Se revisa al salir de cada campo y en vivo después del primer error; las reglas de la nueva están a la vista
  const revisar = () => ({
    actual: obligatorio(v.actual, 'Escribe tu contraseña actual.'),
    nueva: v.nueva && v.nueva === v.actual ? 'La nueva contraseña debe ser distinta de la actual.' : contrasena(v.nueva, datosPersona),
    confirmar: !v.confirmar ? 'Vuelve a escribir la nueva contraseña.' : v.confirmar !== v.nueva ? 'Las contraseñas no coinciden.' : '',
  })
  const { errores, validar, limpiar, deApi, formulario } = useErrores(revisar)
  const cambiar = (campo) => (e) => { setV({ ...v, [campo]: e.target.value }); limpiar(campo) }

  const guardar = useMutation({
    mutationFn: () => api(PERFIL_CAMBIAR_PASSWORD, { metodo: 'POST', datos: { actual: v.actual, nueva: v.nueva } }),
    onSuccess: () => {
      setV(vacio)
      cliente.invalidateQueries({ queryKey: ['yo'] })
      aviso('Contraseña actualizada')
    },
    onError: (e) => deApi(e, { actual: 'actual', nueva: 'nueva' }),
  })

  const enviar = (e) => {
    e.preventDefault()
    if (!validar(revisar())) return
    guardar.mutate()
  }

  return (
    <section className="card perfil-clave">
      <h3 className="perfil-titulo"><KeyRound size={18} /> Contraseña</h3>
      <form onSubmit={enviar} noValidate {...formulario}>
        <div className="frm">
          <label className="w">Contraseña actual *<input type="password" autoComplete="current-password" value={v.actual} onChange={cambiar('actual')}
            {...invalido(errores, 'actual')} />
            <ErrorCampo campo="actual" errores={errores} /></label>
          <label className="w">Nueva contraseña *<input type="password" autoComplete="new-password" value={v.nueva} onChange={cambiar('nueva')}
            aria-describedby="reglas-nueva" {...invalido(errores, 'nueva')} />
            <ErrorCampo campo="nueva" errores={errores} /></label>
          <label className="w">Confirmar nueva contraseña *<input type="password" autoComplete="new-password" value={v.confirmar}
            onChange={cambiar('confirmar')} {...invalido(errores, 'confirmar')} />
            <ErrorCampo campo="confirmar" errores={errores} /></label>
          <ReglasContrasena id="reglas-nueva" clave={v.nueva} confirmar={v.confirmar} datos={datosPersona} />
        </div>
        <p className="error" role="alert"><TextoAviso texto={errores.general} /></p>
        <div className="acciones">
          <button className="btn" disabled={guardar.isPending} aria-busy={guardar.isPending}>{guardar.isPending ? 'Cambiando…' : 'Cambiar contraseña'}</button>
        </div>
      </form>
    </section>
  )
}

// Proyectos en los que participo, con mi rol y su avance; al elegir uno pasa a ser el activo
function MisProyectos() {
  const { proyectos = [], proyecto, setProyectoId } = useProyectoActivo()
  const navegar = useNavigate()
  const lidero = proyectos.filter((p) => p.mi_rol === 'lider').length
  const abrir = (p) => { setProyectoId(p.id); navegar(p.mi_rol === 'lider' ? '/dashboard' : '/actividades') }
  const avance = (p) => `${Math.round(Number(p.avance) || 0)}%`

  return (
    <section className="card perfil-mis-proyectos">
      <div className="row entre envuelve">
        <h3 className="perfil-titulo" id="perfil-mis-proyectos-titulo"><FolderKanban size={18} /> Mis proyectos</h3>
        <span className="sub">{proyectos.length} proyecto(s) · líder en {lidero}</span>
      </div>
      {proyectos.length ? (
        // Enfocable para desplazarla con el teclado cuando es más larga que su espacio
        <ul className="perfil-proyectos desplaza" tabIndex={0} aria-labelledby="perfil-mis-proyectos-titulo">
          {proyectos.map((p) => (
            <li key={p.id}>
              <button type="button" className={p.id === proyecto?.id ? 'activo' : ''} onClick={() => abrir(p)}>
                <span className="flex1 archivo-texto">
                  <b>{p.nombre}</b>
                  <small>{ESTADOS_PROYECTO[p.estado] ?? p.estado}{p.archivado ? ' · archivado' : ''}{p.id === proyecto?.id ? ' · proyecto activo' : ''}</small>
                </span>
                <span className="perfil-avance" title="Avance">
                  <i style={{ width: avance(p) }} />
                </span>
                <span className="sub perfil-porcentaje">{avance(p)}</span>
                <span className={`tag${p.mi_rol === 'lider' ? ' p' : ''}`}>{ROLES_PROYECTO[p.mi_rol]}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="sub">Aún no participas en ningún proyecto.</p>}
    </section>
  )
}
