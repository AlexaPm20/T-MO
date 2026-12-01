from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [('usuarios', '0006_usuario_recibir_correos')]

    operations = [
        migrations.AddField(
            model_name='usuario',
            name='sesion_version',
            field=models.PositiveBigIntegerField(db_column='sesionVersion', db_default=0, default=0),
        ),
    ]
