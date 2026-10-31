from django.db import migrations

from basedatos.sql_migracion import CARPETA_SQL

REVERSO = 'DROP TRIGGER IF EXISTS trg_actividad_terminada ON "ACTIVIDAD";\nDROP FUNCTION IF EXISTS trg_fn_actividad_terminada();'


class Migration(migrations.Migration):

    dependencies = [('basedatos', '0006_documentos_word'), ('actividades', '0002_actividad_fecha_terminada')]

    operations = [migrations.RunSQL([(CARPETA_SQL / '0007_actividad_terminada.sql').read_text(encoding='utf-8')], [REVERSO])]
