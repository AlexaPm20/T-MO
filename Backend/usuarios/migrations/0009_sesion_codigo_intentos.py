from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [('usuarios', '0008_sesion_activa')]

    operations = [
        migrations.AddField(
            model_name='usuario',
            name='sesion_codigo_intentos',
            field=models.PositiveSmallIntegerField(db_column='sesionCodigoIntentos', db_default=0, default=0),
        ),
    ]
