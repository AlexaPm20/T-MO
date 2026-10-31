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
            name='Reunion',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('titulo', models.CharField(max_length=200)),
                ('fecha', models.DateField()),
                ('hora', models.TimeField()),
                ('modalidad', models.CharField(choices=[('presencial', 'Presencial'), ('virtual', 'Virtual')], max_length=15)),
                ('notas', models.TextField(blank=True, null=True)),
                ('fecha_registro', models.DateTimeField(db_column='fechaRegistro', db_default=django.db.models.functions.datetime.Now())),
                ('estado', models.CharField(choices=[('propuesta', 'Propuesta'), ('aprobada', 'Aprobada'), ('rechazada', 'Rechazada')], db_default='propuesta', max_length=15)),
                ('creado_por', models.ForeignKey(db_column='creadoPor', on_delete=django.db.models.deletion.DO_NOTHING, related_name='reuniones_creadas', to=settings.AUTH_USER_MODEL)),
                ('proyecto', models.ForeignKey(db_column='proyectoId', on_delete=django.db.models.deletion.DO_NOTHING, related_name='reuniones', to='proyectos.proyecto')),
            ],
            options={
                'db_table': 'REUNION',
            },
        ),
        migrations.CreateModel(
            name='UsuarioReunion',
            fields=[
                ('pk', models.CompositePrimaryKey('reunion', 'usuario', blank=True, editable=False, primary_key=True, serialize=False)),
                ('reunion', models.ForeignKey(db_column='reunionId', on_delete=django.db.models.deletion.DB_CASCADE, related_name='participantes', to='reuniones.reunion')),
                ('usuario', models.ForeignKey(db_column='usuarioId', on_delete=django.db.models.deletion.DO_NOTHING, related_name='reuniones', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'db_table': 'USUARIO_REUNION',
            },
        ),
        migrations.AddIndex(
            model_name='reunion',
            index=models.Index(fields=['proyecto', 'fecha'], name='ix_reunion_proyecto'),
        ),
        migrations.AddIndex(
            model_name='reunion',
            index=models.Index(condition=models.Q(('estado', 'propuesta')), fields=['proyecto'], name='ix_reunion_propuestas'),
        ),
        migrations.AddConstraint(
            model_name='reunion',
            constraint=models.CheckConstraint(condition=models.Q(('modalidad__in', ['presencial', 'virtual'])), name='ck_reunion_modalidad'),
        ),
        migrations.AddConstraint(
            model_name='reunion',
            constraint=models.CheckConstraint(condition=models.Q(('estado__in', ['propuesta', 'aprobada', 'rechazada'])), name='ck_reunion_estado'),
        ),
    ]
