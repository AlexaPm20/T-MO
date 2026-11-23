"""Lista lo que más cae a la IA en los últimos días: candidatos a resolver sin IA (atajo, frase de intención o regla)."""
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from agente import tools
from agente.interprete import normalizar
from agente.models import PreguntaAgente


class Command(BaseCommand):
    help = 'Mensajes que gastaron tokens de IA, agrupados por texto y tool, de más a menos frecuentes.'

    def add_arguments(self, parser):
        parser.add_argument('--dias', type=int, default=30, help='Días hacia atrás (por defecto %(default)s).')
        parser.add_argument('--minimo', type=int, default=2, help='Veces mínimas para listarlo (por defecto %(default)s).')
        parser.add_argument('--limite', type=int, default=40, help='Máximo de filas (por defecto %(default)s).')

    def handle(self, *args, dias, minimo, limite, **opciones):
        desde = timezone.now() - timedelta(days=max(dias, 1))
        grupos = {}
        filas = (PreguntaAgente.objects.filter(fecha_registro__gte=desde, tokens_salida__gt=0)
                 .values_list('mensaje', 'tool', 'pendiente_campo', 'ms_ia'))
        for mensaje, tool, campo, ms_ia in filas.iterator():
            fila = grupos.setdefault((normalizar(mensaje), tool or '', campo or ''),
                                     {'mensaje': mensaje, 'total': 0, 'ms': 0, 'con_ms': 0})
            fila['total'] += 1
            if ms_ia is not None:
                fila['ms'] += ms_ia
                fila['con_ms'] += 1
        candidatos = sorted(((clave, f) for clave, f in grupos.items() if f['total'] >= minimo),
                            key=lambda par: -par[1]['total'])[:max(limite, 1)]
        if not candidatos:
            self.stdout.write(f'Nada cayó a la IA {minimo} veces o más en los últimos {dias} días.')
            return
        self.stdout.write(f'Lo que más cayó a la IA en los últimos {dias} días:')
        for (_, tool, campo), f in candidatos:
            if campo:
                sugerencia = f'respondía «{campo}»: revisar el llenado sin IA de ese dato'
            elif tool and tool in tools.TOOLS and not tools.TOOLS[tool].modifica:
                sugerencia = f'consulta: frase para la intención o un atajo de {tool}'
            elif tool:
                sugerencia = f'acción: frase para la intención de {tool} o lectura en extraer.py'
            else:
                sugerencia = 'sin tool: respuesta fija del banco o fuera de alcance'
            segundos = f', IA {f["ms"] / f["con_ms"] / 1000:.1f} s' if f['con_ms'] else ''
            self.stdout.write(f'{f["total"]:>4}  «{f["mensaje"]}» ({sugerencia}{segundos})')
