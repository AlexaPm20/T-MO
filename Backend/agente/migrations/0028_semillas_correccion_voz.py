"""Correcciones de voz iniciales: errores del transcriptor vistos en el registro del servidor."""
import unicodedata

from django.db import migrations

SEMILLAS = [
    ('amanda un aviso', 'manda un aviso'),
    ('en via', 'envía'),
    ('en biale', 'envíale'),
    ('abizo', 'aviso'),
    ('gindame', 'agéndame'),
]


def _normal(texto):
    sin_acentos = ''.join(c for c in unicodedata.normalize('NFD', texto.lower()) if unicodedata.category(c) != 'Mn')
    return ' '.join(sin_acentos.split())


def sembrar(apps, schema_editor):
    CorreccionVoz = apps.get_model('agente', 'CorreccionVoz')
    for dice, debe_decir in SEMILLAS:
        CorreccionVoz.objects.get_or_create(dice_normal=_normal(dice), defaults={'dice': dice, 'debe_decir': debe_decir})


def quitar(apps, schema_editor):
    CorreccionVoz = apps.get_model('agente', 'CorreccionVoz')
    CorreccionVoz.objects.filter(dice_normal__in=[_normal(d) for d, _ in SEMILLAS], creada_por__isnull=True).delete()


class Migration(migrations.Migration):
    dependencies = [('agente', '0027_correccionvoz')]
    operations = [migrations.RunPython(sembrar, quitar)]
