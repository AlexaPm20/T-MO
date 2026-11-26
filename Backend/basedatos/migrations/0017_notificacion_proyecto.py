from django.db import migrations

from basedatos.sql_migracion import CARPETA_SQL

REVERSO = '''
DROP TRIGGER IF EXISTS trg_notificacion_proyecto ON "NOTIFICACION";
DROP FUNCTION IF EXISTS trg_fn_notificacion_proyecto();
DROP FUNCTION IF EXISTS fn_proyecto_de_enlace(TEXT);
'''


class Migration(migrations.Migration):

    dependencies = [('basedatos', '0016_recordatorios_notify'),
                    ('notificaciones', '0005_proyecto')]

    operations = [migrations.RunSQL([(CARPETA_SQL / '0017_notificacion_proyecto.sql').read_text(encoding='utf-8')],
                                    [REVERSO])]
