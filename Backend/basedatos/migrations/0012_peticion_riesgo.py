from django.db import migrations

from basedatos.sql_migracion import CARPETA_SQL


class Migration(migrations.Migration):

    dependencies = [('basedatos', '0011_actividad_entregables'), ('agente', '0003_riesgo_peticion')]

    operations = [migrations.RunSQL([(CARPETA_SQL / '0012_peticion_riesgo.sql').read_text(encoding='utf-8')],
                                    migrations.RunSQL.noop)]
