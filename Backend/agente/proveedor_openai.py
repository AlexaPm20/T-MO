"""Proveedor opcional del chat web. Solo se usa con IA_PROVEEDOR_WEB=openai, OPENAI_API_KEY e IA_OLLAMA_URL vacía."""
import os

import httpx

from .puente import IANoDisponible


def pedir_openai(ruta, **datos):
    respuesta = httpx.post(
        'https://api.openai.com/v1/' + ruta,
        headers={'Authorization': 'Bearer ' + os.environ['OPENAI_API_KEY'].strip()},
        timeout=httpx.Timeout(25, connect=5),
        **datos,
    )
    respuesta.raise_for_status()
    return respuesta.json()


def interpretar(mensajes, herramientas):
    cuerpo = {'model': os.getenv('OPENAI_AGENTE_MODELO', 'gpt-5.4'),
              'messages': mensajes, 'max_completion_tokens': 1200}
    if herramientas:
        cuerpo['tools'] = herramientas
    try:
        r = pedir_openai('chat/completions', json=cuerpo)
        uso = r.get('usage') or {}
        return r['choices'][0]['message'], uso.get('prompt_tokens', 0), uso.get('completion_tokens', 0)
    except (httpx.HTTPError, ValueError, KeyError, IndexError) as error:
        raise IANoDisponible('OpenAI no pudo interpretar la solicitud.') from error
