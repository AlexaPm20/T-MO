from django.db import migrations

from basedatos.sql_migracion import CARPETA_SQL

REVERSO = '''
DROP TRIGGER IF EXISTS trg_reunion_recordatorios_alta ON "REUNION";
DROP TRIGGER IF EXISTS trg_reunion_recordatorios_cambio ON "REUNION";
DROP TRIGGER IF EXISTS trg_recordatorio_reunion_borrado ON "RECORDATORIO_REUNION";
DROP FUNCTION IF EXISTS trg_fn_recordatorios_avisar();
'''


class Migration(migrations.Migration):

    dependencies = [('basedatos', '0015_notificacion_enlace'),
                    ('reuniones', '0002_reunion_enlace_reunion_evento_google_id_and_more')]

    operations = [migrations.RunSQL([(CARPETA_SQL / '0016_recordatorios_notify.sql').read_text(encoding='utf-8')],
                                    [REVERSO])]
