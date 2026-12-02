"""Datos de un reporte o minuta y su hoja Word con el aspecto del PDF de la web."""
import io
import re
from html import unescape
from html.parser import HTMLParser

import bleach
from django.utils import timezone
from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Inches, Pt, RGBColor

from .html import limpiar_html
from .models import Minuta

# Las mismas etiquetas que limpiarHtml (utilidades/html.js) y los valores claros de COLORES_PDF (utilidades/colores.js)
PERMITIDAS = ['b', 'strong', 'i', 'em', 'u', 'ul', 'ol', 'li', 'p', 'br', 'div', 'span']
PRINCIPAL = '244CA5'
TEXTO = '191338'
CUERPO = '2E2A4A'
TENUE = '5f5b78'
FUENTE = 'Plus Jakarta Sans'
ANCHO_UTIL = Cm(17.59)  # carta (21.59 cm) menos los márgenes de 2 cm
MESES = ('enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre',
         'noviembre', 'diciembre')
MESES_CORTOS = ('ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic')


def _fecha_larga(valor):
    """La fecha de fechaLarga (utilidades/formato.js) en la zona del servidor."""
    local = timezone.localtime(valor)
    return f'{local.day} de {MESES[local.month - 1]} de {local.year}'


def _fecha_hora(valor):
    """La fecha y hora de fechaHora (utilidades/formato.js) en la zona del servidor."""
    local = timezone.localtime(valor)
    hora = local.hour % 12 or 12
    sufijo = 'a.m.' if local.hour < 12 else 'p.m.'
    return f'{local.day:02d}-{MESES_CORTOS[local.month - 1]}, {hora:02d}:{local.minute:02d} {sufijo}'


def _texto(html):
    return unescape(re.sub(r'<[^>]*>', '', html or '')).replace('\xa0', ' ').strip()


def _limpiar(html):
    """Deja el formato del editor, sin atributos ni bloques peligrosos (limpiarHtml los elimina con su contenido)."""
    return bleach.clean(limpiar_html(html or ''), tags=PERMITIDAS, attributes=[], strip=True).strip()


def datos_hoja(documento):
    """Lo que la web muestra en la hoja: título, línea de datos y el HTML limpio de cada campo."""
    equipo = documento.equipo
    es_minuta = isinstance(documento, Minuta)
    meta = [equipo.proyecto.nombre, equipo.nombre, _fecha_larga(documento.fecha_registro),
            documento.creado_por.nombre_completo]
    if es_minuta and documento.fecha_inicio:
        meta.append(f'Reunión: {_fecha_hora(documento.fecha_inicio)}')
    campos = []
    for campo in documento.plantilla_documento.campos:
        html = _limpiar(str(documento.contenido.get(campo.get('clave')) or ''))
        campos.append({'etiqueta': campo.get('etiqueta', ''), 'html': html if _texto(html) else '—'})
    return {'tipo': 'Minuta' if es_minuta else 'Reporte', 'titulo': documento.nombre,
            'meta': ', '.join(meta), 'campos': campos}


class _Hoja(HTMLParser):
    """Convierte el HTML limpio del editor en párrafos (con listas y formato) para python-docx."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.bloques = []
        self.actual = None
        self.formato = set()
        self.listas = []

    def _nuevo(self, marca=None):
        self.actual = {'marca': marca, 'partes': []}
        self.bloques.append(self.actual)

    def _asegurar(self):
        if self.actual is None:
            self._nuevo()

    def handle_starttag(self, tag, attrs):
        if tag in ('b', 'strong'):
            self.formato.add('negrita')
        elif tag in ('i', 'em'):
            self.formato.add('cursiva')
        elif tag == 'u':
            self.formato.add('subrayado')
        elif tag in ('p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'):
            if self.actual is not None and self.actual['partes']:
                self._nuevo()
            else:
                self._asegurar()
        elif tag in ('ul', 'ol'):
            self.listas.append([tag, 0])
            self.actual = None
        elif tag == 'li':
            marca = None
            if self.listas:
                tipo, cantidad = self.listas[-1]
                if tipo == 'ol':
                    cantidad += 1
                    self.listas[-1][1] = cantidad
                    marca = f'{cantidad}.'
                else:
                    marca = '•'
            self._nuevo(marca)
        elif tag == 'br':
            self._asegurar()
            self.actual['partes'].append(('salto', '', frozenset()))

    def handle_endtag(self, tag):
        if tag in ('b', 'strong'):
            self.formato.discard('negrita')
        elif tag in ('i', 'em'):
            self.formato.discard('cursiva')
        elif tag == 'u':
            self.formato.discard('subrayado')
        elif tag in ('p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li'):
            self.actual = None
        elif tag in ('ul', 'ol'):
            if self.listas:
                self.listas.pop()
            self.actual = None

    def handle_data(self, data):
        texto = data.replace('\r', ' ').replace('\n', ' ').replace('\t', ' ')
        if not texto:
            return
        self._asegurar()
        formato = frozenset(self.formato)
        partes = self.actual['partes']
        if partes and partes[-1][0] == 'texto' and partes[-1][2] == formato:
            partes[-1] = ('texto', partes[-1][1] + texto, formato)
        else:
            partes.append(('texto', texto, formato))

    def bloques_visibles(self):
        self.close()
        return [b for b in self.bloques
                if any(tipo == 'texto' and texto.strip() for tipo, texto, *_ in b['partes'])]


def _color(valor):
    return RGBColor.from_string(valor)


def _linea(parrafo, grosor):
    """Línea inferior de un párrafo; grosor en octavos de punto (como el PDF)."""
    bordes = OxmlElement('w:pBdr')
    inferior = OxmlElement('w:bottom')
    inferior.set(qn('w:val'), 'single')
    inferior.set(qn('w:sz'), str(grosor))
    inferior.set(qn('w:space'), '4')
    inferior.set(qn('w:color'), PRINCIPAL)
    bordes.append(inferior)
    parrafo._p.get_or_add_pPr().insert_element_before(bordes, 'w:shd', 'w:tabs', 'w:spacing', 'w:ind', 'w:jc', 'w:rPr')


def _campo(parrafo, instruccion):
    """Número de página que Word y LibreOffice calculan al paginar."""
    run = parrafo.add_run()
    run.font.size = Pt(8.5)
    run.font.color.rgb = _color(TENUE)
    for tipo, texto in (('begin', None), ('instr', instruccion), ('separate', None), ('end', None)):
        nodo = OxmlElement('w:instrText' if tipo == 'instr' else 'w:fldChar')
        if tipo == 'instr':
            nodo.set(qn('xml:space'), 'preserve')
            nodo.text = f' {texto} '
        else:
            nodo.set(qn('w:fldCharType'), tipo)
        run._r.append(nodo)


def _contenido(documento, html):
    bloques = _Hoja()
    bloques.feed(html or '')
    for bloque in bloques.bloques_visibles():
        parrafo = documento.add_paragraph()
        formato = parrafo.paragraph_format
        if bloque['marca']:
            formato.left_indent = Cm(0.63)
            formato.first_line_indent = Cm(-0.4)
            formato.space_after = Pt(2)
            parrafo.add_run(f'{bloque["marca"]} ')
        else:
            formato.space_after = Pt(6)
        for tipo, texto, estilos in bloque['partes']:
            if tipo == 'salto':
                parrafo.add_run().add_break()
                continue
            run = parrafo.add_run(texto)
            run.bold = 'negrita' in estilos
            run.italic = 'cursiva' in estilos
            run.underline = 'subrayado' in estilos


def docx_hoja(datos):
    """Arma el .docx con la plantilla del PDF: carta, márgenes de 2 cm, encabezado, campos y pie de página."""
    documento = Document()
    documento.core_properties.title = datos.get('titulo', '')
    documento.core_properties.creator = 'T-MO'
    estilo = documento.styles['Normal']
    estilo.font.name = FUENTE
    estilo.font.size = Pt(10.5)
    estilo.font.color.rgb = _color(CUERPO)
    estilo.paragraph_format.line_spacing = 1.3
    estilo.paragraph_format.space_after = Pt(0)
    idioma = OxmlElement('w:lang')
    idioma.set(qn('w:val'), 'es-MX')
    estilo.element.get_or_add_rPr().append(idioma)

    seccion = documento.sections[0]
    seccion.page_width = Inches(8.5)
    seccion.page_height = Inches(11)
    seccion.top_margin = seccion.bottom_margin = Cm(2)
    seccion.left_margin = seccion.right_margin = Cm(2)
    seccion.header_distance = Cm(1.2)
    seccion.footer_distance = Cm(0.8)

    cabecera = seccion.header
    inicial = cabecera.paragraphs[0]
    tabla = cabecera.add_table(rows=1, cols=2, width=ANCHO_UTIL)
    tabla.autofit = False
    tabla.columns[0].width = Cm(4.4)
    tabla.columns[1].width = ANCHO_UTIL - Cm(4.4)
    izquierda, derecha = tabla.rows[0].cells
    izquierda.width = Cm(4.4)
    derecha.width = ANCHO_UTIL - Cm(4.4)
    propiedades = tabla._tbl.tblPr
    bordes = OxmlElement('w:tblBorders')
    for lado in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV'):
        borde = OxmlElement(f'w:{lado}')
        borde.set(qn('w:val'), 'nil')
        bordes.append(borde)
    propiedades.insert_element_before(bordes, 'w:shd', 'w:tblLayout', 'w:tblCellMar', 'w:tblLook')
    margenes = OxmlElement('w:tblCellMar')
    for lado in ('top', 'left', 'bottom', 'right'):
        margen = OxmlElement(f'w:{lado}')
        margen.set(qn('w:w'), '0')
        margen.set(qn('w:type'), 'dxa')
        margenes.append(margen)
    propiedades.insert_element_before(margenes, 'w:tblLook')
    marca = izquierda.paragraphs[0].add_run(f'T-MO · {datos.get("tipo", "Documento")}')
    marca.bold = True
    marca.font.size = Pt(8.5)
    marca.font.color.rgb = _color(PRINCIPAL)
    parrafo_titulo = derecha.paragraphs[0]
    parrafo_titulo.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    titulo_encabezado = parrafo_titulo.add_run(
        str(datos.get('titulo', '')).replace('\t', ' ').replace('\r', ' ').replace('\n', ' '))
    titulo_encabezado.font.size = Pt(8.5)
    titulo_encabezado.font.color.rgb = _color(TENUE)
    inicial._element.getparent().remove(inicial._element)
    linea_encabezado = cabecera.add_paragraph()
    _linea(linea_encabezado, 10)
    linea_encabezado.paragraph_format.line_spacing = Pt(1)

    pie = seccion.footer.paragraphs[0]
    pie.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    for parte in ('Página\u00a0', 'PAGE', '\u00a0de\u00a0', 'NUMPAGES'):
        if parte in ('PAGE', 'NUMPAGES'):
            _campo(pie, parte)
        else:
            run = pie.add_run(parte)
            run.font.size = Pt(8.5)
            run.font.color.rgb = _color(TENUE)

    titulo = documento.add_paragraph()
    titulo.paragraph_format.space_after = Pt(4)
    run = titulo.add_run(datos.get('titulo', ''))
    run.bold = True
    run.font.size = Pt(18)
    run.font.color.rgb = _color(PRINCIPAL)

    meta = documento.add_paragraph()
    meta.paragraph_format.space_after = Pt(10)
    run = meta.add_run(datos.get('meta', ''))
    run.font.size = Pt(9.5)
    run.font.color.rgb = _color(TENUE)

    linea = documento.add_paragraph()
    _linea(linea, 12)
    linea.paragraph_format.line_spacing = Pt(1)
    linea.paragraph_format.space_after = Pt(8)

    for campo in datos.get('campos', []):
        etiqueta = documento.add_paragraph()
        etiqueta.paragraph_format.space_before = Pt(10)
        etiqueta.paragraph_format.space_after = Pt(3)
        run = etiqueta.add_run(campo.get('etiqueta', ''))
        run.bold = True
        run.font.color.rgb = _color(TEXTO)
        if campo.get('html') in ('', '—'):
            vacio = documento.add_paragraph()
            vacio.paragraph_format.space_after = Pt(6)
            run = vacio.add_run('—')
            run.italic = True
            run.font.color.rgb = _color(TENUE)
        else:
            _contenido(documento, campo.get('html'))

    salida = io.BytesIO()
    documento.save(salida)
    return salida.getvalue()
