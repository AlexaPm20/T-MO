#!/usr/bin/env python3
"""Prueba el micrófono del Stick desde esta laptop: graba por USB, mide el audio y lo transcribe aquí.

Mientras dura la prueba el puente de Tmo-T AI se detiene; al terminar, el Stick se reinicia y vuelve a atender.

Uso:  python probar_microfono.py               (graba mientras mantienes presionado el botón del pitido)
      python probar_microfono.py --automatico  (graba 4 s sin usar el botón)
      python probar_microfono.py --sin-texto   (solo mide el audio)
"""
import base64
import glob
import math
import os
import struct
import subprocess
import sys
import wave
from pathlib import Path

MPREMOTE = str(Path(sys.executable).parent / 'mpremote')
SALIDA = Path.home() / '.local/state/tmo-stick/ultima_prueba.wav'
TASA = 16000
MAX_SEGUNDOS = 8
ESPERA_BOTON_S = 60
MODELO = 'tiny'
PICO_MINIMO = 300
RMS_MINIMO_VOZ_DB = -50
SATURADO = 32000

PROGRAMA = """
import binascii, machine, sys, time
perro = machine.WDT(timeout=120000)
perro.feed()
from tmo.placa import Placa
p = Placa()
automatico = {automatico}
if not automatico:
    print('PULSA')
    fin = time.ticks_add(time.ticks_ms(), {espera} * 1000)
    while p.boton_a.value():
        perro.feed()
        if time.ticks_diff(fin, time.ticks_ms()) < 0:
            print('SIN_BOTON')
            sys.exit()
        time.sleep_ms(20)
p.tono(1200, 90)
inicio = time.ticks_ms()
audio = p.grabar({ms}, (lambda: True) if automatico else (lambda: p.boton_a.value() == 0))
print('MS', time.ticks_diff(time.ticks_ms(), inicio))
p.tono(700, 90)
perro.feed()
for i in range(0, len(audio), 1500):
    print('A' + binascii.b2a_base64(audio[i:i + 1500]).decode().strip())
print('FIN')
"""


def puerto():
    serie = os.environ.get('TMO_STICK_SERIE', '').lower()
    encontrados = [p for p in sorted(glob.glob('/dev/serial/by-id/*Espressif*')) if serie in p.lower()]
    if not encontrados:
        sys.exit('No encuentro el Stick conectado por USB.')
    return os.path.realpath(encontrados[0])


def grabar(automatico):
    codigo = PROGRAMA.format(automatico=automatico, espera=ESPERA_BOTON_S, ms=(4 if automatico else MAX_SEGUNDOS) * 1000)
    proceso = subprocess.Popen([MPREMOTE, 'connect', puerto(), 'exec', codigo], stdout=subprocess.PIPE, text=True)
    audio, duracion = bytearray(), 0
    try:
        for linea in proceso.stdout:
            linea = linea.strip()
            if linea == 'PULSA':
                print(f'Mantén presionado el botón del pitido y habla (máximo {MAX_SEGUNDOS} s)...', flush=True)
            elif linea == 'SIN_BOTON':
                print('No se presionó el botón a tiempo.')
            elif linea.startswith('MS '):
                duracion = int(linea[3:])
                print('Grabación terminada. Recibiendo audio...', flush=True)
            elif linea.startswith('A'):
                audio += base64.b64decode(linea[1:])
        proceso.wait(timeout=120)
    finally:
        if proceso.poll() is None:
            proceso.kill()
        subprocess.run([MPREMOTE, 'connect', puerto(), 'reset'], capture_output=True, timeout=30)
    return bytes(audio), duracion


def medir(audio, duracion):
    muestras = struct.unpack(f'<{len(audio) // 2}h', audio)
    media = sum(muestras) / len(muestras)
    pico = max(abs(m - media) for m in muestras)
    rms = math.sqrt(sum((m - media) ** 2 for m in muestras) / len(muestras))
    db = 20 * math.log10(rms / 32768) if rms else -120
    saturadas = 100 * sum(abs(m) >= SATURADO for m in muestras) / len(muestras)
    segundos = len(muestras) / TASA
    print(f'Audio: {segundos:.1f} s (grabación real {duracion / 1000:.1f} s)')
    print(f'Nivel: pico {pico:.0f} de 32768, promedio {db:.1f} dB, saturación {saturadas:.1f} %')
    if pico < PICO_MINIMO:
        print('Resultado: casi no capta sonido.')
    elif db < RMS_MINIMO_VOZ_DB:
        print('Resultado: el micrófono responde, pero el nivel es muy bajo. Habla más cerca.')
    elif saturadas > 1:
        print('Resultado: capta sonido, pero satura. Habla un poco más lejos.')
    else:
        print('Resultado: el micrófono capta sonido correctamente.')
    return muestras, media, pico


def transcribir(muestras, media, pico):
    import numpy as np
    from faster_whisper import WhisperModel

    print('Transcribiendo en esta laptop...', flush=True)
    senal = (np.array(muestras, dtype=np.float32) - media) / max(pico, 1) * 0.9
    modelo = WhisperModel(MODELO, device='cpu', compute_type='int8', cpu_threads=2)
    segmentos, _ = modelo.transcribe(senal, language='es', beam_size=1, condition_on_previous_text=False)
    texto = ' '.join(s.text.strip() for s in segmentos).strip()
    print('Texto entendido:', texto or '(no se entendió ninguna palabra)')


def main():
    audio, duracion = grabar('--automatico' in sys.argv)
    if not audio:
        sys.exit('No se recibió audio del Stick.')
    SALIDA.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(SALIDA), 'wb') as archivo:
        archivo.setnchannels(1)
        archivo.setsampwidth(2)
        archivo.setframerate(TASA)
        archivo.writeframes(audio)
    SALIDA.chmod(0o600)
    muestras, media, pico = medir(audio, duracion)
    print('Grabación guardada en', SALIDA)
    if '--sin-texto' not in sys.argv:
        transcribir(muestras, media, pico)


if __name__ == '__main__':
    main()
