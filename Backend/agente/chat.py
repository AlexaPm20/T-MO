"""Chat de texto de Tmo-T AI con la IA local del servidor (Ollama, la misma instancia compartida del host).

Para gastar los menos tokens posibles el modelo solo elige la tool y sus argumentos; no explora el proyecto ni
redacta la respuesta: se contesta con el «mensaje» que devuelve la tool. Lo que no necesita modelo se resuelve antes:

- Mensaje vacío (al abrir el chat): resumen_inicio.
- «sí» / «no» / «cancela» con una acción preparada: confirmar_accion / cancelar_accion.
- «sí» a una pregunta de continuar (reasignar, función distinta): se repite la tool con ese permiso.
- «repite» y «¿qué puedes hacer?»: respuesta fija del banco de memoria.

Al modelo solo se le mandan las tools de las intenciones que el banco reconoce en el mensaje (máximo 2), o la tool
que está a medias cuando faltaban datos. El chat no guarda estado: el cliente devuelve en cada mensaje el «contexto»
que recibió (tool a medias, acción por confirmar y última respuesta).
"""
import json
import re
import urllib.error
import urllib.request

from django.conf import settings
from django.utils import timezone

from basedatos.excepciones import traducir_errores

from . import banco, tools
from .interprete import DIAS, normalizar
from .models import PeticionAgente

SI = re.compile(r'^(si|sip|claro|confirmo|confirmar|adelante|dale|ok|okay|va|de acuerdo|hazlo|correcto|esta bien|'
                r'por favor|si por favor|si claro|envialo|mandalo|agendala|asignala|registralo|guardalo|proponla)\b')
NO = re.compile(r'^(no|nop|cancela|cancelar|cancelalo|olvidalo|mejor no|dejalo)\b')
CANCELA = re.compile(r'^(cancela|cancelar|cancelalo|olvidalo|dejalo)\b')
REPITE = re.compile(r'^(repite|repitelo|otra vez|no te entendi|que dijiste)\b')
AYUDA = re.compile(r'\b(que puedes hacer|que sabes hacer|en que me ayudas|ayuda|que haces)\b')
# Códigos que dejan la tool a medias: el siguiente mensaje completa sus argumentos
A_MEDIAS = {'datos_faltantes', 'ambiguo', 'ya_asignada', 'funcion_distinta', 'fecha_pasada', 'conflicto_horario',
            'invalido', 'sin_entregables'}
MAX_TOOLS = 2
SISTEMA = ('Eres Tmo-T AI, el asistente de gestión de proyectos. Hoy es {dia} {fecha}. El usuario es {nombre} ({rol}). '
           'Responde siempre en español de México. Para cualquier petición sobre actividades, reuniones, avisos, '
           'plantillas, reportes, minutas, incidentes, presupuesto o avance, llama una de las tools con los datos que '
           'dio el usuario; no inventes ni adivines datos que no dijo, deja fuera los argumentos que no conozcas. '
           'Pasa fechas y horas tal como las dijo el usuario (por ejemplo «el jueves», «a las 4»). Si te piden algo '
           'fuera de eso y no es pedir ayuda con un bloqueo de trabajo, responde exactamente: «{fuera}»')
APOYO = ('Si el usuario está atorado con su trabajo, responde en máximo tres frases con una pregunta para entender el '
         'bloqueo o una sugerencia concreta, sin inventar datos del proyecto.')


class IANoDisponible(Exception):
    """Ollama no respondió (apagado, sin modelo o tardó demasiado)."""


def ollama(mensajes, herramientas):
    """Una llamada a /api/chat de Ollama. Regresa (mensaje del asistente, tokens de entrada, tokens de salida)."""
    if not settings.IA_URL:
        raise IANoDisponible('IA_URL vacía')
    cuerpo = {'model': settings.IA_MODELO, 'stream': False, 'keep_alive': '10m', 'messages': mensajes,
              'options': {'temperature': 0, 'num_ctx': settings.IA_CONTEXTO, 'num_predict': 200,
                          'num_thread': settings.IA_HILOS}}
    if herramientas:
        cuerpo['tools'] = herramientas
    peticion = urllib.request.Request(f'{settings.IA_URL.rstrip("/")}/api/chat', data=json.dumps(cuerpo).encode(),
                                      headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(peticion, timeout=settings.IA_ESPERA_SEGUNDOS) as r:
            datos = json.loads(r.read())
    except (urllib.error.URLError, TimeoutError, ConnectionError, json.JSONDecodeError, OSError) as error:
        raise IANoDisponible(str(error)) from error
    if 'message' not in datos:
        raise IANoDisponible(datos.get('error', 'respuesta sin mensaje'))
    return datos['message'], int(datos.get('prompt_eval_count') or 0), int(datos.get('eval_count') or 0)


def _esquemas(nombres):
    return [tools.TOOLS[n].esquema() for n in nombres if n in tools.TOOLS]


def _tools_para(texto):
    """Tools de las intenciones que mejor reconoce el banco en el mensaje (sin modelo; empates incluidos)."""
    coincidencias = [c for c in banco.consultar(palabras=texto)['coincidencias'] if c['tipo'] == 'intencion']
    mejor = max((c['puntaje'] for c in coincidencias), default=0)
    nombres = []
    for c in (c for c in coincidencias if c['puntaje'] == mejor):
        tool = c['tool']
        if tool and tool not in nombres:
            nombres.append(tool)
    return nombres[:MAX_TOOLS]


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
        contexto['pendiente'] = {'tool': nombre, 'argumentos': argumentos,
                                 'continuar': (cuerpo.get('datos') or {}).get('campo_para_continuar')}
    return _respuesta(cuerpo['mensaje'], contexto, tokens, tool=nombre, codigo=cuerpo.get('codigo'),
                      opciones=cuerpo.get('opciones'), accion=cuerpo.get('accion'), datos=cuerpo.get('datos'))


def _registrar(usuario, mensaje, respuesta, tool, tokens):
    """Deja la consulta en el historial del agente con los tokens que usó (las acciones se registran al confirmarlas)."""
    with traducir_errores():
        PeticionAgente.objects.create(
            comando=mensaje[:500], accion=tool, tipo=PeticionAgente.Tipo.CONSULTAR, usuario=usuario,
            canal=PeticionAgente.Canal.WEB, estado=PeticionAgente.Estado.RESPONDIDA, respuesta=respuesta,
            tokens_entrada=tokens[0] or None, tokens_salida=tokens[1] or None)


def conversar(usuario, mensaje, contexto=None):
    """Atiende un mensaje del chat con los permisos del usuario. Regresa {respuesta, contexto, tokens, …}."""
    contexto = dict(contexto or {})
    mensaje = (mensaje or '').strip()
    normal = normalizar(mensaje)
    pendiente = contexto.get('pendiente') or {}

    if not normal:
        cuerpo, _ = tools.llamar('resumen_inicio', usuario, {})
        return _de_tool('resumen_inicio', {}, cuerpo, {})

    # Acción preparada: «sí» la ejecuta y «no» la descarta, sin modelo
    if contexto.get('accion') and (SI.match(normal) or NO.match(normal)):
        nombre = 'confirmar_accion' if SI.match(normal) else 'cancelar_accion'
        cuerpo, _ = tools.llamar(nombre, usuario, {'accion_id': contexto['accion']})
        return _de_tool(nombre, {}, cuerpo, {})
    if CANCELA.match(normal):
        return _respuesta(banco.respuesta_fija('cancelar'), {})
    if REPITE.match(normal) and contexto.get('ultima'):
        return _respuesta(contexto['ultima'], contexto)
    if AYUDA.search(normal) and len(normal.split()) <= 6:
        return _respuesta(banco.respuesta_fija('ayuda', _rol(usuario)), {})

    # «Sí» a «¿Deseas reasignarla?» o «¿Quieres continuar?»: se repite la tool con ese permiso
    if pendiente.get('continuar') and SI.match(normal):
        argumentos = {**pendiente['argumentos'], pendiente['continuar']: True}
        cuerpo, _ = tools.llamar(pendiente['tool'], usuario, argumentos)
        return _de_tool(pendiente['tool'], argumentos, cuerpo, contexto)
    if pendiente and NO.match(normal):
        return _respuesta(banco.respuesta_fija('cancelar'), {})

    nombres = [pendiente['tool']] if pendiente else _tools_para(mensaje)
    ahora = timezone.localtime()
    sistema = SISTEMA.format(dia=DIAS[ahora.weekday()], fecha=f'{ahora:%Y-%m-%d}', nombre=usuario.nombre_completo,
                             rol=_rol(usuario), fuera=banco.error('fuera_de_alcance'))
    if pendiente:
        sistema += (f' Estás completando {pendiente["tool"]}; ya tienes estos argumentos: '
                    f'{json.dumps(pendiente["argumentos"], ensure_ascii=False, default=str)}. Llama la tool con ellos '
                    'más lo que responda el usuario.')
    if not nombres:
        sistema += ' ' + APOYO
    try:
        respuesta, entrada, salida = ollama([{'role': 'system', 'content': sistema},
                                             {'role': 'user', 'content': mensaje}], _esquemas(nombres))
    except IANoDisponible:
        return _sin_ia(usuario, mensaje, nombres, contexto)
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
        if pendiente:
            argumentos = {**pendiente['argumentos'], **argumentos}
        cuerpo, _ = tools.llamar(llamada['name'], usuario, argumentos)
        resultado = _de_tool(llamada['name'], argumentos, cuerpo, contexto, tokens)
        if not tools.TOOLS[llamada['name']].modifica and cuerpo.get('ok'):
            _registrar(usuario, mensaje, cuerpo['mensaje'], llamada['name'], tokens)
        return resultado

    texto = re.sub(r'\s+', ' ', (respuesta.get('content') or '').replace('*', '')).strip()
    # Sin tool solo se acepta texto libre como apoyo cognitivo; lo demás no se inventa
    if not texto or not _parece_apoyo(normal):
        texto = banco.error('fuera_de_alcance')
    _registrar(usuario, mensaje, texto, None, tokens)
    return _respuesta(texto, contexto, tokens)


def _parece_apoyo(normal):
    return bool(re.search(r'\b(atorad\w*|atascad\w*|bloquead\w*|no se como|no me sale|ayudame|idea\w*|sugerencia\w*|'
                          r'consejo\w*|no puedo|me cuesta|estresad\w*|motiva\w*)\b', normal))


def _sin_ia(usuario, mensaje, nombres, contexto):
    """Sin IA solo se atiende lo que no necesita extraer datos: una consulta sin argumentos obligatorios."""
    lecturas = [n for n in nombres if not tools.TOOLS[n].modifica and not tools.TOOLS[n].requeridos]
    if len(nombres) >= 1 and lecturas and lecturas[0] == nombres[0] and not contexto.get('pendiente'):
        cuerpo, _ = tools.llamar(lecturas[0], usuario, {})
        if cuerpo.get('ok'):
            _registrar(usuario, mensaje, cuerpo['mensaje'], lecturas[0], (0, 0))
        return _de_tool(lecturas[0], {}, cuerpo, contexto)
    return _respuesta(banco.error('ia_no_disponible'), contexto, codigo='ia_no_disponible')
