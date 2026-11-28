#!/usr/bin/env python3
"""Genera el catálogo del agente Tmo-T AI en un .docx con el formato de la guía breve.

Uso:
    python scripts/generar_catalogo_docx.py --json catalogo.json --salida "docs/Agente - Guía breve.docx"
    python scripts/generar_catalogo_docx.py --json catalogo.json --check

El script usa python-docx del Python del sistema. No importa Django ni el backend.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import OrderedDict
from datetime import datetime
from pathlib import Path
from typing import Any, Iterable, Sequence

try:
    from docx import Document
    from docx.enum.section import WD_ORIENT, WD_SECTION
    from docx.enum.style import WD_STYLE_TYPE
    from docx.enum.table import WD_ALIGN_VERTICAL, WD_TABLE_ALIGNMENT
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    from docx.shared import Inches, Pt, RGBColor
except ImportError as exc:  # python-docx o una de sus dependencias
    print(
        "Error: falta python-docx o una de sus dependencias "
        f"({exc.name}).\n"
        "Este generador debe ejecutarse con el Python del sistema, no con el venv de Backend.\n"
        "Instala python-docx con:\n"
        "    python3 -m pip install python-docx\n"
        "o, en distribuciones que lo empaquetan:\n"
        "    sudo dnf install python3-docx    # Fedora\n"
        "    sudo apt install python3-docx    # Debian/Ubuntu",
        file=sys.stderr,
    )
    raise SystemExit(1)


# ---------------------------------------------------------------------------
# Paleta y medidas del documento de referencia
# ---------------------------------------------------------------------------

AZUL = "2B5FD9"
MARINO = "1B1F4B"
MORADO = "5B2A86"
TINTA = "2A2E45"
GRIS = "5A5F7A"
BORDE = "D5D9EE"
SUAVE = "F3F5FB"
BLANCO = "FFFFFF"
AZUL_CLARO = "C9D1F5"
VERDE = "1F7A4D"
VERDE_SUAVE = "E8F5EE"
MORADO_SUAVE = "F3E8F5"

FUENTE_CUERPO = "Calibri"
FUENTE_TITULO = "Georgia"
FUENTE_MONO = "Consolas"

ANCHO_UTIL_TWIPS = 10080  # 7.0 in: carta con márgenes laterales de 0.75 in

MESES = (
    "enero", "febrero", "marzo", "abril", "mayo", "junio",
    "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
)

PORTADA_REFERENCIA = {
    "marca": "Teammates Multi Organizational",
    "grupo": "GRUPO 9A",
    "materia": "Desarrollo para Dispositivos Inteligentes",
    "profesor": "Miguel Ángel Cardona Contreras",
    "integrantes": [
        "Gómez Cueva Elías Jair",
        "Morales Nava Luis Alberto",
        "Pérez Morales Alexa",
        "Romero García Mauricio",
    ],
    "periodo": "Noviembre 2026",
    "antetitulo": "CATÁLOGO DEL AGENTE",
    "titulo": "Tmo-T AI",
    "banda": "Catálogo de funciones, atajos y guías",
}

LIMITES_POR_DEFECTO = [
    "No modifica datos sin confirmación: primero resume la acción y espera un «sí».",
    "No ejecuta acciones para las que la cuenta no tiene permiso.",
    "No inventa datos, cifras ni pasos: si no tiene la información, lo dice.",
    "No atiende peticiones fuera del catálogo de herramientas y guías.",
    "No aprueba propuestas de miembros: eso corresponde a un líder del proyecto.",
]

_NO_DEFINIDO = object()


# ---------------------------------------------------------------------------
# Texto y normalización tolerante del JSON
# ---------------------------------------------------------------------------

def texto(valor: Any, defecto: str = "") -> str:
    """Convierte cualquier valor del JSON en texto legible sin romperse."""
    if valor is None or valor is _NO_DEFINIDO:
        return defecto
    if isinstance(valor, bool):
        return "Sí" if valor else "No"
    if isinstance(valor, str):
        return valor.strip()
    if isinstance(valor, (int, float)):
        return str(valor)
    if isinstance(valor, (list, tuple, set)):
        return " · ".join(t for t in (texto(v) for v in valor) if t)
    if isinstance(valor, dict):
        return json.dumps(valor, ensure_ascii=False, sort_keys=True)
    return str(valor).strip()


def lista(valor: Any) -> list[Any]:
    if valor is None or valor is _NO_DEFINIDO:
        return []
    if isinstance(valor, list):
        return valor
    if isinstance(valor, tuple):
        return list(valor)
    return [valor]


def dicc(valor: Any) -> dict[str, Any]:
    return valor if isinstance(valor, dict) else {}


def primero(datos: dict[str, Any], *claves: str, defecto: Any = None) -> Any:
    for clave in claves:
        if clave in datos and datos[clave] not in (None, ""):
            return datos[clave]
    return defecto


def booleano(valor: Any, defecto: bool | None = None) -> bool | None:
    if isinstance(valor, bool):
        return valor
    if isinstance(valor, (int, float)) and not isinstance(valor, bool):
        return bool(valor)
    if isinstance(valor, str):
        normal = _sin_acentos(valor).strip().lower()
        if normal in {"si", "sí", "true", "1", "yes", "y", "activa", "activo", "requerido", "obligatorio"}:
            return True
        if normal in {"no", "false", "0", "no requerido", "opcional", "inactiva", "inactivo"}:
            return False
    return defecto


def _sin_acentos(valor: str) -> str:
    reemplazos = str.maketrans("áéíóúüñÁÉÍÓÚÜÑ", "aeiouunAEIOUUN")
    return valor.translate(reemplazos)


def json_compacto(valor: Any) -> str:
    if valor in (None, "", [], {}):
        return "—"
    if isinstance(valor, str):
        return valor
    try:
        return json.dumps(valor, ensure_ascii=False, sort_keys=True, separators=(", ", ": "))
    except (TypeError, ValueError):
        return texto(valor)


def fecha_legible(valor: Any) -> str:
    if not valor:
        return "—"
    if isinstance(valor, datetime):
        return valor.strftime("%d/%m/%Y")
    cadena = texto(valor)
    limpia = cadena.replace("Z", "+00:00")
    try:
        return datetime.fromisoformat(limpia).strftime("%d/%m/%Y")
    except ValueError:
        return cadena


def fecha_hora_legible(valor: Any) -> str:
    if isinstance(valor, datetime):
        return f"{valor.day} de {MESES[valor.month - 1]} de {valor.year}, {valor:%H:%M}"
    cadena = texto(valor)
    if not cadena:
        return "—"
    try:
        fecha = datetime.fromisoformat(cadena.replace("Z", "+00:00"))
        return f"{fecha.day} de {MESES[fecha.month - 1]} de {fecha.year}, {fecha:%H:%M}"
    except ValueError:
        return cadena


def fecha_generacion(valor: Any) -> tuple[datetime | None, str]:
    if isinstance(valor, datetime):
        return valor, fecha_hora_legible(valor)
    cadena = texto(valor)
    if not cadena:
        return None, "—"
    try:
        fecha = datetime.fromisoformat(cadena.replace("Z", "+00:00"))
        return fecha, fecha_hora_legible(fecha)
    except ValueError:
        return None, cadena


def periodo_desde(fecha: datetime | None, valor: Any = None) -> str:
    explicito = texto(valor)
    if explicito:
        return explicito
    if fecha is None:
        return PORTADA_REFERENCIA["periodo"]
    return f"{MESES[fecha.month - 1].capitalize()} {fecha.year}"


def personas(valor: Any, defecto: Sequence[str]) -> list[str]:
    if valor is _NO_DEFINIDO:
        return list(defecto)
    if isinstance(valor, str):
        separadas = [p.strip() for p in re.split(r"[\n;]+", valor) if p.strip()]
        return separadas or ["Por definir"]
    salida: list[str] = []
    for persona in lista(valor):
        if isinstance(persona, dict):
            nombre = primero(persona, "nombre", "nombre_completo", "texto", defecto="")
            if nombre:
                salida.append(texto(nombre))
        else:
            nombre = texto(persona)
            if nombre:
                salida.append(nombre)
    return salida or ["Por definir"]


def normalizar_argumentos(valor: Any, requeridos: Iterable[str] = ()) -> list[dict[str, Any]]:
    """Acepta una lista de argumentos o un esquema tipo JSON Schema."""
    requeridos_norm = {texto(r) for r in requeridos}
    salida: list[dict[str, Any]] = []
    if isinstance(valor, dict) and isinstance(valor.get("properties"), dict):
        esquema = valor
        requeridos_norm |= {texto(r) for r in lista(esquema.get("required"))}
        for nombre, detalle in esquema["properties"].items():
            detalle = dicc(detalle)
            salida.append({
                "nombre": texto(nombre),
                "tipo": texto(detalle.get("type") or detalle.get("tipo")),
                "requerido": nombre in requeridos_norm,
                "opciones": detalle.get("enum") or detalle.get("opciones"),
                "descripcion": texto(detalle.get("description") or detalle.get("descripcion")),
            })
        return salida
    if isinstance(valor, dict):
        iterable = [{"nombre": k, **dicc(v)} if isinstance(v, dict) else {"nombre": k, "descripcion": texto(v)}
                    for k, v in valor.items()]
    else:
        iterable = lista(valor)
    for item in iterable:
        if isinstance(item, str):
            salida.append({"nombre": item, "tipo": "", "requerido": item in requeridos_norm,
                           "opciones": None, "descripcion": ""})
            continue
        if not isinstance(item, dict):
            continue
        nombre = primero(item, "nombre", "name", defecto="")
        if not nombre:
            continue
        req = primero(item, "requerido", "required", "obligatorio", defecto=_NO_DEFINIDO)
        if req is _NO_DEFINIDO:
            req = texto(nombre) in requeridos_norm
        else:
            req = booleano(req, False)
        tipo = primero(item, "tipo", "type", defecto="")
        if isinstance(tipo, list):
            tipo = " | ".join(texto(t) for t in tipo)
        salida.append({
            "nombre": texto(nombre),
            "tipo": texto(tipo),
            "requerido": bool(req),
            "opciones": primero(item, "opciones", "enum", "valores", defecto=None),
            "descripcion": texto(primero(item, "descripcion", "description", defecto="")),
        })
    return salida


def normalizar_tool(item: Any) -> dict[str, Any]:
    datos = dicc(item) if not isinstance(item, str) else {"nombre": item}
    nombre = texto(primero(datos, "nombre", "name", "tool", defecto=""))
    etiqueta = texto(primero(datos, "etiqueta", "titulo", "label", defecto="")) or nombre.replace("_", " ").capitalize()
    descripcion = texto(primero(datos, "descripcion", "description", defecto=""))
    modifica = bool(booleano(primero(datos, "modifica", "modifica_datos", "write", defecto=False), False))
    roles = primero(datos, "roles", "rol", defecto="")
    tipo_peticion = texto(primero(datos, "tipo_peticion", "tipo", "tipo_accion", defecto=""))
    rama = texto(primero(datos, "rama", "area", "categoria", defecto=""))
    if not rama:
        if modifica:
            rama = "Acciones"
        elif "consulta" in _sin_acentos(tipo_peticion).lower():
            rama = "Consultas"
        else:
            rama = "General"
    estado = texto(primero(datos, "estado", defecto="")) or ("Nuevo" if booleano(datos.get("nuevo"), False) else "Actual")
    argumentos = normalizar_argumentos(
        primero(datos, "argumentos", "args", "parametros", "parameters", defecto=[]),
        lista(primero(datos, "requeridos", "required", defecto=[])),
    )
    return {
        "nombre": nombre,
        "etiqueta": etiqueta,
        "descripcion": descripcion,
        "modifica": modifica,
        "roles": roles,
        "tipo_peticion": tipo_peticion,
        "rama": rama,
        "estado": estado,
        "argumentos": argumentos,
        "requisitos": primero(datos, "requisitos", "requerimientos", "requirements", defecto=""),
        "ejemplos": primero(datos, "ejemplos", "frases", "examples", defecto=None),
        "crudo": datos,
    }


def normalizar_atajo(item: Any, indice: int = 0) -> dict[str, Any]:
    datos = dicc(item) if not isinstance(item, str) else {"texto": item}
    ident = texto(primero(datos, "id", "nombre", defecto=f"atajo_{indice + 1}"))
    frases = lista(primero(datos, "frases", "ejemplos", "phrases", defecto=[]))
    texto_atajo = texto(primero(datos, "texto", "titulo", "label", defecto="")) or ident.replace("_", " ")
    return {
        "id": ident,
        "texto": texto_atajo,
        "frases": [texto(f) for f in frases if texto(f)],
        "tool": texto(primero(datos, "tool", "herramienta", defecto="")),
        "argumentos": primero(datos, "argumentos", "args", defecto=None),
        "roles": primero(datos, "roles", "rol", defecto=""),
        "estado": texto(primero(datos, "estado", defecto="")) or (
            "Nuevo" if booleano(datos.get("nuevo"), False) else "Actual"
        ),
        "crudo": datos,
    }


def normalizar_dinamica(item: Any, ident: str = "") -> dict[str, Any]:
    datos = dicc(item) if isinstance(item, dict) else {"texto": texto(item)}
    ident = texto(primero(datos, "id", "nombre", defecto=ident))
    return {
        "id": ident,
        "texto": texto(primero(datos, "texto", "titulo", "label", defecto="")) or ident.replace("_", " "),
        "fuente": texto(primero(datos, "fuente", "source", defecto="")),
        "tool": texto(primero(datos, "tool", "herramienta", defecto="")),
        "argumentos": primero(datos, "argumentos", "args", defecto=None),
        "roles": primero(datos, "roles", "rol", defecto=""),
        "modo": texto(primero(datos, "modo", "mode", defecto="")),
        "crudo": datos,
    }


def normalizar_guia(item: Any, indice: int = 0) -> dict[str, Any]:
    datos = dicc(item) if not isinstance(item, str) else {"guia": item}
    ident = texto(primero(datos, "id", "nombre", defecto=f"guia_{indice + 1}"))
    titulo = texto(primero(datos, "titulo", "title", "nombre", defecto="")) or ident.replace("_", " ").capitalize()
    guia = primero(datos, "guia", "texto", "contenido", "respuesta", defecto="")
    if isinstance(guia, list):
        guia = "\n".join(texto(g) for g in guia)
    miembro = primero(datos, "miembro", "variante_miembro", "respuesta_miembro", defecto="")
    return {
        "id": ident,
        "titulo": titulo,
        "patron": texto(primero(datos, "patron", "patrón", "coincidencia", "pattern", defecto="")),
        "miembro": texto(miembro),
        "guia": texto(guia),
        "roles": primero(datos, "roles", "rol", defecto=""),
        "estado": texto(primero(datos, "estado", defecto="")) or ("Nuevo" if booleano(datos.get("nuevo"), False) else "Actual"),
        "crudo": datos,
    }


def normalizar_aprendida(item: Any, indice: int = 0) -> dict[str, Any]:
    datos = dicc(item) if not isinstance(item, str) else {"frase": item}
    activa = booleano(primero(datos, "activa", "activo", "active", defecto=True), True)
    return {
        "id": primero(datos, "id", defecto=indice + 1),
        "frase": texto(primero(datos, "frase", "texto", "pregunta", defecto="")),
        "tool": texto(primero(datos, "tool", "herramienta", defecto="")),
        "tipo": texto(primero(datos, "tipo", "type", defecto="")),
        "origen": texto(primero(datos, "origen", "origin", defecto="")),
        "activa": bool(activa),
        "usos": primero(datos, "usos", "uses", defecto=0),
        "canal": texto(primero(datos, "canal", "channel", defecto="")),
        "fecha_registro": primero(datos, "fecha_registro", "fecha", "fechaRegistro", defecto=""),
        "creada_por_nombre": texto(primero(datos, "creada_por_nombre", "creada_por", "autor", defecto="")),
    }


def normalizar_limite(item: Any) -> dict[str, str]:
    if isinstance(item, dict):
        titulo = texto(primero(item, "titulo", "nombre", "limite", "límite", "texto", defecto=""))
        detalle = texto(primero(item, "detalle", "descripcion", "texto", "explicacion", defecto=""))
        if titulo and detalle and titulo == detalle:
            detalle = ""
        return {"titulo": titulo or detalle, "detalle": detalle if titulo else ""}
    return {"titulo": texto(item), "detalle": ""}


def normalizar_dinamicas(valor: Any) -> list[dict[str, Any]]:
    if isinstance(valor, dict):
        return [normalizar_dinamica(v, k) for k, v in valor.items()]
    return [normalizar_dinamica(v, str(i + 1)) for i, v in enumerate(lista(valor))]


def _herramientas_normalizadas(valor: Any) -> list[dict[str, Any]]:
    """Acepta una lista plana o la forma agrupada por rama de catalogo_ensenar()."""
    salida: list[dict[str, Any]] = []
    for item in lista(valor):
        if isinstance(item, dict) and isinstance(item.get("tools"), list):
            rama = texto(primero(item, "rama", "area", "categoría", defecto=""))
            for sub in item["tools"]:
                if isinstance(sub, dict) and rama and not primero(sub, "rama", "area", "categoria", defecto=""):
                    sub = {**sub, "rama": rama}
                normalizada = normalizar_tool(sub)
                if normalizada["nombre"] or normalizada["etiqueta"]:
                    salida.append(normalizada)
        else:
            normalizada = normalizar_tool(item)
            if normalizada["nombre"] or normalizada["etiqueta"]:
                salida.append(normalizada)
    return salida


def _items_con_id(valor: Any, fabrica) -> list[Any]:
    """Acepta listas o mapas {id: datos} y conserva el id del mapa."""
    if isinstance(valor, dict):
        salida = []
        for indice, (ident, item) in enumerate(valor.items()):
            if isinstance(item, dict):
                salida.append(fabrica({**item, "id": item.get("id", ident)}, indice))
            else:
                salida.append(fabrica({"id": ident, "texto": item}, indice))
        return salida
    return [fabrica(item, indice) for indice, item in enumerate(lista(valor))]


def cargar_catalogo(ruta: Path) -> dict[str, Any]:
    try:
        with ruta.open("r", encoding="utf-8-sig") as archivo:
            datos = json.load(archivo)
    except FileNotFoundError:
        raise ValueError(f"No existe el JSON: {ruta}")
    except json.JSONDecodeError as exc:
        raise ValueError(f"El JSON no es válido ({ruta}): {exc.msg} en la línea {exc.lineno}, columna {exc.colno}") from exc
    except OSError as exc:
        raise ValueError(f"No se pudo leer el JSON ({ruta}): {exc}") from exc
    if not isinstance(datos, dict):
        raise ValueError("El JSON debe ser un objeto en la raíz (con claves como tools, atajos y guias).")
    return datos


def preparar_contexto(datos: dict[str, Any], ruta_json: Path) -> dict[str, Any]:
    fecha, fecha_texto = fecha_generacion(primero(datos, "generado_en", "fecha_generacion", "fecha", defecto=""))
    if fecha is None and fecha_texto in ("", "—"):
        fecha = datetime.now()
        fecha_texto = fecha_hora_legible(fecha)
    portada = dicc(primero(datos, "portada", "cover", defecto={}))
    marca = texto(primero(portada, "marca", "organizacion", "organización", defecto="")) or texto(
        primero(datos, "marca", "organizacion", defecto="")) or PORTADA_REFERENCIA["marca"]
    grupo = texto(primero(portada, "grupo", "group", defecto="")) or texto(
        primero(datos, "grupo", defecto="")) or PORTADA_REFERENCIA["grupo"]
    materia = texto(primero(portada, "materia", "subject", defecto="")) or texto(
        primero(datos, "materia", defecto="")) or PORTADA_REFERENCIA["materia"]
    profesor = texto(primero(portada, "profesor", "teacher", defecto="")) or texto(
        primero(datos, "profesor", defecto="")) or PORTADA_REFERENCIA["profesor"]
    integrantes_valor = primero(portada, "integrantes", "equipo", "presentado_por", defecto=_NO_DEFINIDO)
    if integrantes_valor is _NO_DEFINIDO:
        integrantes_valor = primero(datos, "integrantes", "equipo", "presentado_por", defecto=_NO_DEFINIDO)
    integrantes = personas(integrantes_valor, PORTADA_REFERENCIA["integrantes"])
    periodo = periodo_desde(fecha, primero(portada, "periodo", "fecha_texto", defecto=""))
    antetitulo = texto(primero(portada, "antetitulo", "antetítulo", "kicker", defecto="")) or PORTADA_REFERENCIA["antetitulo"]
    titulo = texto(primero(portada, "titulo", "title", defecto="")) or PORTADA_REFERENCIA["titulo"]
    banda = texto(primero(portada, "banda", "descripcion", "subtitulo", defecto="")) or PORTADA_REFERENCIA["banda"]

    tools = _herramientas_normalizadas(primero(datos, "tools", "herramientas", defecto=[]))
    atajos = _items_con_id(primero(datos, "atajos", "shortcuts", defecto=[]), normalizar_atajo)
    dinamicas = normalizar_dinamicas(primero(datos, "dinamicas", "dinámicas", "dynamics", defecto=[]))
    guias = _items_con_id(primero(datos, "guias", "guías", "guides", defecto=[]), normalizar_guia)
    aprendidas = _items_con_id(
        primero(datos, "aprendidas", "frases_aprendidas", "learned", defecto=[]),
        normalizar_aprendida,
    )
    limites_raw = primero(datos, "limites", "límites", "limits", defecto=[])
    if isinstance(limites_raw, dict):
        limites = [normalizar_limite({"titulo": k, "detalle": v}) for k, v in limites_raw.items()]
    else:
        limites = [normalizar_limite(l) for l in lista(limites_raw)]
    limites = [l for l in limites if l.get("titulo") or l.get("detalle")]
    if not limites:
        limites = [normalizar_limite(l) for l in LIMITES_POR_DEFECTO]
    resumen = dicc(primero(datos, "resumen", "summary", defecto={}))
    descripcion_resumen = texto(primero(resumen, "descripcion", "descripción", "texto", "resumen", defecto=""))
    fuente = texto(primero(datos, "fuente", "source", defecto="")) or str(ruta_json)

    return {
        "datos": datos,
        "json": ruta_json,
        "fecha": fecha,
        "fecha_texto": fecha_texto,
        "periodo": periodo,
        "portada": {
            "marca": marca,
            "grupo": grupo,
            "materia": materia,
            "profesor": profesor,
            "integrantes": integrantes,
            "periodo": periodo,
            "antetitulo": antetitulo,
            "titulo": titulo,
            "banda": banda,
        },
        "resumen": resumen,
        "descripcion_resumen": descripcion_resumen,
        "fuente": fuente,
        "tools": tools,
        "atajos": atajos,
        "dinamicas": dinamicas,
        "guias": guias,
        "aprendidas": aprendidas,
        "limites": limites,
    }


def conteos(ctx: dict[str, Any]) -> dict[str, int]:
    return {
        "tools": len(ctx["tools"]),
        "atajos": len(ctx["atajos"]),
        "dinamicas": len(ctx["dinamicas"]),
        "guias": len(ctx["guias"]),
        "aprendidas": len(ctx["aprendidas"]),
        "limites": len(ctx["limites"]),
    }


# ---------------------------------------------------------------------------
# Utilidades de OOXML
# ---------------------------------------------------------------------------

def _rgb(valor: str) -> RGBColor:
    return RGBColor.from_string(valor.replace("#", "").upper())


def _set_rfonts(rpr, fuente: str) -> None:
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.insert_element_before(
            rfonts, "w:b", "w:bCs", "w:i", "w:iCs", "w:caps", "w:smallCaps", "w:strike",
            "w:dstrike", "w:outline", "w:shadow", "w:emboss", "w:imprint", "w:noProof",
            "w:snapToGrid", "w:vanish", "w:webHidden", "w:color", "w:spacing", "w:w",
            "w:kern", "w:position", "w:sz", "w:szCs", "w:highlight", "w:u", "w:effect",
            "w:bdr", "w:shd", "w:fitText", "w:vertAlign", "w:rtl", "w:cs", "w:em",
            "w:lang", "w:eastAsianLayout", "w:specVanish", "w:oMath",
        )
    for atributo in ("w:ascii", "w:hAnsi", "w:eastAsia", "w:cs"):
        rfonts.set(qn(atributo), fuente)


def _set_run(run, *, fuente: str = FUENTE_CUERPO, tamano: float = 11, negrita: bool = False,
             cursiva: bool = False, color: str = TINTA, espaciado: float | None = None) -> None:
    run.font.name = fuente
    run.font.size = Pt(tamano)
    run.font.bold = negrita
    run.font.italic = cursiva
    run.font.color.rgb = _rgb(color)
    rpr = run._element.get_or_add_rPr()
    _set_rfonts(rpr, fuente)
    if espaciado is not None:
        spacing = rpr.find(qn("w:spacing"))
        if spacing is None:
            spacing = OxmlElement("w:spacing")
            rpr.insert_element_before(
                spacing, "w:w", "w:kern", "w:position", "w:sz", "w:szCs", "w:highlight", "w:u",
                "w:effect", "w:bdr", "w:shd", "w:fitText", "w:vertAlign", "w:rtl", "w:cs",
                "w:em", "w:lang", "w:eastAsianLayout", "w:specVanish", "w:oMath",
            )
        spacing.set(qn("w:val"), str(int(round(espaciado * 20))))


def _estilo_fuente(style, *, fuente: str, tamano: float, negrita: bool = False,
                   color: str = TINTA, espaciado: float | None = None) -> None:
    style.font.name = fuente
    style.font.size = Pt(tamano)
    style.font.bold = negrita
    style.font.color.rgb = _rgb(color)
    rpr = style.element.get_or_add_rPr()
    _set_rfonts(rpr, fuente)
    if espaciado is not None:
        spacing = rpr.find(qn("w:spacing"))
        if spacing is None:
            spacing = OxmlElement("w:spacing")
            rpr.insert_element_before(
                spacing, "w:w", "w:kern", "w:position", "w:sz", "w:szCs", "w:highlight", "w:u",
                "w:effect", "w:bdr", "w:shd", "w:fitText", "w:vertAlign", "w:rtl", "w:cs",
                "w:em", "w:lang", "w:eastAsianLayout", "w:specVanish", "w:oMath",
            )
        spacing.set(qn("w:val"), str(int(round(espaciado * 20))))


def _borde_parrafo(parrafo, borde: str = "bottom", color: str = MORADO,
                   tamano: int = 12, espacio: int = 2) -> None:
    ppr = parrafo._p.get_or_add_pPr()
    pbdr = ppr.find(qn("w:pBdr"))
    if pbdr is None:
        pbdr = OxmlElement("w:pBdr")
        ppr.insert_element_before(
            pbdr, "w:shd", "w:tabs", "w:suppressAutoHyphens", "w:kinsoku", "w:wordWrap",
            "w:overflowPunct", "w:topLinePunct", "w:autoSpaceDE", "w:autoSpaceDN", "w:bidi",
            "w:adjustRightInd", "w:snapToGrid", "w:spacing", "w:ind", "w:contextualSpacing",
            "w:mirrorIndents", "w:suppressOverlap", "w:jc", "w:textDirection", "w:textAlignment",
            "w:textboxTightWrap", "w:outlineLvl", "w:divId", "w:cnfStyle", "w:rPr", "w:sectPr",
            "w:pPrChange",
        )
    for viejo in pbdr.findall(qn(f"w:{borde}")):
        pbdr.remove(viejo)
    el = OxmlElement(f"w:{borde}")
    el.set(qn("w:val"), "single")
    el.set(qn("w:color"), color)
    el.set(qn("w:sz"), str(tamano))
    el.set(qn("w:space"), str(espacio))
    pbdr.append(el)


def _borde_estilo(style, borde: str = "bottom", color: str = MORADO,
                  tamano: int = 12, espacio: int = 2) -> None:
    ppr = style.element.get_or_add_pPr()
    pbdr = ppr.find(qn("w:pBdr"))
    if pbdr is None:
        pbdr = OxmlElement("w:pBdr")
        ppr.insert_element_before(
            pbdr, "w:shd", "w:tabs", "w:suppressAutoHyphens", "w:kinsoku", "w:wordWrap",
            "w:overflowPunct", "w:topLinePunct", "w:autoSpaceDE", "w:autoSpaceDN", "w:bidi",
            "w:adjustRightInd", "w:snapToGrid", "w:spacing", "w:ind", "w:contextualSpacing",
            "w:mirrorIndents", "w:suppressOverlap", "w:jc", "w:textDirection", "w:textAlignment",
            "w:textboxTightWrap", "w:outlineLvl", "w:divId", "w:cnfStyle", "w:rPr", "w:sectPr",
            "w:pPrChange",
        )
    for viejo in pbdr.findall(qn(f"w:{borde}")):
        pbdr.remove(viejo)
    el = OxmlElement(f"w:{borde}")
    el.set(qn("w:val"), "single")
    el.set(qn("w:color"), color)
    el.set(qn("w:sz"), str(tamano))
    el.set(qn("w:space"), str(espacio))
    pbdr.append(el)


def _sombrear_parrafo(parrafo, color: str = SUAVE) -> None:
    ppr = parrafo._p.get_or_add_pPr()
    shd = ppr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        ppr.insert_element_before(
            shd, "w:tabs", "w:suppressAutoHyphens", "w:kinsoku", "w:wordWrap", "w:overflowPunct",
            "w:topLinePunct", "w:autoSpaceDE", "w:autoSpaceDN", "w:bidi", "w:adjustRightInd",
            "w:snapToGrid", "w:spacing", "w:ind", "w:contextualSpacing", "w:mirrorIndents",
            "w:suppressOverlap", "w:jc", "w:textDirection", "w:textAlignment", "w:textboxTightWrap",
            "w:outlineLvl", "w:divId", "w:cnfStyle", "w:rPr", "w:sectPr", "w:pPrChange",
        )
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), color)


def _sombrear_celda(celda, color: str) -> None:
    tcpr = celda._tc.get_or_add_tcPr()
    shd = tcpr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        tcpr.insert_element_before(
            shd, "w:noWrap", "w:tcMar", "w:textDirection", "w:tcFitText", "w:vAlign", "w:hideMark",
        )
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), color)


def _margenes_celda(celda, *, arriba: int = 70, izquierda: int = 110,
                    abajo: int = 70, derecha: int = 110) -> None:
    tcpr = celda._tc.get_or_add_tcPr()
    mar = tcpr.find(qn("w:tcMar"))
    if mar is None:
        mar = OxmlElement("w:tcMar")
        tcpr.insert_element_before(mar, "w:textDirection", "w:tcFitText", "w:vAlign", "w:hideMark")
    for lado, valor in (("top", arriba), ("left", izquierda), ("bottom", abajo), ("right", derecha)):
        el = mar.find(qn(f"w:{lado}"))
        if el is None:
            el = OxmlElement(f"w:{lado}")
            mar.append(el)
        el.set(qn("w:w"), str(valor))
        el.set(qn("w:type"), "dxa")


def _ancho_tabla(tabla, twips: int = ANCHO_UTIL_TWIPS) -> None:
    tblpr = tabla._tbl.tblPr
    ancho = tblpr.find(qn("w:tblW"))
    if ancho is None:
        ancho = OxmlElement("w:tblW")
        tblpr.insert_element_before(
            ancho, "w:jc", "w:tblCellSpacing", "w:tblInd", "w:tblBorders", "w:shd",
            "w:tblLayout", "w:tblCellMar", "w:tblLook",
        )
    ancho.set(qn("w:type"), "dxa")
    ancho.set(qn("w:w"), str(twips))
    layout = tblpr.find(qn("w:tblLayout"))
    if layout is None:
        layout = OxmlElement("w:tblLayout")
        tblpr.insert_element_before(layout, "w:tblCellMar", "w:tblLook")
    layout.set(qn("w:type"), "fixed")


def _bordes_tabla(tabla, color: str = BORDE, tamano: int = 4, ninguno: bool = False) -> None:
    tblpr = tabla._tbl.tblPr
    for viejo in tblpr.findall(qn("w:tblBorders")):
        tblpr.remove(viejo)
    bordes = OxmlElement("w:tblBorders")
    for lado in ("top", "left", "bottom", "right", "insideH", "insideV"):
        el = OxmlElement(f"w:{lado}")
        el.set(qn("w:val"), "none" if ninguno else "single")
        el.set(qn("w:sz"), str(tamano))
        el.set(qn("w:space"), "0")
        el.set(qn("w:color"), color)
        bordes.append(el)
    tblpr.insert_element_before(bordes, "w:shd", "w:tblLayout", "w:tblCellMar", "w:tblLook")


def _margenes_tabla(tabla, *, arriba: int = 60, izquierda: int = 90,
                    abajo: int = 60, derecha: int = 90) -> None:
    tblpr = tabla._tbl.tblPr
    for viejo in tblpr.findall(qn("w:tblCellMar")):
        tblpr.remove(viejo)
    mar = OxmlElement("w:tblCellMar")
    for lado, valor in (("top", arriba), ("left", izquierda), ("bottom", abajo), ("right", derecha)):
        el = OxmlElement(f"w:{lado}")
        el.set(qn("w:w"), str(valor))
        el.set(qn("w:type"), "dxa")
        mar.append(el)
    tblpr.insert_element_before(mar, "w:tblLook")


def _anchos_columnas(tabla, anchos: Sequence[float]) -> None:
    for indice, pulgadas in enumerate(anchos):
        if indice >= len(tabla.columns):
            break
        tabla.columns[indice].width = Inches(pulgadas)
        for celda in tabla.columns[indice].cells:
            celda.width = Inches(pulgadas)


def _repetir_encabezado(fila) -> None:
    trpr = fila._tr.get_or_add_trPr()
    for viejo in trpr.findall(qn("w:tblHeader")):
        trpr.remove(viejo)
    el = OxmlElement("w:tblHeader")
    el.set(qn("w:val"), "true")
    trpr.insert_element_before(el, "w:tblCellSpacing", "w:jc", "w:hidden")


def _no_partir_fila(fila) -> None:
    trpr = fila._tr.get_or_add_trPr()
    if trpr.find(qn("w:cantSplit")) is None:
        el = OxmlElement("w:cantSplit")
        trpr.insert_element_before(el, "w:trHeight", "w:tblHeader", "w:tblCellSpacing", "w:jc", "w:hidden")


def _altura_fila(fila, puntos: float) -> None:
    trpr = fila._tr.get_or_add_trPr()
    altura = trpr.find(qn("w:trHeight"))
    if altura is None:
        altura = OxmlElement("w:trHeight")
        trpr.insert_element_before(altura, "w:tblHeader", "w:tblCellSpacing", "w:jc", "w:hidden")
    altura.set(qn("w:val"), str(int(puntos * 20)))
    altura.set(qn("w:hRule"), "atLeast")


def _limpiar_celda(celda):
    celda.text = ""
    return celda.paragraphs[0]


def _parrafo_celda(celda, primero: bool):
    if primero:
        return _limpiar_celda(celda)
    return celda.add_paragraph()


# ---------------------------------------------------------------------------
# Texto enriquecido y párrafos
# ---------------------------------------------------------------------------

_INLINE = re.compile(r"(\*\*[^*\n]+?\*\*|`[^`\n]+?`|\*[^*\n]+?\*)")


def _agregar_runs(parrafo, valor: Any, *, tamano: float = 11, color: str = TINTA,
                  negrita: bool = False, cursiva: bool = False, fuente: str = FUENTE_CUERPO,
                  espaciado: float | None = None) -> None:
    cadena = "" if valor is None else str(valor)
    posicion = 0
    for coincidencia in _INLINE.finditer(cadena):
        if coincidencia.start() > posicion:
            run = parrafo.add_run(cadena[posicion:coincidencia.start()])
            _set_run(run, fuente=fuente, tamano=tamano, negrita=negrita, cursiva=cursiva,
                     color=color, espaciado=espaciado)
        token = coincidencia.group(0)
        if token.startswith("**") and token.endswith("**"):
            run = parrafo.add_run(token[2:-2])
            _set_run(run, fuente=fuente, tamano=tamano, negrita=True, cursiva=cursiva,
                     color=color, espaciado=espaciado)
        elif token.startswith("`") and token.endswith("`"):
            run = parrafo.add_run(token[1:-1])
            _set_run(run, fuente=FUENTE_MONO, tamano=tamano, negrita=negrita, cursiva=cursiva,
                     color=color, espaciado=None)
        else:
            run = parrafo.add_run(token[1:-1])
            _set_run(run, fuente=fuente, tamano=tamano, negrita=negrita, cursiva=True,
                     color=color, espaciado=espaciado)
        posicion = coincidencia.end()
    if posicion < len(cadena):
        run = parrafo.add_run(cadena[posicion:])
        _set_run(run, fuente=fuente, tamano=tamano, negrita=negrita, cursiva=cursiva,
                 color=color, espaciado=espaciado)


_FORMATO_ESTILO = {
    "Tmo Sección": (FUENTE_TITULO, 15, True, MARINO, None),
    "Tmo Subsección": (FUENTE_CUERPO, 11.5, True, MARINO, None),
    "Tmo Antetítulo": (FUENTE_CUERPO, 13, True, AZUL, 4),
    "Tmo Portada Título": (FUENTE_TITULO, 64, True, MARINO, None),
    "Tmo Guía Título": (FUENTE_TITULO, 13, True, MARINO, None),
}


def agregar_parrafo(doc, valor: Any = "", *, estilo: str | None = None, tamano: float = 11,
                    color: str = TINTA, negrita: bool = False, cursiva: bool = False,
                    fuente: str = FUENTE_CUERPO, espaciado: float | None = None,
                    antes: float = 0, despues: float = 6, interlineado: float | None = 1.15,
                    alineacion=None, sangria_izq: float | None = None,
                    sangria_primera: float | None = None, mantener_con_siguiente: bool = False,
                    salto_pagina: bool = False):
    parrafo = doc.add_paragraph(style=estilo) if estilo else doc.add_paragraph()
    pf = parrafo.paragraph_format
    pf.space_before = Pt(antes)
    pf.space_after = Pt(despues)
    if interlineado is not None:
        pf.line_spacing = interlineado
    if alineacion is not None:
        parrafo.alignment = alineacion
    if sangria_izq is not None:
        pf.left_indent = Inches(sangria_izq)
    if sangria_primera is not None:
        pf.first_line_indent = Inches(sangria_primera)
    pf.keep_with_next = mantener_con_siguiente
    if salto_pagina:
        pf.page_break_before = True
    if valor not in (None, ""):
        formato = _FORMATO_ESTILO.get(estilo or "")
        if formato:
            fuente_estilo, tamano_estilo, negrita_estilo, color_estilo, espaciado_estilo = formato
            _agregar_runs(parrafo, valor, tamano=tamano_estilo, color=color_estilo,
                          negrita=negrita_estilo, fuente=fuente_estilo,
                          espaciado=espaciado_estilo)
        elif estilo:
            parrafo.add_run(str(valor))
        else:
            _agregar_runs(parrafo, valor, tamano=tamano, color=color, negrita=negrita,
                          cursiva=cursiva, fuente=fuente, espaciado=espaciado)
    return parrafo


def agregar_titulo_seccion(doc, texto_titulo: str, *, salto_pagina: bool = False):
    parrafo = agregar_parrafo(
        doc, texto_titulo, estilo="Tmo Sección", antes=14, despues=6,
        mantener_con_siguiente=True, salto_pagina=salto_pagina,
    )
    return parrafo


def agregar_subtitulo(doc, texto_subtitulo: str):
    return agregar_parrafo(
        doc, texto_subtitulo, estilo="Tmo Subsección", antes=10, despues=4,
        mantener_con_siguiente=True,
    )


def agregar_etiqueta(doc, texto_etiqueta: str, *, color: str = AZUL, antes: float = 10, despues: float = 1):
    return agregar_parrafo(
        doc, texto_etiqueta, tamano=8, color=color, negrita=True, espaciado=1.5,
        antes=antes, despues=despues, interlineado=1.0, mantener_con_siguiente=True,
    )


def agregar_vineta(doc, valor: Any, *, color_vineta: str = AZUL, tamano: float = 11,
                   antes: float = 0, despues: float = 3) -> None:
    parrafo = doc.add_paragraph()
    pf = parrafo.paragraph_format
    pf.left_indent = Inches(0.3)
    pf.first_line_indent = Inches(-0.2)
    pf.space_before = Pt(antes)
    pf.space_after = Pt(despues)
    pf.line_spacing = 1.1
    run = parrafo.add_run("•")
    _set_run(run, tamano=tamano, color=color_vineta, negrita=True)
    run = parrafo.add_run("  ")
    _set_run(run, tamano=tamano, color=color_vineta)
    _agregar_runs(parrafo, valor, tamano=tamano, color=TINTA)


def _linea_paso(cadena: str) -> tuple[str, str] | None:
    coincidencia = re.match(r"^(\d{1,2})[.)]\s+(.+)$", cadena)
    if coincidencia:
        return coincidencia.group(1), coincidencia.group(2)
    return None


def agregar_texto_guia(doc, valor: Any) -> None:
    """Respeta los pasos del texto original: no agrega, quita ni inventa pasos."""
    cadena = texto(valor)
    if not cadena:
        agregar_parrafo(doc, "La guía no trae texto en el JSON.", cursiva=True, color=GRIS, despues=4)
        return
    lineas = [linea.rstrip() for linea in cadena.replace("\r\n", "\n").replace("\r", "\n").split("\n")]
    vacia_anterior = False
    for linea in lineas:
        limpia = linea.strip()
        if not limpia:
            if not vacia_anterior:
                agregar_parrafo(doc, "", despues=2, interlineado=1.0)
            vacia_anterior = True
            continue
        vacia_anterior = False
        paso = _linea_paso(limpia)
        if paso:
            numero, contenido = paso
            parrafo = doc.add_paragraph()
            pf = parrafo.paragraph_format
            pf.left_indent = Inches(0.32)
            pf.first_line_indent = Inches(-0.22)
            pf.space_before = Pt(0)
            pf.space_after = Pt(3)
            pf.line_spacing = 1.12
            run = parrafo.add_run(f"{numero}.")
            _set_run(run, tamano=11, color=AZUL, negrita=True)
            run = parrafo.add_run("  ")
            _set_run(run, tamano=11, color=TINTA)
            _agregar_runs(parrafo, contenido, tamano=11, color=TINTA)
            continue
        if limpia.startswith(("- ", "• ", "* ")):
            parrafo = doc.add_paragraph()
            pf = parrafo.paragraph_format
            pf.left_indent = Inches(0.32)
            pf.first_line_indent = Inches(-0.22)
            pf.space_before = Pt(0)
            pf.space_after = Pt(3)
            pf.line_spacing = 1.12
            run = parrafo.add_run("•")
            _set_run(run, tamano=11, color=AZUL, negrita=True)
            run = parrafo.add_run("  ")
            _set_run(run, tamano=11, color=TINTA)
            _agregar_runs(parrafo, limpia[2:].strip(), tamano=11, color=TINTA)
            continue
        agregar_parrafo(doc, limpia, tamano=11, despues=4, interlineado=1.15)


def agregar_caja(doc, lineas: Sequence[str], *, relleno: str = SUAVE,
                 borde: str = AZUL, tamano: float = 10, ancho: float = 7.0) -> None:
    tabla = doc.add_table(rows=1, cols=1)
    tabla.alignment = WD_TABLE_ALIGNMENT.CENTER
    tabla.autofit = False
    _no_partir_fila(tabla.rows[0])
    _ancho_tabla(tabla, int(ancho * 1440))
    _bordes_tabla(tabla, color=relleno, tamano=0, ninguno=True)
    _anchos_columnas(tabla, [ancho])
    _margenes_tabla(tabla, arriba=120, izquierda=180, abajo=120, derecha=160)
    celda = tabla.cell(0, 0)
    _sombrear_celda(celda, relleno)
    tcpr = celda._tc.get_or_add_tcPr()
    bordes = OxmlElement("w:tcBorders")
    for lado in ("top", "left", "bottom", "right"):
        el = OxmlElement(f"w:{lado}")
        el.set(qn("w:val"), "single" if lado == "left" else "none")
        el.set(qn("w:sz"), "18" if lado == "left" else "0")
        el.set(qn("w:space"), "0")
        el.set(qn("w:color"), borde)
        bordes.append(el)
    tcpr.insert_element_before(bordes, "w:shd", "w:tcMar", "w:vAlign", "w:hideMark")
    celda.text = ""
    for indice, linea in enumerate(lineas):
        parrafo = celda.paragraphs[0] if indice == 0 else celda.add_paragraph()
        pf = parrafo.paragraph_format
        pf.space_before = Pt(0)
        pf.space_after = Pt(2 if indice < len(lineas) - 1 else 0)
        pf.line_spacing = 1.12
        _agregar_runs(parrafo, linea, tamano=tamano, color=TINTA)
    agregar_parrafo(doc, "", despues=0, interlineado=1.0)


# ---------------------------------------------------------------------------
# Tablas
# ---------------------------------------------------------------------------

def crear_tabla(doc, encabezados: Sequence[str], anchos: Sequence[float], *,
                tamano: float = 9.2, tamano_encabezado: float = 9.2,
                relleno_encabezado: str = MARINO, margenes: tuple[int, int, int, int] = (60, 90, 60, 90)):
    tabla = doc.add_table(rows=1, cols=len(encabezados))
    tabla.alignment = WD_TABLE_ALIGNMENT.CENTER
    tabla.autofit = False
    tabla.style = "Table Grid"
    _ancho_tabla(tabla, sum(int(ancho * 1440) for ancho in anchos))
    _bordes_tabla(tabla, BORDE, 4)
    _margenes_tabla(tabla, arriba=margenes[0], izquierda=margenes[1],
                    abajo=margenes[2], derecha=margenes[3])
    _anchos_columnas(tabla, anchos)
    fila = tabla.rows[0]
    _repetir_encabezado(fila)
    _no_partir_fila(fila)
    for indice, encabezado in enumerate(encabezados):
        celda = fila.cells[indice]
        _sombrear_celda(celda, relleno_encabezado)
        _margenes_celda(celda, arriba=margenes[0], izquierda=margenes[1],
                        abajo=margenes[2], derecha=margenes[3])
        escribir_celda(celda, encabezado, tamano=tamano_encabezado, negrita=True,
                       color=BLANCO, alineacion=WD_ALIGN_PARAGRAPH.LEFT)
    return tabla, tamano


def escribir_celda(celda, valor: Any, *, tamano: float = 9.2, negrita: bool = False,
                   color: str = TINTA, fuente: str = FUENTE_CUERPO, cursiva: bool = False,
                   alineacion=WD_ALIGN_PARAGRAPH.LEFT, valign=WD_ALIGN_VERTICAL.TOP,
                   interlineado: float = 1.0, antes: float = 0, despues: float = 0,
                   markdown: bool = True) -> None:
    celda.text = ""
    lineas = texto(valor).split("\n") if texto(valor) else [""]
    for indice, linea in enumerate(lineas):
        parrafo = celda.paragraphs[0] if indice == 0 else celda.add_paragraph()
        pf = parrafo.paragraph_format
        pf.space_before = Pt(antes)
        pf.space_after = Pt(despues)
        pf.line_spacing = interlineado
        parrafo.alignment = alineacion
        if linea:
            if markdown:
                _agregar_runs(parrafo, linea, tamano=tamano, color=color, negrita=negrita,
                              cursiva=cursiva, fuente=fuente)
            else:
                run = parrafo.add_run(linea)
                _set_run(run, fuente=fuente, tamano=tamano, negrita=negrita, cursiva=cursiva,
                         color=color)
    celda.vertical_alignment = valign


def agregar_fila(tabla, valores: Sequence[Any], *, tamano: float = 9.2, relleno: str | None = None,
                 colores: Sequence[str] | None = None, negritas: Sequence[bool] | None = None,
                 alineaciones: Sequence[Any] | None = None, cant_split: bool = False,
                 margenes: tuple[int, int, int, int] = (60, 90, 60, 90),
                 markdown: bool = True):
    fila = tabla.add_row()
    if cant_split:
        _no_partir_fila(fila)
    for indice, valor in enumerate(valores):
        celda = fila.cells[indice]
        if relleno:
            _sombrear_celda(celda, relleno)
        _margenes_celda(celda, arriba=margenes[0], izquierda=margenes[1],
                        abajo=margenes[2], derecha=margenes[3])
        color = colores[indice] if colores and indice < len(colores) else TINTA
        negrita = negritas[indice] if negritas and indice < len(negritas) else False
        alineacion = alineaciones[indice] if alineaciones and indice < len(alineaciones) else WD_ALIGN_PARAGRAPH.LEFT
        escribir_celda(celda, valor, tamano=tamano, negrita=negrita, color=color,
                       alineacion=alineacion, markdown=markdown)
    return fila


def agregar_separador(doc, puntos: float = 6) -> None:
    agregar_parrafo(doc, "", antes=0, despues=puntos, interlineado=1.0)


# ---------------------------------------------------------------------------
# Estilos
# ---------------------------------------------------------------------------

def configurar_estilos(doc) -> None:
    estilos = doc.styles
    normal = estilos["Normal"]
    _estilo_fuente(normal, fuente=FUENTE_CUERPO, tamano=11, color=TINTA)
    normal.paragraph_format.space_after = Pt(6)
    normal.paragraph_format.line_spacing = 1.15
    normal.paragraph_format.widow_control = True
    rpr = normal.element.get_or_add_rPr()
    lang = rpr.find(qn("w:lang"))
    if lang is None:
        lang = OxmlElement("w:lang")
        rpr.append(lang)
    lang.set(qn("w:val"), "es-MX")

    def nuevo(nombre: str, base: str = "Normal"):
        try:
            return estilos.add_style(nombre, WD_STYLE_TYPE.PARAGRAPH)
        except ValueError:
            return estilos[nombre]

    seccion = nuevo("Tmo Sección")
    seccion.base_style = normal
    _estilo_fuente(seccion, fuente=FUENTE_TITULO, tamano=15, negrita=True, color=MARINO)
    seccion.paragraph_format.space_before = Pt(14)
    seccion.paragraph_format.space_after = Pt(6)
    seccion.paragraph_format.keep_with_next = True
    _borde_estilo(seccion, "bottom", MORADO, 12, 2)

    subseccion = nuevo("Tmo Subsección")
    subseccion.base_style = normal
    _estilo_fuente(subseccion, fuente=FUENTE_CUERPO, tamano=11.5, negrita=True, color=MARINO)
    subseccion.paragraph_format.space_before = Pt(10)
    subseccion.paragraph_format.space_after = Pt(4)
    subseccion.paragraph_format.keep_with_next = True

    eyebrow = nuevo("Tmo Antetítulo")
    eyebrow.base_style = normal
    _estilo_fuente(eyebrow, fuente=FUENTE_CUERPO, tamano=13, negrita=True, color=AZUL, espaciado=4)
    eyebrow.paragraph_format.space_after = Pt(0)
    eyebrow.paragraph_format.keep_with_next = True

    hero = nuevo("Tmo Portada Título")
    hero.base_style = normal
    _estilo_fuente(hero, fuente=FUENTE_TITULO, tamano=64, negrita=True, color=MARINO)
    hero.paragraph_format.space_before = Pt(0)
    hero.paragraph_format.space_after = Pt(0)
    hero.paragraph_format.line_spacing = 0.95

    etiqueta = nuevo("Tmo Etiqueta")
    etiqueta.base_style = normal
    _estilo_fuente(etiqueta, fuente=FUENTE_CUERPO, tamano=8, negrita=True, color=AZUL, espaciado=1.5)
    etiqueta.paragraph_format.space_before = Pt(10)
    etiqueta.paragraph_format.space_after = Pt(1)
    etiqueta.paragraph_format.keep_with_next = True

    guia = nuevo("Tmo Guía Título")
    guia.base_style = normal
    _estilo_fuente(guia, fuente=FUENTE_TITULO, tamano=13, negrita=True, color=MARINO)
    guia.paragraph_format.space_before = Pt(0)
    guia.paragraph_format.space_after = Pt(2)
    guia.paragraph_format.keep_with_next = True


# ---------------------------------------------------------------------------
# Portada
# ---------------------------------------------------------------------------

def configurar_seccion(seccion, *, portada: bool = False) -> None:
    seccion.orientation = WD_ORIENT.PORTRAIT
    seccion.page_width = Inches(8.5)
    seccion.page_height = Inches(11)
    seccion.left_margin = Inches(0.75)
    seccion.right_margin = Inches(0.75)
    if portada:
        seccion.top_margin = Pt(45)       # 900 twips, igual que la referencia
        seccion.bottom_margin = Pt(35)    # 700 twips
    else:
        seccion.top_margin = Inches(0.75)
        seccion.bottom_margin = Inches(0.75)
    seccion.header_distance = Pt(35.4)
    seccion.footer_distance = Pt(35.4)


def _tabla_marca(doc, portada: dict[str, Any]) -> None:
    tabla = doc.add_table(rows=1, cols=3)
    tabla.alignment = WD_TABLE_ALIGNMENT.CENTER
    tabla.autofit = False
    _ancho_tabla(tabla, ANCHO_UTIL_TWIPS)
    _bordes_tabla(tabla, BLANCO, 0, ninguno=True)
    _anchos_columnas(tabla, [0.72, 4.45, 1.83])
    _margenes_tabla(tabla, arriba=0, izquierda=0, abajo=0, derecha=0)
    for celda in tabla.rows[0].cells:
        _margenes_celda(celda, arriba=0, izquierda=0, abajo=0, derecha=0)
        celda.vertical_alignment = WD_ALIGN_VERTICAL.CENTER

    lineas_marca = [l.strip() for l in portada["marca"].splitlines() if l.strip()]
    if not lineas_marca:
        lineas_marca = ["Teammates", "Multi Organizational"]
    elif portada["marca"] == PORTADA_REFERENCIA["marca"]:
        lineas_marca = ["Teammates", "Multi Organizational"]

    # Logo de la marca cuando el asset está disponible; si no, un monograma tipográfico de respaldo.
    logo = tabla.cell(0, 0)
    _sombrear_celda(logo, MARINO)
    logo.text = ""
    logo_p = logo.paragraphs[0]
    logo_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    logo_p.paragraph_format.space_before = Pt(3)
    logo_p.paragraph_format.space_after = Pt(3)
    logo_p.paragraph_format.line_spacing = 0.85
    ruta_logo = Path(__file__).resolve().parent / 'assets' / 'logo-teammates.png'
    if ruta_logo.exists():
        logo_p.add_run().add_picture(str(ruta_logo), width=Inches(0.62))
    else:
        run = logo_p.add_run(lineas_marca[0][0].upper() if lineas_marca and lineas_marca[0] else "T")
        _set_run(run, fuente=FUENTE_TITULO, tamano=28, negrita=True, color=BLANCO)
        p2 = logo.add_paragraph()
        p2.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p2.paragraph_format.space_before = Pt(0)
        p2.paragraph_format.space_after = Pt(3)
        p2.paragraph_format.line_spacing = 0.8
        run = p2.add_run("✓")
        _set_run(run, fuente=FUENTE_CUERPO, tamano=9, negrita=True, color=AZUL_CLARO)

    marca = tabla.cell(0, 1)
    _margenes_celda(marca, arriba=0, izquierda=140, abajo=0, derecha=0)
    marca.text = ""
    p = marca.paragraphs[0]
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.line_spacing = 1.0
    run = p.add_run(lineas_marca[0])
    _set_run(run, fuente=FUENTE_CUERPO, tamano=15, negrita=True, color=MARINO)
    if len(lineas_marca) > 1 or portada["marca"] == PORTADA_REFERENCIA["marca"]:
        p2 = marca.add_paragraph()
        p2.paragraph_format.space_before = Pt(0)
        p2.paragraph_format.space_after = Pt(0)
        p2.paragraph_format.line_spacing = 1.0
        run = p2.add_run(lineas_marca[1] if len(lineas_marca) > 1 else "Multi Organizational")
        _set_run(run, fuente=FUENTE_CUERPO, tamano=12, negrita=True, color=AZUL)

    grupo = tabla.cell(0, 2)
    _sombrear_celda(grupo, MARINO)
    grupo.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
    grupo.text = ""
    p = grupo.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.line_spacing = 1.0
    run = p.add_run(portada["grupo"])
    _set_run(run, fuente=FUENTE_CUERPO, tamano=9, negrita=True, color=BLANCO, espaciado=1.2)


def _tabla_materia_profesor(doc, portada: dict[str, Any]) -> None:
    tabla = doc.add_table(rows=2, cols=2)
    tabla.alignment = WD_TABLE_ALIGNMENT.CENTER
    tabla.autofit = False
    _ancho_tabla(tabla, ANCHO_UTIL_TWIPS)
    _bordes_tabla(tabla, BLANCO, 0, ninguno=True)
    _anchos_columnas(tabla, [0.08, 6.92])
    _margenes_tabla(tabla, arriba=0, izquierda=0, abajo=0, derecha=0)
    filas = [("MATERIA", portada["materia"], AZUL), ("PROFESOR", portada["profesor"], MORADO)]
    for indice, (etiqueta, valor, color) in enumerate(filas):
        barra = tabla.cell(indice, 0)
        _sombrear_celda(barra, color)
        barra.text = ""
        barra.paragraphs[0].paragraph_format.space_after = Pt(0)
        _margenes_celda(barra, arriba=0, izquierda=0, abajo=0, derecha=0)
        celda = tabla.cell(indice, 1)
        _margenes_celda(celda, arriba=40, izquierda=200, abajo=40, derecha=100)
        celda.text = ""
        p = celda.paragraphs[0]
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(1)
        p.paragraph_format.line_spacing = 1.0
        run = p.add_run(etiqueta)
        _set_run(run, fuente=FUENTE_CUERPO, tamano=8, negrita=True, color=color, espaciado=1.8)
        p2 = celda.add_paragraph()
        p2.paragraph_format.space_before = Pt(0)
        p2.paragraph_format.space_after = Pt(0)
        p2.paragraph_format.line_spacing = 1.0
        _agregar_runs(p2, valor, tamano=14, color=MARINO)


def _tabla_integrantes(doc, integrantes: Sequence[str]) -> None:
    if not integrantes:
        integrantes = ["Por definir"]
    filas = (len(integrantes) + 1) // 2
    tabla = doc.add_table(rows=filas, cols=2)
    tabla.alignment = WD_TABLE_ALIGNMENT.CENTER
    tabla.autofit = False
    _ancho_tabla(tabla, ANCHO_UTIL_TWIPS)
    _bordes_tabla(tabla, BLANCO, 0, ninguno=True)
    _anchos_columnas(tabla, [3.5, 3.5])
    _margenes_tabla(tabla, arriba=0, izquierda=0, abajo=0, derecha=0)
    for indice in range(filas):
        for columna in range(2):
            numero = indice * 2 + columna
            celda = tabla.cell(indice, columna)
            _margenes_celda(celda, arriba=100, izquierda=0, abajo=100, derecha=100)
            celda.text = ""
            p = celda.paragraphs[0]
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.0
            valor = integrantes[numero] if numero < len(integrantes) else ""
            if valor:
                _agregar_runs(p, valor, tamano=13, color=MARINO)
            tcpr = celda._tc.get_or_add_tcPr()
            bordes = OxmlElement("w:tcBorders")
            for lado in ("top", "left", "bottom", "right"):
                el = OxmlElement(f"w:{lado}")
                el.set(qn("w:val"), "single" if lado == "bottom" else "none")
                el.set(qn("w:sz"), "4" if lado == "bottom" else "0")
                el.set(qn("w:space"), "0")
                el.set(qn("w:color"), BORDE)
                bordes.append(el)
            tcpr.insert_element_before(bordes, "w:shd", "w:tcMar", "w:vAlign", "w:hideMark")


def agregar_portada(doc, ctx: dict[str, Any]) -> None:
    portada = ctx["portada"]

    linea = agregar_parrafo(doc, "", antes=0, despues=10, interlineado=1.0)
    _borde_parrafo(linea, "top", AZUL, 48, 1)

    _tabla_marca(doc, portada)
    linea = agregar_parrafo(doc, "", antes=6, despues=0, interlineado=1.0)
    _borde_parrafo(linea, "bottom", BORDE, 6, 1)

    agregar_parrafo(doc, portada["antetitulo"], estilo="Tmo Antetítulo", antes=110, despues=0,
                    interlineado=1.0)
    agregar_parrafo(doc, portada["titulo"], estilo="Tmo Portada Título", antes=0, despues=0,
                    interlineado=0.95)

    divisor = agregar_parrafo(doc, "", antes=0, despues=25, interlineado=1.0)
    divisor.paragraph_format.right_indent = Inches(5.0)
    _borde_parrafo(divisor, "bottom", MORADO, 36, 1)

    _tabla_materia_profesor(doc, portada)

    agregar_parrafo(doc, "PRESENTADO POR", tamano=9, color=GRIS, negrita=True,
                    espaciado=4, antes=45, despues=3, interlineado=1.0)
    _tabla_integrantes(doc, portada["integrantes"])

    agregar_parrafo(doc, "", antes=0, despues=0, interlineado=1.0)
    agregar_parrafo(doc, "", antes=80, despues=0, interlineado=1.0)

    banda = doc.add_table(rows=1, cols=2)
    banda.alignment = WD_TABLE_ALIGNMENT.CENTER
    banda.autofit = False
    _ancho_tabla(banda, ANCHO_UTIL_TWIPS)
    _bordes_tabla(banda, BLANCO, 0, ninguno=True)
    _anchos_columnas(banda, [5.2, 1.8])
    _margenes_tabla(banda, arriba=0, izquierda=0, abajo=0, derecha=0)
    izquierda = banda.cell(0, 0)
    _sombrear_celda(izquierda, MARINO)
    _margenes_celda(izquierda, arriba=140, izquierda=200, abajo=140, derecha=100)
    escribir_celda(izquierda, portada["banda"], tamano=9, color=AZUL_CLARO,
                   valign=WD_ALIGN_VERTICAL.CENTER)
    derecha = banda.cell(0, 1)
    _sombrear_celda(derecha, MORADO)
    _margenes_celda(derecha, arriba=140, izquierda=100, abajo=140, derecha=100)
    escribir_celda(derecha, portada["periodo"], tamano=10, negrita=True, color=BLANCO,
                   alineacion=WD_ALIGN_PARAGRAPH.CENTER, valign=WD_ALIGN_VERTICAL.CENTER)


# ---------------------------------------------------------------------------
# Secciones de contenido
# ---------------------------------------------------------------------------

def _tabla_estadisticas(doc, ctx: dict[str, Any]) -> None:
    valores = [
        ("Herramientas", len(ctx["tools"])),
        ("Atajos", len(ctx["atajos"])),
        ("Guías", len(ctx["guias"])),
        ("Frases aprendidas", len(ctx["aprendidas"])),
    ]
    tabla = doc.add_table(rows=1, cols=4)
    tabla.alignment = WD_TABLE_ALIGNMENT.CENTER
    tabla.autofit = False
    _ancho_tabla(tabla, ANCHO_UTIL_TWIPS)
    _bordes_tabla(tabla, BLANCO, 0, ninguno=True)
    _anchos_columnas(tabla, [1.75] * 4)
    _margenes_tabla(tabla, arriba=0, izquierda=0, abajo=0, derecha=0)
    fila = tabla.rows[0]
    _no_partir_fila(fila)
    _altura_fila(fila, 52)
    for indice, (etiqueta, valor) in enumerate(valores):
        celda = fila.cells[indice]
        _sombrear_celda(celda, SUAVE)
        _margenes_celda(celda, arriba=100, izquierda=100, abajo=100, derecha=100)
        celda.text = ""
        p = celda.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.line_spacing = 0.9
        run = p.add_run(str(valor))
        _set_run(run, fuente=FUENTE_TITULO, tamano=20, negrita=True, color=AZUL)
        p2 = celda.add_paragraph()
        p2.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p2.paragraph_format.space_before = Pt(1)
        p2.paragraph_format.space_after = Pt(0)
        p2.paragraph_format.line_spacing = 1.0
        run = p2.add_run(etiqueta.upper())
        _set_run(run, fuente=FUENTE_CUERPO, tamano=7.5, negrita=True, color=GRIS, espaciado=1)
    agregar_separador(doc, 4)


def _tipo_tool(tool: dict[str, Any], *, corto: bool = False) -> str:
    tipo = _sin_acentos(texto(tool.get("tipo_peticion"))).lower()
    if "consulta" in tipo:
        return "Consulta"
    if "guia" in tipo:
        return "Guía"
    if "limite" in tipo:
        return "Límite"
    if "accion" in tipo or tool.get("modifica"):
        return "Acción" if corto else "Acción con confirmación"
    return "Consulta"


def _roles_texto(valor: Any) -> str:
    if isinstance(valor, list):
        return ", ".join(texto(v) for v in valor if texto(v))
    return texto(valor) or "Todos"


def _ejemplos_para_tool(tool: dict[str, Any], atajos: Sequence[dict[str, Any]]) -> str:
    ejemplos: list[str] = []
    for atajo in atajos:
        if atajo.get("tool") and atajo["tool"] == tool["nombre"]:
            for frase in atajo.get("frases", []):
                if frase and frase not in ejemplos:
                    ejemplos.append(frase)
            if not atajo.get("frases") and atajo.get("texto") and atajo["texto"] not in ejemplos:
                ejemplos.append(atajo["texto"])
    propios = tool.get("ejemplos")
    for ejemplo in lista(propios):
        cadena = texto(ejemplo)
        if cadena and cadena not in ejemplos:
            ejemplos.append(cadena)
    if not ejemplos:
        return "—"
    return " · ".join(f"«{e}»" for e in ejemplos[:2])


def _estado_normalizado(valor: Any, defecto: str = "Actual") -> str:
    cadena = _sin_acentos(texto(valor)).strip().lower()
    if cadena in {"nuevo", "nueva", "new"}:
        return "Nuevo"
    if cadena in {"limite", "límite", "limit"}:
        return "Límite"
    if cadena in {"actual", "activo", "activa", "existing"}:
        return "Actual"
    return texto(valor) or defecto


def _filas_tabla_maestra(ctx: dict[str, Any]) -> list[dict[str, Any]]:
    filas: list[dict[str, Any]] = []
    tools = ctx["tools"]
    atajos = ctx["atajos"]
    guias = ctx["guias"]
    nombres_tools = {t["nombre"] for t in tools if t["nombre"]}

    # Agrupadas por rama, conservando el orden del JSON.
    grupos: OrderedDict[str, list[dict[str, Any]]] = OrderedDict()
    for tool in tools:
        grupos.setdefault(tool["rama"] or "General", []).append(tool)
    for rama, lista_tools in grupos.items():
        for tool in lista_tools:
            descripcion = tool["descripcion"]
            que_hace = f"**{tool['etiqueta']}.** {descripcion}" if descripcion else f"**{tool['etiqueta']}.**"
            filas.append({
                "area": rama,
                "que": que_hace,
                "como": _ejemplos_para_tool(tool, atajos),
                "tipo": _tipo_tool(tool, corto=True),
                "estado": _estado_normalizado(tool.get("estado")),
            })

    # Atajos que no duplican una tool ya listada.
    for atajo in atajos:
        if atajo.get("tool") and atajo["tool"] in nombres_tools:
            continue
        frases = atajo.get("frases", [])
        como = " · ".join(f"«{f}»" for f in frases[:2]) if frases else "—"
        filas.append({
            "area": "Atajos",
            "que": f"**{atajo['texto']}**",
            "como": como,
            "tipo": "Consulta",
            "estado": _estado_normalizado(atajo.get("estado")),
        })

    for guia in guias:
        filas.append({
            "area": "Guías",
            "que": f"**{guia['titulo']}.** Guía paso a paso.",
            "como": "Pregunta cómo hacerlo; el agente responde con los pasos.",
            "tipo": "Guía",
            "estado": _estado_normalizado(guia.get("estado")),
        })

    for limite in ctx["limites"]:
        titulo = limite.get("titulo", "")
        detalle = limite.get("detalle", "")
        que = f"**{titulo}.** {detalle}" if detalle else f"**{titulo}.**"
        filas.append({
            "area": "Límites",
            "que": que,
            "como": "No se ejecuta: el agente lo explica.",
            "tipo": "Límite",
            "estado": "Límite",
        })
    return filas


def seccion_que_es(doc, ctx: dict[str, Any]) -> None:
    agregar_titulo_seccion(doc, "1. Qué es Tmo-T AI y cómo decide")
    if ctx["descripcion_resumen"]:
        lineas = [l.strip() for l in re.split(r"\r?\n", ctx["descripcion_resumen"]) if l.strip()]
        agregar_caja(doc, lineas or [ctx["descripcion_resumen"]], relleno=SUAVE, borde=AZUL, tamano=10)
    agregar_parrafo(
        doc,
        "Tmo-T AI es el asistente de T-MO. Se usa desde el chat de la web y desde el StickS3: "
        "escucha o lee la petición, consulta el catálogo y responde con los datos y los permisos de la cuenta "
        "que inició sesión.",
        antes=2,
    )
    agregar_parrafo(
        doc,
        "No es un modelo suelto: el catálogo de herramientas, las reglas del banco de memoria y los permisos "
        "de Django acotan lo que puede hacer. Antes de responder o ejecutar, clasifica la petición en uno de "
        "estos cuatro modos.",
    )
    _tabla_estadisticas(doc, ctx)

    encabezados = ["Modo", "Cuándo se usa", "Qué hace"]
    tabla, tamano = crear_tabla(doc, encabezados, [1.2, 2.55, 3.25], tamano=9.3, tamano_encabezado=9.3)
    filas = [
        ("Consulta", "Pides información que ya está en T-MO: actividades, reuniones, avisos, reportes, minutas o presupuesto.",
         "Responde directo, sin confirmación, solo con los datos que tu cuenta y tu rol pueden ver."),
        ("Acción con confirmación", "Pides crear, cambiar, asignar, avisar o agendar algo.",
         "Prepara la acción, la resume y espera un «sí». Después la ejecuta con tus permisos; si eres miembro y la acción es de líder, queda como propuesta."),
        ("Guía", "Preguntas cómo hacer algo en T-MO, no que el agente lo haga.",
         "Responde con los pasos de la guía, tal como están escritos, sin modificar datos."),
        ("Límite", "Falta un dato, el permiso no alcanza o la petición queda fuera del catálogo.",
         "Lo dice con claridad, explica qué falta y no inventa ni ejecuta la acción."),
    ]
    for indice, (modo, cuando, que_hace) in enumerate(filas):
        relleno = SUAVE if indice % 2 else BLANCO
        agregar_fila(tabla, [modo, cuando, que_hace], tamano=tamano, relleno=relleno,
                     colores=[AZUL, TINTA, TINTA], negritas=[True, False, False],
                     cant_split=True)
    agregar_parrafo(doc, "", despues=2, interlineado=1.0)
    agregar_parrafo(
        doc,
        "La misma lógica aplica en texto y en voz. La diferencia es el canal: el chat permite mostrar tablas, "
        "enlaces y pasos largos; el Stick responde en frases cortas y confirma antes de actuar.",
        tamano=10, color=GRIS, cursiva=True,
    )


def seccion_tabla_maestra(doc, ctx: dict[str, Any]) -> None:
    agregar_titulo_seccion(doc, "2. Lo que sabe hacer")
    agregar_parrafo(
        doc,
        "Esta tabla reúne las herramientas, los atajos y las guías del catálogo. «Cómo pedirlo» usa frases "
        "de ejemplo cuando el catálogo las trae; si no, indica el tipo de petición. El estado distingue lo que "
        "ya está disponible (Actual), lo nuevo (Nuevo) y lo que el agente no hace (Límite).",
    )
    if not ctx["tools"] and not ctx["atajos"] and not ctx["guias"]:
        agregar_parrafo(
            doc,
            "El JSON no trae herramientas, atajos ni guías; la tabla solo muestra los límites declarados.",
            tamano=9.5, color=GRIS, cursiva=True, antes=0, despues=4,
        )
    filas = _filas_tabla_maestra(ctx)
    encabezados = ["Área / rama", "Qué hace", "Cómo pedirlo", "Tipo", "Estado"]
    tabla, tamano = crear_tabla(doc, encabezados, [1.15, 2.25, 2.35, 0.65, 0.6],
                                tamano=8.8, tamano_encabezado=8.8,
                                margenes=(50, 80, 50, 80))
    if not filas:
        agregar_fila(tabla, ["—", "El catálogo no trae herramientas, atajos ni guías.", "—", "—", "—"],
                     tamano=tamano, relleno=BLANCO)
        return
    for indice, fila in enumerate(filas):
        estado = fila["estado"]
        relleno = SUAVE if indice % 2 else BLANCO
        color_estado = TINTA
        if estado == "Nuevo":
            color_estado = VERDE
        elif estado == "Límite":
            color_estado = MORADO
        fila_tabla = agregar_fila(
            tabla,
            [fila["area"], fila["que"], fila["como"], fila["tipo"], estado],
            tamano=tamano, relleno=relleno,
            colores=[GRIS, TINTA, TINTA, TINTA, color_estado],
            negritas=[False, False, False, False, True],
            alineaciones=[WD_ALIGN_PARAGRAPH.LEFT, WD_ALIGN_PARAGRAPH.LEFT,
                          WD_ALIGN_PARAGRAPH.LEFT, WD_ALIGN_PARAGRAPH.CENTER,
                          WD_ALIGN_PARAGRAPH.CENTER],
            cant_split=True,
            margenes=(50, 80, 50, 80),
        )
        if estado == "Nuevo":
            _sombrear_celda(fila_tabla.cells[4], VERDE_SUAVE)
        elif estado == "Límite":
            _sombrear_celda(fila_tabla.cells[4], MORADO_SUAVE)
    agregar_parrafo(
        doc, f"Total: {len(filas)} filas de catálogo. Las herramientas se agrupan por rama; los atajos que no "
             "duplican una herramienta, las guías y los límites se listan al final.",
        tamano=9, color=GRIS, cursiva=True, antes=4, despues=4,
    )


def seccion_guias(doc, ctx: dict[str, Any]) -> None:
    agregar_titulo_seccion(doc, "3. Guías paso a paso")
    agregar_parrafo(
        doc,
        "Cada guía conserva el texto del catálogo. Los pasos se muestran en el mismo orden y con el mismo "
        "contenido; no se agregan pasos que no estén en la fuente.",
    )
    if not ctx["guias"]:
        agregar_caja(doc, ["No hay guías registradas en este catálogo."], relleno=SUAVE, borde=MORADO)
        return
    for indice, guia in enumerate(ctx["guias"], start=1):
        agregar_etiqueta(doc, f"GUÍA {indice:02d}  ·  {guia['id'].upper()}", antes=12)
        agregar_parrafo(doc, guia["titulo"], estilo="Tmo Guía Título", antes=0, despues=2)
        rol = _roles_texto(guia.get("roles")) if guia.get("roles") else (
            "Líder / miembro según permisos" if guia.get("miembro") else "Todos"
        )
        agregar_parrafo(
            doc,
            f"**Rol:** {rol}",
            tamano=8.5, color=GRIS, antes=0, despues=2, interlineado=1.0,
            mantener_con_siguiente=True,
        )
        patron = guia.get("patron") or "—"
        p = agregar_parrafo(
            doc, "", antes=1, despues=6, interlineado=1.0, sangria_izq=0.08,
            mantener_con_siguiente=True,
        )
        _sombrear_parrafo(p, SUAVE)
        _borde_parrafo(p, "left", AZUL, 12, 4)
        run = p.add_run("Patrón:  ")
        _set_run(run, fuente=FUENTE_CUERPO, tamano=7.5, negrita=True, color=GRIS, espaciado=1)
        run = p.add_run(patron)
        _set_run(run, fuente=FUENTE_MONO, tamano=7.5, color=TINTA)
        agregar_texto_guia(doc, guia.get("guia"))
        if guia.get("miembro"):
            agregar_parrafo(
                doc, "Variante para miembro", tamano=9, color=MORADO, negrita=True,
                antes=8, despues=2, mantener_con_siguiente=True,
            )
            agregar_texto_guia(doc, guia["miembro"])
        agregar_parrafo(doc, "", despues=4, interlineado=1.0)


def seccion_aprendidas(doc, ctx: dict[str, Any]) -> None:
    agregar_titulo_seccion(doc, "4. Frases aprendidas")
    agregar_parrafo(
        doc,
        "Frases que el agente aprendió de likes, aclaraciones, variantes o de la consola. Solo las activas "
        "se usan; los usos y la fecha ayudan a revisar si la frase sigue vigente.",
    )
    if not ctx["aprendidas"]:
        agregar_caja(
            doc,
            ["No hay frases aprendidas registradas en este catálogo.",
             "Cuando existan, aparecerán aquí con su herramienta, origen, canal, estado, usos y fecha."],
            relleno=SUAVE, borde=MORADO, tamano=10,
        )
        return
    encabezados = ["Frase", "Tool", "Origen", "Canal", "Activa", "Usos", "Fecha"]
    tabla, tamano = crear_tabla(doc, encabezados, [1.98, 1.7, 0.68, 0.68, 0.5, 0.42, 1.04],
                                tamano=8.4, tamano_encabezado=8.4,
                                margenes=(50, 80, 50, 80))
    for indice, aprendida in enumerate(ctx["aprendidas"]):
        relleno = SUAVE if indice % 2 else BLANCO
        activa = "Sí" if aprendida["activa"] else "No"
        color_activa = VERDE if aprendida["activa"] else GRIS
        fila = agregar_fila(
            tabla,
            [aprendida["frase"], aprendida["tool"] or "—", aprendida["origen"] or "—",
             aprendida["canal"] or "—", activa, aprendida["usos"], fecha_legible(aprendida["fecha_registro"])],
            tamano=tamano, relleno=relleno,
            colores=[TINTA, GRIS, TINTA, TINTA, color_activa, TINTA, GRIS],
            negritas=[False, False, False, False, True, False, False],
            alineaciones=[WD_ALIGN_PARAGRAPH.LEFT, WD_ALIGN_PARAGRAPH.LEFT,
                          WD_ALIGN_PARAGRAPH.LEFT, WD_ALIGN_PARAGRAPH.LEFT,
                          WD_ALIGN_PARAGRAPH.CENTER, WD_ALIGN_PARAGRAPH.CENTER,
                          WD_ALIGN_PARAGRAPH.LEFT],
            cant_split=True,
            margenes=(50, 80, 50, 80),
            markdown=False,
        )
        # La tool se lee mejor en monoespaciada.
        escribir_celda(fila.cells[1], aprendida["tool"] or "—", tamano=7.0, color=GRIS,
                       fuente=FUENTE_MONO, alineacion=WD_ALIGN_PARAGRAPH.LEFT, markdown=False)
    activas = sum(1 for a in ctx["aprendidas"] if a["activa"])
    agregar_parrafo(
        doc, f"{len(ctx['aprendidas'])} frases registradas; {activas} activas.",
        tamano=9, color=GRIS, cursiva=True, antes=4, despues=4,
    )


def _tabla_argumentos(doc, herramienta: dict[str, Any]) -> None:
    argumentos = herramienta.get("argumentos") or []
    if not argumentos:
        agregar_parrafo(doc, "Sin argumentos.", tamano=8.5, color=GRIS, cursiva=True, antes=1, despues=3,
                        interlineado=1.0)
        return
    encabezados = ["Argumento", "Tipo", "Requerido", "Opciones", "Descripción"]
    tabla, tamano = crear_tabla(doc, encabezados, [1.28, 0.62, 0.72, 1.8, 2.58],
                                tamano=8.2, tamano_encabezado=8.2,
                                relleno_encabezado=MARINO,
                                margenes=(45, 70, 45, 70))
    for indice, argumento in enumerate(argumentos):
        relleno = SUAVE if indice % 2 else BLANCO
        opciones = argumento.get("opciones")
        if isinstance(opciones, list):
            opciones_texto = ", ".join(texto(o) for o in opciones)
        else:
            opciones_texto = texto(opciones) or "—"
        fila = agregar_fila(
            tabla,
            [argumento["nombre"], argumento.get("tipo") or "—",
             "Sí" if argumento.get("requerido") else "No", opciones_texto,
             argumento.get("descripcion") or "—"],
            tamano=tamano, relleno=relleno,
            colores=[MARINO, GRIS, TINTA, TINTA, TINTA],
            negritas=[True, False, False, False, False],
            alineaciones=[WD_ALIGN_PARAGRAPH.LEFT, WD_ALIGN_PARAGRAPH.LEFT,
                          WD_ALIGN_PARAGRAPH.CENTER, WD_ALIGN_PARAGRAPH.LEFT,
                          WD_ALIGN_PARAGRAPH.LEFT],
            cant_split=True,
            margenes=(45, 70, 45, 70),
            markdown=False,
        )
        escribir_celda(fila.cells[0], argumento["nombre"], tamano=8.2, negrita=True,
                       color=MARINO, fuente=FUENTE_MONO, markdown=False)
    agregar_parrafo(doc, "", despues=2, interlineado=1.0)


def _bloque_herramienta(doc, herramienta: dict[str, Any]) -> None:
    p = doc.add_paragraph()
    pf = p.paragraph_format
    pf.space_before = Pt(8)
    pf.space_after = Pt(1)
    pf.keep_with_next = True
    run = p.add_run(herramienta["etiqueta"] or herramienta["nombre"])
    _set_run(run, fuente=FUENTE_CUERPO, tamano=11, negrita=True, color=MARINO)
    if herramienta["nombre"]:
        run = p.add_run("   ·   ")
        _set_run(run, fuente=FUENTE_CUERPO, tamano=8, color=GRIS)
        run = p.add_run(herramienta["nombre"])
        _set_run(run, fuente=FUENTE_MONO, tamano=8.5, color=AZUL)

    meta = [
        f"Rama: {herramienta['rama'] or 'General'}",
        f"Tipo: {_tipo_tool(herramienta)}",
        f"Roles: {_roles_texto(herramienta.get('roles'))}",
        f"Modifica: {'Sí' if herramienta['modifica'] else 'No'}",
    ]
    if herramienta.get("tipo_peticion"):
        meta.append(f"Petición: {herramienta['tipo_peticion']}")
    agregar_parrafo(doc, "  ·  ".join(meta), tamano=8, color=GRIS, antes=0, despues=2,
                    interlineado=1.0, mantener_con_siguiente=True)

    if herramienta["descripcion"]:
        agregar_parrafo(doc, herramienta["descripcion"], tamano=9.5, antes=0, despues=2)
    if herramienta.get("requisitos"):
        requisitos = herramienta["requisitos"]
        if isinstance(requisitos, list):
            requisitos = "; ".join(texto(r) for r in requisitos if texto(r))
        agregar_parrafo(doc, f"**Requisitos:** {texto(requisitos)}", tamano=9, antes=0, despues=2)

    _tabla_argumentos(doc, herramienta)


def seccion_anexo(doc, ctx: dict[str, Any]) -> None:
    agregar_titulo_seccion(doc, "5. Anexo técnico")
    agregar_parrafo(
        doc,
        "Esta sección conserva el detalle para mantenimiento: nombres internos, argumentos, roles, atajos, "
        "dinámicas y patrones. No es necesario leerla para usar al agente.",
    )

    agregar_subtitulo(doc, f"5.1 Herramientas ({len(ctx['tools'])})")
    if not ctx["tools"]:
        agregar_caja(doc, ["No hay herramientas registradas en este catálogo."], relleno=SUAVE, borde=AZUL)
    else:
        grupos: OrderedDict[str, list[dict[str, Any]]] = OrderedDict()
        for herramienta in ctx["tools"]:
            grupos.setdefault(herramienta["rama"] or "General", []).append(herramienta)
        for rama, herramientas in grupos.items():
            agregar_parrafo(
                doc, f"{rama}  ·  {len(herramientas)} herramienta{'s' if len(herramientas) != 1 else ''}",
                tamano=9, color=AZUL, negrita=True, antes=8, despues=2,
                interlineado=1.0, mantener_con_siguiente=True,
            )
            for herramienta in herramientas:
                _bloque_herramienta(doc, herramienta)

    agregar_subtitulo(doc, "5.2 Atajos y dinámicas")
    agregar_parrafo(
        doc,
        "Los atajos se atienden sin modelo; las dinámicas se arman con los datos del usuario y se proponen "
        "en el chat. Aquí quedan el texto, la herramienta y los argumentos de cada uno.",
        tamano=9.5,
    )
    agregar_parrafo(doc, f"Atajos ({len(ctx['atajos'])})", tamano=9, color=MARINO, negrita=True,
                    antes=6, despues=3, interlineado=1.0, mantener_con_siguiente=True)
    if not ctx["atajos"]:
        agregar_parrafo(doc, "No hay atajos definidos.", tamano=9, color=GRIS, cursiva=True, despues=4)
    else:
        encabezados = ["ID", "Texto", "Frases", "Tool", "Argumentos"]
        tabla, tamano = crear_tabla(doc, encabezados, [1.3, 1.45, 1.55, 1.6, 1.1],
                                    tamano=8.0, tamano_encabezado=8.0,
                                    margenes=(45, 70, 45, 70))
        for indice, atajo in enumerate(ctx["atajos"]):
            relleno = SUAVE if indice % 2 else BLANCO
            frases = " · ".join(atajo["frases"]) if atajo["frases"] else "—"
            fila = agregar_fila(
                tabla, [atajo["id"], atajo["texto"], frases, atajo["tool"] or "—",
                        json_compacto(atajo.get("argumentos"))],
                tamano=tamano, relleno=relleno,
                colores=[GRIS, TINTA, TINTA, GRIS, GRIS],
                negritas=[False, True, False, False, False],
                cant_split=False, margenes=(45, 70, 45, 70),
                markdown=False,
            )
            escribir_celda(fila.cells[0], atajo["id"], tamano=7.0, color=GRIS, fuente=FUENTE_MONO,
                           markdown=False)
            escribir_celda(fila.cells[3], atajo["tool"] or "—", tamano=7.0, color=GRIS,
                           fuente=FUENTE_MONO, markdown=False)
            escribir_celda(fila.cells[4], json_compacto(atajo.get("argumentos")), tamano=7.0,
                           color=GRIS, fuente=FUENTE_MONO, markdown=False)

    agregar_parrafo(doc, f"Dinámicas ({len(ctx['dinamicas'])})", tamano=9, color=MARINO, negrita=True,
                    antes=10, despues=3, interlineado=1.0, mantener_con_siguiente=True)
    if not ctx["dinamicas"]:
        agregar_parrafo(doc, "No hay dinámicas definidas.", tamano=9, color=GRIS, cursiva=True, despues=4)
    else:
        encabezados = ["ID", "Texto", "Fuente", "Tool", "Argumentos / roles"]
        tabla, tamano = crear_tabla(doc, encabezados, [1.3, 1.45, 1.15, 1.6, 1.5],
                                    tamano=8.0, tamano_encabezado=8.0,
                                    margenes=(45, 70, 45, 70))
        for indice, dinamica in enumerate(ctx["dinamicas"]):
            relleno = SUAVE if indice % 2 else BLANCO
            extra = json_compacto(dinamica.get("argumentos"))
            if dinamica.get("roles"):
                extra = f"{extra}\nRoles: {_roles_texto(dinamica['roles'])}"
            fila = agregar_fila(
                tabla, [dinamica["id"], dinamica["texto"], dinamica["fuente"] or "—",
                        dinamica["tool"] or "—", extra],
                tamano=tamano, relleno=relleno,
                colores=[GRIS, TINTA, TINTA, GRIS, GRIS],
                negritas=[False, True, False, False, False],
                cant_split=False, margenes=(45, 70, 45, 70),
                markdown=False,
            )
            escribir_celda(fila.cells[0], dinamica["id"], tamano=7.0, color=GRIS,
                           fuente=FUENTE_MONO, markdown=False)
            escribir_celda(fila.cells[3], dinamica["tool"] or "—", tamano=7.0, color=GRIS,
                           fuente=FUENTE_MONO, markdown=False)
            escribir_celda(fila.cells[4], extra, tamano=7.0, color=GRIS,
                           fuente=FUENTE_MONO, markdown=False)

    agregar_subtitulo(doc, f"5.3 Guías y patrones ({len(ctx['guias'])})")
    if not ctx["guias"]:
        agregar_parrafo(doc, "No hay guías definidas.", tamano=9, color=GRIS, cursiva=True, despues=4)
    else:
        encabezados = ["ID", "Título", "Rol", "Patrón"]
        tabla, tamano = crear_tabla(doc, encabezados, [1.05, 2.15, 1.2, 2.6],
                                    tamano=8.0, tamano_encabezado=8.0,
                                    margenes=(45, 70, 45, 70))
        for indice, guia in enumerate(ctx["guias"]):
            relleno = SUAVE if indice % 2 else BLANCO
            rol = _roles_texto(guia.get("roles")) if guia.get("roles") else (
                "Líder / miembro" if guia.get("miembro") else "Todos"
            )
            fila = agregar_fila(
                tabla, [guia["id"], guia["titulo"], rol, guia["patron"] or "—"],
                tamano=tamano, relleno=relleno,
                colores=[GRIS, TINTA, TINTA, GRIS],
                negritas=[False, True, False, False],
                cant_split=False, margenes=(45, 70, 45, 70),
                markdown=False,
            )
            escribir_celda(fila.cells[0], guia["id"], tamano=7.5, color=GRIS,
                           fuente=FUENTE_MONO, markdown=False)
            escribir_celda(fila.cells[3], guia["patron"] or "—", tamano=7.3, color=GRIS,
                           fuente=FUENTE_MONO, markdown=False)


def seccion_limites(doc, ctx: dict[str, Any]) -> None:
    agregar_titulo_seccion(doc, "6. Límites y lo que no hace")
    agregar_parrafo(
        doc,
        "Tmo-T AI no hace todo lo que se le pide: su alcance lo definen el catálogo, los permisos de la cuenta "
        "y la confirmación humana. Estos son los límites que el catálogo declara.",
    )
    limites = ctx["limites"] or [normalizar_limite(l) for l in LIMITES_POR_DEFECTO]
    for limite in limites:
        titulo = limite.get("titulo", "")
        detalle = limite.get("detalle", "")
        if not titulo and not detalle:
            continue
        if detalle:
            p = doc.add_paragraph()
            pf = p.paragraph_format
            pf.left_indent = Inches(0.3)
            pf.first_line_indent = Inches(-0.2)
            pf.space_before = Pt(0)
            pf.space_after = Pt(5)
            pf.line_spacing = 1.1
            run = p.add_run("•")
            _set_run(run, tamano=11, color=MORADO, negrita=True)
            run = p.add_run("  ")
            _set_run(run, tamano=11, color=TINTA)
            run = p.add_run(titulo)
            _set_run(run, tamano=10.5, color=MARINO, negrita=True)
            run = p.add_run("  ")
            _set_run(run, tamano=10.5, color=TINTA)
            _agregar_runs(p, detalle, tamano=10.5, color=TINTA)
        else:
            agregar_vineta(doc, titulo, color_vineta=MORADO, tamano=10.5, despues=5)

    agregar_parrafo(doc, "", despues=2, interlineado=1.0)
    agregar_caja(
        doc,
        ["Si una petición cae fuera de estos límites, el agente lo dice, explica qué falta y no ejecuta la acción."],
        relleno=MORADO_SUAVE, borde=MORADO, tamano=9.5,
    )


def seccion_nota(doc, ctx: dict[str, Any]) -> None:
    agregar_titulo_seccion(doc, "7. Nota de generación")
    c = conteos(ctx)
    lineas = [
        f"**Fecha de generación:** {ctx['fecha_texto']}",
        f"**Fuente:** {ctx['fuente']}",
        f"**Contenido:** {c['tools']} herramientas, {c['atajos']} atajos, {c['dinamicas']} dinámicas, "
        f"{c['guias']} guías, {c['aprendidas']} frases aprendidas y {c['limites']} límites.",
        "Este documento es una foto del catálogo del agente en esa fecha. No se actualiza solo: si cambia el "
        "catálogo, hay que volver a generar el archivo.",
        "Generado con `scripts/generar_catalogo_docx.py` a partir del JSON del catálogo.",
    ]
    agregar_caja(doc, lineas, relleno=SUAVE, borde=AZUL, tamano=9.5)
    agregar_parrafo(
        doc, "Teammates Multi Organizational  ·  GRUPO 9A",
        tamano=8.5, color=GRIS, negrita=True, espaciado=1.2,
        alineacion=WD_ALIGN_PARAGRAPH.CENTER, antes=16, despues=0,
    )


# ---------------------------------------------------------------------------
# Documento
# ---------------------------------------------------------------------------

def construir_documento(ctx: dict[str, Any]) -> Document:
    doc = Document()
    configurar_estilos(doc)
    configurar_seccion(doc.sections[0], portada=True)

    doc.core_properties.title = "Tmo-T AI - Catálogo del agente"
    doc.core_properties.subject = "Funciones, atajos, guías y límites"
    doc.core_properties.author = "Teammates Multi Organizational - GRUPO 9A"
    doc.core_properties.comments = "Generado automáticamente desde el catálogo JSON del agente."

    agregar_portada(doc, ctx)

    seccion = doc.add_section(WD_SECTION.NEW_PAGE)
    configurar_seccion(seccion, portada=False)

    seccion_que_es(doc, ctx)
    seccion_tabla_maestra(doc, ctx)
    seccion_guias(doc, ctx)
    seccion_aprendidas(doc, ctx)
    seccion_anexo(doc, ctx)
    seccion_limites(doc, ctx)
    seccion_nota(doc, ctx)
    return doc


def resumen_consola(ctx: dict[str, Any]) -> str:
    c = conteos(ctx)
    return (
        f"tools={c['tools']} atajos={c['atajos']} dinamicas={c['dinamicas']} "
        f"guias={c['guias']} aprendidas={c['aprendidas']} limites={c['limites']}"
    )


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Genera el catálogo del agente Tmo-T AI en un .docx con el formato de la guía breve.",
    )
    parser.add_argument("--json", required=True, help="Ruta del JSON del catálogo.")
    parser.add_argument("--salida", default="docs/Agente - Guía breve.docx",
                        help="Ruta del .docx de salida (por defecto: docs/Agente - Guía breve.docx).")
    parser.add_argument("--check", action="store_true",
                        help="Valida el JSON y python-docx; no escribe ni sobrescribe el archivo.")
    args = parser.parse_args(argv)

    ruta_json = Path(args.json).expanduser()
    ruta_salida = Path(args.salida).expanduser()

    try:
        datos = cargar_catalogo(ruta_json)
        ctx = preparar_contexto(datos, ruta_json)
    except ValueError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2

    c = conteos(ctx)
    if args.check:
        print(f"JSON válido: {ruta_json.resolve()}")
        print(f"python-docx disponible: {Document.__module__.split('.')[0]}")
        print(f"Conteos: {resumen_consola(ctx)}")
        print("Modo --check: no se escribió ningún archivo.")
        return 0

    try:
        ruta_salida.parent.mkdir(parents=True, exist_ok=True)
        doc = construir_documento(ctx)
        doc.save(ruta_salida)
    except OSError as exc:
        print(f"Error al escribir {ruta_salida}: {exc}", file=sys.stderr)
        return 3

    print(f"Documento generado: {ruta_salida.resolve()}")
    print(
        f"Herramientas: {c['tools']} | Atajos: {c['atajos']} | Dinámicas: {c['dinamicas']} | "
        f"Guías: {c['guias']} | Frases aprendidas: {c['aprendidas']} | Límites: {c['limites']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
