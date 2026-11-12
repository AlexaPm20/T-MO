from django.db import migrations

from basedatos.sql_migracion import CARPETA_SQL


class Migration(migrations.Migration):

    dependencies = [('basedatos', '0014_entrega_actividad'), ('notificaciones', '0004_enlace')]

    operations = [migrations.RunSQL([(CARPETA_SQL / '0015_notificacion_enlace.sql').read_text(encoding='utf-8')],
                                    migrations.RunSQL.noop)]
