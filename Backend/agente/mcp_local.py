"""Transporte MCP en memoria. La identidad proviene de Django."""
from asgiref.sync import async_to_sync, sync_to_async
from fastmcp import Client, FastMCP

from . import tools


@async_to_sync
async def llamar(nombre, usuario, argumentos):
    servidor = FastMCP('Tmo-T AI')

    @servidor.tool(name=nombre)
    async def ejecutar(argumentos: dict) -> dict:
        cuerpo, estado = await sync_to_async(tools.llamar)(nombre, usuario, argumentos)
        return {'cuerpo': cuerpo, 'estado': estado}

    async with Client(servidor) as cliente:
        resultado = await cliente.call_tool(nombre, {'argumentos': argumentos})
    return resultado.data['cuerpo'], resultado.data['estado']
