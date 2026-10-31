import django.db.models.deletion
import django.db.models.functions.datetime
import django.db.models.lookups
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
            name='PlantillaDocumento',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('nombre', models.CharField(max_length=120)),
                ('campos', models.JSONField()),
                ('tipo', models.CharField(choices=[('reporte', 'Reporte'), ('minuta', 'Minuta')], max_length=10)),
                ('creado_por', models.ForeignKey(blank=True, db_column='creadoPor', null=True, on_delete=django.db.models.deletion.DO_NOTHING, related_name='plantillas', to=settings.AUTH_USER_MODEL)),
                ('equipo', models.ForeignKey(blank=True, db_column='equipoId', null=True, on_delete=django.db.models.deletion.DB_CASCADE, related_name='plantillas', to='proyectos.equipo')),
            ],
            options={
                'db_table': 'PLANTILLA_DOCUMENTO',
            },
        ),
        migrations.CreateModel(
            name='Minuta',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('nombre', models.CharField(max_length=200)),
                ('descripcion', models.CharField(blank=True, max_length=300, null=True)),
                ('contenido', models.JSONField()),
                ('fecha_registro', models.DateTimeField(db_column='fechaRegistro', db_default=django.db.models.functions.datetime.Now())),
                ('fecha_inicio', models.DateTimeField(blank=True, db_column='fechaInicio', null=True)),
                ('creado_por', models.ForeignKey(db_column='creadoPor', on_delete=django.db.models.deletion.DO_NOTHING, related_name='minutas', to=settings.AUTH_USER_MODEL)),
                ('equipo', models.ForeignKey(db_column='equipoId', on_delete=django.db.models.deletion.DO_NOTHING, related_name='minutas', to='proyectos.equipo')),
                ('plantilla_documento', models.ForeignKey(db_column='plantillaDocumentoId', on_delete=django.db.models.deletion.DO_NOTHING, related_name='minutas', to='documentos.plantilladocumento')),
            ],
            options={
                'db_table': 'MINUTA',
            },
        ),
        migrations.CreateModel(
            name='Reporte',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('nombre', models.CharField(max_length=200)),
                ('descripcion', models.CharField(blank=True, max_length=300, null=True)),
                ('fecha_registro', models.DateTimeField(db_column='fechaRegistro', db_default=django.db.models.functions.datetime.Now())),
                ('contenido', models.JSONField()),
                ('creado_por', models.ForeignKey(db_column='creadoPor', on_delete=django.db.models.deletion.DO_NOTHING, related_name='reportes', to=settings.AUTH_USER_MODEL)),
                ('equipo', models.ForeignKey(db_column='equipoId', on_delete=django.db.models.deletion.DO_NOTHING, related_name='reportes', to='proyectos.equipo')),
                ('plantilla_documento', models.ForeignKey(db_column='plantillaDocumentoId', on_delete=django.db.models.deletion.DO_NOTHING, related_name='reportes', to='documentos.plantilladocumento')),
            ],
            options={
                'db_table': 'REPORTE',
            },
        ),
        migrations.CreateModel(
            name='Comentario',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('fecha_registro', models.DateTimeField(db_column='fechaRegistro', db_default=django.db.models.functions.datetime.Now())),
                ('contenido', models.TextField()),
                ('actividad', models.ForeignKey(blank=True, db_column='actividadId', null=True, on_delete=django.db.models.deletion.DB_CASCADE, related_name='comentarios', to='actividades.actividad')),
                ('usuario', models.ForeignKey(db_column='usuarioId', on_delete=django.db.models.deletion.DO_NOTHING, related_name='comentarios', to=settings.AUTH_USER_MODEL)),
                ('minuta', models.ForeignKey(blank=True, db_column='minutaId', null=True, on_delete=django.db.models.deletion.DB_CASCADE, related_name='comentarios', to='documentos.minuta')),
                ('reporte', models.ForeignKey(blank=True, db_column='reporteId', null=True, on_delete=django.db.models.deletion.DB_CASCADE, related_name='comentarios', to='documentos.reporte')),
            ],
            options={
                'db_table': 'COMENTARIO',
            },
        ),
        migrations.CreateModel(
            name='Vista',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('fecha_registro', models.DateTimeField(db_column='fechaRegistro', db_default=django.db.models.functions.datetime.Now())),
                ('actividad', models.ForeignKey(blank=True, db_column='actividadId', null=True, on_delete=django.db.models.deletion.DB_CASCADE, related_name='vistas', to='actividades.actividad')),
                ('minuta', models.ForeignKey(blank=True, db_column='minutaId', null=True, on_delete=django.db.models.deletion.DB_CASCADE, related_name='vistas', to='documentos.minuta')),
                ('reporte', models.ForeignKey(blank=True, db_column='reporteId', null=True, on_delete=django.db.models.deletion.DB_CASCADE, related_name='vistas', to='documentos.reporte')),
                ('usuario', models.ForeignKey(db_column='usuarioId', on_delete=django.db.models.deletion.DB_CASCADE, related_name='vistas', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'db_table': 'VISTA',
            },
        ),
        migrations.AddIndex(
            model_name='plantilladocumento',
            index=models.Index(fields=['tipo', 'equipo'], name='ix_plantilla_documento_tipo'),
        ),
        migrations.AddConstraint(
            model_name='plantilladocumento',
            constraint=models.CheckConstraint(condition=models.Q(('tipo__in', ['reporte', 'minuta'])), name='ck_plantilla_documento_tipo'),
        ),
        migrations.AddConstraint(
            model_name='plantilladocumento',
            constraint=models.CheckConstraint(condition=models.Q(django.db.models.lookups.Exact(models.Func(models.F('campos'), function='jsonb_typeof', output_field=models.TextField()), 'array'), django.db.models.lookups.GreaterThan(models.Func(models.F('campos'), function='jsonb_array_length', output_field=models.IntegerField()), 0)), name='ck_plantilla_documento_campos'),
        ),
        migrations.AddIndex(
            model_name='minuta',
            index=models.Index(fields=['equipo', '-fecha_registro'], name='ix_minuta_equipo'),
        ),
        migrations.AddConstraint(
            model_name='minuta',
            constraint=models.CheckConstraint(condition=django.db.models.lookups.Exact(models.Func(models.F('contenido'), function='jsonb_typeof', output_field=models.TextField()), 'object'), name='ck_minuta_contenido'),
        ),
        migrations.AddIndex(
            model_name='reporte',
            index=models.Index(fields=['equipo', '-fecha_registro'], name='ix_reporte_equipo'),
        ),
        migrations.AddConstraint(
            model_name='reporte',
            constraint=models.CheckConstraint(condition=django.db.models.lookups.Exact(models.Func(models.F('contenido'), function='jsonb_typeof', output_field=models.TextField()), 'object'), name='ck_reporte_contenido'),
        ),
        migrations.AddConstraint(
            model_name='comentario',
            constraint=models.CheckConstraint(condition=django.db.models.lookups.Exact(models.Func(models.F('reporte'), models.F('actividad'), models.F('minuta'), function='num_nonnulls', output_field=models.IntegerField()), 1), name='ck_comentario_destino'),
        ),
        migrations.AddConstraint(
            model_name='comentario',
            constraint=models.CheckConstraint(condition=models.Q(('contenido__regex', '^\\s*$'), _negated=True), name='ck_comentario_contenido'),
        ),
        migrations.AddConstraint(
            model_name='vista',
            constraint=models.CheckConstraint(condition=django.db.models.lookups.Exact(models.Func(models.F('minuta'), models.F('actividad'), models.F('reporte'), function='num_nonnulls', output_field=models.IntegerField()), 1), name='ck_vista_destino'),
        ),
        migrations.AddConstraint(
            model_name='vista',
            constraint=models.UniqueConstraint(fields=('usuario', 'minuta', 'actividad', 'reporte'), name='uq_vista', nulls_distinct=False),
        ),
    ]
