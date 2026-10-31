import django.db.models.deletion
import django.db.models.functions.datetime
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        ('proyectos', '0001_initial'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='Actividad',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('titulo', models.CharField(max_length=200)),
                ('descripcion', models.TextField(blank=True, null=True)),
                ('fecha_limite', models.DateField(db_column='fechaLimite')),
                ('fecha_registro', models.DateTimeField(db_column='fechaRegistro', db_default=django.db.models.functions.datetime.Now())),
                ('estado', models.CharField(choices=[('pendiente', 'Pendiente'), ('en_proceso', 'En proceso'), ('terminada', 'Terminada')], db_default='pendiente', default='pendiente', max_length=20)),
                ('prioridad', models.CharField(choices=[('baja', 'Baja'), ('media', 'Media'), ('alta', 'Alta'), ('urgente', 'Urgente')], db_default='media', default='media', max_length=20)),
                ('fecha_inicio', models.DateField(db_column='fechaInicio')),
                ('creado_por', models.ForeignKey(db_column='creadoPor', on_delete=django.db.models.deletion.DO_NOTHING, related_name='actividades_creadas', to=settings.AUTH_USER_MODEL)),
                ('funcion', models.ForeignKey(db_column='funcionId', on_delete=django.db.models.deletion.DO_NOTHING, related_name='actividades', to='proyectos.funcion')),
                ('proyecto', models.ForeignKey(db_column='proyectoId', on_delete=django.db.models.deletion.DO_NOTHING, related_name='actividades', to='proyectos.proyecto')),
                ('responsable', models.ForeignKey(db_column='responsableId', on_delete=django.db.models.deletion.DO_NOTHING, related_name='actividades_asignadas', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'db_table': 'ACTIVIDAD',
            },
        ),
        migrations.CreateModel(
            name='Entregable',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('url', models.URLField(max_length=500)),
                ('fecha_registro', models.DateTimeField(db_column='fechaRegistro', db_default=django.db.models.functions.datetime.Now())),
                ('nombre', models.CharField(max_length=200)),
                ('tipo', models.CharField(choices=[('archivo', 'Archivo'), ('enlace', 'Enlace')], max_length=10)),
                ('actividad', models.ForeignKey(db_column='actividadId', on_delete=django.db.models.deletion.DB_CASCADE, related_name='entregables', to='actividades.actividad')),
                ('usuario', models.ForeignKey(db_column='usuarioId', on_delete=django.db.models.deletion.DO_NOTHING, related_name='entregables', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'db_table': 'ENTREGABLE',
            },
        ),
        migrations.AddIndex(
            model_name='actividad',
            index=models.Index(fields=['proyecto', 'estado'], name='ix_actividad_proyecto_estado'),
        ),
        migrations.AddIndex(
            model_name='actividad',
            index=models.Index(fields=['responsable', 'estado'], name='ix_actividad_responsable'),
        ),
        migrations.AddIndex(
            model_name='actividad',
            index=models.Index(condition=models.Q(('estado', 'terminada'), _negated=True), fields=['fecha_limite'], name='ix_actividad_fecha_limite'),
        ),
        migrations.AddConstraint(
            model_name='actividad',
            constraint=models.CheckConstraint(condition=models.Q(('estado__in', ['pendiente', 'en_proceso', 'terminada'])), name='ck_actividad_estado'),
        ),
        migrations.AddConstraint(
            model_name='actividad',
            constraint=models.CheckConstraint(condition=models.Q(('prioridad__in', ['baja', 'media', 'alta', 'urgente'])), name='ck_actividad_prioridad'),
        ),
        migrations.AddConstraint(
            model_name='actividad',
            constraint=models.CheckConstraint(condition=models.Q(('fecha_limite__gte', models.F('fecha_inicio'))), name='ck_actividad_fechas'),
        ),
        migrations.AddConstraint(
            model_name='entregable',
            constraint=models.CheckConstraint(condition=models.Q(('tipo__in', ['archivo', 'enlace'])), name='ck_entregable_tipo'),
        ),
        migrations.AddConstraint(
            model_name='entregable',
            constraint=models.CheckConstraint(condition=models.Q(('url__regex', '^https?://')), name='ck_entregable_url'),
        ),
    ]
