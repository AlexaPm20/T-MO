"""Canal de la petición: el chat web y el Stick comparten el motor, pero no los mensajes.

`voz` se activa solo cuando la petición viene del Stick. Las respuestas que se van a hablar no deben
mencionar menús, pantallas, módulos ni pasos de la interfaz web.
"""
from contextvars import ContextVar

voz = ContextVar('agente_canal_voz', default=False)


def es_voz():
    return voz.get()
