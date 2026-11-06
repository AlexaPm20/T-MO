from django.db import migrations

from basedatos.sql_migracion import CARPETA_SQL

REVERSO = '''
DROP TRIGGER IF EXISTS trg_proyecto_lider ON "PROYECTO";
DROP TRIGGER IF EXISTS trg_proyecto_miembro_validar ON "PROYECTO_MIEMBRO";
DROP TRIGGER IF EXISTS trg_proyecto_miembro_ultimo_lider ON "PROYECTO_MIEMBRO";
DROP TRIGGER IF EXISTS trg_proyecto_miembro_salir ON "PROYECTO_MIEMBRO";
DROP TRIGGER IF EXISTS trg_invitacion_validar ON "INVITACION";
DROP TRIGGER IF EXISTS trg_invitacion_notificar ON "INVITACION";
DROP PROCEDURE IF EXISTS sp_responder_invitacion(BIGINT, BIGINT, BOOLEAN);
DROP PROCEDURE IF EXISTS sp_exigir_lider_proyecto(BIGINT, BIGINT);
'''


class Migration(migrations.Migration):

    dependencies = [
        ('basedatos', '0007_actividad_terminada'),
        ('proyectos', '0002_miembros_invitaciones'),
        ('notificaciones', '0002_tipo_invitacion'),
    ]

    operations = [migrations.RunSQL([(CARPETA_SQL / '0008_roles_por_proyecto.sql').read_text(encoding='utf-8')], [REVERSO])]
