from django.db import migrations

from basedatos.sql_migracion import CARPETA_SQL


class Migration(migrations.Migration):

    dependencies = [('basedatos', '0013_agente_chat_web')]

    operations = [migrations.RunSQL([(CARPETA_SQL / '0014_entrega_actividad.sql').read_text(encoding='utf-8')],
                                    migrations.RunSQL.noop)]
