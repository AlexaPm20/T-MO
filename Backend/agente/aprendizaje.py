"""Aprendizaje de Tmo-T AI a partir de las calificaciones del chat.

- Like: si la respuesta salió de una tool que respondió bien, la frase queda aprendida (AprendizajeAgente). Si la tool
  solo lee datos se guarda como consulta, con sus argumentos menos el proyecto (cada quien usa su proyecto activo); si
  modifica datos se guarda como intención: la próxima vez se llama la tool sin datos para que ella pregunte lo que
  falta y pida confirmación.
- Dislike: se pide al usuario que lo diga de otra forma. Ese siguiente mensaje llega con «aclara»; si se resuelve con
  una tool que responde bien, se aprende la frase original.
- Consola: quien administra el agente le enseña una pregunta del registro eligiendo la rama, la tool y sus opciones
  (ensenar). Las consultas guardan esas opciones; de las acciones solo se aprende la intención.
- Variantes: en segundo plano, la IA (por el ESP puente) propone otras formas de pedir lo mismo. Solo corre si el
  puente está libre, para no competir con el chat; lo pendiente se reintenta la próxima vez o con
  `manage.py generar_variantes`. Las variantes nuevas quedan apagadas, «por revisar», hasta que alguien las aprueba
  en la consola.

Los permisos no cambian: las tools los vuelven a aplicar con la cuenta de quien pregunta.
"""
import json
import logging
import re
import threading
from datetime import date
from contextvars import ContextVar
from difflib import SequenceMatcher

from django.db import close_old_connections, connection, transaction
from django.db.models import F, Value
from django.db.models.functions import Replace
from django.utils import timezone

from . import conflictos, puente, tools
from .banco import banco
from .conflictos import ConflictoAprendizaje
from .interprete import normalizar
from .models import AprendizajeAgente, CalificacionPregunta, OrigenAprendizaje, PreguntaAgente, TrabajoPuente
from .puente import AgenteInactivo, IANoDisponible

# Búsquedas ya hechas en el mensaje en curso del chat (chat.conversar lo abre y lo cierra)
memo = ContextVar('aprendizaje_memo', default=None)

registro = logging.getLogger(__name__)

# Tools que nunca se aprenden: responden a un «sí» / «no» o escriben directo sin pasar por confirmación.
# «marcar_avisos_leidos» se excluye para que una frase aprendida no marque avisos sin auditoría.
NO_APRENDIBLES = {'confirmar_accion', 'cancelar_accion', 'marcar_avisos_leidos'}
# El resumen de inicio se llama solo al abrir el chat: no se aprende de un like, pero sí se puede enseñar en la consola
SOLO_CONSOLA = {'resumen_inicio'}
MAX_VARIANTES = 5
MIN_VARIANTE, MAX_VARIANTE = 3, 120
PENDIENTES_POR_VEZ = 3
FECHA_ISO = re.compile(r'^\d{4}-\d{2}-\d{2}$')
_candado = threading.Lock()

SISTEMA_VARIANTES = ('Eres un asistente que genera paráfrasis. Escribe {n} formas distintas en español de México de '
                     'pedir exactamente lo mismo que la frase del usuario, como la escribiría alguien en un chat de '
                     'gestión de proyectos. No cambies nombres, números ni fechas. Responde solo con una lista JSON '
                     'de cadenas.')


def clave_flexible(texto):
    """El texto sin acentos, espacios ni signos («Qué onda_» → «queonda», «2 + 2» → «22»), para comparar lo que escribe
    la gente con lo guardado aunque cambien los signos o los espacios."""
    return re.sub(r'[^0-9a-z]', '', normalizar(texto or ''))


DIAS_SEMANA = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']


def fecha_relativa(valor, hoy=None):
    """Una fecha AAAA-MM-DD de esta semana pasa a «hoy», «mañana» o «el viernes» para que lo aprendido no se vuelva
    viejo («y esta semana?» no debe quedarse en el 27 de noviembre). Otras fechas o textos se quedan igual."""
    if not isinstance(valor, str) or not FECHA_ISO.match(valor):
        return valor
    try:
        dia = date.fromisoformat(valor)
    except ValueError:
        return valor
    hoy = hoy or timezone.localdate()
    diferencia = (dia - hoy).days
    if diferencia == 0:
        return 'hoy'
    if diferencia == 1:
        return 'mañana'
    if 2 <= diferencia <= 6:
        return f'el {DIAS_SEMANA[dia.weekday()]}'
    return valor


def argumentos_publicos(argumentos):
    """Argumentos de la tool sin las claves privadas del chat («_avisado», …)."""
    return {k: v for k, v in (argumentos or {}).items() if not str(k).startswith('_')}


def _reservada(normal):
    from . import chat  # chat importa este módulo
    return any(p.match(normal) for p in (chat.SI, chat.NO, chat.CANCELA, chat.REPITE))


def aprendible(tool, normal, origen=None):
    if tool in SOLO_CONSOLA and origen != OrigenAprendizaje.CONSOLA:
        return False
    return (tool in tools.TOOLS and tool not in NO_APRENDIBLES and len(normal) >= MIN_VARIANTE
            and not _reservada(normal))


def aprender(frase, tool, argumentos, origen, pregunta=None, creada_por=None):
    """Guarda (o actualiza) la frase aprendida. Regresa el AprendizajeAgente o None si no se puede aprender."""
    frase = ' '.join((frase or '').split())[:300]
    normal = normalizar(frase)[:300]
    if not aprendible(tool, normal, origen):
        return None
    # El sistema siempre gana: no se aprende una frase que una guía, un atajo, una consulta o el banco ya cubren.
    from . import conflictos

    quien = creada_por or (pregunta.usuario if pregunta else None)
    if quien is not None:
        revisado = conflictos.revisar_aprendida(quien, frase, tool)
        if revisado['estado'] != 'libre':
            raise conflictos.ConflictoAprendizaje(revisado['motivo'])
    modifica = tools.TOOLS[tool].modifica
    tipo = AprendizajeAgente.Tipo.INTENCION if modifica else AprendizajeAgente.Tipo.CONSULTA
    argumentos = None if modifica else {k: fecha_relativa(v) for k, v in argumentos_publicos(argumentos).items()
                                        if k != 'proyecto'}
    with transaction.atomic():
        existente = AprendizajeAgente.objects.select_for_update().filter(frase_normal=normal).first()
        if existente is None:
            return AprendizajeAgente.objects.create(
                frase=frase, frase_normal=normal, tool=tool, argumentos=argumentos, tipo=tipo, origen=origen,
                pregunta=pregunta, creada_por=creada_por)
        cambio = (existente.tool, existente.argumentos) != (tool, argumentos)
        if cambio:
            # Las variantes de la frase pedían otra cosa: se generan de nuevo
            existente.variantes.all().delete()
            existente.variantes_generadas = False
        if existente.madre_id:  # una variante confirmada por un usuario pasa a ser frase propia
            existente.madre = None
            existente.variantes_generadas = False
        existente.frase, existente.tool, existente.argumentos, existente.tipo = frase, tool, argumentos, tipo
        existente.origen, existente.activa = origen, True
        existente.pregunta = pregunta or existente.pregunta
        existente.creada_por = creada_por or existente.creada_por
        existente.save()
        return existente


def de_pregunta(pregunta, origen, frase=None, creada_por=None):
    """Aprende la frase (la de la pregunta o la indicada) con la tool y argumentos de la pregunta."""
    if not pregunta.tool or pregunta.argumentos is None:
        return None
    return aprender(frase or pregunta.mensaje, pregunta.tool, pregunta.argumentos, origen, pregunta,
                    creada_por or pregunta.usuario)


def resumen(aprendizaje):
    return {'id': aprendizaje.pk, 'frase': aprendizaje.frase, 'tool': aprendizaje.tool, 'tipo': aprendizaje.tipo}


def calificar(pregunta, valor, usuario):
    """Guarda la calificación (recalificar sobrescribe) y aprende lo que se pueda. Regresa la respuesta de la API."""
    pregunta.calificacion = valor
    pregunta.save(update_fields=['calificacion'])
    if valor == CalificacionPregunta.DISLIKE:
        # Lo aprendido de esta pregunta, o la frase aprendida que la contestó, ya no se usa hasta aclararlo
        desactivadas = AprendizajeAgente.objects.filter(pregunta=pregunta, origen=AprendizajeAgente.Origen.LIKE)
        if pregunta.via == PreguntaAgente.Via.APRENDIDA:
            desactivadas |= AprendizajeAgente.objects.filter(frase_normal=normalizar(pregunta.mensaje))
        desactivadas.update(activa=False)
        return {'calificacion': valor, 'aprendido': None,
                'aclarar': f'¿Qué querías decir con «{pregunta.mensaje}»? Escríbelo de otra forma y lo aprenderé.',
                'mensaje': 'Gracias. Dime qué querías decir para responder mejor la próxima vez.'}

    try:
        aprendido = de_pregunta(pregunta, AprendizajeAgente.Origen.LIKE, creada_por=usuario)
        if aprendido and pregunta.aclara_id:
            de_pregunta(pregunta, AprendizajeAgente.Origen.ACLARACION, frase=pregunta.aclara.mensaje, creada_por=usuario)
    except ConflictoAprendizaje as error:
        return {'calificacion': valor, 'aprendido': None, 'aclarar': None, 'mensaje': str(error)}
    if aprendido:
        disparar_variantes()
        que = 'consultar eso' if aprendido.tipo == AprendizajeAgente.Tipo.CONSULTA else 'preparar esa acción'
        mensaje = f'Gracias. Aprendí que «{aprendido.frase}» es {que}; la próxima vez responderé sin pensarlo de nuevo.'
    else:
        mensaje = 'Gracias por tu calificación. Esta respuesta no salió de una consulta o acción, así que no hay nada que aprender.'
    return {'calificacion': valor, 'aprendido': resumen(aprendido) if aprendido else None, 'aclarar': None,
            'mensaje': mensaje}


# ===================== Enseñar desde la consola =====================

# Ramas para enseñar, en este orden; cada tool está en una sola. Las acciones que no tengan rama propia van a
# «Automatizar procesos» y las consultas sin rama a «Otras». Las ramas vacías no se muestran.
AUTOMATIZAR, OTRAS = 'Automatizar procesos', 'Otras'
# Las consultas se agrupan por tema; todas las acciones que cambian datos van juntas en «Automatizar procesos»
RAMAS = {
    'Actividades': ['consultar_actividades', 'consultar_vencimientos', 'buscar_actividad'],
    'Proyectos y equipo': ['listar_mis_proyectos', 'buscar_proyecto', 'listar_integrantes', 'buscar_miembro',
                           'listar_mis_invitaciones', 'consultar_dashboard', 'consultar_presupuesto'],
    'Reuniones': ['consultar_reuniones'],
    'Documentos': ['listar_plantillas', 'consultar_datos', 'consultar_minutas_pendientes'],
    'Avisos': ['leer_avisos'],
    'Resumen y ayuda': ['resumen_inicio'],
    AUTOMATIZAR: ['preparar_asignar_actividad', 'preparar_estado_actividad', 'preparar_reunion', 'preparar_aviso',
                  'preparar_incidente', 'preparar_estado_incidente'],
    OTRAS: [],
}
# Tools internas del agente o que responden a un «sí» / «no»: no se enseñan
# Nombre visible de cada función en «Enseñar» (la consola muestra esto; el nombre técnico va pequeño)
ETIQUETAS = {
    'resumen_inicio': 'Resumen al abrir el chat',
    'consultar_actividades': 'Ver actividades',
    'consultar_vencimientos': 'Ver lo que vence',
    'buscar_actividad': 'Buscar una actividad',
    'listar_mis_proyectos': 'Ver mis proyectos',
    'buscar_proyecto': 'Buscar un proyecto',
    'listar_integrantes': 'Ver integrantes del proyecto',
    'buscar_miembro': 'Buscar a una persona',
    'listar_mis_invitaciones': 'Ver mis invitaciones',
    'consultar_dashboard': 'Ver cómo va el proyecto',
    'consultar_presupuesto': 'Ver el presupuesto',
    'consultar_reuniones': 'Ver reuniones',
    'listar_plantillas': 'Ver plantillas de documentos',
    'consultar_datos': 'Consultar gastos, minutas o reportes',
    'consultar_minutas_pendientes': 'Ver minutas pendientes',
    'leer_avisos': 'Leer avisos',
    'marcar_avisos_leidos': 'Marcar avisos como leídos',
    'preparar_asignar_actividad': 'Crear o asignar una actividad',
    'preparar_estado_actividad': 'Cambiar el estado de una actividad',
    'preparar_reunion': 'Agendar una reunión',
    'preparar_aviso': 'Enviar un aviso o correo',
    'preparar_incidente': 'Registrar un incidente',
    'preparar_estado_incidente': 'Cambiar el estado de un incidente',
}
NO_ENSENABLES = NO_APRENDIBLES | {'consultar_banco_memoria'}
MAX_TEXTO_ARGUMENTO = 200


class EnsenanzaInvalida(ValueError):
    """Tool o argumentos que no se pueden enseñar; el mensaje es apto para el usuario."""


def _tipo(esquema):
    tipo = esquema.get('type')
    if tipo == 'array' or (isinstance(tipo, list) and 'array' in tipo):
        return 'lista'
    if isinstance(tipo, list):  # id o nombre
        return 'texto'
    return {'integer': 'numero', 'number': 'numero', 'boolean': 'booleano', 'string': 'texto'}.get(tipo)


def _argumentos_ensenables(herramienta):
    """{nombre: esquema} de los argumentos que se pueden enseñar: ninguno en las acciones, nunca el proyecto."""
    if herramienta.modifica:
        return {}
    return {k: v for k, v in herramienta.propiedades.items() if k != 'proyecto' and _tipo(v)}


def ensenables():
    return {nombre: t for nombre, t in tools.TOOLS.items() if nombre not in NO_ENSENABLES}


def rama_de(herramienta):
    if herramienta.modifica:
        return AUTOMATIZAR
    return next((r for r, nombres in RAMAS.items() if herramienta.nombre in nombres), OTRAS)


def catalogo_ensenar():
    """[{rama, tools: [{nombre, descripcion, modifica, argumentos: [{nombre, tipo, opciones, descripcion}]}]}]."""
    por_rama = {rama: [] for rama in RAMAS}
    for herramienta in ensenables().values():
        por_rama[rama_de(herramienta)].append({
            'nombre': herramienta.nombre, 'etiqueta': ETIQUETAS.get(herramienta.nombre,
                                                                   herramienta.nombre.replace('_', ' ').capitalize()),
            'descripcion': herramienta.descripcion, 'modifica': herramienta.modifica,
            'argumentos': [{'nombre': k, 'tipo': _tipo(v), 'opciones': v.get('enum') or v.get('items', {}).get('enum'),
                            'descripcion': v.get('description', '')}
                           for k, v in _argumentos_ensenables(herramienta).items()]})
    orden = {nombre: i for nombres in RAMAS.values() for i, nombre in enumerate(nombres)}
    return [{'rama': rama, 'tools': sorted(lista, key=lambda t: orden.get(t['nombre'], len(orden)))}
            for rama, lista in por_rama.items() if lista]


def _entero(valor, nombre, esquema):
    if isinstance(valor, str) and valor.strip().lstrip('-').isdigit():
        valor = int(valor.strip())
    if isinstance(valor, bool) or not isinstance(valor, int):
        raise EnsenanzaInvalida(f'«{nombre}» debe ser un número entero.')
    if valor < esquema.get('minimum', 1) or ('maximum' in esquema and valor > esquema['maximum']):
        raise EnsenanzaInvalida(f'«{nombre}» está fuera del rango permitido.')
    return valor


def _texto(valor, nombre):
    if isinstance(valor, bool) or not isinstance(valor, (str, int)):
        raise EnsenanzaInvalida(f'«{nombre}» debe ser un texto.')
    valor = ' '.join(str(valor).split())
    if len(valor) > MAX_TEXTO_ARGUMENTO:
        raise EnsenanzaInvalida(f'«{nombre}» es demasiado largo.')
    return valor


def _valor(valor, nombre, esquema):
    tipo, opciones = _tipo(esquema), esquema.get('enum')
    if tipo == 'lista':
        items = esquema.get('items', {})
        if isinstance(valor, str):
            valor = [v for v in (x.strip() for x in valor.split(',')) if v]
        if not isinstance(valor, list):
            raise EnsenanzaInvalida(f'«{nombre}» debe ser una lista.')
        return [_valor(v, nombre, items) for v in valor if v not in ('', None)] or None
    if tipo == 'booleano':
        if not isinstance(valor, bool):
            raise EnsenanzaInvalida(f'«{nombre}» debe ser sí o no.')
    elif tipo == 'numero':
        valor = _entero(valor, nombre, esquema)
    elif esquema.get('type') == 'string' or opciones:
        valor = _texto(valor, nombre)
    else:  # id o nombre
        valor = valor if isinstance(valor, int) and not isinstance(valor, bool) else _texto(valor, nombre)
    if opciones and valor not in opciones:
        raise EnsenanzaInvalida(f'«{valor}» no es una opción de «{nombre}»: usa {", ".join(map(str, opciones))}.')
    return valor


def validar_ensenanza(tool, argumentos):
    """Revisa que la tool se pueda enseñar y que los argumentos sean de su esquema. Regresa (Tool, argumentos limpios);
    descarta el proyecto, las claves privadas («_…») y los valores vacíos. Lanza EnsenanzaInvalida."""
    herramienta = ensenables().get(tool) if isinstance(tool, str) else None
    if herramienta is None:
        raise EnsenanzaInvalida('Elige una función del catálogo para enseñar.')
    if argumentos is None:
        argumentos = {}
    if not isinstance(argumentos, dict):
        raise EnsenanzaInvalida('Los argumentos deben ser un objeto.')
    permitidos = _argumentos_ensenables(herramienta)
    limpios = {}
    for nombre, valor in argumentos.items():
        nombre = str(nombre)
        if nombre == 'proyecto' or nombre.startswith('_') or valor in ('', None, []):
            continue
        if herramienta.modifica:
            raise EnsenanzaInvalida('De las acciones solo se aprende la intención: no lleva opciones.')
        if nombre not in permitidos:
            raise EnsenanzaInvalida(f'«{nombre}» no es una opción de {herramienta.nombre}.')
        valor = _valor(valor, nombre, permitidos[nombre])
        if valor is not None:
            limpios[nombre] = valor
    return herramienta, limpios


def ensenar(pregunta, tool, argumentos, usuario):
    """Aprende la frase de la pregunta del registro con la tool y opciones elegidas en la consola. Regresa la respuesta
    de la API; lanza EnsenanzaInvalida."""
    herramienta, argumentos = validar_ensenanza(tool, argumentos)
    try:
        aprendido = aprender(pregunta.mensaje, herramienta.nombre, argumentos, OrigenAprendizaje.CONSOLA, pregunta, usuario)
    except ConflictoAprendizaje as error:
        raise EnsenanzaInvalida(str(error)) from error
    if aprendido is None:
        raise EnsenanzaInvalida('Esa frase no se puede enseñar: es muy corta o confirma, cancela o repite en el chat.')
    disparar_variantes()
    if aprendido.tipo == AprendizajeAgente.Tipo.CONSULTA:
        mensaje = f'Listo. Cuando pregunten «{aprendido.frase}», Tmo-T AI usará {herramienta.nombre} de forma automatizada.'
    else:
        mensaje = (f'Listo. «{aprendido.frase}» quedó como intención de {herramienta.nombre}: preguntará los datos que '
                   'falten y siempre pedirá confirmación.')
    return {'aprendido': resumen(aprendido), 'mensaje': mensaje}


# Coincidencia aproximada con lo aprendido (errores de transcripción en lo enseñado)
UMBRAL_APROXIMADA = 0.85
MARGEN_APROXIMADA = 0.03
MIN_LARGO_APROXIMADA = 12
MAX_DIFERENCIA_LARGO = 0.3
PALABRAS_VACIAS = {'la', 'el', 'los', 'las', 'de', 'del', 'que', 'a', 'al', 'en', 'un', 'una', 'y'}


def buscar(mensaje):
    """Frase aprendida activa igual al mensaje (sin acentos ni signos), o None. Si no hay una igual, compara sin
    espacios: «que chambatengo» encuentra «que chamba tengo» y al revés. Dentro de un mismo mensaje del chat se busca
    una sola vez (memo): el chat la consulta en varios pasos."""
    normal = normalizar(mensaje or '')
    if not normal:
        return None
    vistos = memo.get()
    if vistos is not None:
        if normal not in vistos:
            vistos[normal] = _buscar(normal)
        return vistos[normal]
    return _buscar(normal)


def _buscar(normal):
    activas = AprendizajeAgente.objects.filter(activa=True)
    if exacta := activas.filter(frase_normal=normal[:300]).first():
        return exacta
    if compacta := (activas.annotate(compacta=Replace('frase_normal', Value(' '), Value('')))
                    .filter(compacta=normal.replace(' ', '')).order_by('id').first()):
        return compacta
    # Sin signos sueltos («qué onda_», «2+2»): se compara solo con letras y números
    clave = clave_flexible(normal)
    if clave and (flexible := next((a for a in activas.order_by('id') if clave_flexible(a.frase_normal) == clave), None)):
        return flexible
    return _aproximada(normal, activas)


def _mismas_palabras(a, b):
    """Un error de transcripción cambia letras, no agrega ideas: misma cantidad de palabras, o una de diferencia si
    la que sobra es vacía («cuanta lana» / «cuanta la lana»). «que chamba tengo hoy» no es «que chamba tengo»."""
    pa, pb = a.split(), b.split()
    if len(pa) == len(pb):
        return True
    largo, corto = (pa, pb) if len(pa) > len(pb) else (pb, pa)
    if len(largo) - len(corto) != 1:
        return False
    sobrante = next((i for i, (x, y) in enumerate(zip(largo, corto + [''])) if x != y), len(corto))
    return largo[sobrante] in PALABRAS_VACIAS and largo[:sobrante] + largo[sobrante + 1:] == corto


def _aproximada(normal, activas):
    """Frase aprendida muy parecida al mensaje (por ejemplo, la enseñada con un error de transcripción: «cuantar la
    lana nos queda» y «cuanta la lana nos queda»). Solo si hay una clara: si dos con distinta tool quedan cerca, ninguna."""
    if len(normal) < MIN_LARGO_APROXIMADA:
        return None
    puntajes = sorted(((SequenceMatcher(None, normal, a.frase_normal).ratio(), a) for a in activas
                       if abs(len(a.frase_normal) - len(normal)) <= len(normal) * MAX_DIFERENCIA_LARGO
                       and _mismas_palabras(normal, a.frase_normal)),
                      key=lambda x: -x[0])
    if not puntajes or puntajes[0][0] < UMBRAL_APROXIMADA:
        return None
    mejor, aprendida = puntajes[0]
    rivales = [a for p, a in puntajes[1:] if mejor - p < MARGEN_APROXIMADA and a.tool != aprendida.tool]
    return None if rivales else aprendida


def contar_uso(aprendizaje):
    AprendizajeAgente.objects.filter(pk=aprendizaje.pk).update(usos=F('usos') + 1)


# ===================== Variantes generadas por la IA =====================

def puente_libre():
    """El puente está vivo, sin pausa y sin peticiones del chat esperando."""
    if not puente.activo() or puente.pausada():
        return False
    return not TrabajoPuente.objects.filter(respuesta__isnull=True, error__isnull=True,
                                            vence__gte=timezone.now()).exists()


def _frases_de_atajos():
    from .sugerencias import _limpio
    frases = set()
    for atajo in banco()['atajos']:
        for texto in (atajo['texto'], *atajo.get('frases', [])):
            frases.update({normalizar(texto), _limpio(texto)})
    return frases


def _lista(contenido):
    try:
        datos = json.loads(contenido) if isinstance(contenido, str) else contenido
    except (TypeError, ValueError):
        return []
    if isinstance(datos, dict):
        datos = next((v for v in datos.values() if isinstance(v, list)), [])
    return [d for d in datos if isinstance(d, str)] if isinstance(datos, list) else []


def generar_variantes(aprendizaje):
    """Pide a la IA formas distintas de decir la frase y las guarda como variantes. Regresa cuántas guardó, o None si
    el puente no estaba libre o la IA no respondió (queda pendiente)."""
    if not puente_libre():
        return None
    cuerpo = puente.cuerpo([{'role': 'system', 'content': SISTEMA_VARIANTES.format(n=MAX_VARIANTES)},
                            {'role': 'user', 'content': aprendizaje.frase}],
                           formato={'type': 'array', 'items': {'type': 'string'}}, num_predict=300)
    cuerpo['options']['temperature'] = 0.7
    try:
        mensaje, _, _ = puente.pedir(cuerpo, prioridad=puente.PRIORIDAD_FONDO)
    except (AgenteInactivo, IANoDisponible):
        return None
    atajos = _frases_de_atajos()
    nuevas, vistas = [], {aprendizaje.frase_normal}
    for texto in _lista(mensaje.get('content')):
        texto = ' '.join(texto.split())
        normal = normalizar(texto)
        if not (MIN_VARIANTE <= len(texto) <= MAX_VARIANTE) or normal in vistas or normal in atajos:
            continue
        vistas.add(normal)
        if not _reservada(normal):
            if aprendizaje.creada_por_id:
                revisado = conflictos.revisar_aprendida(aprendizaje.creada_por, texto, aprendizaje.tool)
                if revisado['estado'] != 'libre':
                    continue
            nuevas.append((texto, normal))
    existentes = set(AprendizajeAgente.objects.filter(frase_normal__in=[n for _, n in nuevas])
                     .values_list('frase_normal', flat=True))
    guardadas = 0
    with transaction.atomic():
        if not AprendizajeAgente.objects.filter(pk=aprendizaje.pk).exists():
            return 0  # se borró mientras la IA respondía
        for texto, normal in nuevas[:MAX_VARIANTES]:
            if normal in existentes:
                continue
            # Queda por revisar: se usa hasta que alguien la aprueba en la consola
            AprendizajeAgente.objects.create(
                frase=texto, frase_normal=normal, tool=aprendizaje.tool, argumentos=aprendizaje.argumentos,
                tipo=aprendizaje.tipo, origen=AprendizajeAgente.Origen.VARIANTE, madre=aprendizaje,
                creada_por=aprendizaje.creada_por, activa=False, variantes_generadas=True)
            guardadas += 1
        AprendizajeAgente.objects.filter(pk=aprendizaje.pk).update(variantes_generadas=True)
    return guardadas


def pendientes(limite=PENDIENTES_POR_VEZ):
    return list(AprendizajeAgente.objects.filter(variantes_generadas=False, madre__isnull=True, activa=True)
                .order_by('fecha_registro', 'id')[:limite])


def procesar_pendientes(limite=PENDIENTES_POR_VEZ):
    """Genera las variantes pendientes, de la más antigua. Se detiene en cuanto el puente deja de estar libre.
    Regresa [(aprendizaje, guardadas o None)]."""
    hechos = []
    for aprendizaje in pendientes(limite):
        guardadas = generar_variantes(aprendizaje)
        hechos.append((aprendizaje, guardadas))
        if guardadas is None:
            break
    return hechos


def _hilo():
    if not _candado.acquire(blocking=False):
        return  # ya hay un hilo generando variantes
    try:
        close_old_connections()
        procesar_pendientes()
    except Exception:  # nunca debe afectar al chat
        registro.exception('No se pudieron generar las variantes de las frases aprendidas')
    finally:
        _candado.release()
        connection.close()


def disparar_variantes():
    """Genera las variantes pendientes en un hilo aparte, después de confirmar la transacción actual."""
    def iniciar():
        try:
            threading.Thread(target=_hilo, name='variantes-agente', daemon=True).start()
        except Exception:
            registro.exception('No se pudo iniciar el hilo de variantes')
    transaction.on_commit(iniciar)
