"""Convierte en texto lo que se dicta desde el navegador. Corre como proceso aparte en .venv-voz y termina al responder.

Lee por stdin la grabación del navegador (webm, ogg o mp4 con Opus o AAC), la decodifica con PyAV a PCM de 16 bits,
mono y 16 kHz, y la transcribe con el mismo modelo y limpieza que el Stick (transcriptor.py). Escribe por stdout
{"texto": ..., "memoria_mb": ...} o {"error": "duracion" | "formato"}.

Uso:  .venv-voz/bin/python agente/transcriptor_navegador.py < grabacion.webm
"""
import io
import json
import resource
import sys

import transcriptor

MUESTRAS_POR_SEGUNDO = 16000
MAX_SEGUNDOS = 25


class DuracionExcedida(Exception):
    pass


def decodificar(datos):
    """Regresa el audio como bytes PCM de 16 bits, mono y 16 kHz. Corta si pasa de MAX_SEGUNDOS."""
    import av

    conversor = av.AudioResampler(format='s16', layout='mono', rate=MUESTRAS_POR_SEGUNDO)
    partes, total = [], 0

    def agregar(tramas):
        nonlocal total
        for trama in tramas:
            total += trama.samples
            if total > MAX_SEGUNDOS * MUESTRAS_POR_SEGUNDO:
                raise DuracionExcedida
            partes.append(trama.to_ndarray().tobytes())

    with av.open(io.BytesIO(datos), mode='r') as entrada:
        if not entrada.streams.audio:
            raise ValueError('sin pista de audio')
        for trama in entrada.decode(audio=0):
            trama.pts = None
            agregar(conversor.resample(trama))
        agregar(conversor.resample(None))
    return b''.join(partes)


def main():
    transcriptor.ceder_recursos()
    try:
        audio = decodificar(sys.stdin.buffer.read())
    except DuracionExcedida:
        print(json.dumps({'error': 'duracion'}))
        return
    except Exception:  # PyAV lanza errores distintos según el contenedor dañado
        print(json.dumps({'error': 'formato'}))
        return
    texto = transcriptor.transcribir(transcriptor.cargar_modelo(), audio) if audio else ''
    memoria = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss // 1024
    print(json.dumps({'texto': texto, 'memoria_mb': memoria}))


if __name__ == '__main__':
    main()
