"""Servicio de eventos de la oficina virtual (ASGI, separado de gunicorn).

Escucha `LISTEN tmo_oficina` en un hilo con psycopg y entrega los eventos por SSE a las oficinas abiertas. Se ejecuta
con uvicorn en el puerto 8012; Caddy manda ahí solo `/api/agente/oficina/<id>/eventos/`. El resto de la API sigue en
gunicorn, así una conexión SSE no ocupa uno de sus hilos.
"""
import asyncio
import json
import os
import re
import threading
import time
from urllib.parse import parse_qs

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
import django  # noqa: E402

django.setup()

import psycopg  # noqa: E402
from django.conf import settings  # noqa: E402
from django.core import signing  # noqa: E402

from agente.eventos_oficina import CANAL, SAL_TOKEN, VIGENCIA_TOKEN  # noqa: E402

RUTA = re.compile(r'^/api/agente/oficina/(\d+)/eventos/?$')
COLA = asyncio.Queue()
SUSCRIPTORES = set()
ARRANQUE = None


def _escuchar(loop, cola):
    """Hilo de PostgreSQL: LISTEN y publica cada aviso en la cola del bucle de asyncio."""
    datos = settings.DATABASES['default']
    while True:
        try:
            conexion = psycopg.connect(dbname=datos['NAME'], user=datos['USER'], password=datos['PASSWORD'],
                                       host=datos['HOST'] or None, port=datos['PORT'] or None, autocommit=True,
                                       application_name='tmo-eventos')
            conexion.execute(f'LISTEN {CANAL}')
            for notificacion in conexion.notifies():
                loop.call_soon_threadsafe(cola.put_nowait, notificacion.payload)
        except Exception:
            time.sleep(2)


async def _repartir():
    while True:
        payload = await COLA.get()
        for cola in list(SUSCRIPTORES):
            try:
                cola.put_nowait(payload)
            except Exception:
                SUSCRIPTORES.discard(cola)


async def _arrancar():
    global ARRANQUE
    if ARRANQUE is None:
        loop = asyncio.get_running_loop()
        threading.Thread(target=_escuchar, args=(loop, COLA), daemon=True, name='tmo-eventos-listen').start()
        ARRANQUE = asyncio.create_task(_repartir())
    return ARRANQUE


async def _responder(scope, receive, send, estado, cuerpo=b'', content_type=b'text/plain; charset=utf-8'):
    await send({
        'type': 'http.response.start',
        'status': estado,
        'headers': [(b'content-type', content_type), (b'cache-control', b'no-store')],
    })
    await send({'type': 'http.response.body', 'body': cuerpo})


async def app(scope, receive, send):
    if scope['type'] == 'lifespan':
        while True:
            mensaje = await receive()
            if mensaje['type'] == 'lifespan.startup':
                await send({'type': 'lifespan.startup.complete'})
            elif mensaje['type'] == 'lifespan.shutdown':
                await send({'type': 'lifespan.shutdown.complete'})
                return
        return

    if scope['type'] != 'http':
        return

    if scope['method'] == 'GET' and scope['path'] == '/salud':
        await _responder(scope, receive, send, 200, b'{"ok":true}', b'application/json')
        return

    coincidencia = RUTA.match(scope['path'])
    if scope['method'] != 'GET' or not coincidencia:
        await _responder(scope, receive, send, 404, b'No encontrado')
        return

    proyecto = int(coincidencia.group(1))
    token = (parse_qs(scope.get('query_string', b'').decode()).get('t') or [''])[0]
    try:
        datos = signing.loads(token, salt=SAL_TOKEN, max_age=VIGENCIA_TOKEN)
    except (signing.BadSignature, signing.SignatureExpired):
        await _responder(scope, receive, send, 403, b'Token invalido o vencido')
        return
    if datos.get('p') != proyecto:
        await _responder(scope, receive, send, 403, b'Token de otro proyecto')
        return

    await _arrancar()
    cola = asyncio.Queue()
    SUSCRIPTORES.add(cola)
    desconectado = asyncio.Event()

    async def vigilar():
        while True:
            mensaje = await receive()
            if mensaje['type'] == 'http.disconnect':
                desconectado.set()
                return

    tarea = asyncio.create_task(vigilar())
    try:
        await send({
            'type': 'http.response.start',
            'status': 200,
            'headers': [
                (b'content-type', b'text/event-stream'),
                (b'cache-control', b'no-cache'),
                (b'connection', b'keep-alive'),
                (b'x-accel-buffering', b'no'),
            ],
        })
        await send({'type': 'http.response.body', 'body': b'retry: 3000\n\n', 'more_body': True})
        while not desconectado.is_set():
            try:
                payload = await asyncio.wait_for(cola.get(), timeout=20)
            except asyncio.TimeoutError:
                await send({'type': 'http.response.body', 'body': b': ping\n\n', 'more_body': True})
                continue
            try:
                evento = json.loads(payload)
            except ValueError:
                continue
            if evento.get('proyecto') != proyecto:
                continue
            await send({'type': 'http.response.body', 'body': f'data: {payload}\n\n'.encode(), 'more_body': True})
    except (asyncio.CancelledError, ConnectionError, OSError):
        pass
    finally:
        SUSCRIPTORES.discard(cola)
        tarea.cancel()
