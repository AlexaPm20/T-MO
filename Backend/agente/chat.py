"""Chat de texto de Tmo-T AI con la IA local del servidor (Ollama del host), siempre a través del ESP puente.

Sin un ESP puente vivo el agente no funciona: todo mensaje responde «agente_inactivo» (ver puente.py).

Para gastar los menos tokens posibles el modelo solo elige la tool y sus argumentos; no explora el proyecto ni
redacta la respuesta: se contesta con el «mensaje» que devuelve la tool. Lo que no necesita modelo se resuelve antes:

- Mensaje vacío (al abrir el chat): resumen_inicio.
- «sí» / «no» / «cancela» con una acción preparada: confirmar_accion / cancelar_accion.
- «sí» a una pregunta de continuar (reasignar, función distinta): se repite la tool con ese permiso.
- «repite» y «¿qué puedes hacer?»: respuesta fija del banco de memoria.
- Un mensaje igual a una pregunta del banco de respuestas de la consola (RespuestaBanco): su respuesta tal cual.
- Una sugerencia elegida, o un mensaje igual a un atajo del banco: su tool con argumentos fijos o su respuesta fija
  (sugerencias.py). Cada respuesta trae «sugerencias» con los siguientes pasos más comunes.

Al modelo solo se le mandan las tools de las intenciones que el banco reconoce en el mensaje (máximo 2), o la tool
que está a medias cuando faltaban datos. El chat no guarda estado: el cliente devuelve en cada mensaje el «contexto»
que recibió (tool a medias, acción por confirmar y última respuesta).

Cada mensaje queda en PreguntaAgente con cómo se resolvió (vía), para el dashboard y el registro de la consola.
"""
import json
import logging
import re
import time

from django.db.models import F
from django.utils import timezone

from basedatos.excepciones import traducir_errores

from . import banco, permisos, puente, sugerencias, tools
from .puente import AgenteInactivo, IANoDisponible
from .interprete import DIAS, normalizar
from .models import PeticionAgente, PreguntaAgente, RespuestaBanco

registro = logging.getLogger(__name__)

SI = re.compile(r'^(si|sip|claro|confirmo|confirmar|adelante|dale|ok|okay|va|de acuerdo|hazlo|correcto|esta bien|'
                r'por favor|si por favor|si claro|envialo|mandalo|agendala|asignala|registralo|guardalo|proponla)\b')
NO = re.compile(r'^(no|nop|cancela|cancelar|cancelalo|olvidalo|mejor no|dejalo)\b')
CANCELA = re.compile(r'^(cancela|cancelar|cancelalo|olvidalo|dejalo)\b')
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
CREAR_ACTIVIDAD = re.compile(r'\b(crea|crear|creame|nueva|nuevo|agrega|agregar|anade|registra|hacer|haz|genera|generar)\b'
                             r'(?:\s+\w+){0,3}?\s+(actividad|tarea)\b|\b(actividad|tarea) nueva\b'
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
        if cuerpo.get('aviso_rol'):
            argumentos = {**argumentos, '_avisado': True}
        contexto['pendiente'] = {k: v for k, v in {
            'tool': nombre, 'argumentos': argumentos, 'falta': falta,
            'opciones': [{'id': o['id'], 'texto': o['texto']} for o in cuerpo.get('opciones') or []] if falta else None,
            'continuar': (cuerpo.get('datos') or {}).get('campo_para_continuar')}.items() if v not in (None, [])}
    return _respuesta(cuerpo['mensaje'], contexto, tokens, tool=nombre, codigo=cuerpo.get('codigo'),
                      opciones=cuerpo.get('opciones'), accion=cuerpo.get('accion'), datos=cuerpo.get('datos'))


def _registrar(usuario, mensaje, respuesta, tool, tokens):
    """Deja la consulta en el historial del agente con los tokens que usó (las acciones se registran al confirmarlas)."""
    with traducir_errores():
        PeticionAgente.objects.create(
            comando=mensaje[:500], accion=tool, tipo=PeticionAgente.Tipo.CONSULTAR, usuario=usuario,
            canal=PeticionAgente.Canal.WEB, estado=PeticionAgente.Estado.RESPONDIDA, respuesta=respuesta,
            tokens_entrada=tokens[0] or None, tokens_salida=tokens[1] or None)


def conversar(usuario, mensaje, contexto=None, sugerencia=None, canal=PreguntaAgente.Canal.WEB):
    """Atiende un mensaje del chat (o la sugerencia elegida) con los permisos del usuario.
    Regresa {respuesta, contexto, tokens, sugerencias, …}."""
    inicio = time.monotonic()
    if not puente.activo():
        resultado = _respuesta(banco.error('agente_inactivo'), {}, codigo='agente_inactivo')
    else:
        resultado = _con_sugerencias(usuario, _conversar(usuario, mensaje, dict(contexto or {}), sugerencia))
    resultado['via'] = via_de(resultado)
    _anotar(usuario, mensaje or sugerencia, resultado, canal, inicio)
    resultado.pop('respuesta_banco', None)
    return resultado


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


def _anotar(usuario, mensaje, resultado, canal, inicio):
    """Guarda el mensaje en el registro de la consola; el resumen al abrir el chat (mensaje vacío) no cuenta."""
    if not (mensaje or '').strip():
        return
    tokens = resultado.get('tokens') or {}
    try:
        PreguntaAgente.objects.create(
            usuario=usuario, mensaje=mensaje.strip()[:500], respuesta=resultado.get('respuesta') or '',
            via=resultado['via'], tool=resultado.get('tool'), canal=canal,
            tokens_entrada=tokens.get('entrada') or 0, tokens_salida=tokens.get('salida') or 0,
            milisegundos=int((time.monotonic() - inicio) * 1000), respuesta_banco_id=resultado.get('respuesta_banco'))
    except Exception:  # el registro nunca debe tumbar el chat
        registro.exception('No se pudo registrar la pregunta del agente')


def respuesta_del_banco(mensaje):
    """Respuesta activa del banco de la consola cuya pregunta es igual al mensaje (sin acentos ni signos)."""
    normal = normalizar(mensaje or '')
    return RespuestaBanco.objects.filter(pregunta_normal=normal, activa=True).first() if normal else None


def _con_sugerencias(usuario, resultado):
    # Siguientes pasos solo cuando no se espera un «sí», una opción o un dato
    if not resultado.get('accion') and not resultado.get('opciones') and resultado.get('codigo') not in A_MEDIAS:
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


def _conversar(usuario, mensaje, contexto, sugerencia):
    mensaje = (mensaje or '').strip()
    normal = normalizar(mensaje)
    pendiente = contexto.get('pendiente') or {}

    # Sugerencia elegida en la web: se ejecuta tal cual, sin modelo
    if sugerencia and (hecho := sugerencias.resolver(usuario, sugerencia)):
        return _atajo(usuario, mensaje or sugerencia, hecho, contexto)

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
    # Banco de respuestas de la consola: gana a las respuestas incluidas y a la IA (no a una pregunta a medias)
    if not pendiente and (fija := respuesta_del_banco(mensaje)):
        RespuestaBanco.objects.filter(pk=fija.pk).update(usos=F('usos') + 1)
        return _respuesta(fija.respuesta, {}, respuesta_banco=fija.pk)
    if QUE_PUEDO.search(normal) and len(normal.split()) <= 8:
        return _respuesta(permisos.capacidades(usuario), {})
    if PUEDO.match(normal) and (preguntada := permisos.accion_preguntada(normal)):
        return _respuesta(permisos.puede(usuario, preguntada), {})
    if AYUDA.search(normal) and len(normal.split()) <= 6:
        return _respuesta(permisos.capacidades(usuario), {})

    # «Sí» a «¿Deseas reasignarla?» o «¿Quieres continuar?»: se repite la tool con ese permiso
    if pendiente.get('continuar') and SI.match(normal):
        argumentos = {**pendiente['argumentos'], pendiente['continuar']: True}
        cuerpo, _ = tools.llamar(pendiente['tool'], usuario, argumentos)
        return _de_tool(pendiente['tool'], argumentos, cuerpo, contexto)
    if pendiente and NO.match(normal):
        return _respuesta(banco.respuesta_fija('cancelar'), {})
    # Respuesta igual a una de las opciones que se ofrecieron (p. ej. el nombre del proyecto): se usa directo, sin modelo
    if pendiente.get('falta') and (opcion := next((o for o in pendiente.get('opciones') or []
                                                   if normalizar(o['texto']) == normal), None)):
        argumentos = {**pendiente['argumentos'], pendiente['falta']: opcion['id']}
        cuerpo, _ = tools.llamar(pendiente['tool'], usuario, argumentos)
        return _de_tool(pendiente['tool'], argumentos, cuerpo, contexto)

    # Mensaje igual a un atajo del banco (sin una tool a medias, para no robarle la respuesta a su pregunta)
    if not pendiente and not CREAR_ACTIVIDAD.search(normal) and (hecho := sugerencias.atajo_de_texto(usuario, mensaje)):
        return _atajo(usuario, mensaje, hecho, contexto)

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
    except AgenteInactivo:
        return _respuesta(banco.error('agente_inactivo'), {}, codigo='agente_inactivo')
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
    # La petición sí era de una tool pero el modelo no la llamó: se llama con lo que haya para que ella pregunte lo que
    # falta (así nunca responde «no lo puedo hacer» a algo que sí sabe hacer)
    if nombres and tools.TOOLS[nombres[0]].modifica and not _parece_apoyo(normal):
        argumentos = dict(pendiente.get('argumentos') or {})
        # Si se estaba preguntando un dato, lo que escribió el usuario es ese dato (si no, se repetiría la pregunta)
        if pendiente.get('falta'):
            argumentos[pendiente['falta']] = mensaje
        cuerpo, _ = tools.llamar(nombres[0], usuario, argumentos)
        return _de_tool(nombres[0], argumentos, cuerpo, contexto, tokens)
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
