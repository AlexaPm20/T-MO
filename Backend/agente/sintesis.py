import io
import logging
import os
import re
import subprocess
import wave

from django.utils.html import strip_tags

registro = logging.getLogger(__name__)
MAX_AUDIO = 1_000_000
WINDOWS = r'''
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Speech
$voz = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voz.SelectVoiceByHints([System.Speech.Synthesis.VoiceGender]::NotSet,
    [System.Speech.Synthesis.VoiceAge]::NotSet, 0, [Globalization.CultureInfo]::GetCultureInfo('es-MX'))
$memoria = New-Object System.IO.MemoryStream
$formato = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(22050, 'Sixteen', 'Mono')
$voz.SetOutputToAudioStream($memoria, $formato)
$voz.Speak([Console]::In.ReadToEnd())
$voz.SetOutputToNull()
$pcm = $memoria.ToArray()
$salida = New-Object System.IO.BinaryWriter([Console]::OpenStandardOutput())
$salida.Write([Text.Encoding]::ASCII.GetBytes('RIFF'))
$salida.Write([int](36 + $pcm.Length))
$salida.Write([Text.Encoding]::ASCII.GetBytes('WAVEfmt '))
$salida.Write([int]16)
$salida.Write([int16]1)
$salida.Write([int16]1)
$salida.Write([int]22050)
$salida.Write([int]44100)
$salida.Write([int16]2)
$salida.Write([int16]16)
$salida.Write([Text.Encoding]::ASCII.GetBytes('data'))
$salida.Write([int]$pcm.Length)
$salida.Write([byte[]]$pcm)
$salida.Flush()
$voz.Dispose()
'''


def sintetizar(respuesta):
    texto = re.sub(r'[*#_`]', '', strip_tags(respuesta))
    texto = ' '.join(texto.split())
    if len(texto) > 300:
        texto = texto[:300].rsplit(' ', 1)[0] + '. Consulta la pantalla para leer el resto.'
    if not texto:
        return None
    if os.name == 'nt':
        comando = ['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', WINDOWS]
    else:
        comando = ['espeak-ng', '--stdout', '-v', 'es-419', '--stdin']
    try:
        proceso = subprocess.run(comando, input=texto.encode(), capture_output=True, timeout=12, check=True)
        destino = io.BytesIO()
        with wave.open(io.BytesIO(proceso.stdout)) as origen, wave.open(destino, 'wb') as wav:
            if origen.getnchannels() != 1 or origen.getsampwidth() != 2:
                return None
            pcm = origen.readframes(MAX_AUDIO // 2)
            wav.setparams(origen.getparams())
            wav.writeframes(pcm)
        return destino.getvalue()
    except (OSError, EOFError, wave.Error, subprocess.SubprocessError) as error:
        registro.warning('Síntesis de voz M5 no disponible: %s', type(error).__name__)
        return None
