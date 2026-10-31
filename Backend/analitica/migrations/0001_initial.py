import django.db.models.deletion
import django.db.models.functions.datetime
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='Extraccion',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('fuente', models.CharField(max_length=150)),
                ('fecha_extraccion', models.DateTimeField(db_column='fechaExtraccion', db_default=django.db.models.functions.datetime.Now())),
                ('tipos_datos', models.JSONField(db_column='tiposDatos')),
                ('estructura', models.JSONField(blank=True, null=True)),
                ('periodo_inicio', models.DateField(db_column='periodoInicio')),
                ('periodo_fin', models.DateField(db_column='periodoFin')),
                ('cantidad_registros', models.IntegerField(db_column='cantidadRegistros')),
                ('fecha_registro', models.DateTimeField(db_column='fechaRegistro', db_default=django.db.models.functions.datetime.Now())),
                ('usuario', models.ForeignKey(db_column='usuarioId', on_delete=django.db.models.deletion.DO_NOTHING, related_name='extracciones', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'db_table': 'EXTRACCION',
            },
        ),
        migrations.CreateModel(
            name='ConjuntoDatos',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('nombre', models.CharField(max_length=150)),
                ('tipo', models.CharField(choices=[('objetivo', 'Objetivo'), ('entrenamiento', 'Entrenamiento'), ('prueba', 'Prueba')], max_length=15)),
                ('url', models.CharField(max_length=500)),
                ('cantidad_registros', models.IntegerField(db_column='cantidadRegistros')),
                ('fecha_registro', models.DateTimeField(db_column='fechaRegistro', db_default=django.db.models.functions.datetime.Now())),
                ('extraccion', models.ForeignKey(db_column='extraccionId', on_delete=django.db.models.deletion.DB_CASCADE, related_name='conjuntos', to='analitica.extraccion')),
            ],
            options={
                'db_table': 'CONJUNTO_DATOS',
            },
        ),
        migrations.CreateModel(
            name='ModeloAnalisis',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('nombre', models.CharField(max_length=150)),
                ('tipo', models.CharField(choices=[('supervisado', 'Supervisado'), ('no_supervisado', 'No supervisado')], max_length=20)),
                ('algoritmo', models.CharField(max_length=100)),
                ('parametros', models.JSONField(blank=True, null=True)),
                ('metricas', models.JSONField(blank=True, null=True)),
                ('version', models.CharField(max_length=20)),
                ('fecha_entrenamiento', models.DateTimeField(db_column='fechaEntrenamiento', db_default=django.db.models.functions.datetime.Now())),
                ('conjunto_datos', models.ForeignKey(db_column='conjuntoDatosId', on_delete=django.db.models.deletion.DO_NOTHING, related_name='modelos', to='analitica.conjuntodatos')),
            ],
            options={
                'db_table': 'MODELO_ANALISIS',
            },
        ),
        migrations.AddConstraint(
            model_name='extraccion',
            constraint=models.CheckConstraint(condition=models.Q(('periodo_fin__gte', models.F('periodo_inicio'))), name='ck_extraccion_periodo'),
        ),
        migrations.AddConstraint(
            model_name='extraccion',
            constraint=models.CheckConstraint(condition=models.Q(('cantidad_registros__gte', 0)), name='ck_extraccion_cantidad'),
        ),
        migrations.AddConstraint(
            model_name='conjuntodatos',
            constraint=models.CheckConstraint(condition=models.Q(('tipo__in', ['objetivo', 'entrenamiento', 'prueba'])), name='ck_conjunto_datos_tipo'),
        ),
        migrations.AddConstraint(
            model_name='conjuntodatos',
            constraint=models.CheckConstraint(condition=models.Q(('cantidad_registros__gte', 0)), name='ck_conjunto_datos_cantidad'),
        ),
        migrations.AddConstraint(
            model_name='modeloanalisis',
            constraint=models.CheckConstraint(condition=models.Q(('tipo__in', ['supervisado', 'no_supervisado'])), name='ck_modelo_analisis_tipo'),
        ),
        migrations.AddConstraint(
            model_name='modeloanalisis',
            constraint=models.UniqueConstraint(fields=('nombre', 'version'), name='uq_modelo_analisis_version'),
        ),
    ]
