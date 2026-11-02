"""HTML de TinyMCE admitido para proyectos; mantiene formato y limita HTML/CSS activo."""
import re
import html
from html.parser import HTMLParser
from urllib.parse import urlsplit

import bleach
import tinycss2
from bleach.css_sanitizer import CSSSanitizer

ETIQUETAS = {
    'p', 'br', 'div', 'span', 'strong', 'b', 'em', 'i', 'u', 's', 'sub', 'sup',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'code', 'address', 'hr',
    'ul', 'ol', 'li', 'a', 'img', 'figure', 'figcaption', 'table', 'caption',
    'colgroup', 'col', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
    'video', 'audio', 'source', 'iframe',
}
ESTILOS = {
    'color', 'background-color', 'text-align', 'font-size', 'font-family', 'font-weight',
    'font-style', 'text-decoration', 'text-indent', 'line-height', 'vertical-align',
    'margin', 'margin-left', 'margin-right', 'margin-top', 'margin-bottom',
    'padding', 'padding-left', 'padding-right', 'padding-top', 'padding-bottom',
    'width', 'height', 'max-width', 'min-width', 'border', 'border-width',
    'border-style', 'border-color', 'border-collapse', 'border-spacing',
    'list-style-type', 'float', 'display',
}
ATRIBUTOS = {
    'a': {'href', 'target', 'rel', 'name'}, 'img': {'src', 'alt', 'width', 'height'},
    'table': {'border', 'cellpadding', 'cellspacing', 'width', 'height'},
    'th': {'colspan', 'rowspan', 'scope', 'width', 'height'}, 'td': {'colspan', 'rowspan', 'width', 'height'},
    'col': {'span', 'width'}, 'colgroup': {'span', 'width'}, 'ol': {'start', 'type', 'reversed'}, 'li': {'value'},
    'video': {'src', 'poster', 'width', 'height', 'controls', 'muted', 'preload'},
    'audio': {'src', 'controls', 'muted', 'preload'}, 'source': {'src', 'type'},
    'iframe': {'src', 'width', 'height', 'allowfullscreen', 'loading'},
}
FUNCIONES_CSS = {'rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'color', 'calc', 'min', 'max', 'clamp'}


class SinContenidoActivo(HTMLParser):
    descartadas = {'script', 'style', 'template', 'object', 'svg', 'math', 'head', 'title'}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.salida, self.ignoradas = [], []

    def handle_starttag(self, tag, attrs):
        if tag in self.descartadas:
            self.ignoradas.append(tag)
        elif not self.ignoradas:
            self.salida.append(self.get_starttag_text())

    def handle_startendtag(self, tag, attrs):
        if not self.ignoradas and tag not in self.descartadas:
            self.salida.append(self.get_starttag_text())

    def handle_endtag(self, tag):
        if tag in self.ignoradas:
            self.ignoradas = self.ignoradas[:self.ignoradas.index(tag)]
        elif not self.ignoradas:
            self.salida.append(f'</{tag}>')

    def handle_data(self, data):
        if not self.ignoradas:
            self.salida.append(html.escape(data, quote=False))


def iframe_permitido(valor):
    try:
        url = urlsplit(valor)
        return (url.scheme == 'https' and not url.username and url.port in (None, 443)
                and ((url.hostname in ('www.youtube.com', 'www.youtube-nocookie.com') and url.path.startswith('/embed/'))
                     or (url.hostname == 'player.vimeo.com' and url.path.startswith('/video/'))))
    except ValueError:
        return False


def _tokens_seguros(tokens):
    for token in tokens:
        if token.type in ('url', 'bad-url', 'error'):
            return False
        if token.type == 'function' and (token.lower_name not in FUNCIONES_CSS or not _tokens_seguros(token.arguments)):
            return False
    return True


class EstilosProyecto(CSSSanitizer):
    def sanitize_css(self, style):
        limpio = super().sanitize_css(style)
        declaraciones = tinycss2.parse_declaration_list(limpio)
        return tinycss2.serialize([d for d in declaraciones if d.type == 'declaration' and _tokens_seguros(d.value)])


def limpiar_html_proyecto(valor):
    iframe_invalido = False

    def atributo(tag, nombre, contenido):
        nonlocal iframe_invalido
        if nombre == 'style' or nombre == 'title':
            return True
        if nombre == 'dir':
            return contenido in ('ltr', 'rtl', 'auto')
        if nombre == 'id':
            return bool(re.fullmatch(r'[A-Za-z][A-Za-z0-9_-]{0,63}', contenido))
        if nombre not in ATRIBUTOS.get(tag, set()):
            return False
        if tag == 'iframe' and nombre == 'src':
            valido = iframe_permitido(contenido)
            iframe_invalido |= not valido
            return valido
        if nombre in ('src', 'poster'):
            return urlsplit(contenido).scheme.lower() in ('', 'http', 'https')
        if nombre == 'target':
            return contenido in ('_blank', '_self')
        return True

    previo = SinContenidoActivo()
    previo.feed(valor or '')
    previo.close()
    resultado = bleach.clean(''.join(previo.salida), tags=ETIQUETAS, attributes=atributo,
                             protocols={'http', 'https', 'mailto', 'tel'}, strip=True,
                             css_sanitizer=EstilosProyecto(allowed_css_properties=ESTILOS))
    if iframe_invalido:
        raise ValueError('Para videos incrustados usa un enlace de YouTube o Vimeo. También puedes agregar un enlace externo.')
    return resultado
