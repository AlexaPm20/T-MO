from django.core.management.base import BaseCommand

from agente.revision import revisar

TITULOS = {
    'fecha_fija': 'Frases que guardaron una fecha fija',
    'duplicado': 'Posibles errores de transcripción enseñados como frase nueva',
    'banco_caduca': 'Respuestas fijas con datos que cambian',
    'banco_signos': 'Preguntas del banco con signos sueltos',
}


class Command(BaseCommand):
    help = 'Lista lo aprendido o guardado en el banco que parece mal, para revisarlo en la consola. No cambia nada.'

    def handle(self, *args, **opciones):
        hallazgos = revisar()
        if not hallazgos:
            self.stdout.write('Todo en orden: no hay nada sospechoso.')
            return
        for tipo, titulo in TITULOS.items():
            lista = [h for h in hallazgos if h['tipo'] == tipo]
            if not lista:
                continue
            self.stdout.write(f'\n{titulo} ({len(lista)}):')
            for h in lista:
                self.stdout.write(f'  #{h["id"]} «{h["texto"]}» — {h["detalle"]}')
