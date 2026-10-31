import django.db.models.deletion
import django.db.models.functions.datetime
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        ('actividades', '0001_initial'),
        ('proyectos', '0001_initial'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='Incidente',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('nombre', models.CharField(max_length=200)),
                ('descripcion', models.TextField()),
                ('contenido', models.TextField(blank=True, null=True)),
                ('estado', models.CharField(choices=[('abierto', 'Abierto'), ('en_atencion', 'En atención'), ('resuelto', 'Resuelto')], db_default='abierto', default='abierto', max_length=20)),
                ('fecha_registro', models.DateTimeField(db_column='fechaRegistro', db_default=django.db.models.functions.datetime.Now())),
                ('evidencia', models.URLField(blank=True, max_length=500, null=True)),
                ('prioridad', models.CharField(choices=[('baja', 'Baja'), ('media', 'Media'), ('alta', 'Alta'), ('urgente', 'Urgente')], db_default='media', default='media', max_length=20)),
                ('actividad', models.ForeignKey(db_column='actividadId', on_delete=django.db.models.deletion.DO_NOTHING, related_name='incidentes', to='actividades.actividad')),
                ('equipo', models.ForeignKey(db_column='equipoId', on_delete=django.db.models.deletion.DO_NOTHING, related_name='incidentes', to='proyectos.equipo')),
                ('reportado_por', models.ForeignKey(db_column='reportadoPor', on_delete=django.db.models.deletion.DO_NOTHING, related_name='incidentes_reportados', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'db_table': 'INCIDENTE',
                'indexes': [models.Index(fields=['equipo', 'estado'], name='ix_incidente_equipo')],
                'constraints': [models.CheckConstraint(condition=models.Q(('estado__in', ['abierto', 'en_atencion', 'resuelto'])), name='ck_incidente_estado'), models.CheckConstraint(condition=models.Q(('prioridad__in', ['baja', 'media', 'alta', 'urgente'])), name='ck_incidente_prioridad'), models.CheckConstraint(condition=models.Q(('evidencia__isnull', True), ('evidencia__regex', '^https?://'), _connector='OR'), name='ck_incidente_evidencia')],
            },
        ),
    ]
