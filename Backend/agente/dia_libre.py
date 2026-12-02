"""Día libre por proyecto: helpers compartidos por tools y consultas.

Mientras una consulta de lectura corre, `EXCLUIR_DIA_LIBRE` contiene los ids de los proyectos que hoy están de día
libre; así las listas generales no mezclan sus datos y el chat puede avisar. Las acciones no usan este filtro: el chat
revisa el proyecto antes de prepararlas y responde con el aviso.
"""
from contextvars import ContextVar

from django.utils import timezone

from comun.api import proyectos_liderados as _liderados
from comun.api import proyectos_visibles as _visibles

EXCLUIR = ContextVar('agente_dia_libre_excluir', default=None)


def visibles(usuario):
    consulta = _visibles(usuario)
    return consulta.exclude(pk__in=EXCLUIR.get()) if EXCLUIR.get() else consulta


def liderados(usuario):
    consulta = _liderados(usuario)
    return consulta.exclude(pk__in=EXCLUIR.get()) if EXCLUIR.get() else consulta


def ids(usuario):
    """Ids de los proyectos visibles que hoy están de día libre."""
    from .models import DiaLibre

    return list(DiaLibre.objects.filter(proyecto__in=_visibles(usuario), fecha=timezone.localdate())
                .values_list('proyecto_id', flat=True))


def nombres(usuario):
    from .models import DiaLibre

    return list(DiaLibre.objects.filter(proyecto__in=_visibles(usuario), fecha=timezone.localdate())
                .order_by('proyecto__nombre').values_list('proyecto__nombre', flat=True))
