from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('agente', '0001_initial')]
    operations = [migrations.AddField(
        model_name='agente', name='credencial_hash',
        field=models.CharField(max_length=64, null=True, blank=True, unique=True, editable=False),
    )]
