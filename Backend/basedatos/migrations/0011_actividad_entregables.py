from django.db import migrations

from basedatos.sql_migracion import CARPETA_SQL


class Migration(migrations.Migration):

    dependencies = [('basedatos', '0010_alertas_hora_local')]

    operations = [migrations.RunSQL([(CARPETA_SQL / '0011_actividad_entregables.sql').read_text(encoding='utf-8')],
                                    migrations.RunSQL.noop)]
