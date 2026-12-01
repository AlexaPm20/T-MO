"""Consultas compartidas de proyectos (API y arranque de la app)."""
from django.db.models import CharField, OuterRef, Subquery
from django.db.models.expressions import RawSQL

from comun.api import proyectos_visibles

from .models import ProyectoMiembro


def proyectos_con_rol(usuario):
    """Proyectos visibles con el rol de la persona y su solicitud de salida, listos para ProyectoSerializer."""
    mi_rol = (ProyectoMiembro.objects.filter(proyecto=OuterRef('pk'), usuario=usuario)
              .values('rol')[:1])
    salida = (ProyectoMiembro.objects.filter(proyecto=OuterRef('pk'), usuario=usuario)
              .values('salida_solicitada')[:1])
    return (proyectos_visibles(usuario)
            .prefetch_related('miembros__usuario')
            .annotate(avance=RawSQL('fn_avance_proyecto("PROYECTO"."id")', []),
                      mi_rol=Subquery(mi_rol, output_field=CharField()),
                      salida_pendiente=Subquery(salida))
            .order_by('id'))
