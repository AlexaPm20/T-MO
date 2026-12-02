"""Convierte en texto el audio del Stick. Corre como proceso aparte y termina al responder: solo ocupa memoria mientras
transcribe. Lee PCM de 16 bits, mono y 16 kHz por stdin y escribe {"texto": ..., "memoria_mb": ...} por stdout.

Uso:  .venv-voz/bin/python agente/transcriptor.py             (transcribe lo que llega por stdin)
      .venv-voz/bin/python agente/transcriptor.py --preparar  (descarga el modelo)

Las funciones de limpieza del texto son puras y se pueden importar sin faster_whisper (ver test_transcriptor.py).
"""
import json
import os
import re
import resource
import sys
import unicodedata
from pathlib import Path

# El modelo se guarda dentro de T-MO, no en la caché compartida de la cuenta, para no cruzarse con otros proyectos
CACHE_MODELOS = Path(__file__).resolve().parent.parent / 'voces' / 'hf'

MODELO = os.getenv('VOZ_WHISPER_MODELO', 'base')
HILOS = 2
PICO_MINIMO = 300
GANANCIA = 0.9

OPCIONES_TRANSCRIPCION = {
    'language': 'es',
    'beam_size': int(os.getenv('VOZ_WHISPER_BEAM', '1')),  # 1 es rápido; 3 mejora la precisión a cambio de tiempo
    'condition_on_previous_text': False,
    'temperature': (0.0, 0.2, 0.4),
    'vad_filter': True,
    'vad_parameters': {'threshold': 0.5, 'min_speech_duration_ms': 250, 'min_silence_duration_ms': 500,
                       'speech_pad_ms': 200},
}

# Un segmento se descarta si parece silencio, si el modelo duda demasiado o si se repite (texto muy comprimible)
MAX_SIN_VOZ = 0.6
MIN_LOGPROB = -1.0
MAX_COMPRESION = 2.4

MIN_REPETICIONES = 3

# Palabras de la pista inicial que se usaba antes: con silencio el modelo la devolvía como lista
TERMINOS_PISTA = ('t-mo', 'tmo', 'actividades', 'actividad', 'reuniones', 'minutas', 'reportes', 'incidentes',
                  'proyectos', 'proyecto', 'presupuesto', 'avisos')

# Errores típicos del modelo, por palabra completa. La llave va en minúsculas y sin acentos.
CORRECCIONES = {
    'fengo': 'tengo',
    'opendiente': 'pendiente',
    'opendientes': 'pendientes',
    'chambatengo': 'chamba tengo',
}

# Restos del nombre del sistema al inicio de la frase («T-MO, ¿qué tengo?»). Se comparan sin acentos.
PREFIJOS_INICIALES = (r't-?mo', r'temo', r'te\s+mo', r't\s+mo')


def sin_acentos(texto):
    """Minúsculas sin acentos, conservando la longitud para poder recortar el texto original con las posiciones."""
    return ''.join(unicodedata.normalize('NFD', c)[0] for c in texto).lower()


def _llave(palabra):
    return re.sub(r'[^\w-]', '', sin_acentos(palabra)).strip('-')


def filtrar_segmentos(segmentos):
    """Une el texto de los segmentos confiables y descarta los que parecen silencio, duda o repetición."""
    partes = []
    for segmento in segmentos:
        if segmento.no_speech_prob > MAX_SIN_VOZ:
            continue
        if segmento.avg_logprob < MIN_LOGPROB:
            continue
        if segmento.compression_ratio > MAX_COMPRESION:
            continue
        texto = segmento.text.strip()
        if texto:
            partes.append(texto)
    return ' '.join(partes)


def quitar_pista(texto):
    """Quita listas de tres o más términos de la pista vieja separados por comas («actividades, proyecto, …»)."""
    termino = r'(?:' + '|'.join(re.escape(t) for t in TERMINOS_PISTA) + r')'
    patron = rf'(?<![\w-])(?:{termino}\s*[,;.]\s*){{2,}}{termino}(?![\w-])\s*[,;.]?'
    coincidencias = list(re.finditer(patron, sin_acentos(texto)))
    if not coincidencias:
        return texto
    # Recorta sobre el texto original usando las mismas posiciones
    resultado, ultimo = [], 0
    for coincidencia in coincidencias:
        resultado.append(texto[ultimo:coincidencia.start()])
        ultimo = coincidencia.end()
    resultado.append(texto[ultimo:])
    return re.sub(r'\s+', ' ', ' '.join(resultado)).strip()


def colapsar_repeticiones(texto):
    """Deja una sola vez la palabra o frase repetida tres o más veces seguidas.

    Si todo el texto es una misma palabra o frase repetida, regresa '' porque es un bucle del modelo.
    """
    palabras = texto.split()
    llaves = [_llave(p) for p in palabras]
    total = len(palabras)
    resultado = []
    i = 0
    while i < total:
        colapsado = False
        for n in range(total // MIN_REPETICIONES, 0, -1):
            unidad = llaves[i:i + n]
            if len(unidad) < n or not any(unidad):
                continue
            veces = 1
            while llaves[i + veces * n:i + (veces + 1) * n] == unidad:
                veces += 1
            if veces >= MIN_REPETICIONES:
                if i == 0 and veces * n == total:
                    return ''
                fin = i + veces * n
                # Conserva la primera aparición con la puntuación final de la última
                resultado.extend(palabras[i:i + n - 1] + [palabras[fin - 1]])
                i = fin
                colapsado = True
                break
        if not colapsado:
            resultado.append(palabras[i])
            i += 1
    return ' '.join(resultado)


def _con_mayuscula_de(original, reemplazo):
    if len(original) > 1 and original.isupper():
        return reemplazo.upper()
    return reemplazo[:1].upper() + reemplazo[1:] if original[:1].isupper() else reemplazo


def corregir(texto):
    """Aplica CORRECCIONES por palabra completa y quita el nombre del sistema al inicio."""
    def cambiar(coincidencia):
        palabra = coincidencia.group(0)
        reemplazo = CORRECCIONES.get(sin_acentos(palabra))
        return _con_mayuscula_de(palabra, reemplazo) if reemplazo else palabra

    texto = re.sub(r'[^\W\d_]+', cambiar, texto)
    prefijo = re.match(r'^\s*(?:' + '|'.join(PREFIJOS_INICIALES) + r')(?![\w-])[\s,.:;!-]*', sin_acentos(texto))
    if prefijo:
        resto = texto[prefijo.end():]
        texto = _con_mayuscula_de('A', resto) if resto[:1].islower() else resto
    return texto.strip()


def limpiar(texto):
    """Post-proceso completo. Regresa '' si no queda nada con letras."""
    texto = corregir(colapsar_repeticiones(quitar_pista(texto)))
    return texto if re.search(r'[^\W\d_]', texto) else ''


def ceder_recursos():
    """Si falta memoria o CPU, este proceso cede primero para no afectar a los servicios del servidor."""
    try:
        with open('/proc/self/oom_score_adj', 'w') as archivo:
            archivo.write('1000')
    except OSError:
        pass
    os.nice(10)


def cargar_modelo(descargar=False):
    """Solo --preparar descarga; al transcribir usa la copia local y no consulta la red."""
    os.environ['HF_HOME'] = str(CACHE_MODELOS)
    from faster_whisper import WhisperModel
    return WhisperModel(MODELO, device='cpu', compute_type='int8', cpu_threads=HILOS, num_workers=1,
                        local_files_only=not descargar)


def transcribir(modelo, audio):
    import numpy as np

    senal = np.frombuffer(audio, dtype=np.int16).astype(np.float32)
    if not senal.size:
        return ''
    senal -= senal.mean()
    pico = float(np.abs(senal).max())
    if pico < PICO_MINIMO:
        return ''
    segmentos, _ = modelo.transcribe(senal / pico * GANANCIA, **OPCIONES_TRANSCRIPCION)
    return limpiar(filtrar_segmentos(segmentos))


def main():
    ceder_recursos()
    preparar = '--preparar' in sys.argv
    modelo = cargar_modelo(descargar=preparar)
    if preparar:
        print(json.dumps({'listo': True, 'modelo': MODELO}))
        return
    texto = transcribir(modelo, sys.stdin.buffer.read())
    memoria = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss // 1024
    print(json.dumps({'texto': texto, 'memoria_mb': memoria}))


if __name__ == '__main__':
    main()
