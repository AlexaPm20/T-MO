"""Inventario completo de lo que sabe Tmo-T AI, en un solo diccionario serializable a JSON.

Es la fuente única para el documento del agente y para la consola «Enseñar» de la siguiente fase. No ejecuta tools ni
usa la IA: lee el registro de tools, el banco de memoria, la guía de instrucciones y las frases aprendidas.

La foto se toma de la base de datos configurada en el proceso. Si el comando se ejecuta en producción, el resultado
incluye las frases aprendidas y los nombres de quienes las crearon; por eso no debe publicarse sin revisión.

Imports: `aprendizaje` se importa dentro de las funciones que lo usan para que este módulo nunca participe en un ciclo
(`aprendizaje` ya importa `tools` y `banco`). Las consultas a la base son una sola, con `select_related` y `Count`.
"""
import copy
import re
from pathlib import Path

from django.db.models import Count
from django.utils import timezone

from . import banco, guia, tools
from .models import AprendizajeAgente, AliasGuia

# Versión del formato de este inventario (no la del banco de memoria, que va en «version»).
VERSION_CATALOGO = 1

# Cosas que el agente no hace o que se retiraron. Son estáticas a propósito: el documento no debe presentarlas como
# capacidades disponibles aunque alguna tool auxiliar siga existiendo (por ejemplo, listar plantillas).
LIMITES = [
    {
        'codigo': 'crear_reporte',
        'capacidad': 'Crear reportes',
        'estado': 'no_disponible',
        'detalle': ('El agente no crea reportes. Solo consulta los que ya están registrados; para crear uno se usa '
                    'Documentos en la web.'),
    },
    {
        'codigo': 'crear_minuta',
        'capacidad': 'Crear minutas',
        'estado': 'no_disponible',
        'detalle': ('El agente no crea minutas ni actas. Puede decir qué reuniones aprobadas no tienen minuta y '
                    'consultar las existentes; la minuta se crea en la web.'),
    },
    {
        'codigo': 'invitar_personas',
        'capacidad': 'Invitar personas automáticamente',
        'estado': 'no_disponible',
        'detalle': ('El agente no envía invitaciones. Explica cómo hacerlo en la web y solo un líder del proyecto '
                    'puede invitar.'),
    },
    {
        'codigo': 'retirar_personas',
        'capacidad': 'Retirar personas del proyecto automáticamente',
        'estado': 'no_disponible',
        'detalle': 'El agente no quita integrantes ni cambia sus roles; eso se hace desde la administración del proyecto.',
    },
    {
        'codigo': 'subir_archivos',
        'capacidad': 'Subir archivos o evidencias',
        'estado': 'no_disponible',
        'detalle': ('El agente no sube archivos, entregables ni evidencias. Indica dónde hacerlo en la web y puede '
                    'recordar que falta la evidencia.'),
    },
    {
        'codigo': 'usar_plantillas',
        'capacidad': 'Crear, editar o llenar plantillas de documentos',
        'estado': 'retirada',
        'detalle': ('La creación de documentos con plantillas se retiró del chat. `listar_plantillas` solo consulta las '
                    'plantillas disponibles; no las crea, edita ni llena.'),
    },
]

NOTAS = [
    'Esta es una foto de lo que el agente sabe en el momento de generar el archivo; no es una lista de funciones '
    'planeadas.',
    'El catálogo se calcula con los datos reales de la base configurada. En producción puede incluir frases, nombres '
    'y datos de personas reales; revísalo antes de compartirlo.',
    'Los conteos del resumen se calculan con las mismas listas exportadas, así que deben coincidir con ellas.',
    'Las tools que modifican datos solo preparan la acción: el cambio se ejecuta después de que la persona confirma.',
]

# Encabezado de los temas de instructions.md: ## [id] Título
_SECCION_GUIA = re.compile(r'^## \[([^\]]+)\]\s+(.+?)\s*$', re.M)
_SUBSECCION_GUIA = re.compile(r'^###\s+(.+?)\s*$', re.M)
_COINCIDENCIA_GUIA = re.compile(r'^Coincidencia:\s*(.+?)\s*$', re.M)


def _tipo_argumento(esquema):
    """Tipo legible para el documento, alineado con lo que la consola puede enseñar."""
    tipo = esquema.get('type')
    if tipo == 'array' or (isinstance(tipo, list) and 'array' in tipo):
        return 'lista'
    if isinstance(tipo, list):  # id o nombre
        return 'texto'
    return {'integer': 'numero', 'number': 'numero', 'boolean': 'booleano', 'string': 'texto',
            'object': 'objeto'}.get(tipo, tipo or 'texto')


def _opciones_argumento(esquema):
    opciones = esquema.get('enum')
    if not opciones:
        opciones = (esquema.get('items') or {}).get('enum')
    return list(opciones) if opciones else None


def _argumentos(herramienta):
    """Argumentos en el orden en que los declaró la tool, con el proyecto incluido (es parte de lo que sabe)."""
    return [{
        'nombre': nombre,
        'tipo': _tipo_argumento(esquema),
        'requerido': nombre in herramienta.requeridos,
        'opciones': _opciones_argumento(esquema),
        'descripcion': esquema.get('description', ''),
    } for nombre, esquema in herramienta.propiedades.items()]


def _tools():
    """Todas las tools registradas, con su etiqueta, rama y argumentos, sin depender de la consola."""
    from . import aprendizaje  # import diferido: aprendizaje importa tools y banco

    resultado = []
    for herramienta in tools.TOOLS.values():
        etiqueta = aprendizaje.ETIQUETAS.get(herramienta.nombre)
        resultado.append({
            'nombre': herramienta.nombre,
            'etiqueta': etiqueta or herramienta.nombre.replace('_', ' ').capitalize(),
            'etiqueta_personalizada': etiqueta is not None,
            'descripcion': herramienta.descripcion,
            'modifica': herramienta.modifica,
            'roles': herramienta.roles,
            'tipo_peticion': herramienta.tipo_peticion,
            'rama': aprendizaje.rama_de(herramienta),
            'ensenable': herramienta.nombre not in aprendizaje.NO_ENSENABLES,
            'argumentos': _argumentos(herramienta),
        })
    return resultado


def _atajos():
    """Todos los atajos del banco, conservando también sus respuestas fijas, modos y roles."""
    resultado = []
    for atajo in banco.banco()['atajos']:
        fila = {
            'id': atajo.get('id'),
            'texto': atajo.get('texto', ''),
            'frases': copy.deepcopy(atajo.get('frases') or []),
            'tool': atajo.get('tool'),
            'argumentos': copy.deepcopy(atajo.get('argumentos') or {}),
        }
        # Campos adicionales del banco (respuesta, respuesta_voz, modo, contiene, roles…), sin pisar los anteriores.
        for clave, valor in atajo.items():
            if clave not in fila:
                fila[clave] = copy.deepcopy(valor)
        resultado.append(fila)
    return resultado


def _dinamicas():
    """Plantillas dinámicas completas, tal como las define el banco."""
    return copy.deepcopy(banco.banco()['dinamicas'])


def _guias():
    """Temas `## [id] Título` de instructions.md, con su patrón, guía completa y variante de miembro.

    No se modifica guia.py: se lee su mismo archivo y se conservan id, título y texto, que el repositorio actual no
    expone. El orden es el del archivo para que el JSON sea estable.
    """
    texto = Path(guia.ARCHIVO).read_text(encoding='utf-8')
    alias_por_guia = {}
    for alias in AliasGuia.objects.filter(activa=True).order_by('id'):
        alias_por_guia.setdefault(alias.guia, []).append(alias.frase)
    encabezados = list(_SECCION_GUIA.finditer(texto))
    resultado = []
    for indice, encabezado in enumerate(encabezados):
        fin = encabezados[indice + 1].start() if indice + 1 < len(encabezados) else len(texto)
        cuerpo = texto[encabezado.end():fin]
        partes = _SUBSECCION_GUIA.split(cuerpo)
        secciones = {titulo.strip(): contenido.strip() for titulo, contenido in zip(partes[1::2], partes[2::2])}
        coincidencia = _COINCIDENCIA_GUIA.search(partes[0])
        variante = secciones.get('Miembro sin permiso')
        permiso_miembro = False if variante is not None else None
        if variante is None:
            variante = secciones.get('Miembro')
            permiso_miembro = True if variante is not None else None
        resultado.append({
            'id': encabezado.group(1),
            'titulo': encabezado.group(2).strip(),
            'coincidencia': coincidencia.group(1).strip() if coincidencia else None,
            'alias': alias_por_guia.get(encabezado.group(1), []),
            'tiene_variante_miembro': variante is not None,
            'permiso_miembro': permiso_miembro,
            'variante_miembro': variante,
            'guia': secciones.get('Guía', ''),
        })
    return resultado


def _aprendidas():
    """Todas las frases aprendidas (activas e inactivas), con la pregunta y el canal del que salieron."""
    consulta = (AprendizajeAgente.objects.select_related('pregunta', 'creada_por')
                .annotate(total_variantes=Count('variantes')).order_by('id'))
    resultado = []
    for aprendizaje in consulta:
        pregunta = aprendizaje.pregunta
        creada_por = aprendizaje.creada_por
        resultado.append({
            'id': aprendizaje.pk,
            'frase': aprendizaje.frase,
            'frase_normal': aprendizaje.frase_normal,
            'tool': aprendizaje.tool,
            'argumentos': aprendizaje.argumentos,
            'tipo': aprendizaje.tipo,
            'origen': aprendizaje.origen,
            'activa': aprendizaje.activa,
            'usos': aprendizaje.usos,
            'variantes': aprendizaje.total_variantes,
            'por_revisar': aprendizaje.origen == AprendizajeAgente.Origen.VARIANTE and not aprendizaje.activa,
            'madre': aprendizaje.madre_id,
            'creada_por': {'id': creada_por.pk, 'nombre': creada_por.nombre_completo} if creada_por else None,
            'fecha': aprendizaje.fecha_registro.isoformat(),
            'pregunta': pregunta.pk if pregunta else None,
            'canal': pregunta.canal if pregunta else None,
        })
    return resultado


def _resumen(lista_tools, atajos, dinamicas, guias, aprendidas):
    """Conteos de la foto; las claves de aprendidas incluyen todos los valores posibles, aunque estén en cero."""
    por_origen = {valor: 0 for valor, _ in AprendizajeAgente.Origen.choices}
    por_tipo = {valor: 0 for valor, _ in AprendizajeAgente.Tipo.choices}
    por_canal = {}
    for aprendizaje in aprendidas:
        por_origen[aprendizaje['origen']] = por_origen.get(aprendizaje['origen'], 0) + 1
        por_tipo[aprendizaje['tipo']] = por_tipo.get(aprendizaje['tipo'], 0) + 1
        if aprendizaje['canal']:
            por_canal[aprendizaje['canal']] = por_canal.get(aprendizaje['canal'], 0) + 1
    por_rama = {}
    for herramienta in lista_tools:
        por_rama[herramienta['rama']] = por_rama.get(herramienta['rama'], 0) + 1
    return {
        'tools': len(lista_tools),
        'atajos': len(atajos),
        'dinamicas': len(dinamicas),
        'guias': len(guias),
        'aprendidas': {
            'total': len(aprendidas),
            'activas': sum(1 for a in aprendidas if a['activa']),
            'inactivas': sum(1 for a in aprendidas if not a['activa']),
            'por_origen': por_origen,
            'por_tipo': por_tipo,
            'por_canal': por_canal,
        },
        'tools_por_rama': por_rama,
    }


def datos():
    """Regresa el inventario completo como dict JSON-serializable, sin escribir archivos."""
    lista_tools = _tools()
    atajos = _atajos()
    dinamicas = _dinamicas()
    guias = _guias()
    aprendidas = _aprendidas()
    return {
        'version_catalogo': VERSION_CATALOGO,
        'version': banco.banco().get('version'),
        'generado_en': timezone.localtime().isoformat(timespec='seconds'),
        'entorno': {
            'tipo': 'instantanea',
            'descripcion': ('Foto de lo que el agente sabe en la base de datos donde se ejecutó el comando. Si se '
                            'ejecuta en producción, es una foto de producción.'),
        },
        'resumen': _resumen(lista_tools, atajos, dinamicas, guias, aprendidas),
        'tools': lista_tools,
        'atajos': atajos,
        'dinamicas': dinamicas,
        'guias': guias,
        'aprendidas': aprendidas,
        'limites': copy.deepcopy(LIMITES),
        'notas': list(NOTAS),
    }
