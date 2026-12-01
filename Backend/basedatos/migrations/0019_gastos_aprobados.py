from django.db import migrations

from basedatos.sql_migracion import CARPETA_SQL


class Migration(migrations.Migration):

    dependencies = [
        ('basedatos', '0018_quitar_correo_legacy'),
        ('proyectos', '0009_gasto_estado'),
    ]

    operations = [
        migrations.RunSQL(
            [(CARPETA_SQL / '0019_gastos_aprobados.sql').read_text(encoding='utf-8')],
            migrations.RunSQL.noop,
        ),
    ]
