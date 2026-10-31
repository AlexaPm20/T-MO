from django.db import migrations

from basedatos.sql_migracion import CARPETA_SQL

ORIGINAL = (CARPETA_SQL / '0002_triggers.sql').read_text(encoding='utf-8')
REVERSO = 'DROP TRIGGER IF EXISTS trg_reporte_validar ON "REPORTE";\nDROP TRIGGER IF EXISTS trg_minuta_validar ON "MINUTA";\n\n' + ORIGINAL[ORIGINAL.index('CREATE OR REPLACE FUNCTION trg_fn_documento_validar()'):
                             ORIGINAL.index("trg_fn_documento_validar('minuta');") + len("trg_fn_documento_validar('minuta');")]


class Migration(migrations.Migration):

    dependencies = [('basedatos', '0005_modelos_vistas'), ('documentos', '0002_plantillas_word')]

    operations = [migrations.RunSQL([(CARPETA_SQL / '0006_documentos_word.sql').read_text(encoding='utf-8')], [REVERSO])]
