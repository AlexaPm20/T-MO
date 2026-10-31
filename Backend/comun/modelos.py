from django.db import models
from django.db.models import F, Func, IntegerField, Q, TextField
from django.db.models.lookups import Exact, GreaterThan


class Prioridad(models.TextChoices):
    """Niveles de prioridad compartidos por varios modelos."""
    BAJA = 'baja', 'Baja'
    MEDIA = 'media', 'Media'
    ALTA = 'alta', 'Alta'
    URGENTE = 'urgente', 'Urgente'


URL_HTTP = r'^https?://'


def check_choices(campo, choices, nombre):
    return models.CheckConstraint(condition=Q(**{f'{campo}__in': choices.values}), name=nombre)


def exactamente_uno(*campos):
    return Exact(Func(*[F(c) for c in campos], function='num_nonnulls', output_field=IntegerField()), 1)


def jsonb_tipo(campo, tipo):
    return Exact(Func(F(campo), function='jsonb_typeof', output_field=TextField()), tipo)


def jsonb_no_vacio(campo):
    return GreaterThan(Func(F(campo), function='jsonb_array_length', output_field=IntegerField()), 0)


DB_RESTRICT = models.DO_NOTHING
