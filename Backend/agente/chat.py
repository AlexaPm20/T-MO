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
from datetime import date
from types import SimpleNamespace
from contextvars import ContextVar

import httpx

from django.core.exceptions import ValidationError
from django.db.models import F
from django.utils import timezone

from basedatos.excepciones import traducir_errores

from . import (aprendizaje, banco, campos, dia_libre, eventos_oficina, extraer, guia, palabras_clave, permisos,
               proveedor_openai, puente, sugerencias, tools)
from .canal import voz as canal_voz
from .puente import AgenteInactivo, IANoDisponible
from .interprete import DIAS, normalizar, proyectos_abiertos, proyectos_aproximados
from .interprete import lista as lista_texto
from .models import AccionAgente, AprendizajeAgente, DiaLibre, PeticionAgente, PreguntaAgente, RespuestaBanco

registro = logging.getLogger(__name__)
canal_web = ContextVar('agente_canal_web', default=False)
usuario_actual = ContextVar('agente_usuario_actual', default=None)
# Tiempos de la IA del mensaje en curso (ms_ia: toda la llamada; ms_cola: lo que esperó a que el ESP la tomara)
medicion = ContextVar('agente_medicion', default=None)


def conversar_web(usuario, mensaje, contexto=None, sugerencia=None, canal=PreguntaAgente.Canal.WEB, historial=None,
                  aclara=None):
    token_web = canal_web.set(True)
    token_voz = canal_voz.set(canal == PreguntaAgente.Canal.VOZ)
    try:
        return conversar(usuario, mensaje, contexto, sugerencia, canal=canal, historial=historial, aclara=aclara)
    finally:
        canal_web.reset(token_web)
        canal_voz.reset(token_voz)

def _al_inicio(base, modismo):
    """Regex de palabras al inicio del mensaje: las fijas más los modismos del banco (banco_modismos.yaml)."""
    palabras = base + [re.escape(p) for p in banco.banco().get('modismos', {}).get(modismo, []) if p]
    return re.compile(r'^(' + '|'.join(sorted(set(palabras), key=len, reverse=True)) + r')\b')


SI = _al_inicio(['si', 'sip', 'claro', 'confirmo', 'confirma', 'confirmas', 'confirmar', 'adelante', 'dale', 'ok', 'okay', 'va', 'de acuerdo',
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
MAX_HISTORIAL_MENSAJES = 4  # dos turnos: el último y el anterior, para no perder referencias
MAX_HISTORIAL_TOTAL = 600  # presupuesto total de esos mensajes
# Día libre del proyecto: no se atienden consultas ni acciones; solo se avisa y se cierra el estado de la oficina
MENSAJE_DIA_LIBRE = ('Hoy el equipo está de día libre, así que no puedo atender solicitudes. '
                     'Mañana con gusto retomamos lo pendiente.')
# Preguntas pendientes cuya respuesta es un texto libre: una petición nueva no las descarta
TEXTO_LIBRE = {'titulo', 'descripcion', 'mensaje', 'asunto', 'nombre', 'texto', 'comentario', 'motivo', 'contenido',
               'objetivos', 'respuesta', 'notas', 'detalle', 'puntos_clave'}
# Preguntas de sí o no cuya respuesta es el dato («¿Aviso también al líder?» → «no» no cancela el incidente)
BOOLEANOS = {'avisar_lider'}
# Datos que se le pasan a la tool tal como los dijo la persona (ella los lee y, si no los entiende, vuelve a preguntar)
DATO_DIRECTO = {'fecha', 'fecha_limite', 'fecha_inicio', 'desde', 'hasta', 'hora', 'responsable', 'destinatario',
                'miembro', 'participantes', 'actividad', 'incidente', 'reunion', 'equipo', 'funcion', 'plantilla',
                'prioridad', 'estado', 'modalidad', 'canal', 'tipo', 'alcance', 'dias'}
PERSONAS = {'responsable', 'destinatario', 'miembro', 'participantes'}
# Una respuesta a un dato que no se entendió se vuelve a preguntar sin IA si es corta y no es otra pregunta
MAX_PALABRAS_DATO = 8
PREDETERMINADA = re.compile(r'^(?:si|si (?:la|esa)|(?:la|usa la|usa|con la|esa|la que este) )?(?:(?:de|por) )*'
                            r'(?:defecto|predeterminada|default|normal|de siempre|que (?:hay|tengas|sea))'
                            r'(?: (?:esta bien|por favor|porfa))?$|^(?:si|sip|claro|esa|ok|va|dale)$')
OTRA_PLANTILLA = re.compile(r'^(?:no|otra|prefiero otra|no otra|no la de defecto|cual hay|cuales hay|que otras hay|'
                            r'dame opciones|muestrame|no se)\b')
CREACION_ACTIVIDAD = re.compile(r'\b(crea|cree|creo|crear|creame|creeme|nueva|nuevo|agrega|agregar|anade|registra|hacer|haz|'
                               r'hacerme|realiza|realizar|genera|generar|propon|proponer)\b'
                               r'(?:\s+\w+){0,3}?\s+(actividad|tarea)\b|\b(actividad|tarea) nueva\b|\bquiero (?:una |un )(?:actividad|tarea)\b')
PROYECTO_ACTIVO = re.compile(r'\bproyecto (?:activo|actual|que (?:esta|tengo) activo|en (?:el )?que '
                            r'(?:estoy|esta iniciada mi sesion))\b')
ESTE_PROYECTO = re.compile(r'\b(?:este|el mismo) proyecto\b')
CAMBIA_PROYECTO = re.compile(r'^(?:cambia(?:r)? (?:de |el )?proyecto|otro proyecto)$')
CAMBIA_PROYECTO_A = re.compile(
    r'^(?:cambia(?:r)?(?: de)?|pasa(?:r)?|mueve(?:te)?|trabaja(?:r)?|usa(?:r)?|pon(?:me)?)\s+'
    r'(?:al|a el|en el|el|de)?\s*proyecto\s+(?:a\s+)?(.+)$')
PROYECTO_ACTIVO_PREGUNTA = re.compile(
    r'\b(?:cual es el proyecto activo|que proyecto (?:estas usando|usas|tengo activo)|en que proyecto estamos)\b')
# Control de la conversación: una salida clara cuando una pregunta o una acción se quedó atorada.
REINICIAR = re.compile(
    r'^(?:nueva consulta|nuevo tema|empezar de nuevo|empecemos de nuevo|reinicia(?:r)?(?: la conversacion)?|'
    r'olvida(?: lo anterior| el contexto| eso)?|borra(?: el contexto| lo anterior)|cambia de tema|otra cosa|'
    r'dejalo asi|nada que ver)\b')
EN_QUE_QUEDAMOS = re.compile(
    r'^(?:en que quedamos|que te pregunte|que me preguntaste|que estaba pendiente|que quedo pendiente|'
    r'resumen de la conversacion|donde nos quedamos|retoma lo pendiente)\b')
# Respuesta a «¿es el título o quieres la guía?».
ES_TITULO = re.compile(
    r'^(?:si|sip|claro|correcto|eso es|asi es)?\s*(?:es\s+)?(?:el|la)?\s*'
    r'(?:titulo|nombre|descripcion|texto)\b')
QUIERE_GUIA = re.compile(r'^(?:si\s+)?(?:quiero|dame|muestrame|ver|prefiero|mejor)?\s*(?:la|una)?\s*guia\b')
PROYECTOS_PREGUNTA = re.compile(r'\b(?:cuales? (?:son )?(?:mis )?proyectos?|que proyectos?|menciona(?:me|r)?|recuerda(?:me)?|para que proyecto|en que proyecto|cual proyecto|no se|no lo recuerdo|no me acuerdo|opciones|lista)\b')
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
# En la web la pregunta pendiente usa «proyecto»; en la voz se guarda como «mencionar_proyectos» para ofrecer la lista
# sin depender del menú lateral. Las dos formas se contestan igual.
FALTAS_PROYECTO = {'proyecto', 'mencionar_proyectos'}
# Palabras de «crea una actividad en este proyecto»: si el mensaje no trae nada más, no hace falta la IA
PALABRAS_CREACION = {'crea', 'cree', 'creo', 'crear', 'creame', 'creeme', 'nueva', 'nuevo', 'agrega', 'agregar', 'anade',
                     'registra', 'hacer', 'haz', 'hazme', 'realiza', 'realizar', 'genera', 'generar', 'una', 'un', 'la',
                     'el', 'otra', 'actividad', 'tarea', 'en', 'este', 'proyecto', 'activo', 'actual', 'por', 'favor',
                     'quiero', 'necesito', 'me', 'puedes', 'podrias', 'oye', 'mi', 'para', 'que', 'esta', 'tengo'}
CREAR_ACTIVIDAD = re.compile(CREACION_ACTIVIDAD.pattern +
                             r'|\b(asigna|asignar|asignale|asignarle|reasigna|reasignar|reasignale|pasale|pasarle)\b'
                             r'(?:\s+\w+){0,3}?\s+(actividad|tarea)\b')
# Lo fijo va primero y lo que cambia (fecha, persona, rol) al final: Ollama reutiliza el prefijo idéntico del prompt
SISTEMA = ('Eres Tmo-T AI, el asistente de gestión de proyectos. '
           'Responde siempre en español de México. Para cualquier petición sobre actividades, reuniones, avisos, '
           'plantillas, reportes, minutas, incidentes, presupuesto o avance, llama una de las tools con los datos que '
           'dio el usuario; no inventes ni adivines datos que no dijo, deja fuera los argumentos que no conozcas. '
           'Pasa fechas y horas tal como las dijo el usuario (por ejemplo «el jueves», «a las 4»). Si te piden algo '
           'fuera de eso y no es pedir ayuda con un bloqueo de trabajo, responde exactamente: «{fuera}». '
           'No repitas la respuesta anterior si la petición es nueva; si no la entiendes, haz una pregunta concreta.')
QUIEN = ' Hoy es {dia} {fecha}. El usuario es {nombre} ({rol}).'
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


def _esquemas(nombres, pendiente=None):
    """Esquemas de las tools. Con una tool a medias se manda reducido: solo lo que ya se tiene y lo que falta (menos
    tokens de entrada y menos campos que el modelo pequeño pueda llenar de más)."""
    esquemas = []
    for n in (n for n in nombres if n in tools.TOOLS):
        esquema = tools.TOOLS[n].esquema()
        if pendiente and pendiente.get('tool') == n:
            usar = set(pendiente.get('argumentos') or {}) | set(pendiente.get('restantes') or [])
            if falta := pendiente.get('falta'):
                usar.add(falta.split('.', 1)[0])
            propiedades = esquema['function']['parameters']['properties']
            if usar & set(propiedades):
                esquema['function']['parameters'] = {
                    **esquema['function']['parameters'],
                    'properties': {k: v for k, v in propiedades.items() if k in usar},
                    'required': [k for k in esquema['function']['parameters']['required'] if k in usar]}
        esquemas.append(esquema)
    return esquemas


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


def _consulta_biblioteca(texto):
    """Solo para el adorno de la oficina: saber si el mensaje apunta al banco de conocimiento. Nunca debe estorbar al chat."""
    if not (texto or '').strip():
        return False
    try:
        return 'consultar_banco_memoria' in _tools_para(texto)
    except Exception:  # una coincidencia incompleta no cambia la respuesta del chat
        return False


def saludo(usuario, normal):
    """«¡Hola, Alexa!» o, si saludó según la hora, «Buenas tardes, Alexa.», con el nombre de pila de la cuenta."""
    nombre = (getattr(usuario, 'nombre_pila', '') or '').strip()
    hora = next((texto for clave, texto in SALUDOS_HORA if clave in normal), None)
    if hora:
        return f'{hora}, {nombre}.' if nombre else f'{hora}.'
    return f'¡Hola, {nombre}!' if nombre else '¡Hola!'


def _rol(usuario, proyecto=None):
    """Rol en el proyecto de la petición (los roles son por proyecto); sin proyecto, si lidera alguno."""
    if isinstance(proyecto, int):
        objetivo = tools.proyectos_visibles(usuario).filter(pk=proyecto).first()
        if objetivo:
            return 'lider' if usuario.es_lider_de(objetivo) else 'miembro'
    return 'lider' if usuario.es_lider else 'miembro'


def _respuesta(texto, contexto, tokens=(0, 0), **extra):
    contexto = {k: v for k, v in {**contexto, 'ultima': texto}.items() if v not in (None, {}, [])}
    return {'respuesta': texto, 'contexto': contexto, 'tokens': {'entrada': tokens[0], 'salida': tokens[1]},
            **{k: v for k, v in extra.items() if v not in (None, [], {})}}


def _pregunta_proyecto(nombre):
    """Pregunta hablada del proyecto, con el verbo de la acción. Sin referencias a la web."""
    accion = {
        'preparar_asignar_actividad': 'registrar la nueva actividad',
        'preparar_reunion': 'agendar la nueva reunión',
        'preparar_aviso': 'enviar el aviso',
        'preparar_incidente': 'registrar el incidente',
    }.get(nombre, 'hacerlo')
    if nombre == 'preparar_aviso':
        return (f'Claro. ¿A cuál proyecto quieres {accion}? Si no lo recuerdas, dime '
                '«mencióname los proyectos» y te los menciono.')
    if nombre == 'preparar_incidente':
        return ('Claro. ¿En cuál proyecto está la actividad del incidente? Si no lo recuerdas, dime '
                '«mencióname los proyectos» y te los menciono.')
    return (f'Claro. ¿En qué proyecto quieres {accion}? Si no lo recuerdas, dime '
            '«mencióname los proyectos» y te los menciono.')


def _de_tool(nombre, argumentos, cuerpo, contexto, tokens=(0, 0)):
    """Convierte el resultado de una tool en respuesta del chat y actualiza la tool a medias o la acción."""
    contexto = {k: v for k, v in contexto.items() if k not in ('pendiente', 'accion', 'seguimiento', 'entidades')}
    if cuerpo.get('ok') and isinstance(cuerpo.get('siguiente'), dict):
        # La consulta terminó con una pregunta («¿Los marco como leídos?»): el «sí» siguiente la ejecuta sin IA
        contexto['seguimiento'] = cuerpo['siguiente']
    datos = cuerpo.get('datos') if isinstance(cuerpo.get('datos'), dict) else {}
    # «márcala como terminada la segunda» o «la segunda reunión» se refieren a la lista que se acaba de mostrar.
    for tipo, claves in (('actividad', ('actividades', 'retrasadas', 'por_vencer')), ('reunion', ('reuniones',))):
        filas = [f for clave in claves if isinstance(datos.get(clave), list) for f in datos[clave]]
        if cuerpo.get('ok') and filas and all(isinstance(f, dict) and 'id' in f for f in filas):
            contexto['entidades'] = {'tipo': tipo, 'ids': [f['id'] for f in filas][:10],
                                     'titulos': [f.get('titulo') or f.get('nombre') or '' for f in filas][:10]}
            break
    preguntar_proyectos = None
    if canal_voz.get() and cuerpo.get('codigo') in A_MEDIAS:
        faltantes = cuerpo.get('faltantes') or []
        if faltantes and faltantes[0].get('campo') == 'proyecto' and cuerpo.get('opciones'):
            preguntar_proyectos = _pregunta_proyecto(nombre)
            cuerpo = {**cuerpo, 'mensaje': preguntar_proyectos}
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
        # «restantes»: todos los datos que la tool dijo que faltan (para el esquema reducido que va a la IA)
        restantes = [f['campo'].split('.', 1)[0] for f in cuerpo.get('faltantes') or [] if f.get('campo')]
        contexto['pendiente'] = {k: v for k, v in {
            'tool': nombre, 'argumentos': argumentos, 'falta': falta, 'restantes': restantes[1:] or None,
            'opciones': [{'id': o['id'], 'texto': o['texto']} for o in cuerpo.get('opciones') or []] if falta else None,
            'continuar': (cuerpo.get('datos') or {}).get('campo_para_continuar')}.items() if v not in (None, [])}
        if preguntar_proyectos:
            contexto['pendiente']['falta'] = 'mencionar_proyectos'
    resultado = _respuesta(cuerpo['mensaje'], contexto, tokens, tool=nombre, codigo=cuerpo.get('codigo'),
                           opciones=cuerpo.get('opciones'), accion=cuerpo.get('accion'), datos=cuerpo.get('datos'))
    usuario = usuario_actual.get()
    if (usuario is not None and cuerpo.get('ok') and not tools.TOOLS[nombre].modifica
            and 'proyecto' in tools.TOOLS[nombre].propiedades and not argumentos.get('proyecto')
            and not contexto.get('dia_libre_avisado')):
        nombres = dia_libre.nombres(usuario)
        if nombres:
            lista_nombres = lista_texto(nombres)
            resultado['respuesta'] += f' (El proyecto «{lista_nombres}» está de día libre; no lo incluí.)'
            resultado['contexto']['dia_libre_avisado'] = True
            resultado['contexto']['ultima'] = resultado['respuesta']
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


def _dia_libre_de(usuario, proyecto_id):
    """El proyecto exacto está de día libre hoy."""
    if not isinstance(proyecto_id, int):
        return False
    return DiaLibre.objects.filter(proyecto__in=tools.proyectos_visibles(usuario), proyecto_id=proyecto_id,
                                   fecha=timezone.localdate()).exists()


def _bloqueado_por_dia_libre(usuario, contexto):
    """Solo bloquea cuando el proyecto del contexto está de día libre. Sin proyecto no bloquea: las consultas
    generales excluyen los proyectos de día libre y las acciones lo revisan al resolver el proyecto."""
    proyecto = eventos_oficina.proyecto_de_contexto(contexto)
    return _dia_libre_de(usuario, proyecto)


def conversar(usuario, mensaje, contexto=None, sugerencia=None, canal=PreguntaAgente.Canal.WEB, historial=None,
              aclara=None):
    """Atiende un mensaje del chat (o la sugerencia elegida) con los permisos del usuario.
    «aclara»: id de una pregunta suya con dislike que este mensaje explica de otra forma; si se resuelve con una tool,
    se aprende la frase original. Regresa {respuesta, contexto, tokens, sugerencias, pregunta, …}."""
    inicio = time.monotonic()
    contexto = dict(contexto or {})
    evento_origen = 'voz' if canal == PreguntaAgente.Canal.VOZ else 'web'
    evento_proyecto = eventos_oficina.proyecto_de_contexto(contexto)
    emitir_evento = canal != PreguntaAgente.Canal.CONSOLA
    if _bloqueado_por_dia_libre(usuario, contexto):
        # Sin «pensando», tools ni IA: solo se avisa y se cierra el estado para que el monito no quede pensando
        if emitir_evento:
            eventos_oficina.emitir(usuario, 'listo', proyecto=evento_proyecto, origen=evento_origen, texto='Día libre')
        resultado = _respuesta(MENSAJE_DIA_LIBRE, contexto, codigo='dia_libre')
        resultado['sugerencias'] = []
        resultado['via'] = via_de(resultado)
        pregunta = _anotar(usuario, mensaje or sugerencia, resultado, canal, inicio)
        resultado['pregunta'] = pregunta.pk if pregunta else None
        return resultado
    if emitir_evento:
        eventos_oficina.emitir(usuario, 'pensando', proyecto=evento_proyecto, origen=evento_origen)
        # La biblioteca es la consulta al conocimiento real del banco: el monito va hasta los libreros.
        # No se emite para una conversación normal, solo cuando el mensaje apunta a esa tool.
        if _consulta_biblioteca(mensaje):
            eventos_oficina.emitir(usuario, 'buscando', proyecto=evento_proyecto, origen=evento_origen,
                                   texto='Buscando en la biblioteca…')
    a_medias = bool(contexto.get('pendiente') or contexto.get('accion'))
    # Qué pregunta respondía el mensaje (para medir cuántas llamadas a la IA son solo para llenar un dato)
    previo = contexto.get('pendiente') if isinstance(contexto.get('pendiente'), dict) else {}
    paso = {'pendiente_tool': (previo.get('tool') or '')[:60] or None, 'pendiente_campo': (previo.get('falta') or '')[:60]
            or ('confirmar' if previo and contexto.get('accion') else None)}
    original = _por_aclarar(usuario, aclara)
    sidebar = contexto.get('proyecto_sidebar')
    anterior = contexto.get('ultima')
    anterior_mensaje = contexto.get('ultimo_mensaje')
    tiempos = {}
    token_medicion, token_memo = medicion.set(tiempos), aprendizaje.memo.set({})
    token_usuario = usuario_actual.set(usuario)
    try:
        if not canal_web.get() and not puente.activo():
            resultado = _respuesta(banco.error('agente_inactivo'), {}, codigo='agente_inactivo')
        else:
            resultado = _con_sugerencias(usuario, _conversar(usuario, mensaje, contexto, sugerencia, historial), sidebar)
    except Exception:
        if emitir_evento:
            eventos_oficina.emitir(usuario, 'error', proyecto=evento_proyecto, origen=evento_origen)
        raise
    finally:
        medicion.reset(token_medicion)
        aprendizaje.memo.reset(token_memo)
        usuario_actual.reset(token_usuario)
    tiempos['ms_cola'] = tiempos.get('ms_cola', puente.espera_cola.get(None))
    resultado['via'] = via_de(resultado)
    normal = normalizar(mensaje or '')
    # Red de seguridad: si una petición nueva recibe exactamente la respuesta anterior, no repetirla.
    if (resultado.get('respuesta') and resultado['respuesta'] == anterior and mensaje and anterior_mensaje != mensaje
            and not resultado.get('tool') and not resultado.get('accion') and resultado.get('codigo') not in A_MEDIAS
            and not REPITE.match(normal) and not campos.es_confirmacion(normal) and not campos.es_negacion(normal)):
        resultado['respuesta'] = ('No entendí esa consulta nueva. ¿Quieres que la trate como una consulta aparte '
                                  'o retomamos lo pendiente?')
        resultado['codigo'] = 'no_repetir'
        resultado['contexto'] = {**resultado.get('contexto', {}), 'ultima': resultado['respuesta']}
    if resultado.get('tool') and resultado.get('respuesta'):
        resultado['contexto'] = {**(resultado.get('contexto') or {}),
                                 'tema': {'tool': resultado['tool'], 'texto': resultado['respuesta'][:160]}}
    if mensaje:
        resultado['contexto'] = {**(resultado.get('contexto') or {}), 'ultimo_mensaje': mensaje[:500]}
    argumentos = resultado.pop('argumentos', None)
    # Se puede aprender si una tool respondió bien a un mensaje escrito que no completaba una acción a medias
    aprendible = bool(resultado.pop('tool_ok', False) and resultado.get('tool') and (mensaje or '').strip()
                      and not a_medias)
    pregunta = _anotar(usuario, mensaje or sugerencia, resultado, canal, inicio,
                       argumentos=argumentos if aprendible else None, aclara=original, extra={**paso, **tiempos})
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
    if emitir_evento:
        if resultado.get('codigo') in {'ia_no_disponible', 'agente_inactivo'}:
            # La oficina distingue el fallo real de red/modelo de una respuesta normal; sin rojo, en azul.
            eventos_oficina.emitir(usuario, 'sin_internet', proyecto=evento_proyecto, origen=evento_origen,
                                   texto='Sin conexión con la IA')
        elif not resultado.get('accion'):
            eventos_oficina.emitir(usuario, 'listo', proyecto=evento_proyecto, origen=evento_origen)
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
    # Una frase aprendida cuenta como aprendida aunque la tool después pregunte datos o pida confirmación
    if resultado.get('aprendida'):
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


def _anotar(usuario, mensaje, resultado, canal, inicio, argumentos=None, aclara=None, extra=None):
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
            argumentos=argumentos, aclara=aclara, **{k: v for k, v in (extra or {}).items() if v is not None})
    except Exception:  # el registro nunca debe tumbar el chat
        registro.exception('No se pudo registrar la pregunta del agente')
        return None


def respuesta_del_banco(mensaje):
    """Respuesta activa del banco de la consola cuya pregunta es igual al mensaje (sin acentos ni signos). Si no hay
    una igual, se compara sin espacios ni signos: «2+2» encuentra «2 + 2» y «qué onda» encuentra «que onda_»."""
    normal = normalizar(mensaje or '')
    if not normal:
        return None
    if exacta := RespuestaBanco.objects.filter(pregunta_normal=normal, activa=True).first():
        return exacta
    clave = aprendizaje.clave_flexible(mensaje)
    if not clave:
        return None
    return next((r for r in RespuestaBanco.objects.filter(activa=True).order_by('id')
                 if aprendizaje.clave_flexible(r.pregunta) == clave), None)


def _con_sugerencias(usuario, resultado, proyecto=None):
    # Siguientes pasos solo cuando no se espera un «sí», una opción o un dato; con el rol del proyecto activo
    if not resultado.get('accion') and not resultado.get('opciones') and resultado.get('codigo') not in A_MEDIAS | {'sin_permiso'}:
        resultado['sugerencias'] = sugerencias.siguientes(usuario, resultado.get('tool') or 'cancelar_accion',
                                                          excluir={resultado.get('atajo')}, proyecto=proyecto)
        if not resultado['sugerencias']:
            del resultado['sugerencias']
    return resultado


def _atajo(usuario, mensaje, hecho, contexto, sidebar=None):
    """Atiende sin modelo un atajo del banco o una sugerencia elegida (0 tokens). Una acción («haz un reporte») empieza
    en el proyecto activo del menú, si lo hay."""
    if 'respuesta' in hecho:
        _registrar(usuario, mensaje, hecho['respuesta'], 'atajo', (0, 0))
        return _respuesta(hecho['respuesta'], contexto, atajo=hecho.get('atajo'))
    nombre, argumentos = hecho['tool'], dict(hecho['argumentos'])
    if tools.TOOLS[nombre].modifica:
        _con_proyecto(usuario, nombre, argumentos, sidebar if isinstance(sidebar, int) else None, contexto)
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
    if consulta and cuerpo.get('ok'):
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
    if recurso in ('reportes', 'minutas'):
        # Los documentos se consultan en todos los proyectos accesibles; el menú lateral no los encierra en uno
        solo = {'proyecto': proyecto_objetivo.pk} if proyecto_objetivo else {}
        return 'consultar_datos', {**solo, 'recurso': recurso, 'operacion': 'listar', 'periodo': 'todo'}
    if recurso in ('incidentes', 'gastos'):
        return 'consultar_datos', {**argumentos, 'recurso': recurso, 'operacion': 'listar'}
    if recurso == 'proyectos':
        return 'listar_mis_proyectos', {}
    if recurso == 'invitaciones':
        return 'listar_mis_invitaciones', {'proyecto': proyecto_id} if proyecto_objetivo else {}
    return 'leer_avisos', {}


def _historial_corto(historial):
    """Para la IA local (modelo pequeño en CPU) solo los dos últimos turnos, recortados y con un presupuesto total.
    De la respuesta del asistente se conserva el final, donde está su pregunta («… ¿Confirmas?»); del mensaje de la
    persona, el principio. Si hay que recortar, se van los mensajes más viejos, nunca la última pregunta."""
    def recorte(m):
        texto = m['content']
        if len(texto) <= MAX_HISTORIAL_IA:
            return texto
        return '…' + texto[-MAX_HISTORIAL_IA:] if m.get('role') == 'assistant' else texto[:MAX_HISTORIAL_IA]

    mensajes = [{**m, 'content': recorte(m)} for m in list(historial or [])[-MAX_HISTORIAL_MENSAJES:]]
    while len(mensajes) > 2 and sum(len(m['content']) for m in mensajes) > MAX_HISTORIAL_TOTAL:
        mensajes.pop(0)
    return mensajes


def _responde_al_pendiente(usuario, mensaje, normal, pendiente):
    """El mensaje contesta la pregunta pendiente: es una de sus opciones o nombra el proyecto que se pidió."""
    opciones = pendiente.get('opciones') or []
    if any(normalizar(o['texto']) == normal for o in opciones):
        return True
    if pendiente.get('falta') not in FALTAS_PROYECTO:
        return False
    candidatos = [SimpleNamespace(pk=o['id'], nombre=o['texto']) for o in opciones] or proyectos_abiertos(usuario)
    return bool(proyectos_aproximados(mensaje, candidatos) or proyecto_mencionado(usuario, normal))


def _es_peticion_nueva(usuario, mensaje, normal, pendiente):
    """El mensaje es otra petición reconocible (banco, frase aprendida, atajo, guía, consulta o acción completa) y no
    la respuesta a la pregunta pendiente. Si la pregunta espera un texto libre (título, mensaje…), nunca se descarta:
    para salir de ese caso está «nueva consulta»."""
    if pendiente.get('falta') in TEXTO_LIBRE or SI.match(normal) or NO.match(normal) or SALUDO.fullmatch(normal):
        return False
    if _responde_al_pendiente(usuario, mensaje, normal, pendiente):
        return False
    herramienta = tools.TOOLS.get(pendiente.get('tool'))
    if _es_dato(normal, pendiente):
        return False
    # Las capas del sistema van primero: guía, atajo, consulta breve, acción completa y palabras clave.
    if canal_web.get() and guia.buscar(normal):
        return True
    if sugerencias.atajo_de_texto(usuario, mensaje, exacto=True):
        return True
    if _consulta_breve(usuario, normal, None, None) or extraer.consulta(usuario, normal):
        return True
    if CREAR_ACTIVIDAD.search(normal) or extraer.peticion(usuario, mensaje, normal):
        return True
    if herramienta and not herramienta.modifica and palabras_clave.interpretar(normal, usuario):
        return True
    # Lo enseñado solo interrumpe si ninguna capa del sistema lo reconoció.
    return bool(respuesta_del_banco(mensaje) or aprendizaje.buscar(mensaje))


def _es_dato(normal, pendiente):
    """El mensaje se lee como el dato que se preguntó (un valor de su lista, una fecha, una hora, sí/no)."""
    campo, nombre = pendiente.get('falta'), pendiente.get('tool')
    if not campo:
        return False
    if campo in BOOLEANOS:
        return campos.booleano(normal) is not None
    if campo == 'plantilla' and PREDETERMINADA.match(normal):
        return True
    if (lista := campos.lista_de(nombre, campo)) and campos.valor_de_lista(lista, normal):
        return True
    if campo in ('fecha', 'fecha_limite', 'fecha_inicio', 'desde', 'hasta'):
        return campos.fecha_en(normal, timezone.localdate()) is not None
    if campo == 'hora':
        return campos.hora_en(normal) is not None
    return bool(campos.elegir_opcion(normal, pendiente.get('opciones') or []))


def _apartar(contexto, interrupcion):
    """Aparta la pregunta pendiente o la acción por confirmar mientras se atiende otra consulta: _conversar la guarda
    unos turnos en «pendiente_previo» y, si era una acción, la recuerda al final de la respuesta («Sigue pendiente…»)."""
    contexto.pop('duda_texto', None)
    contexto.pop('guia_pedida', None)
    pendiente = contexto.pop('pendiente', None)
    accion = contexto.pop('accion', None)
    if isinstance(pendiente, dict) and pendiente.get('tool') and (pendiente.get('falta') or accion):
        interrupcion.update(pendiente=pendiente, pregunta=contexto.get('ultima') or '')
        if accion:
            interrupcion['accion'] = accion


def _descartar_accion(usuario, accion_id):
    """Borra la acción preparada que se reemplaza (al corregirla se prepara otra)."""
    try:
        AccionAgente.objects.filter(pk=accion_id, usuario=usuario).delete()
    except (ValueError, TypeError, ValidationError):
        pass


def _resumen_accion(usuario, accion_id):
    try:
        return AccionAgente.objects.filter(pk=accion_id, usuario=usuario).values_list('resumen', flat=True).first()
    except (ValueError, TypeError, ValidationError):
        return None


def _llamar_dato(usuario, nombre, argumentos, pendiente, contexto, campo):
    """Llama la tool con el dato nuevo. Si no lo entendió (fecha inválida, persona que no existe) y no volvió a
    preguntar por un campo, la pregunta sigue pendiente: así no se pierde lo que ya se tenía."""
    cuerpo, _ = tools.llamar(nombre, usuario, argumentos)
    resultado = _de_tool(nombre, argumentos, cuerpo, contexto)
    if (cuerpo.get('codigo') in {'invalido', 'fecha_pasada', 'no_encontrado'}
            and not (resultado['contexto'].get('pendiente') or {}).get('falta')):
        previos = {k: v for k, v in (pendiente.get('argumentos') or {}).items() if k != campo}
        resultado['contexto']['pendiente'] = {**pendiente, 'argumentos': previos, 'falta': campo}
    return resultado


def _llenar(usuario, mensaje, normal, pendiente, contexto):
    """Responde sin IA la pregunta pendiente cuando el mensaje es el dato: una opción ofrecida (por texto, número,
    «el segundo» o «el otro»), sí/no a una pregunta booleana, la plantilla por defecto, un texto libre, una fecha, una
    hora o un valor de lista («virtual», «alta»). Regresa la respuesta, o None si el mensaje parece otra cosa."""
    campo, nombre = pendiente.get('falta'), pendiente.get('tool')
    if (not campo or nombre not in tools.TOOLS or SALUDO.fullmatch(normal) or REPITE.match(normal)
            or CANCELA.match(normal) or normal == 'que pasa'):
        return None
    if campo in TEXTO_LIBRE and (AYUDA.fullmatch(normal) or QUE_PUEDO.fullmatch(normal)
                                 or (PUEDO.match(normal) and permisos.accion_preguntada(normal))):
        return None
    pregunta = bool(re.search(r'[¿?]', mensaje))
    opciones = pendiente.get('opciones') or []
    herramienta = tools.TOOLS[nombre]
    argumentos = dict(pendiente.get('argumentos') or {})
    if campo == 'plantilla' and PREDETERMINADA.match(normal):
        nuevos = {'usar_predeterminada': True}
    elif campo == 'plantilla' and opciones and OTRA_PLANTILLA.match(normal):
        texto = f'Las plantillas disponibles son: {lista_texto(o["texto"] for o in opciones)}. ¿Cuál usamos?'
        return _respuesta(texto, contexto, tool=nombre, codigo='datos_faltantes', opciones=opciones)
    elif opciones and (opcion := campos.elegir_opcion(normal, opciones, contexto.get('proyecto_actual'))):
        nuevos = {campo: opcion['id']}
    elif campo in BOOLEANOS:
        if (valor := campos.booleano(normal)) is None:
            if campos.es_confirmacion_debil(normal):
                return _respuesta('¿Sí o no?', contexto, tool=nombre, codigo='datos_faltantes')
            return None
        nuevos = {campo: valor}
    elif campo.startswith('campos.') or campo in TEXTO_LIBRE:
        # Un título o una descripción pueden decir «ayuda», «cómo» u «objetivos»; solo una pregunta los interrumpe
        if pregunta or campos.es_negacion(normal) or campos.es_confirmacion(normal):
            return None
        if campo.startswith('campos.'):
            nuevos = {'campos': {**(argumentos.get('campos') or {}), campo.split('.', 1)[1]: mensaje}}
        else:
            nuevos = {campo: mensaje}
    elif campo in DATO_DIRECTO:
        if (pregunta or len(normal.split()) > MAX_PALABRAS_DATO or campos.es_negacion(normal)
                or campos.es_confirmacion(normal)):
            return None
        valor = mensaje
        dichos = campos.extraer(nombre, normal, timezone.localdate(), herramienta.propiedades)
        if (lista := campos.lista_de(nombre, campo)) and (leido := campos.valor_de_lista(lista, normal)):
            valor = leido
        elif campo in PERSONAS:
            dictado = RESPONSABLE_DICTADO.search(mensaje) or re.match(r'^(.{1,80}?)\s+es el nombre\b', mensaje, re.I)
            valor = dictado[1].strip() if dictado else re.sub(r'^(?:a|para|con)\s+', '', mensaje.strip(), flags=re.I)
        elif dichos and campo not in ('fecha', 'fecha_limite', 'hora'):
            # «las plantillas de minuta, en proceso»: trae el dato y algo más; eso lo interpreta la IA
            return None
        nuevos = {campo: valor}
        if campo in ('fecha', 'fecha_limite', 'hora'):
            # «el viernes a las 5» completa la fecha y la hora a la vez; «el viernes» a «¿qué otra hora?» cambia el día
            dichos = campos.extraer(nombre, normal, timezone.localdate(), herramienta.propiedades)
            if dichos and campo not in dichos:
                argumentos.pop(campo, None)
            nuevos = {**dichos, campo: valor} if campo in dichos or not dichos else dichos
    else:
        return None
    argumentos.update(nuevos)
    return _llamar_dato(usuario, nombre, argumentos, pendiente, contexto, campo)


NO_CORRIGE = re.compile(r'^(?:no|nel|nop|mejor no)\b')


def _guardar_texto(usuario, pendiente, contexto, texto):
    """Guarda el texto que la persona confirmó como título/descripción, sin volver a preguntarle si parece una guía."""
    campo, nombre = pendiente.get('falta'), pendiente.get('tool')
    if not campo or nombre not in tools.TOOLS or not (campo in TEXTO_LIBRE or str(campo).startswith('campos.')):
        return None
    argumentos = dict(pendiente.get('argumentos') or {})
    if str(campo).startswith('campos.'):
        argumentos['campos'] = {**(argumentos.get('campos') or {}), str(campo).split('.', 1)[1]: texto}
    else:
        argumentos[campo] = texto
    return _llamar_dato(usuario, nombre, argumentos, pendiente, contexto, campo)


def _cambio_texto(datos):
    """«al martes 1 dic», «a las 17:00», «a prioridad alta»: cómo se dice el cambio que propone la persona."""
    partes = []
    for campo, valor in datos.items():
        if campo in ('fecha', 'fecha_limite'):
            partes.append(tools.fecha_texto(date.fromisoformat(valor)).replace('el ', 'al ', 1).replace('hoy', 'a hoy')
                          .replace('mañana', 'a mañana'))
        elif campo == 'hora':
            partes.append(f'a las {valor}')
        elif campo == 'titulo':
            partes.append(f'a «{valor}»')
        else:
            partes.append(f'a {str(valor).replace("_", " ")}')
    return ' y '.join(partes)


def _corregir(usuario, normal, pendiente, contexto):
    """Corrección de una acción preparada sin confirmarla ni cancelarla: «sí, pero mejor el martes» y «que sea alta»
    vuelven a preparar con el dato nuevo; «cambia la hora» pregunta la hora. Un «no» con corrección («no, mejor a las
    5») pregunta antes si la cambia o la cancela (decisión de la persona usuaria)."""
    nombre = pendiente.get('tool')
    if nombre not in tools.TOOLS:
        return None
    datos, campo = campos.correccion(nombre, normal, timezone.localdate(), tools.TOOLS[nombre].propiedades)
    if not datos and not campo:
        return None
    if datos and not campo and NO_CORRIGE.match(normal):
        contexto['duda_correccion'] = datos
        return _respuesta(f'¿La cambio {_cambio_texto(datos)}? Si prefieres cancelarla, dime «cancela».', contexto,
                          tool=nombre)
    return _aplicar_correccion(usuario, nombre, pendiente, contexto, datos, campo)


def _aplicar_correccion(usuario, nombre, pendiente, contexto, datos, campo=None):
    _descartar_accion(usuario, contexto.pop('accion', None))
    argumentos = dict(pendiente.get('argumentos') or {})
    if campo:
        argumentos.pop(campo, None)
        contexto['pendiente'] = {'tool': nombre, 'argumentos': argumentos, 'falta': campo}
        return _respuesta(banco.pregunta(nombre, campo), contexto, tool=nombre, codigo='datos_faltantes')
    argumentos.update(datos)
    return _llamar_dato(usuario, nombre, argumentos, pendiente, contexto, next(iter(datos)))


def _seguimiento(usuario, normal, seguimiento, contexto):
    """«Sí» a la pregunta con que terminó una consulta («¿Los marco como leídos?», «¿Quieres que siga con las
    demás?», «¿Quieres que te los lea?»): ejecuta lo que sigue sin IA. «No» la cierra."""
    if not isinstance(seguimiento, dict) or seguimiento.get('tool') not in tools.TOOLS:
        return None
    if campos.es_confirmacion(normal) or re.fullmatch(r'(?:si )?(?:sigue|siguele|continua|las demas|los demas|mas|'
                                                      r'leelos|lee(?:los)?|marcalos|marcalos como leidos)', normal):
        nombre, argumentos = seguimiento['tool'], dict(seguimiento.get('argumentos') or {})
        cuerpo, _ = tools.llamar(nombre, usuario, argumentos)
        return _de_tool(nombre, argumentos, cuerpo, contexto)
    if campos.es_negacion(normal):
        return _respuesta('Entendido. ¿Te ayudo con algo más?', contexto)
    if campos.es_confirmacion_debil(normal):
        return _respuesta('¿Lo hago? Di «sí» o «no».', contexto)
    return None


def _con_proyecto(usuario, nombre, argumentos, proyecto, contexto):
    """Agrega el proyecto explícito o, en una acción, el último elegido en esta conversación. Las consultas de
    documentos no lo usan: ellas recorren todos los proyectos visibles."""
    herramienta = tools.TOOLS.get(nombre)
    if not herramienta or 'proyecto' not in herramienta.propiedades or 'proyecto' in argumentos:
        return argumentos
    if proyecto:
        argumentos['proyecto'] = proyecto.pk if hasattr(proyecto, 'pk') else proyecto
    elif herramienta.modifica:
        actual = contexto.get('proyecto_actual')
        if isinstance(actual, int) and tools.proyectos_visibles(usuario).filter(pk=actual).exists():
            argumentos['proyecto'] = actual
            contexto['proyecto_recordado'] = actual
    return argumentos


def _nota_proyecto(usuario, resultado):
    """Avisa una sola vez que se recordará el proyecto elegido; no es una pregunta que frene la acción."""
    contexto = resultado.get('contexto')
    if not isinstance(contexto, dict):
        return resultado
    actual = contexto.pop('proyecto_recordado', None)
    if not actual or contexto.get('proyecto_memoria_avisado') == actual:
        return resultado
    nombre = tools.proyectos_visibles(usuario).filter(pk=actual).values_list('nombre', flat=True).first()
    if not nombre:
        return resultado
    contexto['proyecto_memoria_avisado'] = actual
    resultado['respuesta'] += (f' Usaré «{nombre}» para las siguientes peticiones de esta conversación; '
                               f'dime «cambia de proyecto» si quieres otro.')
    contexto['ultima'] = resultado['respuesta']
    return resultado


def _conversar(usuario, mensaje, contexto, sugerencia, historial=None):
    """Atiende el mensaje sin perder el hilo: si una consulta interrumpe una pregunta pendiente («¿De cuál proyecto?»
    → «¿cuáles proyectos tengo?»), la pregunta queda en «pendiente_previo» unos turnos y la siguiente respuesta que la
    conteste (el nombre del proyecto) completa la petición original."""
    normal = normalizar((mensaje or '').strip())
    previo = contexto.pop('pendiente_previo', None)
    if not isinstance(previo, dict) or not isinstance(previo.get('pendiente'), dict) or not previo['pendiente'].get('tool'):
        previo = None
    libre = previo and normal and not sugerencia and not contexto.get('pendiente') and not contexto.get('accion')
    if (libre and not CANCELA.match(normal) and previo['pendiente']['tool'] in tools.TOOLS
            and _responde_al_pendiente(usuario, mensaje, normal, previo['pendiente'])):
        contexto['pendiente'] = previo['pendiente']
        previo = None
    elif libre and previo.get('accion') and (campos.es_confirmacion(normal) or campos.es_negacion(normal)):
        # «sí» después de la consulta que interrumpió una acción por confirmar: se confirma la acción original
        contexto.update(pendiente=previo['pendiente'], accion=previo['accion'])
        previo = None
    sidebar, antes = contexto.get('proyecto_sidebar'), contexto.get('pendiente')
    interrupcion = {}
    resultado = _nota_proyecto(usuario, _atender(usuario, mensaje, contexto, sugerencia, historial, interrupcion))
    if interrupcion:
        previo = {**interrupcion, 'turnos': TURNOS_PENDIENTE_PREVIO}
    elif previo:
        previo = {**previo, 'turnos': int(previo.get('turnos') or 1) - 1}
    return _aviso_de_proyecto(usuario, _retomar(resultado, previo, normal), antes, sidebar)


def _aviso_de_proyecto(usuario, resultado, antes, sidebar):
    """Si cambió el proyecto activo del menú a mitad de una petición, se sigue con el proyecto donde empezó y se dice
    una vez: «Sigo con «App de inventario», donde empezaste…»."""
    contexto = resultado.get('contexto')
    ahora = (contexto or {}).get('pendiente') if isinstance(contexto, dict) else None
    original = ((antes or {}).get('argumentos') or {}).get('proyecto') if isinstance(antes, dict) else None
    if (not isinstance(sidebar, int) or not isinstance(original, int) or original == sidebar or not ahora
            or ahora.get('tool') != antes.get('tool') or contexto.get('proyecto_avisado') == sidebar):
        return resultado
    nombres = dict(tools.proyectos_visibles(usuario).filter(pk__in=[original, sidebar]).values_list('pk', 'nombre'))
    if original in nombres and sidebar in nombres:
        resultado['respuesta'] += (f' (Sigo con «{nombres[original]}», donde empezaste. Si lo querías en '
                                   f'«{nombres[sidebar]}», di «cancela» y vuelve a pedirlo.)')
        contexto.update(ultima=resultado['respuesta'], proyecto_avisado=sidebar)
    return resultado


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
    if previo.get('accion') and previo['turnos'] == TURNOS_PENDIENTE_PREVIO and previo.get('pregunta'):
        # La consulta interrumpió una acción por confirmar: se recuerda y el siguiente «sí» la confirma
        resultado['respuesta'] = f'{resultado["respuesta"]} Sigue pendiente: {previo["pregunta"]}'
        contexto['ultima'] = resultado['respuesta']
    elif (previo['pendiente'].get('falta') in FALTAS_PROYECTO and resultado.get('tool') == 'listar_mis_proyectos'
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
    # Opciones de la pregunta anterior por palabras clave, lo que sigue a una consulta («¿Los marco como leídos?») y la
    # lista que se acaba de mostrar («la segunda»): solo valen para este mensaje
    opciones_clave = contexto.pop('opciones_clave', None)
    seguimiento = contexto.pop('seguimiento', None)
    entidades = contexto.pop('entidades', None)

    # Sugerencia elegida en la web: se ejecuta tal cual, sin modelo
    if sugerencia and (hecho := sugerencias.resolver(usuario, sugerencia)):
        return _atajo(usuario, mensaje or sugerencia, hecho, contexto, sidebar)

    if not normal:
        cuerpo, _ = tools.llamar('resumen_inicio', usuario, {})
        return _de_tool('resumen_inicio', {}, cuerpo, {})

    rechaza = canal_web.get() and RECHAZA_ACCION.match(normal) and not guia.ACLARA_PREGUNTA.match(normal)
    # Acción preparada: solo un «sí» o un «no» completos la confirman o la cancelan («sí, pero mejor el martes» y
    # «no, mejor a las 5» la corrigen)
    duda = contexto.pop('duda_correccion', None)
    if contexto.get('accion') and isinstance(duda, dict) and pendiente.get('tool') in tools.TOOLS:
        # Respuesta a «¿La cambio al martes? Si prefieres cancelarla, dime «cancela».»
        if campos.es_confirmacion(normal):
            return _aplicar_correccion(usuario, pendiente['tool'], pendiente, contexto, duda)
        if campos.es_negacion(normal) and not CANCELA.match(normal) and not rechaza:
            resumen = _resumen_accion(usuario, contexto['accion']) or '¿Confirmas?'
            return _respuesta(f'La dejo como estaba. {resumen}', contexto, tool=pendiente['tool'])
    if contexto.get('accion'):
        if rechaza or campos.es_negacion(normal) or campos.es_confirmacion(normal):
            nombre = 'confirmar_accion' if campos.es_confirmacion(normal) and not rechaza else 'cancelar_accion'
            cuerpo, _ = tools.llamar(nombre, usuario, {'accion_id': contexto['accion']})
            resultado = _de_tool(nombre, {}, cuerpo, contexto)
            if cuerpo.get('codigo') == 'accion_vencida' and nombre == 'confirmar_accion' and pendiente.get('tool') in tools.TOOLS:
                # «¿La preparo de nuevo?»: el siguiente «sí» la vuelve a preparar con los mismos datos
                resultado['contexto']['pendiente'] = {'tool': pendiente['tool'], 'argumentos': pendiente.get('argumentos') or {},
                                                      'rehacer': True}
            return resultado
        if corregida := _corregir(usuario, normal, pendiente, contexto):
            return corregida
        if contexto.get('accion') and re.fullmatch(r'(?:ok |listo |perfecto )?(?:muchas )?gracias', normal):
            resumen = _resumen_accion(usuario, contexto['accion']) or '¿Confirmas?'
            return _respuesta(f'De nada. Sigue pendiente: {resumen} ¿Confirmas?', contexto, tool=pendiente.get('tool'),
                              accion={'id': contexto['accion']})
        if campos.es_confirmacion_debil(normal):
            resumen = _resumen_accion(usuario, contexto['accion']) or '¿Confirmas?'
            return _respuesta(f'¿Confirmas? {resumen}', contexto, tool=pendiente.get('tool'),
                              accion={'id': contexto['accion']})
    elif pendiente.get('rehacer'):
        if campos.es_confirmacion(normal):
            nombre, argumentos = pendiente['tool'], pendiente.get('argumentos') or {}
            cuerpo, _ = tools.llamar(nombre, usuario, argumentos)
            return _de_tool(nombre, argumentos, cuerpo, contexto)
        contexto.pop('pendiente', None)
        pendiente = {}
        if campos.es_negacion(normal):
            return _respuesta(banco.respuesta_fija('cancelar'), contexto)
    if CAMBIA_PROYECTO.fullmatch(normal):
        contexto.pop('proyecto_actual', None)
        contexto.pop('proyecto_memoria_avisado', None)
        if pendiente.get('tool') and 'proyecto' in tools.TOOLS[pendiente['tool']].propiedades:
            argumentos = dict(pendiente.get('argumentos') or {})
            argumentos.pop('proyecto', None)
            contexto['pendiente'] = {**pendiente, 'argumentos': argumentos}
            cuerpo, _ = tools.llamar(pendiente['tool'], usuario, argumentos)
            return _de_tool(pendiente['tool'], argumentos, cuerpo, contexto)
        visibles = list(tools.proyectos_visibles(usuario).order_by('nombre').values_list('nombre', flat=True))
        if not visibles:
            return _respuesta('No participas en ningún proyecto abierto.', contexto, codigo='sin_proyecto')
        return _respuesta(f'Claro. ¿De cuál proyecto? {lista_texto(visibles[:10])}.', contexto)
    if m := CAMBIA_PROYECTO_A.match(normal):
        nombre = m[1].strip()
        visibles = list(tools.proyectos_visibles(usuario).order_by('nombre'))
        encontrados = proyectos_aproximados(nombre, visibles)
        if not encontrados:
            nombres = lista_texto(p.nombre for p in visibles[:10]) or 'ninguno'
            return _respuesta(f'No encontré «{nombre}». Puedo cambiar a: {nombres}.', contexto)
        if len(encontrados) > 1:
            opciones = [{'id': p.pk, 'texto': p.nombre} for p in encontrados[:6]]
            return _respuesta('¿A cuál proyecto?', contexto, opciones=opciones)
        proyecto = encontrados[0]
        if _dia_libre_de(usuario, proyecto.pk):
            return _respuesta(MENSAJE_DIA_LIBRE, contexto, codigo='dia_libre')
        contexto['proyecto_actual'] = proyecto.pk
        contexto.pop('proyecto_memoria_avisado', None)
        aviso = ''
        anterior = (pendiente.get('argumentos') or {}).get('proyecto') if pendiente else None
        if isinstance(anterior, int) and anterior != proyecto.pk:
            anterior_nombre = tools.proyectos_visibles(usuario).filter(pk=anterior).values_list('nombre', flat=True).first()
            if anterior_nombre:
                aviso = f' La acción pendiente sigue para «{anterior_nombre}».'
        return _respuesta(f'Ahora trabajo en «{proyecto.nombre}».{aviso}', contexto)
    if PROYECTO_ACTIVO_PREGUNTA.search(normal):
        _apartar(contexto, interrupcion)
        proyecto_id = sidebar or contexto.get('proyecto_actual')
        proyecto = (tools.proyectos_visibles(usuario).filter(pk=proyecto_id).first()
                    if isinstance(proyecto_id, int) else None)
        if proyecto is None:
            return _respuesta('No hay proyecto activo; selecciona uno en el menú lateral.', contexto)
        extra = ' Hoy está de día libre.' if _dia_libre_de(usuario, proyecto.pk) else ''
        pendiente_proyecto = (pendiente.get('argumentos') or {}).get('proyecto') if pendiente else None
        if isinstance(pendiente_proyecto, int) and pendiente_proyecto != proyecto.pk:
            otro = tools.proyectos_visibles(usuario).filter(pk=pendiente_proyecto).values_list('nombre', flat=True).first()
            if otro:
                extra = f' La acción pendiente es para «{otro}».'
        return _respuesta(f'Estás usando «{proyecto.nombre}».{extra}', contexto)
    if not pendiente and not contexto.get('accion') and (seguida := _seguimiento(usuario, normal, seguimiento, contexto)):
        return seguida
    if CANCELA.match(normal) or rechaza:
        contexto.pop('pendiente', None)
        contexto.pop('accion', None)
        contexto.pop('duda_texto', None)
        contexto.pop('guia_pedida', None)
        texto = banco.respuesta_fija('cancelar') if pendiente or not rechaza else 'Entendido. ¿Qué quieres consultar?'
        return _respuesta(texto, contexto)
    # Salidas explícitas para cuando una pregunta o una acción se quedó atorada. Van antes de _es_peticion_nueva para
    # que funcionen incluso si la pregunta pendiente espera un texto libre (título, mensaje…).
    if REINICIAR.match(normal):
        if accion_id := contexto.get('accion'):
            _descartar_accion(usuario, accion_id)
        for clave in ('pendiente', 'accion', 'pendiente_previo', 'opciones_clave', 'seguimiento', 'entidades',
                      'duda_correccion', 'duda_texto', 'guia_pedida', 'proyecto_memoria_avisado'):
            contexto.pop(clave, None)
        return _respuesta('Listo. Empezamos de nuevo. ¿Qué necesitas?', contexto)
    if EN_QUE_QUEDAMOS.match(normal):
        if contexto.get('accion'):
            resumen = _resumen_accion(usuario, contexto['accion']) or '¿Confirmas?'
            return _respuesta(f'Sigue pendiente: {resumen} ¿Confirmas?', contexto, tool=pendiente.get('tool'),
                              accion={'id': contexto['accion']})
        if pendiente:
            return _respuesta(f'Te pregunté: {contexto.get("ultima") or "¿Qué dato falta?"}', contexto,
                              opciones=pendiente.get('opciones'))
        return _respuesta(f'No hay nada pendiente. Lo último fue: {contexto.get("ultima") or "nada todavía"}.',
                          contexto)
    # Una petición nueva gana a una pregunta que quedó sin responder: si no, todo se tomaría como su respuesta
    if pendiente and _es_peticion_nueva(usuario, mensaje, normal, pendiente):
        # La pregunta (o la acción por confirmar) no se olvida: _conversar la guarda unos turnos por si la siguiente
        # respuesta la contesta, y una acción se recuerda al final de la respuesta
        _apartar(contexto, interrupcion)
        pendiente = {}
    if canal_web.get() and normal == 'que pasa':
        return _respuesta('¿Quieres saber qué está pasando en tu proyecto o tienes otra pregunta?', contexto)
    if REPITE.match(normal) and contexto.get('ultima'):
        return _respuesta(contexto['ultima'], contexto)
    # Un saludo con una pregunta pendiente saluda y repite la pregunta (no se toma como la respuesta)
    if pendiente and SALUDO.fullmatch(normal):
        pregunta = contexto.get('ultima')
        return _respuesta(f'{saludo(usuario, normal)} {pregunta or "¿En qué puedo ayudarte?"}', contexto,
                          opciones=pendiente.get('opciones'))
    if pendiente.get('falta') == 'mencionar_proyectos':
        opciones = pendiente.get('opciones') or []
        pendiente['falta'] = 'proyecto'
        contexto['pendiente'] = pendiente
        nombres = [o['texto'] for o in opciones]
        if campos.es_confirmacion(normal) or PROYECTOS_PREGUNTA.search(normal):
            if not nombres:
                return _respuesta('No hay proyectos disponibles para esta acción.', contexto)
            return _respuesta(f'Puedes decirme: {lista_texto(nombres)}. ¿Cuál eliges?', contexto, opciones=opciones)
        if campos.es_negacion(normal) and not CANCELA.match(normal):
            return _respuesta('Dime el nombre del proyecto.', contexto)
        if llenado := _llenar(usuario, mensaje, normal, pendiente, contexto):
            return llenado
        if nombres:
            return _respuesta(f'No entendí el proyecto. Puedes decirme: {lista_texto(nombres)}. ¿Cuál eliges?',
                              contexto, opciones=opciones)
        return _respuesta('Dime el nombre del proyecto.', contexto)
    # Un título o una descripción que parece una guía: preguntar si es el dato o si quiere la guía.
    duda_texto = contexto.get('duda_texto') if isinstance(contexto.get('duda_texto'), dict) else None
    if duda_texto and pendiente:
        if ES_TITULO.match(normal):
            contexto.pop('duda_texto', None)
            contexto.pop('guia_pedida', None)
            if guardado := _guardar_texto(usuario, pendiente, contexto, duda_texto.get('mensaje') or ''):
                return guardado
        elif QUIERE_GUIA.match(normal):
            contexto.pop('duda_texto', None)
            tema_duda = guia.buscar(normalizar(duda_texto.get('mensaje') or ''), contar=True)
            if tema_duda:
                return _respuesta(f'{tema_duda.guia}\n\nCuando quieras, dime el título.', contexto)
            contexto['guia_pedida'] = True
            return _respuesta('¿De qué quieres el paso a paso?', contexto, codigo='guia_opciones',
                              opciones=guia.opciones())
        else:
            contexto.pop('duda_texto', None)
    if contexto.pop('guia_pedida', None) and pendiente:
        tema_duda = guia.buscar(normal, contar=True)
        if tema_duda:
            return _respuesta(f'{tema_duda.guia}\n\nCuando quieras, dime el título.', contexto)
    if pendiente.get('falta') in TEXTO_LIBRE and not contexto.get('accion'):
        tema_duda = guia.buscar(normal)
        if tema_duda or guia.pide_temas(normal):
            contexto['duda_texto'] = {'mensaje': mensaje, 'campo': pendiente.get('falta')}
            que = 'la guía para crearlo' if tema_duda else 'que te muestre las guías'
            return _respuesta(f'¿«{mensaje}» es el título o quieres {que}?', contexto, codigo='duda_texto',
                              opciones=[{'id': 'texto', 'texto': 'Es el título'},
                                        {'id': 'guia', 'texto': 'Quiero la guía'}])
    # La respuesta a la pregunta pendiente: el dato se lee sin IA (fecha, hora, opción, sí/no, texto libre…)
    if pendiente.get('falta') and not contexto.get('accion') and (llenado := _llenar(usuario, mensaje, normal, pendiente, contexto)):
        return llenado
    # Con una acción por confirmar, un mensaje corto que no es sí, no ni una corrección («ok gracias») la recuerda
    if contexto.get('accion') and len(normal.split()) <= 3 and not PUEDO.match(normal) and not SALUDO.fullmatch(normal) and (
            resumen := _resumen_accion(usuario, contexto['accion'])):
        return _respuesta(f'Sigue pendiente: {resumen} Responde «sí» para confirmar o «no» para cancelar.', contexto,
                          tool=pendiente.get('tool'), accion={'id': contexto['accion']})
    # Lo que enseñó la persona usuaria ya no gana a las guías ni a los comandos del sistema: el banco y las frases
    # aprendidas se revisan al final, solo si ninguna capa del sistema reconoció el mensaje.
    proyecto_objetivo = None
    activo_explicito = canal_web.get() and PROYECTO_ACTIVO.search(normal)
    tema = guia.buscar(normal, contar=True) if canal_web.get() else None
    pide_guia = canal_web.get() and guia.pide_temas(normal)
    crear = canal_web.get() and not tema and not pide_guia and CREACION_ACTIVIDAD.search(normal)
    if activo_explicito or (canal_web.get() and sidebar and ESTE_PROYECTO.search(normal)) or crear:
        proyecto_id = sidebar
        if not activo_explicito:
            mencionado = proyecto_mencionado(usuario, normal)
            proyecto_id = mencionado or sidebar
            if crear and mencionado is None:
                indicado = re.search(r'\b(?:en|para) (?:el )?proyecto (?:llamado |de nombre )?(.+)$', normal)
                if indicado and not ESTE_PROYECTO.search(normal):
                    return _respuesta('No encontré el proyecto indicado entre los que puedes consultar.', {},
                                      codigo='sin_permiso')
        if not proyecto_id and not crear:
            texto = ('¿De cuál proyecto? Dime el nombre del proyecto.' if canal_voz.get()
                     else 'Selecciona un proyecto activo en el menú lateral e inténtalo de nuevo.')
            return _respuesta(texto, {}, codigo='sin_proyecto')
        if proyecto_id:
            proyecto_objetivo = tools.proyectos_visibles(usuario).filter(pk=proyecto_id).first()
            if not proyecto_objetivo:
                texto = ('No tienes acceso a ese proyecto. Dime otro nombre.' if canal_voz.get()
                         else 'Tu cuenta no tiene acceso al proyecto activo. Selecciona un proyecto disponible.')
                return _respuesta(texto, {}, codigo='sin_permiso')
            contexto['proyecto_actual'] = proyecto_objetivo.pk
            if _dia_libre_de(usuario, proyecto_objetivo.pk):
                return _respuesta(MENSAJE_DIA_LIBRE, contexto, codigo='dia_libre')

    if pide_guia and not tema:
        # «paso a paso» o «dame una guía» sin tema: se ofrecen las guías más comunes, sin IA.
        _apartar(contexto, interrupcion)
        opciones = guia.opciones()
        return _respuesta('¿De qué quieres el paso a paso?', contexto, codigo='guia_opciones', opciones=opciones)

    if tema:
        _apartar(contexto, interrupcion)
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
            if canal_voz.get():
                nombres = list(tools.proyectos_visibles(usuario).order_by('nombre').values_list('nombre', flat=True))
                if nombres:
                    return _respuesta(f'¿De cuál proyecto? Puedo mencionarte: {lista_texto(nombres[:10])}.',
                                      contexto, codigo='sin_proyecto')
                return _respuesta('No participas en ningún proyecto abierto.', contexto, codigo='sin_proyecto')
            return _respuesta('Selecciona el proyecto en el menú lateral para darte los pasos según tu rol.',
                              contexto, codigo='sin_proyecto')
        contexto['proyecto_actual'] = proyecto.pk
        lider = usuario.es_lider_de(proyecto)
        cuerpo = tema.guia if lider else tema.miembro
        codigo = 'sin_permiso' if not lider and not tema.permiso_miembro else None
        return _respuesta(cuerpo.replace('{proyecto}', proyecto.nombre), contexto, codigo=codigo)

    if canal_web.get() and (consulta := _consulta_breve(usuario, normal, proyecto_objetivo, sidebar)):
        _apartar(contexto, interrupcion)
        # Un atajo con la misma frase gana: tiene los argumentos afinados (p. ej. incidentes abiertos)
        if hecho := sugerencias.atajo_de_texto(usuario, mensaje, exacto=True):
            return _atajo(usuario, mensaje, hecho, contexto)
        nombre, argumentos = consulta
        cuerpo, _ = tools.llamar(nombre, usuario, argumentos)
        return _de_tool(nombre, argumentos, cuerpo, contexto)

    creacion_activa = bool(crear)
    if creacion_activa:
        if proyecto_objetivo:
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
        argumentos = {'proyecto': proyecto_objetivo.pk} if proyecto_objetivo else {}
        resto = mensaje
        if titulo := TITULO_ACTIVIDAD.search(mensaje):
            argumentos['titulo'] = re.split(r',|\s+y\s+as[ií]gn', titulo[1], maxsplit=1, flags=re.I)[0].strip()
            resto = resto.replace(argumentos['titulo'], ' ')
        if responsable := RESPONSABLE_DICTADO.search(mensaje):
            argumentos['responsable'] = responsable[1].strip()
        # Fecha límite y prioridad dichas fuera del título («… para el viernes, prioridad alta»)
        dichos = campos.extraer(nombre, normalizar(resto), timezone.localdate(), tools.TOOLS[nombre].propiedades)
        argumentos.update({k: v for k, v in dichos.items() if k in ('fecha_limite', 'prioridad')})
        _con_proyecto(usuario, nombre, argumentos, None, contexto)
        proveedor = _proveedor()
        # «crea una actividad» (sin más) o con su título: la tool pregunta lo que falta, sin IA
        sobrantes = set(normal.split()) - PALABRAS_CREACION
        if canal_voz.get() or (proveedor is ollama and not puente.activo()) or 'titulo' in argumentos or not sobrantes:
            cuerpo, _ = tools.llamar(nombre, usuario, argumentos)
            return _de_tool(nombre, argumentos, cuerpo, contexto)
        # La petición con proyecto activo inicia una creación con el destino fijado.
        pendiente = {'tool': nombre, 'argumentos': argumentos}
    # (El banco de respuestas y las frases aprendidas ya se revisaron antes de los temas y las consultas rápidas.)
    if SALUDO.fullmatch(normal):
        opciones = pendiente.get('opciones')
        pregunta = contexto.get('ultima') if pendiente else None
        return _respuesta(f'{saludo(usuario, normal)} {pregunta or "¿En qué puedo ayudarte?"}', contexto, opciones=opciones)
    if (canal_web.get() and re.search(r'\b(?:objetivos?|proposito|descripcion)\b', normal)
            and re.search(r'\b(?:proyectos?|que tiene|cuales son|dime|muestrame)\b', normal)
            and not re.search(r'\b(?:crear?|edita\w*|actualiz\w*|cambia\w*|agrega\w*|defin\w*)\b', normal)):
        _apartar(contexto, interrupcion)
        proyecto = proyecto_objetivo.pk if proyecto_objetivo else (proyecto_mencionado(usuario, normal) or sidebar)
        indicado = re.search(r'\b(?:(?:del|el) proyecto|proyecto (?:llamado|de nombre)) (.+)$', normal)
        proyecto = proyecto or (indicado[1] if indicado else None) or sidebar or contexto.get('proyecto_actual')
        campo = 'descripcion' if re.search(r'\bdescripcion\b', normal) else 'objetivos'
        argumentos = {'campo': campo, **({'proyecto': proyecto} if proyecto else {})}
        cuerpo, _ = tools.llamar('buscar_proyecto', usuario, argumentos)
        if cuerpo.get('ok'):
            _registrar(usuario, mensaje, cuerpo['mensaje'], 'buscar_proyecto', (0, 0))
        return _de_tool('buscar_proyecto', argumentos, cuerpo, contexto)
    # Ayuda y permisos no borran lo que estaba a medias: se aparta y se retoma (o se recuerda la acción)
    if QUE_PUEDO.search(normal) and len(normal.split()) <= 8:
        if pendiente.get('falta') not in TEXTO_LIBRE:
            _apartar(contexto, interrupcion)
        return _respuesta(permisos.capacidades(usuario), contexto)
    if PUEDO.match(normal) and (preguntada := permisos.accion_preguntada(normal)):
        if pendiente.get('falta') not in TEXTO_LIBRE:
            _apartar(contexto, interrupcion)
        return _respuesta(permisos.puede(usuario, preguntada), contexto)
    if AYUDA.search(normal) and len(normal.split()) <= 6:
        if pendiente.get('falta') not in TEXTO_LIBRE:
            _apartar(contexto, interrupcion)
        return _respuesta(permisos.capacidades(usuario), contexto)
    if canal_web.get() and _pregunta_integrantes(normal):
        _apartar(contexto, interrupcion)
        proyecto = proyecto_objetivo.pk if proyecto_objetivo else (proyecto_mencionado(usuario, normal) or sidebar)
        nombre = re.search(r'\bproyecto (?:llamado |de nombre )?(.+)$', normal)
        if proyecto is None and nombre:
            proyecto = nombre[1]
        if proyecto is None:
            proyecto = contexto.get('proyecto_actual')
        if isinstance(proyecto, int) and _dia_libre_de(usuario, proyecto):
            return _respuesta(MENSAJE_DIA_LIBRE, contexto, codigo='dia_libre')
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
    if pendiente.get('continuar') and campos.es_confirmacion(normal):
        argumentos = {**pendiente['argumentos'], pendiente['continuar']: True}
        cuerpo, _ = tools.llamar(pendiente['tool'], usuario, argumentos)
        return _de_tool(pendiente['tool'], argumentos, cuerpo, contexto)
    if pendiente and campos.es_negacion(normal):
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

    # «La segunda» o «esa» sobre una lista de reuniones: abre el detalle sin IA.
    if (canal_web.get() and not pendiente and not contexto.get('accion') and entidades
            and (referencia := extraer.referencia_reunion(mensaje, normal, entidades))):
        nombre, argumentos = referencia
        cuerpo, _ = tools.llamar(nombre, usuario, argumentos)
        if cuerpo.get('ok'):
            _registrar(usuario, mensaje, cuerpo['mensaje'], nombre, (0, 0))
        return _de_tool(nombre, argumentos, cuerpo, contexto)

    # Petición frecuente dicha completa («agenda una reunión el jueves a las 4 virtual», «marca Login como terminada»,
    # «avísale a Ana que…», «¿qué tiene Luis?»): sin IA, la tool pregunta lo que falte y pide confirmación
    if canal_web.get() and not pendiente and not contexto.get('accion') and (
            leida := extraer.peticion(usuario, mensaje, normal, proyecto_objetivo.pk if proyecto_objetivo else sidebar,
                                      entidades)):
        nombre, argumentos = leida
        _con_proyecto(usuario, nombre, argumentos, proyecto_objetivo.pk if proyecto_objetivo else sidebar, contexto)
        cuerpo, _ = tools.llamar(nombre, usuario, argumentos)
        resultado = _de_tool(nombre, argumentos, cuerpo, contexto)
        if not tools.TOOLS[nombre].modifica and cuerpo.get('ok'):
            _registrar(usuario, mensaje, cuerpo['mensaje'], nombre, (0, 0))
        return resultado

    # Mensaje igual a un atajo del banco (sin una tool a medias, para no robarle la respuesta a su pregunta)
    proveedor = _proveedor()
    catalogo_amplio = proveedor is not ollama
    if (not pendiente and not CREAR_ACTIVIDAD.search(normal)
            and (hecho := sugerencias.atajo_de_texto(usuario, mensaje, exacto=historial is not None and not canal_voz.get()))):
        return _atajo(usuario, mensaje, hecho, contexto, sidebar)

    # Palabras clave (sin IA): consultas claras aunque vengan con errores de transcripción o habla coloquial
    if not pendiente and not contexto.get('accion') and not CREAR_ACTIVIDAD.search(normal):
        proyecto_clave = proyecto_objetivo.pk if proyecto_objetivo else (proyecto_mencionado(usuario, normal) or sidebar)
        elegida = palabras_clave.elegir(normal, opciones_clave) if isinstance(opciones_clave, list) else None
        interpretado = ((elegida['tool'], elegida['argumentos']) if elegida
                        else palabras_clave.interpretar(normal, usuario, proyecto=proyecto_clave))
        if interpretado:
            return _por_palabras_clave(usuario, mensaje, interpretado, contexto, proyecto_clave)

    # Lo enseñado es el último apoyo antes de la IA: si una guía, un atajo, una consulta breve o una palabra clave ya
    # reconoció el mensaje, esa capa del sistema ganó. El banco va antes que las frases aprendidas.
    if not pendiente and not contexto.get('accion') and (fija := respuesta_del_banco(mensaje)):
        RespuestaBanco.objects.filter(pk=fija.pk).update(usos=F('usos') + 1)
        return _respuesta(fija.respuesta, contexto, respuesta_banco=fija.pk)
    if (not pendiente and not contexto.get('accion') and (aprendida := aprendizaje.buscar(mensaje))
            and aprendida.tool in tools.TOOLS):
        return _de_aprendida(usuario, mensaje, aprendida, contexto, sidebar or contexto.get('proyecto_actual'))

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
    sistema = SISTEMA.format(fuera=banco.error('fuera_de_alcance'))
    if catalogo_amplio:
        sistema += ' ' + guia.repositorio()[0] + '\nMapa de consultas:\n' + guia.mapa_consultas()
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
    tema_anterior = contexto.get('tema') if isinstance(contexto.get('tema'), dict) else None
    if tema_anterior and tema_anterior.get('texto'):
        sistema += (f' Lo último que se habló fue: {tema_anterior["texto"]}. Si la petición es distinta, '
                    'no repitas esa respuesta.')
    # Lo variable al final, para no romper el prefijo que Ollama ya tiene en caché
    proyecto_rol = (proyecto_objetivo.pk if proyecto_objetivo
                    else (pendiente.get('argumentos') or {}).get('proyecto') if pendiente else None) or sidebar
    sistema += QUIEN.format(dia=DIAS[ahora.weekday()], fecha=f'{ahora:%Y-%m-%d}', nombre=usuario.nombre_completo,
                            rol=_rol(usuario, proyecto_rol))
    if pendiente:
        sistema += (f' Estás completando {pendiente["tool"]}; ya tienes estos argumentos: '
                    f'{json.dumps(pendiente["argumentos"], ensure_ascii=False, default=str)}. Llama la tool con ellos '
                    'más lo que responda el usuario.')
    if proyecto_objetivo:
        sistema += f' La petición se refiere al proyecto activo, ID {proyecto_objetivo.pk}.'
    try:
        if canal_web.get() and proveedor is ollama and not puente.activo():
            return _sin_ia(usuario, mensaje, [] if historial is not None else sugeridas, contexto)
        previos = _historial_corto(historial) if proveedor is ollama else (historial or [])
        inicio_ia = time.monotonic()
        try:
            respuesta, entrada, salida = proveedor([{'role': 'system', 'content': sistema}, *previos,
                                                   {'role': 'user', 'content': mensaje}], _esquemas(nombres, pendiente))
        finally:
            medicion.get()['ms_ia'] = int((time.monotonic() - inicio_ia) * 1000)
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
            # Lo ya validado manda: la IA rellena lo nuevo, no sobrescribe un dato que la tool ya aceptó
            argumentos = {**argumentos, **pendiente['argumentos']}
        if llamada['name'] == 'consultar_datos' and argumentos.get('recurso') == 'actividades':
            if re.search(r'\b(?:mis (?:actividades|tareas)|tengo(?! visibles\b)|asignad[ao]s? a mi|a mi cargo)\b', normal):
                argumentos['solo_mias'] = True
            elif re.search(r'\b(?:actividades|tareas)\b', normal) and not pendiente:
                argumentos.pop('solo_mias', None)
        _con_proyecto(usuario, llamada['name'], argumentos,
                      proyecto_objetivo.pk if proyecto_objetivo else None, contexto)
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
        _con_proyecto(usuario, sugeridas[0], argumentos,
                      proyecto_objetivo.pk if proyecto_objetivo else None, contexto)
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
    if nombre != 'listar_mis_invitaciones':
        _con_proyecto(usuario, nombre, argumentos, proyecto, contexto)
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
