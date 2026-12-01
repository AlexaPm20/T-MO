import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


def aprobar_existentes(apps, schema_editor):
    """Los gastos que ya estaban registrados se consideran validados."""
    Gasto = apps.get_model('proyectos', 'Gasto')
    Gasto.objects.update(estado='aprobado')


class Migration(migrations.Migration):

    dependencies = [
        ('proyectos', '0008_slots_oficina'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name='gasto',
            name='estado',
            field=models.CharField(choices=[('pendiente', 'Pendiente'), ('aprobado', 'Aprobado'),
                                            ('rechazado', 'Rechazado')], db_default='pendiente',
                                   default='pendiente', max_length=20),
        ),
        migrations.AddField(
            model_name='gasto',
            name='validado_por',
            field=models.ForeignKey(blank=True, db_column='validadoPor', null=True,
                                    on_delete=django.db.models.deletion.DB_SET_NULL,
                                    related_name='gastos_validados', to=settings.AUTH_USER_MODEL),
        ),
        migrations.AddField(
            model_name='gasto',
            name='fecha_validacion',
            field=models.DateTimeField(blank=True, db_column='fechaValidacion', null=True),
        ),
        migrations.AddField(
            model_name='gasto',
            name='nota_validacion',
            field=models.TextField(blank=True, db_column='notaValidacion', null=True),
        ),
        migrations.RunPython(aprobar_existentes, migrations.RunPython.noop),
        migrations.AddIndex(
            model_name='gasto',
            index=models.Index(fields=['proyecto', 'estado'], name='ix_gasto_proyecto_estado'),
        ),
        migrations.AddConstraint(
            model_name='gasto',
            constraint=models.CheckConstraint(
                condition=models.Q(('estado__in', ['pendiente', 'aprobado', 'rechazado'])),
                name='ck_gasto_estado'),
        ),
    ]
