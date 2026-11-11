from django.db import migrations

from basedatos.sql_migracion import CARPETA_SQL


class Migration(migrations.Migration):

    dependencies = [('basedatos', '0012_peticion_riesgo'), ('agente', '0004_tools_chat_web')]

    operations = [migrations.RunSQL([(CARPETA_SQL / '0013_agente_chat_web.sql').read_text(encoding='utf-8')],
                                    migrations.RunSQL.noop)]
