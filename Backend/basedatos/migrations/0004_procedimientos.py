from django.db import migrations

from basedatos.sql_migracion import ejecutar_archivo, soltar_rutinas


class Migration(migrations.Migration):

    dependencies = [('basedatos', '0003_vistas')]

    operations = [ejecutar_archivo('0004_procedimientos.sql', soltar_rutinas(r'sp\_%'))]
