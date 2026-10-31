import html
from html.parser import HTMLParser

MAXIMO_CAMPOS = 30
MAXIMO_CONTENIDO = 20_000

PERMITIDAS = {'b', 'strong', 'i', 'em', 'u', 'p', 'br', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'}
SIN_CIERRE = {'br'}
DESCARTAR_CON_CONTENIDO = {'script', 'style', 'head', 'title', 'iframe', 'object'}


class _Limpiador(HTMLParser):
    """Parser que conserva solo las etiquetas HTML permitidas."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.salida, self.abiertas, self.ignorar = [], [], 0

    def handle_starttag(self, tag, attrs):
        if tag in DESCARTAR_CON_CONTENIDO:
            self.ignorar += 1
        elif not self.ignorar and tag in PERMITIDAS:
            self.salida.append(f'<{tag}>')
            if tag not in SIN_CIERRE:
                self.abiertas.append(tag)

    def handle_endtag(self, tag):
        if tag in DESCARTAR_CON_CONTENIDO:
            self.ignorar = max(0, self.ignorar - 1)
        elif not self.ignorar and tag in self.abiertas:
            while self.abiertas:
                abierta = self.abiertas.pop()
                self.salida.append(f'</{abierta}>')
                if abierta == tag:
                    break

    def handle_data(self, data):
        if not self.ignorar:
            self.salida.append(html.escape(data, quote=False))

    def resultado(self):
        self.close()
        return ''.join(self.salida) + ''.join(f'</{t}>' for t in reversed(self.abiertas))


def limpiar_html(texto):
    limpiador = _Limpiador()
    limpiador.feed(texto or '')
    return limpiador.resultado()
