from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [('usuarios', '0007_sesion_version')]

    operations = [
        migrations.AddField(
            model_name='usuario',
            name='sesion_activa',
            field=models.BooleanField(db_column='sesionActiva', db_default=False, default=False),
        ),
        migrations.AddField(
            model_name='usuario',
            name='sesion_codigo_hash',
            field=models.CharField(blank=True, db_column='sesionCodigoHash', max_length=128, null=True),
        ),
        migrations.AddField(
            model_name='usuario',
            name='sesion_codigo_expira',
            field=models.DateTimeField(blank=True, db_column='sesionCodigoExpira', null=True),
        ),
    ]
