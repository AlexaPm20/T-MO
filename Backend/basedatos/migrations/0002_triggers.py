from django.db import migrations

from basedatos.sql_migracion import ejecutar_archivo, soltar_rutinas


class Migration(migrations.Migration):

    dependencies = [('basedatos', '0001_funciones')]

    operations = [ejecutar_archivo('0002_triggers.sql', soltar_rutinas(r'trg\_fn\_%'))]
