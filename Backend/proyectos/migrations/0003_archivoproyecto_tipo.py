from urllib.parse import urlsplit

from django.db import migrations, models


def clasificar_existentes(apps, schema_editor):
    Archivo = apps.get_model('proyectos', 'ArchivoProyecto')
    for archivo in Archivo.objects.using(schema_editor.connection.alias).only('id', 'url').iterator():
        url = urlsplit(archivo.url)
        if url.path.startswith('/media/proyectos/') or (url.hostname == 'res.cloudinary.com' and '/gestion-equipos/proyectos/' in url.path):
            Archivo.objects.using(schema_editor.connection.alias).filter(pk=archivo.pk).update(tipo='archivo')


class Migration(migrations.Migration):
    dependencies = [('proyectos', '0002_proyecto_archivado')]
    operations = [
        migrations.AddField(model_name='archivoproyecto', name='tipo', field=models.CharField(
            max_length=10, choices=[('archivo', 'Archivo'), ('enlace', 'Enlace')], default='enlace', db_default='enlace')),
        migrations.RunPython(clasificar_existentes, migrations.RunPython.noop),
        migrations.AddConstraint(model_name='archivoproyecto', constraint=models.CheckConstraint(
            condition=models.Q(tipo__in=['archivo', 'enlace']), name='ck_archivo_proyecto_tipo')),
    ]
