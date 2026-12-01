"""Quita el trigger viejo que copiaba cada aviso a una fila canal='correo'.

El envío de correo actual usa las notificaciones de la app y el comando `enviar_notificaciones`.
Las copias `canal='correo'` no se mostraban ni se enviaban, pero duplicaban el historial.
"""
from django.db import migrations

SQL = """
DROP TRIGGER IF EXISTS trg_notificacion_correo ON "NOTIFICACION";
DROP FUNCTION IF EXISTS trg_fn_notificacion_correo();
DELETE FROM "NOTIFICACION" WHERE "canal" = 'correo';
"""


class Migration(migrations.Migration):

    dependencies = [
        ('basedatos', '0017_notificacion_proyecto'),
    ]

    operations = [
        migrations.RunSQL(SQL, migrations.RunSQL.noop),
    ]
