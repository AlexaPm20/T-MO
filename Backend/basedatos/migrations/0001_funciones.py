from django.db import migrations

from basedatos.sql_migracion import ejecutar_archivo, soltar_rutinas


class Migration(migrations.Migration):

    dependencies = [
        ('usuarios', '0001_initial'),
        ('proyectos', '0001_initial'),
        ('actividades', '0001_initial'),
        ('documentos', '0001_initial'),
        ('incidentes', '0001_initial'),
        ('reuniones', '0001_initial'),
        ('agente', '0001_initial'),
        ('notificaciones', '0001_initial'),
        ('analitica', '0001_initial'),
    ]

    operations = [ejecutar_archivo('0001_funciones.sql', soltar_rutinas(r'fn\_%'))]
