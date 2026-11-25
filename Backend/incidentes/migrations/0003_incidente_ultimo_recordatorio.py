from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('incidentes', '0002_archivado'),
    ]

    operations = [
        migrations.AddField(
            model_name='incidente',
            name='ultimo_recordatorio',
            field=models.DateTimeField(blank=True, db_column='ultimoRecordatorio', null=True),
        ),
    ]
