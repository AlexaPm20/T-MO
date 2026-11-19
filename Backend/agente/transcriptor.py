"""Convierte en texto el audio del Stick. Corre como proceso aparte y termina al responder: solo ocupa memoria mientras
transcribe. Lee PCM de 16 bits, mono y 16 kHz por stdin y escribe {"texto": ...} por stdout.

Uso:  .venv-voz/bin/python agente/transcriptor.py             (transcribe lo que llega por stdin)
      .venv-voz/bin/python agente/transcriptor.py --preparar  (descarga el modelo)
"""
import json
import os
import resource
import sys
from pathlib import Path

# El modelo se guarda dentro de T-MO, no en la caché compartida de la cuenta, para no cruzarse con otros proyectos
os.environ['HF_HOME'] = str(Path(__file__).resolve().parent.parent / 'voces' / 'hf')

MODELO = 'tiny'
HILOS = 2
PICO_MINIMO = 300
GANANCIA = 0.9
MAX_SIN_VOZ = 0.7
PISTA = 'T-MO, actividades, reuniones, minutas, reportes, incidentes, proyecto, presupuesto, avisos.'


def ceder_recursos():
    """Si falta memoria o CPU, este proceso cede primero para no afectar a los servicios del servidor."""
    try:
        with open('/proc/self/oom_score_adj', 'w') as archivo:
            archivo.write('1000')
    except OSError:
        pass
    os.nice(10)


def main():
    ceder_recursos()
    import numpy as np
    from faster_whisper import WhisperModel

    modelo = WhisperModel(MODELO, device='cpu', compute_type='int8', cpu_threads=HILOS, num_workers=1)
    if '--preparar' in sys.argv:
        print(json.dumps({'listo': True}))
        return
    senal = np.frombuffer(sys.stdin.buffer.read(), dtype=np.int16).astype(np.float32)
    senal -= senal.mean()
    pico = float(np.abs(senal).max()) if senal.size else 0
    texto = ''
    if pico >= PICO_MINIMO:
        segmentos, _ = modelo.transcribe(senal / pico * GANANCIA, language='es', beam_size=1, initial_prompt=PISTA,
                                         condition_on_previous_text=False)
        texto = ' '.join(s.text.strip() for s in segmentos if s.no_speech_prob < MAX_SIN_VOZ).strip()
    memoria = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss // 1024
    print(json.dumps({'texto': texto, 'memoria_mb': memoria}))


if __name__ == '__main__':
    main()
