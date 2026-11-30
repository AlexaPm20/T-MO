from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('agente', '0024_version_layout_escena'),
    ]

    operations = [
        migrations.AddField(
            model_name='escenaproyecto',
            name='ordenes',
            field=models.JSONField(blank=True, default=list),
        ),
    ]
