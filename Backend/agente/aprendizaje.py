"""Aprendizaje de Tmo-T AI a partir de las calificaciones del chat.

- Like: si la respuesta salió de una tool que respondió bien, la frase queda aprendida (AprendizajeAgente). Si la tool
  solo lee datos se guarda como consulta, con sus argumentos menos el proyecto (cada quien usa su proyecto activo); si
  modifica datos se guarda como intención: la próxima vez se llama la tool sin datos para que ella pregunte lo que
  falta y pida confirmación.
- Dislike: se pide al usuario que lo diga de otra forma. Ese siguiente mensaje llega con «aclara»; si se resuelve con
  una tool que responde bien, se aprende la frase original.
- Variantes: en segundo plano, la IA (por el ESP puente) propone otras formas de pedir lo mismo. Solo corre si el
  puente está libre, para no competir con el chat; lo pendiente se reintenta la próxima vez o con
  `manage.py generar_variantes`.

Los permisos no cambian: las tools los vuelven a aplicar con la cuenta de quien pregunta.
"""
import json
import logging
import threading

from django.db import close_old_connections, connection, transaction
from django.db.models import F
from django.utils import timezone

from . import puente, tools
from .banco import banco
from .interprete import normalizar
from .models import AprendizajeAgente, CalificacionPregunta, PreguntaAgente, TrabajoPuente
from .puente import AgenteInactivo, IANoDisponible

registro = logging.getLogger(__name__)

# Tools que nunca se aprenden: responden a un «sí» / «no» o al resumen de inicio
NO_APRENDIBLES = {'confirmar_accion', 'cancelar_accion', 'resumen_inicio'}
MAX_VARIANTES = 5
MIN_VARIANTE, MAX_VARIANTE = 3, 120
PENDIENTES_POR_VEZ = 3
_candado = threading.Lock()

SISTEMA_VARIANTES = ('Eres un asistente que genera paráfrasis. Escribe {n} formas distintas en español de México de '
                     'pedir exactamente lo mismo que la frase del usuario, como la escribiría alguien en un chat de '
                     'gestión de proyectos. No cambies nombres, números ni fechas. Responde solo con una lista JSON '
                     'de cadenas.')


def argumentos_publicos(argumentos):
    """Argumentos de la tool sin las claves privadas del chat («_avisado», …)."""
    return {k: v for k, v in (argumentos or {}).items() if not str(k).startswith('_')}


def _reservada(normal):
    from . import chat  # chat importa este módulo
    return any(p.match(normal) for p in (chat.SI, chat.NO, chat.CANCELA, chat.REPITE))


def aprendible(tool, normal):
    return (tool in tools.TOOLS and tool not in NO_APRENDIBLES and len(normal) >= MIN_VARIANTE
            and not _reservada(normal))


def aprender(frase, tool, argumentos, origen, pregunta=None, creada_por=None):
    """Guarda (o actualiza) la frase aprendida. Regresa el AprendizajeAgente o None si no se puede aprender."""
    frase = ' '.join((frase or '').split())[:300]
    normal = normalizar(frase)[:300]
    if not aprendible(tool, normal):
        return None
    modifica = tools.TOOLS[tool].modifica
    tipo = AprendizajeAgente.Tipo.INTENCION if modifica else AprendizajeAgente.Tipo.CONSULTA
    argumentos = None if modifica else {k: v for k, v in argumentos_publicos(argumentos).items() if k != 'proyecto'}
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

    aprendido = de_pregunta(pregunta, AprendizajeAgente.Origen.LIKE, creada_por=usuario)
    if aprendido and pregunta.aclara_id:
        de_pregunta(pregunta, AprendizajeAgente.Origen.ACLARACION, frase=pregunta.aclara.mensaje, creada_por=usuario)
    if aprendido:
        disparar_variantes()
        que = 'consultar eso' if aprendido.tipo == AprendizajeAgente.Tipo.CONSULTA else 'preparar esa acción'
        mensaje = f'Gracias. Aprendí que «{aprendido.frase}» es {que}; la próxima vez responderé sin pensarlo de nuevo.'
    else:
        mensaje = 'Gracias por tu calificación. Esta respuesta no salió de una consulta o acción, así que no hay nada que aprender.'
    return {'calificacion': valor, 'aprendido': resumen(aprendido) if aprendido else None, 'aclarar': None,
            'mensaje': mensaje}


def buscar(mensaje):
    """Frase aprendida activa igual al mensaje (sin acentos ni signos), o None."""
    normal = normalizar(mensaje or '')
    if not normal:
        return None
    return AprendizajeAgente.objects.filter(frase_normal=normal[:300], activa=True).first()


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
        mensaje, _, _ = puente.pedir(cuerpo)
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
            AprendizajeAgente.objects.create(
                frase=texto, frase_normal=normal, tool=aprendizaje.tool, argumentos=aprendizaje.argumentos,
                tipo=aprendizaje.tipo, origen=AprendizajeAgente.Origen.VARIANTE, madre=aprendizaje,
                creada_por=aprendizaje.creada_por, activa=aprendizaje.activa, variantes_generadas=True)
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
