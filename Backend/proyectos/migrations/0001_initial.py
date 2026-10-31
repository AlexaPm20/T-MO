import django.db.models.deletion
import django.db.models.functions.datetime
import django.db.models.functions.text
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='Funcion',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('nombre', models.CharField(max_length=60)),
                ('color', models.CharField(max_length=7)),
                ('fecha_registro', models.DateTimeField(db_column='fechaRegistro', db_default=django.db.models.functions.datetime.Now())),
            ],
            options={
                'db_table': 'FUNCION',
                'ordering': ['nombre'],
                'constraints': [models.UniqueConstraint(django.db.models.functions.text.Lower('nombre'), name='uq_funcion_nombre'), models.CheckConstraint(condition=models.Q(('color__regex', '^#[0-9A-Fa-f]{6}$')), name='ck_funcion_color')],
            },
        ),
        migrations.CreateModel(
            name='Proyecto',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('nombre', models.CharField(max_length=150)),
                ('prioridad', models.CharField(choices=[('baja', 'Baja'), ('media', 'Media'), ('alta', 'Alta'), ('urgente', 'Urgente')], db_default='media', default='media', max_length=20)),
                ('objetivos', models.TextField()),
                ('estado', models.CharField(choices=[('pendiente', 'Pendiente'), ('en_proceso', 'En proceso'), ('en_pausa', 'En pausa'), ('completado', 'Completado'), ('cancelado', 'Cancelado')], db_default='pendiente', default='pendiente', max_length=20)),
                ('presupuesto', models.DecimalField(db_default=0, decimal_places=2, default=0, max_digits=12)),
                ('fecha_inicio', models.DateField(db_column='fechaInicio')),
                ('fecha_fin', models.DateField(blank=True, db_column='fechaFin', null=True)),
                ('descripcion', models.TextField(blank=True, null=True)),
                ('dias_alerta', models.SmallIntegerField(db_column='diasAlerta', db_default=5, default=5)),
                ('creado_por', models.ForeignKey(db_column='creadoPor', on_delete=django.db.models.deletion.DO_NOTHING, related_name='proyectos_creados', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'db_table': 'PROYECTO',
            },
        ),
        migrations.CreateModel(
            name='Gasto',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('monto', models.DecimalField(decimal_places=2, max_digits=12)),
                ('concepto', models.CharField(max_length=200)),
                ('detalles', models.TextField(blank=True, null=True)),
                ('fecha_registro', models.DateTimeField(db_column='fechaRegistro', db_default=django.db.models.functions.datetime.Now())),
                ('evidencia', models.URLField(max_length=500)),
                ('categoria', models.CharField(max_length=50)),
                ('fecha_gasto', models.DateField(db_column='fechaGasto')),
                ('usuario', models.ForeignKey(db_column='usuarioId', on_delete=django.db.models.deletion.DO_NOTHING, related_name='gastos', to=settings.AUTH_USER_MODEL)),
                ('proyecto', models.ForeignKey(db_column='proyectoId', on_delete=django.db.models.deletion.DO_NOTHING, related_name='gastos', to='proyectos.proyecto')),
            ],
            options={
                'db_table': 'GASTO',
            },
        ),
        migrations.CreateModel(
            name='Equipo',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('fecha_registro', models.DateTimeField(db_column='fechaRegistro', db_default=django.db.models.functions.datetime.Now())),
                ('nombre', models.CharField(max_length=100)),
                ('proyecto', models.ForeignKey(db_column='proyectoId', on_delete=django.db.models.deletion.DO_NOTHING, related_name='equipos', to='proyectos.proyecto')),
            ],
            options={
                'db_table': 'EQUIPO',
            },
        ),
        migrations.CreateModel(
            name='ArchivoProyecto',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('nombre', models.CharField(max_length=200)),
                ('url', models.URLField(max_length=500)),
                ('fecha_registro', models.DateTimeField(db_column='fechaRegistro', db_default=django.db.models.functions.datetime.Now())),
                ('usuario', models.ForeignKey(db_column='usuarioId', on_delete=django.db.models.deletion.DO_NOTHING, related_name='archivos_proyecto', to=settings.AUTH_USER_MODEL)),
                ('proyecto', models.ForeignKey(db_column='proyectoId', on_delete=django.db.models.deletion.DB_CASCADE, related_name='archivos', to='proyectos.proyecto')),
            ],
            options={
                'db_table': 'ARCHIVO_PROYECTO',
            },
        ),
        migrations.CreateModel(
            name='UsuarioEquipo',
            fields=[
                ('pk', models.CompositePrimaryKey('equipo', 'usuario', blank=True, editable=False, primary_key=True, serialize=False)),
                ('equipo', models.ForeignKey(db_column='equipoId', on_delete=django.db.models.deletion.DB_CASCADE, related_name='integrantes', to='proyectos.equipo')),
                ('funcion', models.ForeignKey(db_column='funcionId', on_delete=django.db.models.deletion.DO_NOTHING, related_name='membresias', to='proyectos.funcion')),
                ('usuario', models.ForeignKey(db_column='usuarioId', on_delete=django.db.models.deletion.DO_NOTHING, related_name='membresias', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'db_table': 'USUARIO_EQUIPO',
            },
        ),
        migrations.AddIndex(
            model_name='proyecto',
            index=models.Index(fields=['estado'], name='ix_proyecto_estado'),
        ),
        migrations.AddConstraint(
            model_name='proyecto',
            constraint=models.CheckConstraint(condition=models.Q(('prioridad__in', ['baja', 'media', 'alta', 'urgente'])), name='ck_proyecto_prioridad'),
        ),
        migrations.AddConstraint(
            model_name='proyecto',
            constraint=models.CheckConstraint(condition=models.Q(('estado__in', ['pendiente', 'en_proceso', 'en_pausa', 'completado', 'cancelado'])), name='ck_proyecto_estado'),
        ),
        migrations.AddConstraint(
            model_name='proyecto',
            constraint=models.CheckConstraint(condition=models.Q(('presupuesto__gte', 0)), name='ck_proyecto_presupuesto'),
        ),
        migrations.AddConstraint(
            model_name='proyecto',
            constraint=models.CheckConstraint(condition=models.Q(('fecha_fin__isnull', True), ('fecha_fin__gte', models.F('fecha_inicio')), _connector='OR'), name='ck_proyecto_fechas'),
        ),
        migrations.AddConstraint(
            model_name='proyecto',
            constraint=models.CheckConstraint(condition=models.Q(('dias_alerta__gte', 1), ('dias_alerta__lte', 365)), name='ck_proyecto_dias_alerta'),
        ),
        migrations.AddIndex(
            model_name='gasto',
            index=models.Index(fields=['proyecto', '-fecha_gasto'], name='ix_gasto_proyecto'),
        ),
        migrations.AddConstraint(
            model_name='gasto',
            constraint=models.CheckConstraint(condition=models.Q(('monto__gt', 0)), name='ck_gasto_monto'),
        ),
        migrations.AddConstraint(
            model_name='gasto',
            constraint=models.CheckConstraint(condition=models.Q(('evidencia__regex', '^https?://')), name='ck_gasto_evidencia'),
        ),
        migrations.AddConstraint(
            model_name='equipo',
            constraint=models.UniqueConstraint(fields=('proyecto', 'nombre'), name='uq_equipo_nombre'),
        ),
        migrations.AddConstraint(
            model_name='archivoproyecto',
            constraint=models.CheckConstraint(condition=models.Q(('url__regex', '^https?://')), name='ck_archivo_proyecto_url'),
        ),
    ]
