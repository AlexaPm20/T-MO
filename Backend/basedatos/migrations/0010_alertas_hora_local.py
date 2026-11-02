from django.db import migrations

from basedatos.sql_migracion import CARPETA_SQL


class Migration(migrations.Migration):

    dependencies = [('basedatos', '0008_roles_por_proyecto'), ('proyectos', '0005_areas_por_proyecto')]

    operations = [migrations.RunSQL([(CARPETA_SQL / '0010_alertas_hora_local.sql').read_text(encoding='utf-8')],
                                    migrations.RunSQL.noop)]
