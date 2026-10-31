from contextlib import contextmanager

from django.db import DatabaseError


class ErrorBaseDatos(Exception):
    """Error de negocio reportado por la BD con un mensaje para el usuario."""

    def __init__(self, mensaje, sqlstate=None, restriccion=None):
        super().__init__(mensaje)
        self.mensaje = mensaje
        self.sqlstate = sqlstate
        self.restriccion = restriccion


class ReglaNegocioError(ErrorBaseDatos):
    """La operación viola una regla de negocio."""


class PermisoDenegadoError(ErrorBaseDatos):
    """El usuario no tiene permiso para la operación."""


class NoEncontradoError(ErrorBaseDatos):
    """El registro solicitado no existe."""


POR_SQLSTATE = {
    '23514': ReglaNegocioError,
    '42501': PermisoDenegadoError,
    'P0002': NoEncontradoError,
}


def convertir(error):
    causa = error.__cause__
    sqlstate = getattr(causa, 'sqlstate', None)
    clase = POR_SQLSTATE.get(sqlstate)
    if clase is None:
        return None
    diag = getattr(causa, 'diag', None)
    mensaje = getattr(diag, 'message_primary', None) or str(causa)
    return clase(mensaje, sqlstate, getattr(diag, 'constraint_name', None))


@contextmanager
def traducir_errores():
    try:
        yield
    except DatabaseError as error:
        traducido = convertir(error)
        if traducido is None:
            raise
        raise traducido from error
