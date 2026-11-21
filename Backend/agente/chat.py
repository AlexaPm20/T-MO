"""Chat de Tmo-T AI con herramientas autorizadas para la cuenta.

Para gastar los menos tokens posibles el modelo solo elige la tool y sus argumentos; no explora el proyecto ni
redacta la respuesta: se contesta con el «mensaje» que devuelve la tool. Lo que no necesita modelo se resuelve antes:

- Mensaje vacío (al abrir el chat): resumen_inicio.
- «sí» / «no» / «cancela» con una acción preparada: confirmar_accion / cancelar_accion.
- «sí» a una pregunta de continuar (reasignar, función distinta): se repite la tool con ese permiso.
- «repite» y «¿qué puedes hacer?»: respuesta fija del banco de memoria.
- Un mensaje igual a una pregunta del banco de respuestas de la consola (RespuestaBanco): su respuesta tal cual.
- Un mensaje igual a una frase aprendida de los likes (aprendizaje.py): consulta con sus argumentos e intención con
  la tool sin datos, para que pregunte lo que falta.
- Una sugerencia elegida, o un mensaje igual a un atajo del banco: su tool con argumentos fijos o su respuesta fija
  (sugerencias.py). Cada respuesta trae «sugerencias» con los siguientes pasos más comunes.

Al modelo solo se le mandan las tools de las intenciones que el banco reconoce en el mensaje (máximo 2), o la tool
que está a medias cuando faltaban datos. El chat puede recibir contexto e historial de una conversación guardada.

Cada mensaje queda en PreguntaAgente con cómo se resolvió (vía), para el dashboard y el registro de la consola.
"""
import json
import logging
import os
import re
import time
from types import SimpleNamespace
from contextvars import ContextVar

import httpx

from django.db.models import F
from django.utils import timezone

from basedatos.excepciones import traducir_errores

from . import aprendizaje, banco, guia, palabras_clave, permisos, proveedor_openai, puente, sugerencias, tools
from .puente import AgenteInactivo, IANoDisponible
from .interprete import DIAS, normalizar, proyectos_abiertos, proyectos_aproximados
from .models import AprendizajeAgente, PeticionAgente, PreguntaAgente, RespuestaBanco

registro = logging.getLogger(__name__)
canal_web = ContextVar('agente_canal_web', default=False)


def conversar_web(usuario, mensaje, contexto=None, sugerencia=None, canal=PreguntaAgente.Canal.WEB, historial=None,
                  aclara=None):
    token = canal_web.set(True)
    try:
        return conversar(usuario, mensaje, contexto, sugerencia, canal=canal, historial=historial, aclara=aclara)
    finally:
        canal_web.reset(token)

def _al_inicio(base, modismo):
    """Regex de palabras al inicio del mensaje: las fijas más los modismos del banco (banco_modismos.yaml)."""
    palabras = base + [re.escape(p) for p in banco.banco().get('modismos', {}).get(modismo, []) if p]
    return re.compile(r'^(' + '|'.join(sorted(set(palabras), key=len, reverse=True)) + r')\b')


SI = _al_inicio(['si', 'sip', 'claro', 'confirmo', 'confirmar', 'adelante', 'dale', 'ok', 'okay', 'va', 'de acuerdo',
                 'hazlo', 'correcto', 'esta bien', 'por favor', 'si por favor', 'si claro', 'envialo', 'mandalo',
                 'agendala', 'asignala', 'registralo', 'guardalo', 'proponla'], 'confirmar')
NO = _al_inicio(['no', 'nop', 'cancela', 'cancelar', 'cancelalo', 'olvidalo', 'mejor no', 'dejalo'], 'negar')
CANCELA = _al_inicio(['cancela', 'cancelar', 'cancelalo', 'olvidalo', 'dejalo'], 'cancelar')
RECHAZA_ACCION = re.compile(
    r'^(?:(?:yo )?no quiero (?:hacer|crear|generar|registrar|asignar|reasignar|agendar|programar|publicar|enviar|guardar)\b'
    r'|(?:ninguno |ninguna )?(?:yo )?no (?:estoy preguntando eso|pregunte eso|pedi eso|solicite eso)\b)'
)
REPITE = re.compile(r'^(repite|repitelo|otra vez|no te entendi|que dijiste)\b')
AYUDA = re.compile(r'\b(que puedes hacer|que sabes hacer|en que me ayudas|ayuda|que haces)\b')
# «¿Qué puedo hacer?», «¿puedo asignar actividades?», «¿tengo permiso para…?»: se responde según su rol en cada proyecto
QUE_PUEDO = re.compile(r'\b(que puedo hacer|que me dejas hacer|que me permites|cuales son mis permisos|mis permisos|'
                       r'que rol tengo|cual es mi rol|mi rol)\b')
PUEDO = re.compile(r'^(yo )?(puedo|podria|se puede|me dejas|me permites|tengo permiso( de| para)?)\b')
# Códigos que dejan la tool a medias: el siguiente mensaje completa sus argumentos
A_MEDIAS = {'datos_faltantes', 'ambiguo', 'ya_asignada', 'funcion_distinta', 'fecha_pasada', 'conflicto_horario',
            'invalido', 'sin_entregables'}
MAX_TOOLS = 2
MAX_HISTORIAL_IA = 200  # caracteres por mensaje previo que se mandan a la IA local
# Preguntas pendientes cuya respuesta es un texto libre: una petición nueva no las descarta
TEXTO_LIBRE = {'titulo', 'descripcion', 'mensaje', 'asunto', 'nombre', 'texto', 'comentario', 'motivo', 'contenido',
               'objetivos', 'respuesta', 'notas', 'detalle'}
CREACION_ACTIVIDAD = re.compile(r'\b(crea|cree|creo|crear|creame|creeme|nueva|nuevo|agrega|agregar|anade|registra|hacer|haz|'
                               r'hacerme|realiza|realizar|genera|generar|propon|proponer)\b'
                               r'(?:\s+\w+){0,3}?\s+(actividad|tarea)\b|\b(actividad|tarea) nueva\b|\bquiero (?:una |un )(?:actividad|tarea)\b')
PROYECTO_ACTIVO = re.compile(r'\bproyecto (?:activo|actual|que (?:esta|tengo) activo|en (?:el )?que '
                            r'(?:estoy|esta iniciada mi sesion))\b')
ESTE_PROYECTO = re.compile(r'\b(?:este|el mismo) proyecto\b')
TITULO_ACTIVIDAD = re.compile(r'\b(?:se llama(?:r[aá])?|llamad[ao]|con (?:el )?(?:nombre|t[ií]tulo))\s+[«"“]?([^\n»"”.!?]+)', re.I)
RESPONSABLE_DICTADO = re.compile(
    r'\b(?:as[ií]gna(?:sela|selo|la|lo|r)?|asignas\s+l[ao]|asigna\s+l[ao])\s+a\s+([^,.;!?\n]+)', re.I,
)
# Saludo solo (sin otra petición): «hola», «buenos días, T-MO», «qué onda», «oye, hola asistente»
SALUDO = re.compile(
    r'^(?:oye )?(?:(?:hola+|holi|hey|buenas|buen dia|(?:muy )?buenos dias|buenas tardes|buenas noches|que onda|que tal'
    r'|quiubo|quihubo|quiubole|saludos)(?: |$))+(?:(?:t-?mo(?:-?t)?(?: ai)?|asistente|agente)$)?'
)
SALUDOS_HORA = (('buenos dias', 'Buenos días'), ('buen dia', 'Buen día'), ('buenas tardes', 'Buenas tardes'),
                ('buenas noches', 'Buenas noches'))
# Una pregunta pendiente que se interrumpió con otra consulta se recuerda estos turnos más
TURNOS_PENDIENTE_PREVIO = 2
CREAR_ACTIVIDAD = re.compile(CREACION_ACTIVIDAD.pattern +
                             r'|\b(asigna|asignar|asignale|asignarle|reasigna|reasignar|reasignale|pasale|pasarle)\b'
                             r'(?:\s+\w+){0,3}?\s+(actividad|tarea)\b')
SISTEMA = ('Eres Tmo-T AI, el asistente de gestión de proyectos. Hoy es {dia} {fecha}. El usuario es {nombre} ({rol}). '
           'Responde siempre en español de México. Para cualquier petición sobre actividades, reuniones, avisos, '
           'plantillas, reportes, minutas, incidentes, presupuesto o avance, llama una de las tools con los datos que '
           'dio el usuario; no inventes ni adivines datos que no dijo, deja fuera los argumentos que no conozcas. '
           'Pasa fechas y horas tal como las dijo el usuario (por ejemplo «el jueves», «a las 4»). Si te piden algo '
           'fuera de eso y no es pedir ayuda con un bloqueo de trabajo, responde exactamente: «{fuera}»')
APOYO = ('Si el usuario está atorado con su trabajo, responde en máximo tres frases con una pregunta para entender el '
         'bloqueo o una sugerencia concreta, sin inventar datos del proyecto.')


def ollama(mensajes, herramientas):
    """Una llamada a /api/chat de Ollama a través del ESP puente. Regresa (mensaje, tokens de entrada, de salida)."""
    return puente.pedir(puente.cuerpo(mensajes, herramientas))


def ollama_directo(mensajes, herramientas, *, espera=None):
    if puente.pausada():
        raise IANoDisponible('IA en pausa por despliegue')
    espera = espera or float(os.getenv('IA_ESPERA_WEB', '55'))
    cuerpo = puente.cuerpo(mensajes, herramientas)
    cuerpo['options']['num_ctx'] = int(os.getenv('IA_CONTEXTO_WEB', '8192'))
    cuerpo['model'] = os.getenv('IA_MODELO_WEB') or cuerpo['model']
    puente.sin_razonamiento(cuerpo)
    retencion = os.getenv('IA_OLLAMA_KEEP_ALIVE', '10m').strip() or '10m'
    cuerpo['keep_alive'] = -1 if retencion == '-1' else retencion
    try:
        respuesta = httpx.post(
            os.environ['IA_OLLAMA_URL'].rstrip('/') + '/api/chat',
            json=cuerpo, timeout=httpx.Timeout(espera, connect=3),
        )
        respuesta.raise_for_status()
        datos = respuesta.json()
        return puente.limpiar(datos['message']), datos.get('prompt_eval_count', 0), datos.get('eval_count', 0)
    except (httpx.HTTPError, ValueError, KeyError) as error:
        raise IANoDisponible('Ollama no pudo interpretar la solicitud.') from error


def _proveedor():
    if canal_web.get():
        if os.getenv('IA_OLLAMA_URL', '').strip():
            return ollama_directo
        if os.getenv('IA_PROVEEDOR_WEB') == 'openai' and os.getenv('OPENAI_API_KEY', '').strip():
            return proveedor_openai.interpretar
    return ollama


def _esquemas(nombres):
    return [tools.TOOLS[n].esquema() for n in nombres if n in tools.TOOLS]


def _tools_para(texto):
    """Tools de las intenciones que mejor reconoce el banco en el mensaje (sin modelo; empates incluidos)."""
    # «Crea / nueva / agrega / asigna / reasigna … actividad o tarea» siempre es crear o asignar una actividad
    if CREAR_ACTIVIDAD.search(normalizar(texto)):
        return ['preparar_asignar_actividad']
    coincidencias = [c for c in banco.consultar(palabras=texto)['coincidencias'] if c['tipo'] == 'intencion']
    mejor = max((c['puntaje'] for c in coincidencias), default=0)
    nombres = []
    for c in (c for c in coincidencias if c['puntaje'] == mejor):
        tool = c['tool']
        if tool and tool not in nombres:
            nombres.append(tool)
    return nombres[:MAX_TOOLS]


def saludo(usuario, normal):
    """«¡Hola, Alexa!» o, si saludó según la hora, «Buenas tardes, Alexa.», con el nombre de pila de la cuenta."""
    nombre = (getattr(usuario, 'nombre_pila', '') or '').strip()
    hora = next((texto for clave, texto in SALUDOS_HORA if clave in normal), None)
    if hora:
        return f'{hora}, {nombre}.' if nombre else f'{hora}.'
    return f'¡Hola, {nombre}!' if nombre else '¡Hola!'


def _rol(usuario):
    return 'lider' if usuario.es_lider else 'miembro'


def _respuesta(texto, contexto, tokens=(0, 0), **extra):
    contexto = {k: v for k, v in {**contexto, 'ultima': texto}.items() if v not in (None, {}, [])}
    return {'respuesta': texto, 'contexto': contexto, 'tokens': {'entrada': tokens[0], 'salida': tokens[1]},
            **{k: v for k, v in extra.items() if v not in (None, [], {})}}


def _de_tool(nombre, argumentos, cuerpo, contexto, tokens=(0, 0)):
    """Convierte el resultado de una tool en respuesta del chat y actualiza la tool a medias o la acción."""
    contexto = {k: v for k, v in contexto.items() if k not in ('pendiente', 'accion')}
    if 'accion' in cuerpo:
        contexto['accion'] = cuerpo['accion']['id']
        contexto['pendiente'] = {'tool': nombre, 'argumentos': argumentos}
    elif cuerpo.get('codigo') in A_MEDIAS:
        # Campo por el que se preguntó (dato faltante o ambigüedad) y sus opciones: la respuesta del usuario lo llena
        que = (cuerpo.get('datos') or {}).get('que')
        falta = (cuerpo.get('faltantes') or [{}])[0].get('campo') or (que if que in argumentos else None)
        if nombre == 'preparar_asignar_actividad' and falta in {'responsable', 'fecha_limite'}:
            argumentos = {k: v for k, v in argumentos.items() if k != falta}
        if cuerpo.get('aviso_rol'):
            argumentos = {**argumentos, '_avisado': True}
        contexto['pendiente'] = {k: v for k, v in {
            'tool': nombre, 'argumentos': argumentos, 'falta': falta,
            'opciones': [{'id': o['id'], 'texto': o['texto']} for o in cuerpo.get('opciones') or []] if falta else None,
            'continuar': (cuerpo.get('datos') or {}).get('campo_para_continuar')}.items() if v not in (None, [])}
    resultado = _respuesta(cuerpo['mensaje'], contexto, tokens, tool=nombre, codigo=cuerpo.get('codigo'),
                           opciones=cuerpo.get('opciones'), accion=cuerpo.get('accion'), datos=cuerpo.get('datos'))
    # Para el registro y el aprendizaje (conversar las quita antes de responder)
    resultado['argumentos'] = aprendizaje.argumentos_publicos(argumentos)
    # En acciones basta con reconocer la intención: si la tool pidió un dato, entendió qué se quería hacer
    intencion = nombre in tools.TOOLS and tools.TOOLS[nombre].modifica and cuerpo.get('codigo') == 'datos_faltantes'
    resultado['tool_ok'] = bool(cuerpo.get('ok') or intencion)
    return resultado


def _registrar(usuario, mensaje, respuesta, tool, tokens):
    """Deja la consulta en el historial del agente con los tokens que usó (las acciones se registran al confirmarlas)."""
    with traducir_errores():
        PeticionAgente.objects.create(
            comando=mensaje[:500], accion=tool, tipo=PeticionAgente.Tipo.CONSULTAR, usuario=usuario,
            canal=PeticionAgente.Canal.WEB, estado=PeticionAgente.Estado.RESPONDIDA, respuesta=respuesta,
            tokens_entrada=tokens[0] or None, tokens_salida=tokens[1] or None)


def conversar(usuario, mensaje, contexto=None, sugerencia=None, canal=PreguntaAgente.Canal.WEB, historial=None,
              aclara=None):
    """Atiende un mensaje del chat (o la sugerencia elegida) con los permisos del usuario.
    «aclara»: id de una pregunta suya con dislike que este mensaje explica de otra forma; si se resuelve con una tool,
    se aprende la frase original. Regresa {respuesta, contexto, tokens, sugerencias, pregunta, …}."""
    inicio = time.monotonic()
    contexto = dict(contexto or {})
    a_medias = bool(contexto.get('pendiente') or contexto.get('accion'))
    original = _por_aclarar(usuario, aclara)
    if not canal_web.get() and not puente.activo():
        resultado = _respuesta(banco.error('agente_inactivo'), {}, codigo='agente_inactivo')
    else:
        resultado = _con_sugerencias(usuario, _conversar(usuario, mensaje, contexto, sugerencia, historial))
    resultado['via'] = via_de(resultado)
    argumentos = resultado.pop('argumentos', None)
    # Se puede aprender si una tool respondió bien a un mensaje escrito que no completaba una acción a medias
    aprendible = bool(resultado.pop('tool_ok', False) and resultado.get('tool') and (mensaje or '').strip()
                      and not a_medias)
    pregunta = _anotar(usuario, mensaje or sugerencia, resultado, canal, inicio,
                       argumentos=argumentos if aprendible else None, aclara=original)
    resultado['pregunta'] = pregunta.pk if pregunta else None
    if original and pregunta and aprendible:
        try:
            aprendido = aprendizaje.de_pregunta(pregunta, AprendizajeAgente.Origen.ACLARACION, frase=original.mensaje)
        except Exception:  # aprender nunca debe tumbar el chat
            registro.exception('No se pudo aprender la aclaración')
            aprendido = None
        if aprendido:
            resultado['aprendido'] = aprendizaje.resumen(aprendido)
            aprendizaje.disparar_variantes()
    resultado.pop('respuesta_banco', None)
    resultado.pop('aprendida', None)
    return resultado


def _por_aclarar(usuario, aclara):
    """Pregunta del mismo usuario con dislike que el mensaje aclara, o None."""
    try:
        pk = int(aclara)
    except (TypeError, ValueError):
        return None
    return PreguntaAgente.objects.filter(pk=pk, usuario=usuario,
                                         calificacion=PreguntaAgente.Calificacion.DISLIKE).first()


def via_de(resultado):
    """Cómo se resolvió el mensaje (PreguntaAgente.Via)."""
    Via = PreguntaAgente.Via
    codigo = resultado.get('codigo')
    if codigo == 'agente_inactivo':
        return Via.INACTIVO
    if codigo == 'ia_no_disponible':
        return Via.SIN_IA
    if resultado.get('respuesta_banco'):
        return Via.BANCO
    if resultado.get('aprendida') and not resultado.get('accion') and codigo not in A_MEDIAS:
        return Via.APRENDIDA
    if resultado.get('accion'):
        return Via.ACCION
    if codigo in A_MEDIAS:
        return Via.PREGUNTA
    if resultado.get('respuesta') == banco.error('fuera_de_alcance'):
        return Via.FUERA
    if resultado.get('atajo'):
        return Via.ATAJO
    if resultado.get('tool'):
        return Via.HERRAMIENTA
    if (resultado.get('tokens') or {}).get('salida'):
        return Via.IA
    return Via.FIJA


def _anotar(usuario, mensaje, resultado, canal, inicio, argumentos=None, aclara=None):
    """Guarda el mensaje en el registro de la consola y lo regresa; el resumen al abrir el chat (mensaje vacío) no
    cuenta. «argumentos» solo llega si la frase se puede aprender con un like."""
    if not (mensaje or '').strip():
        return None
    tokens = resultado.get('tokens') or {}
    try:
        return PreguntaAgente.objects.create(
            usuario=usuario, mensaje=mensaje.strip()[:500], respuesta=resultado.get('respuesta') or '',
            via=resultado['via'], tool=resultado.get('tool'), canal=canal,
            tokens_entrada=tokens.get('entrada') or 0, tokens_salida=tokens.get('salida') or 0,
            milisegundos=int((time.monotonic() - inicio) * 1000), respuesta_banco_id=resultado.get('respuesta_banco'),
            argumentos=argumentos, aclara=aclara)
    except Exception:  # el registro nunca debe tumbar el chat
        registro.exception('No se pudo registrar la pregunta del agente')
        return None


def respuesta_del_banco(mensaje):
    """Respuesta activa del banco de la consola cuya pregunta es igual al mensaje (sin acentos ni signos)."""
    normal = normalizar(mensaje or '')
    return RespuestaBanco.objects.filter(pregunta_normal=normal, activa=True).first() if normal else None


def _con_sugerencias(usuario, resultado):
    # Siguientes pasos solo cuando no se espera un «sí», una opción o un dato
    if not resultado.get('accion') and not resultado.get('opciones') and resultado.get('codigo') not in A_MEDIAS | {'sin_permiso'}:
        resultado['sugerencias'] = sugerencias.siguientes(usuario, resultado.get('tool') or 'cancelar_accion',
                                                          excluir={resultado.get('atajo')})
        if not resultado['sugerencias']:
            del resultado['sugerencias']
    return resultado


def _atajo(usuario, mensaje, hecho, contexto):
    """Atiende sin modelo un atajo del banco o una sugerencia elegida (0 tokens)."""
    if 'respuesta' in hecho:
        _registrar(usuario, mensaje, hecho['respuesta'], 'atajo', (0, 0))
        return _respuesta(hecho['respuesta'], contexto, atajo=hecho.get('atajo'))
    nombre, argumentos = hecho['tool'], hecho['argumentos']
    cuerpo, _ = tools.llamar(nombre, usuario, argumentos)
    sin_pendiente = {k: v for k, v in contexto.items() if k not in ('pendiente', 'accion')}
    resultado = _de_tool(nombre, argumentos, cuerpo, sin_pendiente)
    if not tools.TOOLS[nombre].modifica and cuerpo.get('ok'):
        _registrar(usuario, mensaje, cuerpo['mensaje'], nombre, (0, 0))
    return {**resultado, **({'atajo': hecho['atajo']} if hecho.get('atajo') else {})}


def _de_aprendida(usuario, mensaje, aprendida, contexto, proyecto):
    """Consulta: la tool con sus argumentos. Intención: la tool sin datos, para que pregunte lo que falta y prepare la
    acción con confirmación. En ambos casos con el proyecto activo si la tool lo admite; la tool aplica los permisos."""
    herramienta = tools.TOOLS[aprendida.tool]
    aprendizaje.contar_uso(aprendida)
    consulta = aprendida.tipo == AprendizajeAgente.Tipo.CONSULTA
    argumentos = dict(aprendida.argumentos or {}) if consulta else {}
    if proyecto and 'proyecto' in herramienta.propiedades:
        argumentos['proyecto'] = proyecto
    cuerpo, _ = tools.llamar(aprendida.tool, usuario, argumentos)
    sin_pendiente = {k: v for k, v in contexto.items() if k not in ('pendiente', 'accion')}
    resultado = _de_tool(aprendida.tool, argumentos, cuerpo, sin_pendiente)
    if consulta:
        if cuerpo.get('ok'):
            _registrar(usuario, mensaje, cuerpo['mensaje'], aprendida.tool, (0, 0))
        resultado['aprendida'] = True
    return resultado


def proyecto_mencionado(usuario, normal):
    candidatos = tools.proyectos_visibles(usuario).values_list('id', 'nombre')
    coincidencias = [(pk, normalizar(nombre)) for pk, nombre in candidatos
                     if f' {normalizar(nombre)} ' in f' {normal} ']
    longitud = max((len(nombre) for _, nombre in coincidencias), default=0)
    mejores = [pk for pk, nombre in coincidencias if len(nombre) == longitud]
    return mejores[0] if len(mejores) == 1 else None


def _pregunta_integrantes(normal):
    return bool(re.search(r'\b(quien(?:es)? (?:es )?(?:estamos|esta[n]?|participa[n]?|integra[n]?|forma[n]? parte)|'
                          r'(?:que|cuales|quienes) (?:son )?(?:los |mis )?(?:miembros|integrantes)|'
                          r'(?:dime|lista|muestrame) (?:los |mis )?(?:miembros|integrantes)|'
                          r'con quien (?:trabajo|trabajamos))\b', normal))


RECURSOS_BREVES = {
    'actividades': r'actividad(?:es)?|tareas?',
    'reportes': r'reportes?',
    'minutas': r'minutas?',
    'reuniones': r'reunion(?:es)?|(?:la )?agenda|(?:el )?calendario|eventos?',
    'invitaciones': r'invitacion(?:es)?',
    'incidentes': r'incidentes?',
    'presupuesto': r'presupuestos?',
    'gastos': r'gastos?',
    'proyectos': r'proyectos?',
    'avisos': r'avisos?|notificacion(?:es)?',
}
CONSULTA_BREVE = re.compile(
    r'(?:(?:dime|muestrame) )?(?:que hay en |(?:que )?(?:hay|tengo|tenemos) |que |(?:lista|muestra) )?'
    r'(?:(?:los|las|mis|algun|alguna|algunos|algunas) )?'
    + '(?:' + '|'.join(f'(?P<{nombre}>{patron})' for nombre, patron in RECURSOS_BREVES.items()) + ')'
    + r'(?: (?:hay|tengo|tenemos))?(?: (?:pendientes|registrad[ao]s|programad[ao]s))?'
      r'(?: en (?:este|el) proyecto(?: activo)?)?'
)
VENCIMIENTOS_SEMANA = re.compile(
    r'(?:dime |muestrame )?que (?:actividades )?(?:se )?(?:vencen?|hay por vencer) esta semana'
    r'(?: en (?:este|el) proyecto(?: activo)?)?'
)


def _consulta_breve(usuario, normal, proyecto_objetivo, sidebar):
    semana = VENCIMIENTOS_SEMANA.fullmatch(normal)
    coincidencia = CONSULTA_BREVE.fullmatch(normal)
    if not semana and not coincidencia:
        return None
    recurso = 'actividades' if semana else coincidencia.lastgroup
    proyecto_id = proyecto_objetivo.pk if proyecto_objetivo else sidebar
    argumentos = {'proyecto': proyecto_id} if proyecto_id else {}
    if recurso == 'actividades':
        personal = re.search(r'\b(?:mis|tengo)\b', normal)
        liderados = tools.proyectos_liderados(usuario).filter(archivado=False)
        if proyecto_id:
            liderados = liderados.filter(pk=proyecto_id)
        argumentos['alcance'] = 'liderados' if not personal and liderados.exists() else 'mias'
        if semana:
            return 'consultar_vencimientos', {**argumentos, 'semana': True}
        return 'consultar_actividades', argumentos
    if recurso == 'reuniones':
        return 'consultar_reuniones', argumentos
    if recurso == 'presupuesto':
        return 'consultar_presupuesto', argumentos
    if recurso in ('reportes', 'minutas', 'incidentes', 'gastos'):
        return 'consultar_datos', {**argumentos, 'recurso': recurso, 'operacion': 'listar'}
    if recurso == 'proyectos':
        return 'listar_mis_proyectos', {}
    if recurso == 'invitaciones':
        return 'listar_mis_invitaciones', {'proyecto': proyecto_id} if proyecto_objetivo else {}
    return 'leer_avisos', {}


def _historial_corto(historial):
    """Para la IA local (modelo pequeño en CPU) solo el último turno, recortado: cada palabra de más alarga la espera y
    casi no le ayuda a entender."""
    ultimos = list(historial or [])[-2:]
    return [{**m, 'content': m['content'][:MAX_HISTORIAL_IA]} for m in ultimos]


def _responde_al_pendiente(usuario, mensaje, normal, pendiente):
    """El mensaje contesta la pregunta pendiente: es una de sus opciones o nombra el proyecto que se pidió."""
    opciones = pendiente.get('opciones') or []
    if any(normalizar(o['texto']) == normal for o in opciones):
        return True
    if pendiente.get('falta') != 'proyecto':
        return False
    candidatos = [SimpleNamespace(pk=o['id'], nombre=o['texto']) for o in opciones] or proyectos_abiertos(usuario)
    return bool(proyectos_aproximados(mensaje, candidatos) or proyecto_mencionado(usuario, normal))


def _es_peticion_nueva(usuario, mensaje, normal, pendiente):
    """El mensaje es otra petición reconocible (frase aprendida, atajo o palabras clave) y no la respuesta a la pregunta
    pendiente. Si la pregunta espera un texto libre (título, mensaje…), nunca se descarta."""
    if pendiente.get('falta') in TEXTO_LIBRE or SI.match(normal) or NO.match(normal) or SALUDO.fullmatch(normal):
        return False
    if _responde_al_pendiente(usuario, mensaje, normal, pendiente):
        return False
    if aprendizaje.buscar(mensaje) or sugerencias.atajo_de_texto(usuario, mensaje, exacto=True):
        return True
    # En una acción a medias la respuesta puede nombrar cosas («las plantillas de minuta»): las palabras clave solo
    # descartan preguntas de consultas
    herramienta = tools.TOOLS.get(pendiente.get('tool'))
    return bool(herramienta and not herramienta.modifica and palabras_clave.interpretar(normal, usuario))


def _conversar(usuario, mensaje, contexto, sugerencia, historial=None):
    """Atiende el mensaje sin perder el hilo: si una consulta interrumpe una pregunta pendiente («¿De cuál proyecto?»
    → «¿cuáles proyectos tengo?»), la pregunta queda en «pendiente_previo» unos turnos y la siguiente respuesta que la
    conteste (el nombre del proyecto) completa la petición original."""
    normal = normalizar((mensaje or '').strip())
    previo = contexto.pop('pendiente_previo', None)
    if not isinstance(previo, dict) or not isinstance(previo.get('pendiente'), dict) or not previo['pendiente'].get('tool'):
        previo = None
    if (previo and normal and not sugerencia and not contexto.get('pendiente') and not contexto.get('accion')
            and not CANCELA.match(normal) and previo['pendiente']['tool'] in tools.TOOLS
            and _responde_al_pendiente(usuario, mensaje, normal, previo['pendiente'])):
        contexto['pendiente'] = previo['pendiente']
        previo = None
    interrupcion = {}
    resultado = _atender(usuario, mensaje, contexto, sugerencia, historial, interrupcion)
    if interrupcion:
        previo = {**interrupcion, 'turnos': TURNOS_PENDIENTE_PREVIO}
    elif previo:
        previo = {**previo, 'turnos': int(previo.get('turnos') or 1) - 1}
    return _retomar(resultado, previo, normal)


def _retomar(resultado, previo, normal):
    """Guarda la pregunta interrumpida en el contexto mientras le queden turnos. Si la respuesta fue justo la lista de
    proyectos que hacía falta para contestarla, termina repitiendo la pregunta («¿De cuál proyecto?»)."""
    contexto = resultado.get('contexto')
    if not isinstance(contexto, dict):
        return resultado
    contexto.pop('pendiente_previo', None)
    if (not previo or previo['turnos'] <= 0 or contexto.get('pendiente') or contexto.get('accion')
            or CANCELA.match(normal) or resultado.get('codigo') == 'agente_inactivo'):
        return resultado
    contexto['pendiente_previo'] = previo
    if (previo['pendiente'].get('falta') == 'proyecto' and resultado.get('tool') == 'listar_mis_proyectos'
            and not resultado.get('codigo')):
        preguntas = re.findall(r'¿[^¿?]*\?', previo.get('pregunta') or '')
        resultado['respuesta'] = f'{resultado["respuesta"]} {preguntas[-1] if preguntas else "¿De cuál proyecto?"}'
        contexto['ultima'] = resultado['respuesta']
    return resultado


def _atender(usuario, mensaje, contexto, sugerencia, historial, interrupcion):
    mensaje = (mensaje or '').strip()
    normal = normalizar(mensaje)
    pendiente = contexto.get('pendiente') or {}
    sidebar = contexto.pop('proyecto_sidebar', None)
    # Opciones de la pregunta anterior por palabras clave: solo valen para este mensaje
    opciones_clave = contexto.pop('opciones_clave', None)

    # Sugerencia elegida en la web: se ejecuta tal cual, sin modelo
    if sugerencia and (hecho := sugerencias.resolver(usuario, sugerencia)):
        return _atajo(usuario, mensaje or sugerencia, hecho, contexto)

    if not normal:
        cuerpo, _ = tools.llamar('resumen_inicio', usuario, {})
        return _de_tool('resumen_inicio', {}, cuerpo, {})

    rechaza = canal_web.get() and RECHAZA_ACCION.match(normal) and not guia.ACLARA_PREGUNTA.match(normal)
    # Acción preparada: valida la confirmación o la cancelación antes de completar otros campos.
    if contexto.get('accion') and (rechaza or SI.match(normal) or NO.match(normal)):
        nombre = 'cancelar_accion' if rechaza or NO.match(normal) else 'confirmar_accion'
        cuerpo, _ = tools.llamar(nombre, usuario, {'accion_id': contexto['accion']})
        return _de_tool(nombre, {}, cuerpo, {})
    if CANCELA.match(normal) or rechaza:
        contexto.pop('pendiente', None)
        contexto.pop('accion', None)
        texto = banco.respuesta_fija('cancelar') if pendiente or not rechaza else 'Entendido. ¿Qué quieres consultar?'
        return _respuesta(texto, contexto)
    # Una petición nueva gana a una pregunta que quedó sin responder: si no, todo se tomaría como su respuesta
    if pendiente and _es_peticion_nueva(usuario, mensaje, normal, pendiente):
        # La pregunta no se olvida: _conversar la guarda unos turnos por si la siguiente respuesta la contesta
        if pendiente.get('falta') and not contexto.get('accion'):
            interrupcion.update(pendiente=pendiente, pregunta=contexto.get('ultima') or '')
        contexto.pop('pendiente', None)
        pendiente = {}
    if canal_web.get() and normal == 'que pasa':
        return _respuesta('¿Quieres saber qué está pasando en tu proyecto o tienes otra pregunta?', contexto)
    if REPITE.match(normal) and contexto.get('ultima'):
        return _respuesta(contexto['ultima'], contexto)
    proyecto_objetivo = None
    activo_explicito = canal_web.get() and PROYECTO_ACTIVO.search(normal)
    tema = guia.buscar(normal) if canal_web.get() else None
    crear = canal_web.get() and not tema and CREACION_ACTIVIDAD.search(normal)
    if activo_explicito or (canal_web.get() and sidebar and ESTE_PROYECTO.search(normal)) or (crear and historial is not None):
        proyecto_id = sidebar
        if not activo_explicito:
            mencionado = proyecto_mencionado(usuario, normal)
            proyecto_id = mencionado or sidebar
            if crear and mencionado is None:
                indicado = re.search(r'\b(?:en|para) (?:el )?proyecto (?:llamado |de nombre )?(.+)$', normal)
                if indicado and not ESTE_PROYECTO.search(normal):
                    return _respuesta('No encontré el proyecto indicado entre los que puedes consultar.', {},
                                      codigo='sin_permiso')
        if not proyecto_id:
            return _respuesta('Selecciona un proyecto activo en el menú lateral e inténtalo de nuevo.', {},
                              codigo='sin_proyecto')
        proyecto_objetivo = tools.proyectos_visibles(usuario).filter(pk=proyecto_id).first()
        if not proyecto_objetivo:
            return _respuesta('Tu cuenta no tiene acceso al proyecto activo. Selecciona un proyecto disponible.', {},
                              codigo='sin_permiso')
        contexto['proyecto_actual'] = proyecto_objetivo.pk

    if tema:
        contexto.pop('pendiente', None)
        contexto.pop('accion', None)
        if tema.miembro is None:
            return _respuesta(tema.guia, contexto)
        proyecto = proyecto_objetivo
        if proyecto is None:
            visibles = tools.proyectos_visibles(usuario)
            indicado = proyecto_mencionado(usuario, normal) or sidebar or contexto.get('proyecto_actual')
            if indicado:
                proyecto = visibles.filter(pk=indicado).first()
            else:
                candidatos = list(visibles.order_by('pk')[:2])
                proyecto = candidatos[0] if len(candidatos) == 1 else None
        if proyecto is None:
            return _respuesta('Selecciona el proyecto en el menú lateral para darte los pasos según tu rol.',
                              contexto, codigo='sin_proyecto')
        contexto['proyecto_actual'] = proyecto.pk
        lider = usuario.es_lider_de(proyecto)
        cuerpo = tema.guia if lider else tema.miembro
        codigo = 'sin_permiso' if not lider and not tema.permiso_miembro else None
        return _respuesta(cuerpo.replace('{proyecto}', proyecto.nombre), contexto, codigo=codigo)

    if canal_web.get() and (consulta := _consulta_breve(usuario, normal, proyecto_objetivo, sidebar)):
        nombre, argumentos = consulta
        cuerpo, _ = tools.llamar(nombre, usuario, argumentos)
        return _de_tool(nombre, argumentos, cuerpo, contexto)

    creacion_activa = bool(proyecto_objetivo and crear)
    if creacion_activa:
        lider = usuario.es_lider_de(proyecto_objetivo)
        if not lider:
            liderados = list(tools.proyectos_liderados(usuario).values_list('nombre', flat=True))
            otros = (f' Puedes crear actividades en {", ".join(f"«{n}»" for n in liderados)}.' if liderados
                     else ' No lideras ningún proyecto.')
            return _respuesta(
                f'Sin permisos. En «{proyecto_objetivo.nombre}» eres miembro y solo un líder puede crear actividades.'
                + otros, {'proyecto_actual': proyecto_objetivo.pk}, codigo='sin_permiso',
            )
        if PUEDO.match(normal):
            return _respuesta(f'Sí. Eres líder de «{proyecto_objetivo.nombre}» y puedes crear actividades allí.', contexto)
        nombre = 'preparar_asignar_actividad'
        argumentos = {'proyecto': proyecto_objetivo.pk}
        if titulo := TITULO_ACTIVIDAD.search(mensaje):
            argumentos['titulo'] = re.split(r',|\s+y\s+as[ií]gn', titulo[1], maxsplit=1, flags=re.I)[0].strip()
        if responsable := RESPONSABLE_DICTADO.search(mensaje):
            argumentos['responsable'] = responsable[1].strip()
        proveedor = _proveedor()
        if proveedor is ollama and not puente.activo():
            cuerpo, _ = tools.llamar(nombre, usuario, argumentos)
            return _de_tool(nombre, argumentos, cuerpo, contexto)
        # La petición con proyecto activo inicia una creación con el destino fijado.
        pendiente = {'tool': nombre, 'argumentos': argumentos}
    # Banco de respuestas de la consola: gana a las respuestas incluidas y a la IA (no a una pregunta a medias)
    if not pendiente and (fija := respuesta_del_banco(mensaje)):
        RespuestaBanco.objects.filter(pk=fija.pk).update(usos=F('usos') + 1)
        return _respuesta(fija.respuesta, {}, respuesta_banco=fija.pk)
    # Frase aprendida de un like o de una aclaración: sin IA (no cuando se espera un dato o un «sí»)
    if (not pendiente and not contexto.get('accion') and (aprendida := aprendizaje.buscar(mensaje))
            and aprendida.tool in tools.TOOLS):
        return _de_aprendida(usuario, mensaje, aprendida, contexto, proyecto_objetivo.pk if proyecto_objetivo else sidebar)
    if SALUDO.fullmatch(normal):
        opciones = pendiente.get('opciones')
        pregunta = contexto.get('ultima') if pendiente else None
        return _respuesta(f'{saludo(usuario, normal)} {pregunta or "¿En qué puedo ayudarte?"}', contexto, opciones=opciones)
    if (canal_web.get() and re.search(r'\b(?:objetivos?|proposito|descripcion)\b', normal)
            and re.search(r'\b(?:proyectos?|que tiene|cuales son|dime|muestrame)\b', normal)
            and not re.search(r'\b(?:crear?|edita\w*|actualiz\w*|cambia\w*|agrega\w*|defin\w*)\b', normal)):
        proyecto = proyecto_objetivo.pk if proyecto_objetivo else proyecto_mencionado(usuario, normal)
        indicado = re.search(r'\b(?:(?:del|el) proyecto|proyecto (?:llamado|de nombre)) (.+)$', normal)
        proyecto = proyecto or (indicado[1] if indicado else None) or sidebar or contexto.get('proyecto_actual')
        campo = 'descripcion' if re.search(r'\bdescripcion\b', normal) else 'objetivos'
        argumentos = {'campo': campo, **({'proyecto': proyecto} if proyecto else {})}
        cuerpo, _ = tools.llamar('buscar_proyecto', usuario, argumentos)
        if cuerpo.get('ok'):
            _registrar(usuario, mensaje, cuerpo['mensaje'], 'buscar_proyecto', (0, 0))
        return _de_tool('buscar_proyecto', argumentos, cuerpo, contexto)
    if QUE_PUEDO.search(normal) and len(normal.split()) <= 8:
        return _respuesta(permisos.capacidades(usuario), {})
    if PUEDO.match(normal) and (preguntada := permisos.accion_preguntada(normal)):
        return _respuesta(permisos.puede(usuario, preguntada), {})
    if AYUDA.search(normal) and len(normal.split()) <= 6:
        return _respuesta(permisos.capacidades(usuario), {})
    if canal_web.get() and _pregunta_integrantes(normal):
        proyecto = proyecto_objetivo.pk if proyecto_objetivo else proyecto_mencionado(usuario, normal)
        nombre = re.search(r'\bproyecto (?:llamado |de nombre )?(.+)$', normal)
        if proyecto is None and nombre:
            proyecto = nombre[1]
        if proyecto is None:
            proyecto = contexto.get('proyecto_actual')
        argumentos = {'proyecto': proyecto} if proyecto else {}
        cuerpo, _ = tools.llamar('listar_integrantes', usuario, argumentos)
        if cuerpo.get('ok'):
            _registrar(usuario, mensaje, cuerpo['mensaje'], 'listar_integrantes', (0, 0))
        return _de_tool('listar_integrantes', argumentos, cuerpo, contexto)
    if canal_web.get() and not pendiente and re.fullmatch(
        r'(?:(?:cuales son|dime|lista|muestrame|que) )?(?:mis )?proyectos(?: tengo)?', normal
    ):
        cuerpo, _ = tools.llamar('listar_mis_proyectos', usuario, {})
        _registrar(usuario, mensaje, cuerpo['mensaje'], 'listar_mis_proyectos', (0, 0))
        return _de_tool('listar_mis_proyectos', {}, cuerpo, contexto)

    # «Sí» a «¿Deseas reasignarla?» o «¿Quieres continuar?»: se repite la tool con ese permiso
    if pendiente.get('continuar') and SI.match(normal):
        argumentos = {**pendiente['argumentos'], pendiente['continuar']: True}
        cuerpo, _ = tools.llamar(pendiente['tool'], usuario, argumentos)
        return _de_tool(pendiente['tool'], argumentos, cuerpo, contexto)
    if pendiente and NO.match(normal):
        return _respuesta(banco.respuesta_fija('cancelar'), {})
    if (pendiente.get('tool') == 'preparar_asignar_actividad' and pendiente.get('falta') == 'responsable'
            and re.search(r'\b(quien(?:es)?|opciones|integrantes|personas)\b', normal)
            and re.search(r'\b(asign\w*|responsable|opciones|integrantes|personas)\b', normal)):
        argumentos = pendiente['argumentos']
        cuerpo, _ = tools.llamar(pendiente['tool'], usuario, argumentos)
        return _de_tool(pendiente['tool'], argumentos, cuerpo, contexto)

    # Respuesta igual a una de las opciones que se ofrecieron (p. ej. el nombre del proyecto): se usa directo, sin modelo
    if pendiente.get('falta') and (opcion := next((o for o in pendiente.get('opciones') or []
                                                   if normalizar(o['texto']) == normal), None)):
        argumentos = {**pendiente['argumentos'], pendiente['falta']: opcion['id']}
        if proyecto_objetivo and 'proyecto' in tools.TOOLS[pendiente['tool']].propiedades:
            argumentos['proyecto'] = proyecto_objetivo.pk
        cuerpo, _ = tools.llamar(pendiente['tool'], usuario, argumentos)
        return _de_tool(pendiente['tool'], argumentos, cuerpo, contexto)

    # Preguntó de qué proyecto y la respuesta se parece a uno solo («de inventario», dictado por voz): sin modelo
    if pendiente.get('falta') == 'proyecto' and 'proyecto' in tools.TOOLS[pendiente['tool']].propiedades:
        opciones = [SimpleNamespace(pk=o['id'], nombre=o['texto']) for o in pendiente.get('opciones') or []]
        candidatos = [p.pk for p in proyectos_aproximados(mensaje, opciones or proyectos_abiertos(usuario))]
        # «también presupuesto App de inventario»: el nombre viene dentro de una frase más larga
        if not candidatos and (mencionado := proyecto_mencionado(usuario, normal)):
            candidatos = [mencionado] if not opciones or mencionado in {o.pk for o in opciones} else []
        if len(candidatos) == 1:
            argumentos = {**pendiente['argumentos'], 'proyecto': candidatos[0]}
            cuerpo, _ = tools.llamar(pendiente['tool'], usuario, argumentos)
            return _de_tool(pendiente['tool'], argumentos, cuerpo, contexto)

    if pendiente.get('tool') == 'preparar_asignar_actividad' and pendiente.get('falta') and not re.search(r'[¿?]', mensaje):
        responsable = RESPONSABLE_DICTADO.search(mensaje)
        correccion = re.match(r'^(.{1,80}?)\s+es el nombre\b', mensaje, re.I)
        if responsable or correccion:
            argumentos = {**pendiente['argumentos'], 'responsable': (responsable or correccion)[1].strip()}
            cuerpo, _ = tools.llamar(pendiente['tool'], usuario, argumentos)
            return _de_tool(pendiente['tool'], argumentos, cuerpo, contexto)

    # Mensaje igual a un atajo del banco (sin una tool a medias, para no robarle la respuesta a su pregunta)
    proveedor = _proveedor()
    catalogo_amplio = proveedor is not ollama
    if (not catalogo_amplio and not pendiente and not CREAR_ACTIVIDAD.search(normal)
            and (hecho := sugerencias.atajo_de_texto(usuario, mensaje, exacto=historial is not None))):
        return _atajo(usuario, mensaje, hecho, contexto)

    # Palabras clave (sin IA): consultas claras aunque vengan con errores de transcripción o habla coloquial
    if not catalogo_amplio and not pendiente and not contexto.get('accion') and not CREAR_ACTIVIDAD.search(normal):
        proyecto_clave = proyecto_objetivo.pk if proyecto_objetivo else (proyecto_mencionado(usuario, normal) or sidebar)
        elegida = palabras_clave.elegir(normal, opciones_clave) if isinstance(opciones_clave, list) else None
        interpretado = ((elegida['tool'], elegida['argumentos']) if elegida
                        else palabras_clave.interpretar(normal, usuario, proyecto=proyecto_clave))
        if interpretado:
            return _por_palabras_clave(usuario, mensaje, interpretado, contexto, proyecto_clave)

    sugeridas = [pendiente['tool']] if pendiente else _tools_para(mensaje)
    nombres = sugeridas
    if catalogo_amplio and not pendiente:
        reservadas = {'confirmar_accion', 'cancelar_accion', 'marcar_avisos_leidos'}
        if re.search(r'\b(?:antes|despues) d(?:e|el)\b|\b(?:hasta|desde) (?:el |la )?\d', normal):
            reservadas.add('consultar_vencimientos')
        nombres = [n for n in tools.TOOLS if n not in reservadas]
    if proyecto_objetivo:
        nombres = [n for n in nombres if n in tools.TOOLS and 'proyecto' in tools.TOOLS[n].propiedades]
    ahora = timezone.localtime()
    sistema = SISTEMA.format(dia=DIAS[ahora.weekday()], fecha=f'{ahora:%Y-%m-%d}', nombre=usuario.nombre_completo,
                             rol=_rol(usuario), fuera=banco.error('fuera_de_alcance'))
    if catalogo_amplio:
        sistema += ' ' + guia.repositorio()[0] + '\nMapa de consultas:\n' + guia.mapa_consultas()
    if pendiente:
        sistema += (f' Estás completando {pendiente["tool"]}; ya tienes estos argumentos: '
                    f'{json.dumps(pendiente["argumentos"], ensure_ascii=False, default=str)}. Llama la tool con ellos '
                    'más lo que responda el usuario.')
    if not nombres or catalogo_amplio:
        sistema += ' ' + APOYO
    if catalogo_amplio:
        sistema += (' Para consultas con filtros explícitos, fechas límite, prioridades, recuentos o sumas, '
                    'usa consultar_datos. consultar_vencimientos solo sirve para un resumen sin fecha específica. '
                    'Para «cuántas y cuáles» usa listar, que también devuelve el total; si solo piden cuántas o '
                    'piden agrupar un recuento, usa contar. En actividades, «tengo», «mis» y «asignadas a mí» '
                    'indican solo_mias=true si la petición se refiere a actividades asignadas al usuario. '
                    'Usa prioridades en minúsculas. Para «antes de» usa antes_de; para '
                    '«hasta» usa hasta. Si una fecha de consulta no incluye año, usa el año actual. '
                    'Para minutas o reportes ya registrados usa consultar_datos; listar_plantillas solo si piden plantillas. '
                    'Si solo piden información, elige una herramienta de lectura.')
    if historial:
        sistema += ' Usa los turnos previos para entender referencias. Consulta las herramientas para datos actuales.'
    if proyecto_objetivo:
        sistema += f' La petición se refiere al proyecto activo, ID {proyecto_objetivo.pk}.'
    try:
        if canal_web.get() and proveedor is ollama and not puente.activo():
            return _sin_ia(usuario, mensaje, [] if historial is not None else sugeridas, contexto)
        previos = _historial_corto(historial) if proveedor is ollama else (historial or [])
        respuesta, entrada, salida = proveedor([{'role': 'system', 'content': sistema}, *previos,
                                               {'role': 'user', 'content': mensaje}], _esquemas(nombres))
    except AgenteInactivo:
        if creacion_activa:
            argumentos = pendiente['argumentos']
            cuerpo, _ = tools.llamar(pendiente['tool'], usuario, argumentos)
            return _de_tool(pendiente['tool'], argumentos, cuerpo, contexto)
        if canal_web.get():
            return _sin_ia(usuario, mensaje, [] if historial is not None else nombres, contexto)
        return _respuesta(banco.error('agente_inactivo'), {}, codigo='agente_inactivo')
    except IANoDisponible:
        if creacion_activa:
            argumentos = pendiente['argumentos']
            cuerpo, _ = tools.llamar(pendiente['tool'], usuario, argumentos)
            return _de_tool(pendiente['tool'], argumentos, cuerpo, contexto)
        return _sin_ia(usuario, mensaje, [] if historial is not None else sugeridas, contexto)
    tokens = (entrada, salida)

    llamada = next((c['function'] for c in respuesta.get('tool_calls') or []
                    if c.get('function', {}).get('name') in nombres), None)
    if llamada:
        argumentos = llamada.get('arguments') or {}
        if isinstance(argumentos, str):
            try:
                argumentos = json.loads(argumentos)
            except json.JSONDecodeError:
                argumentos = {}
        if not isinstance(argumentos, dict):
            argumentos = {}
        if pendiente:
            argumentos = {**pendiente['argumentos'], **argumentos}
        if llamada['name'] == 'consultar_datos' and argumentos.get('recurso') == 'actividades':
            if re.search(r'\b(?:mis (?:actividades|tareas)|tengo(?! visibles\b)|asignad[ao]s? a mi|a mi cargo)\b', normal):
                argumentos['solo_mias'] = True
            elif re.search(r'\b(?:actividades|tareas)\b', normal) and not pendiente:
                argumentos.pop('solo_mias', None)
        if proyecto_objetivo:
            argumentos['proyecto'] = proyecto_objetivo.pk
        if creacion_activa:
            argumentos.pop('actividad', None)
            argumentos.pop('reasignar', None)
        cuerpo, _ = tools.llamar(llamada['name'], usuario, argumentos)
        resultado = _de_tool(llamada['name'], argumentos, cuerpo, contexto, tokens)
        if not tools.TOOLS[llamada['name']].modifica and cuerpo.get('ok'):
            _registrar(usuario, mensaje, cuerpo['mensaje'], llamada['name'], tokens)
        return resultado

    texto = re.sub(r'\s+', ' ', (respuesta.get('content') or '').replace('*', '')).strip()
    # La petición sí era de una tool pero el modelo no la llamó: se llama con lo que haya para que ella pregunte lo que
    # falta (así nunca responde «no lo puedo hacer» a algo que sí sabe hacer)
    if sugeridas and sugeridas[0] in nombres and tools.TOOLS[sugeridas[0]].modifica and not _parece_apoyo(normal):
        argumentos = dict(pendiente.get('argumentos') or {})
        if proyecto_objetivo:
            argumentos['proyecto'] = proyecto_objetivo.pk
        # Si se estaba preguntando un dato, lo que escribió el usuario es ese dato (si no, se repetiría la pregunta)
        if pendiente.get('falta'):
            argumentos[pendiente['falta']] = mensaje
        cuerpo, _ = tools.llamar(sugeridas[0], usuario, argumentos)
        return _de_tool(sugeridas[0], argumentos, cuerpo, contexto, tokens)
    # Sin tool solo se acepta texto libre como apoyo cognitivo; lo demás no se inventa
    if not texto or not _parece_apoyo(normal):
        texto = banco.error('fuera_de_alcance')
    _registrar(usuario, mensaje, texto, None, tokens)
    return _respuesta(texto, contexto, tokens)


# Tools que requieren un proyecto: sin proyecto activo usan el último del que se habló
PROYECTO_OBLIGATORIO = {'listar_integrantes', 'consultar_presupuesto', 'consultar_dashboard', 'listar_plantillas'}


def _por_palabras_clave(usuario, mensaje, interpretado, contexto, proyecto):
    """Responde una consulta reconocida por palabras clave (vía atajo, 0 tokens) o pregunta cuál de las lecturas
    quiso decir; las opciones quedan como sugerencias y en el contexto para elegirlas sin IA."""
    if isinstance(interpretado, dict):
        opciones = [{k: o[k] for k in ('texto', 'tool', 'argumentos', 'claves') if k in o}
                    for o in interpretado['opciones']]
        texto = f'{interpretado["pregunta"]} Di ' + ' o '.join(f'«{o["texto"]}»' for o in opciones) + '.'
        # El id no es de un atajo: la web manda el texto de la opción y se elige con «opciones_clave»
        sugeridas = [{'id': f'opcion_clave:{i}', 'texto': o['texto'], 'modo': 'enviar'} for i, o in enumerate(opciones, 1)]
        return _respuesta(texto, {**contexto, 'opciones_clave': opciones}, codigo='ambiguo', sugerencias=sugeridas)
    nombre, argumentos = interpretado
    argumentos = dict(argumentos)
    herramienta = tools.TOOLS[nombre]
    proyecto = proyecto or (contexto.get('proyecto_actual') if nombre in PROYECTO_OBLIGATORIO else None)
    if proyecto and 'proyecto' in herramienta.propiedades and nombre != 'listar_mis_invitaciones':
        argumentos.setdefault('proyecto', proyecto)
    atajo = palabras_clave.atajo_de(usuario, nombre, {k: v for k, v in argumentos.items() if k != 'proyecto'})
    cuerpo, _ = tools.llamar(nombre, usuario, argumentos)
    resultado = _de_tool(nombre, argumentos, cuerpo, contexto)
    if cuerpo.get('ok'):
        _registrar(usuario, mensaje, cuerpo['mensaje'], nombre, (0, 0))
    return {**resultado, 'atajo': atajo or 'palabras_clave'}


def _parece_apoyo(normal):
    return bool(re.search(r'\b(atorad\w*|atascad\w*|bloquead\w*|no se como|no me sale|ayudame|idea\w*|sugerencia\w*|'
                          r'consejo\w*|no puedo|me cuesta|estresad\w*|motiva\w*)\b', normal))


def _sin_ia(usuario, mensaje, nombres, contexto):
    """Atiende respuestas simples y consultas conocidas cuando el modelo no responde."""
    pendiente = contexto.get('pendiente') or {}
    campo = pendiente.get('falta')
    if (pendiente.get('tool') == 'preparar_asignar_actividad'
            and campo in {'titulo', 'responsable', 'fecha_limite', 'prioridad', 'funcion'}
            and not re.search(r'[¿?]', mensaje)):
        argumentos = {**pendiente['argumentos'], campo: mensaje.strip()}
        cuerpo, _ = tools.llamar(pendiente['tool'], usuario, argumentos)
        resultado = _de_tool(pendiente['tool'], argumentos, cuerpo, contexto)
        if (cuerpo.get('codigo') in {'invalido', 'fecha_pasada', 'no_encontrado'}
                and not resultado['contexto'].get('pendiente', {}).get('falta')):
            resultado['contexto']['pendiente'] = pendiente
        return resultado
    lecturas = [n for n in nombres if not tools.TOOLS[n].modifica and not tools.TOOLS[n].requeridos]
    if len(nombres) >= 1 and lecturas and lecturas[0] == nombres[0] and not contexto.get('pendiente'):
        cuerpo, _ = tools.llamar(lecturas[0], usuario, {})
        if cuerpo.get('ok'):
            _registrar(usuario, mensaje, cuerpo['mensaje'], lecturas[0], (0, 0))
        return _de_tool(lecturas[0], {}, cuerpo, contexto)
    return _respuesta(banco.error('ia_no_disponible'), contexto, codigo='ia_no_disponible')
