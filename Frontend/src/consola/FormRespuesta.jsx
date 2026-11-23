// Librerías
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

// Conexión con el backend (API)
import { api } from '../conexion/cliente'

// Variables de la API (rutas del backend)
import { CONSOLA_BANCO, CONSOLA_RESPUESTA } from '../modulos/api'

// Componentes
import TextoAviso from '../modulos/TextoAviso'
import { aviso } from '../componentes/aviso'
import ErrorCampo from '../componentes/ErrorCampo'
import Modal from '../componentes/Modal'

// Utilidades
import { invalido, useErrores } from '../utilidades/validacion'
import { obligatorio } from '../utilidades/reglas'

// Crea o edita una respuesta fija del banco. Desde el registro («Enseñar») llega con la pregunta ya escrita.
export default function FormRespuesta({ respuesta, inicial = {}, onCerrar }) {
  const cliente = useQueryClient()
  const [v, setV] = useState(() => ({ pregunta: '', respuesta: '', activa: true, ...inicial, ...respuesta }))
  const revisar = () => ({
    pregunta: obligatorio(v.pregunta, 'Escribe la pregunta.'),
    respuesta: obligatorio(v.respuesta, 'Escribe la respuesta.'),
  })
  const { errores, validar, limpiar, deApi, formulario } = useErrores(revisar)
  const cambiar = (campo) => (e) => { setV({ ...v, [campo]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }); limpiar(campo) }

  const guardar = useMutation({
    mutationFn: () => {
      const datos = { pregunta: v.pregunta.trim(), respuesta: v.respuesta.trim(), activa: v.activa }
      return respuesta?.id ? api(CONSOLA_RESPUESTA(respuesta.id), { metodo: 'PATCH', datos }) : api(CONSOLA_BANCO, { metodo: 'POST', datos })
    },
    onSuccess: () => {
      cliente.invalidateQueries({ queryKey: ['consola'] })
      aviso(respuesta?.id ? 'Respuesta actualizada' : 'Respuesta agregada al banco: Tmo-T AI ya la usa')
      onCerrar()
    },
    onError: (e) => deApi(e, { pregunta: 'pregunta', respuesta: 'respuesta' }),
  })

  const enviar = (e) => {
    e.preventDefault()
    if (!validar(revisar())) return
    guardar.mutate()
  }

  return (
    <Modal titulo={respuesta?.id ? 'Editar respuesta' : 'Nueva respuesta del banco'} ancho={620} onCerrar={onCerrar}>
      <form onSubmit={enviar} noValidate {...formulario}>
        <div className="frm">
          <label className="w">Pregunta *
            <input value={v.pregunta} maxLength={300} autoFocus placeholder="Ej. ¿Quién creó T'MO?" onChange={cambiar('pregunta')} {...invalido(errores, 'pregunta')} />
            <ErrorCampo campo="pregunta" errores={errores} />
          </label>
          <label className="w">Respuesta *
            <textarea rows={5} value={v.respuesta} placeholder="Lo que Tmo-T AI contestará tal cual" onChange={cambiar('respuesta')} {...invalido(errores, 'respuesta')} />
            <ErrorCampo campo="respuesta" errores={errores} />
          </label>
          <label className="w chk-linea"><input type="checkbox" checked={v.activa} onChange={cambiar('activa')} /> Activa (Tmo-T AI la usa)</label>
          <p className="w nota" style={{ margin: 0 }}>
            Se responde cuando el mensaje es igual a la pregunta, sin importar acentos, mayúsculas ni signos. No sirve para acciones
            (crear o asignar actividades, confirmar o cancelar): esas siempre las atiende el agente.
          </p>
        </div>
        <p className="error" role="alert"><TextoAviso texto={errores.general} /></p>
        <div className="acciones">
          <button type="button" className="btn ghost" onClick={onCerrar}>Cancelar</button>
          <button className="btn" disabled={guardar.isPending} aria-busy={guardar.isPending}>{guardar.isPending ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </Modal>
  )
}
