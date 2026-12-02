"""Choques entre lo enseñado y las capas del sistema.

El sistema (controles, guías, atajos, consultas breves, acciones completas y palabras clave) gana siempre. Este módulo
clasifica una frase sin ejecutar tools ni IA y devuelve si una frase aprendida o una respuesta del banco quedaría
tapada por el sistema. Sirve para la consola, para la limpieza y para no volver a aprender frases que causan conflictos.
"""
from .interprete import normalizar


class ConflictoAprendizaje(ValueError):
    """La frase choca con una capa del sistema y no se debe aprender."""


def _capas(usuario, mensaje):
    """Capas del sistema que reconocen el mensaje, sin ejecutar la tool. El banco se marca aparte."""
    from . import chat, extraer, guia, palabras_clave, sugerencias

    normal = normalizar(mensaje or '')
    if not normal:
        return []
    capas, vistos = [], set()

    def sumar(capa, tool=None, **extra):
        clave = (capa, tool, extra.get('guia'), extra.get('atajo'), extra.get('id'))
        if clave in vistos:
            return
        vistos.add(clave)
        capas.append({'capa': capa, 'tool': tool, **{k: v for k, v in extra.items() if v is not None}})

    if (chat.REINICIAR.match(normal) or chat.EN_QUE_QUEDAMOS.match(normal)
            or chat.CAMBIA_PROYECTO.fullmatch(normal) or chat.CANCELA.match(normal) or chat.REPITE.match(normal)
            or chat.SALUDO.fullmatch(normal)):
        sumar('control')
    if tema := guia.buscar(normal):
        sumar('guia', guia=tema.id, titulo=tema.titulo)
    if usuario is not None:
        if hecho := sugerencias.atajo_de_texto(usuario, mensaje, exacto=True):
            sumar('atajo', tool=hecho.get('tool'), atajo=hecho.get('atajo'), respuesta=hecho.get('respuesta'))
        if breve := chat._consulta_breve(usuario, normal, None, None):
            sumar('consulta_breve', tool=breve[0])
    if chat.CREAR_ACTIVIDAD.search(normal):
        sumar('crear_actividad', tool='preparar_asignar_actividad')
    if usuario is not None:
        if peticion := extraer.peticion(usuario, mensaje, normal):
            sumar('peticion', tool=peticion[0])
        interpretado = palabras_clave.interpretar(normal, usuario)
        if isinstance(interpretado, tuple):
            sumar('palabras_clave', tool=interpretado[0])
        elif isinstance(interpretado, dict):
            for opcion in interpretado.get('opciones') or []:
                sumar('palabras_clave', tool=opcion.get('tool'))
    if banco := chat.respuesta_del_banco(mensaje):
        sumar('banco', id=banco.pk)
    return capas


def _describir(capa):
    if not capa:
        return None
    if capa['capa'] == 'guia':
        return f'la guía «{capa.get("titulo") or capa.get("guia")}»'
    if capa['capa'] == 'atajo':
        return f'el atajo «{capa.get("atajo") or capa.get("tool")}»'
    if capa['capa'] == 'banco':
        return 'el banco de respuestas'
    return f'la capa {capa["capa"]}' + (f' ({capa.get("tool")})' if capa.get('tool') else '')


def revisar_aprendida(usuario, frase, tool):
    """{estado: libre|redundante|conflicto, motivo, capa}. Un choque con otra función bloquea el aprendizaje."""
    capas = _capas(usuario, frase)
    sistema = [c for c in capas if c['capa'] != 'banco']
    banco = next((c for c in capas if c['capa'] == 'banco'), None)
    if not sistema:
        if banco:
            return {'estado': 'conflicto', 'motivo': 'El banco de respuestas ya la cubre.', 'capa': banco}
        return {'estado': 'libre', 'motivo': None, 'capa': None}
    distintos = [c for c in sistema if c.get('tool') != tool]
    if distintos:
        return {'estado': 'conflicto',
                'motivo': f'El sistema ya la responde con {_describir(distintos[0])}; lo aprendido no debe contradecirlo.',
                'capa': distintos[0]}
    return {'estado': 'redundante',
            'motivo': f'El sistema ya la responde con la misma función ({_describir(sistema[0])}); no hace falta.',
            'capa': sistema[0]}


def revisar_banco(usuario, pregunta):
    """Una respuesta fija choca si el sistema ya reconoce la frase: nunca se usaría."""
    capas = _capas(usuario, pregunta)
    sistema = [c for c in capas if c['capa'] != 'banco']
    if sistema:
        return {'estado': 'conflicto',
                'motivo': f'El sistema ya la responde con {_describir(sistema[0])}; una respuesta fija no se usaría.',
                'capa': sistema[0]}
    return {'estado': 'libre', 'motivo': None, 'capa': None}


def revisar(usuario, incluir_redundantes=False):
    """Lista de conflictos activos en frases aprendidas y en el banco. No cambia nada."""
    from .models import AprendizajeAgente, RespuestaBanco

    filas = []
    estados = {'conflicto', 'redundante'} if incluir_redundantes else {'conflicto'}
    for aprendida in AprendizajeAgente.objects.filter(activa=True).select_related('creada_por').order_by('id'):
        quien = aprendida.creada_por or usuario
        resultado = revisar_aprendida(quien, aprendida.frase, aprendida.tool)
        if resultado['estado'] in estados:
            filas.append({'tipo': 'aprendida', 'id': aprendida.pk, 'frase': aprendida.frase, 'tool': aprendida.tool,
                          **resultado})
    for respuesta in RespuestaBanco.objects.filter(activa=True).order_by('id'):
        resultado = revisar_banco(usuario, respuesta.pregunta)
        if resultado['estado'] in estados:
            filas.append({'tipo': 'banco', 'id': respuesta.pk, 'frase': respuesta.pregunta, 'tool': None,
                          **resultado})
    return filas


def desactivar(ids_aprendidas=(), ids_banco=()):
    """Desactiva (no borra) las frases indicadas. Regresa cuántas quedaron apagadas."""
    from .models import AprendizajeAgente, RespuestaBanco

    aprendidas = AprendizajeAgente.objects.filter(pk__in=list(ids_aprendidas), activa=True).update(activa=False)
    banco = RespuestaBanco.objects.filter(pk__in=list(ids_banco), activa=True).update(activa=False)
    return {'aprendidas': aprendidas, 'banco': banco}
