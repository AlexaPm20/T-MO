from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('proyectos', '0002_miembros_invitaciones')]
    operations = [migrations.AddField(
        model_name='proyecto', name='archivado',
        field=models.BooleanField(default=False, db_default=False),
    )]
