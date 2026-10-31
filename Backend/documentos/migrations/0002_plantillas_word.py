import django.db.models.lookups
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('documentos', '0001_initial'),
        ('proyectos', '0001_initial'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.RemoveConstraint(
            model_name='plantilladocumento',
            name='ck_plantilla_documento_campos',
        ),
        migrations.AddField(
            model_name='minuta',
            name='archivo',
            field=models.URLField(blank=True, max_length=500, null=True),
        ),
        migrations.AddField(
            model_name='plantilladocumento',
            name='archivo',
            field=models.URLField(blank=True, max_length=500, null=True),
        ),
        migrations.AddField(
            model_name='reporte',
            name='archivo',
            field=models.URLField(blank=True, max_length=500, null=True),
        ),
        migrations.AddConstraint(
            model_name='minuta',
            constraint=models.CheckConstraint(condition=models.Q(('archivo__regex', '^https?://')), name='ck_minuta_archivo'),
        ),
        migrations.AddConstraint(
            model_name='plantilladocumento',
            constraint=models.CheckConstraint(condition=models.Q(django.db.models.lookups.Exact(models.Func(models.F('campos'), function='jsonb_typeof', output_field=models.TextField()), 'array'), models.Q(models.Q(django.db.models.lookups.GreaterThan(models.Func(models.F('campos'), function='jsonb_array_length', output_field=models.IntegerField()), 0), ('archivo__isnull', True)), models.Q(('archivo__isnull', False), ('campos', [])), _connector='OR')), name='ck_plantilla_documento_campos'),
        ),
        migrations.AddConstraint(
            model_name='plantilladocumento',
            constraint=models.CheckConstraint(condition=models.Q(('archivo__regex', '^https?://')), name='ck_plantilla_documento_archivo'),
        ),
        migrations.AddConstraint(
            model_name='reporte',
            constraint=models.CheckConstraint(condition=models.Q(('archivo__regex', '^https?://')), name='ck_reporte_archivo'),
        ),
    ]
