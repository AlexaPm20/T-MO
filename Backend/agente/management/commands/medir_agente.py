from django.core.management.base import BaseCommand

from agente.revision import medir


class Command(BaseCommand):
    help = 'Cuántas preguntas a Tmo-T AI se resolvieron sin IA en los últimos días (para comparar antes y después).'

    def add_arguments(self, parser):
        parser.add_argument('--dias', type=int, default=30)

    def handle(self, *args, dias, **opciones):
        m = medir(dias)
        self.stdout.write(f'Últimos {m["periodo"]} días: {m["total"]} preguntas')
        self.stdout.write(f'  Sin IA: {m["sin_ia"]} ({m["porcentaje_sin_ia"]} %) · con IA: {m["con_ia"]} · '
                          f'sin respuesta: {m["sin_respuesta"]}')
        self.stdout.write('  Por vía:')
        for etiqueta, n in m['por_via'].items():
            if n:
                self.stdout.write(f'    {etiqueta}: {n}')
        self.stdout.write('  Por canal (sin IA / total):')
        for canal, fila in m['por_canal'].items():
            self.stdout.write(f'    {canal}: {fila["sin_ia"]} / {fila["total"]}')
        a = m['aprendidas']
        self.stdout.write(f'  Frases aprendidas activas: {a["activas"]} (usos: {a["usos"]}) · por revisar: {a["por_revisar"]}')
