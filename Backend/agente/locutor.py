"""Convierte en voz las respuestas del agente para la bocina del Stick. Corre como proceso aparte y termina al acabar:
solo ocupa memoria mientras habla. Lee el texto por stdin y escribe PCM de 16 bits, mono y 22050 Hz por stdout, una
oración a la vez para que el Stick empiece a reproducir sin esperar a que termine todo.

Uso:  .venv-voz/bin/python agente/locutor.py             (habla lo que llega por stdin)
      .venv-voz/bin/python agente/locutor.py --preparar  (descarga la voz)
"""
import os
import sys
import tempfile
import urllib.request
from pathlib import Path

VOZ = os.getenv('VOZ_HABLA_MODELO', 'es_MX-claude-high')
CARPETA = Path(__file__).resolve().parent.parent / 'voces'
# La ruta sale del nombre de la voz: es_MX-claude-high → es/es_MX/claude/high, es_ES-davefx-medium → es/es_ES/davefx/medium
ORIGEN = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/{familia}/{idioma}/{hablante}/{calidad}/{voz}{extension}'


def ceder_recursos():
    """Si falta memoria o CPU, este proceso cede primero para no afectar a los servicios del servidor."""
    try:
        with open('/proc/self/oom_score_adj', 'w') as archivo:
            archivo.write('1000')
    except OSError:
        pass
    os.nice(10)


def descargar():
    CARPETA.mkdir(exist_ok=True)
    idioma, hablante, calidad = VOZ.split('-')
    for extension in ('.onnx', '.onnx.json'):
        destino = CARPETA / (VOZ + extension)
        if not destino.exists():
            temporal = destino.with_suffix(destino.suffix + '.parcial')
            urllib.request.urlretrieve(ORIGEN.format(  # noqa: S310 (ORIGEN es https fijo)familia=idioma.split('_')[0], idioma=idioma, hablante=hablante,
                                                     calidad=calidad, voz=VOZ, extension=extension),
                                       temporal)
            temporal.rename(destino)


def cargar():
    import piper
    from piper import PiperVoice

    # El motor de pronunciación busca la carpeta «espeak-ng-data» dentro de la ruta que recibe
    datos = Path(tempfile.mkdtemp(prefix='tmo-voz-'))
    (datos / 'espeak-ng-data').symlink_to(Path(piper.__file__).resolve().parent / 'espeak-ng-data')
    return PiperVoice.load(str(CARPETA / f'{VOZ}.onnx'), espeak_data_dir=datos), datos


def main():
    ceder_recursos()
    if '--preparar' in sys.argv:
        descargar()
    voz, datos = cargar()
    try:
        if '--preparar' in sys.argv:
            print('Voz lista:', VOZ)
            return
        texto = sys.stdin.read()
        for trozo in voz.synthesize(texto):
            sys.stdout.buffer.write(trozo.audio_int16_array.tobytes())
            sys.stdout.buffer.flush()
    finally:
        (datos / 'espeak-ng-data').unlink()
        datos.rmdir()


if __name__ == '__main__':
    main()
