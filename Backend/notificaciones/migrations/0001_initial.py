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
            name='Notificacion',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('tipo', models.CharField(choices=[('asignacion', 'Asignación'), ('vencimiento', 'Vencimiento'), ('reunion', 'Reunión'), ('cambio_estado', 'Cambio de estado'), ('incidente', 'Incidente')], max_length=25)),
                ('mensaje', models.TextField()),
                ('canal', models.CharField(choices=[('app', 'Aplicación'), ('correo', 'Correo'), ('dispositivo', 'Dispositivo')], db_default='app', default='app', max_length=15)),
                ('leida', models.BooleanField(db_default=False, default=False)),
                ('fecha_registro', models.DateTimeField(db_column='fechaRegistro', db_default=django.db.models.functions.datetime.Now())),
                ('usuario', models.ForeignKey(db_column='usuarioId', on_delete=django.db.models.deletion.DB_CASCADE, related_name='notificaciones', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'db_table': 'NOTIFICACION',
                'ordering': ['-fecha_registro'],
                'indexes': [models.Index(fields=['usuario', '-fecha_registro'], name='ix_notificacion_usuario'), models.Index(condition=models.Q(('leida', False)), fields=['usuario'], name='ix_notificacion_no_leida')],
                'constraints': [models.CheckConstraint(condition=models.Q(('tipo__in', ['asignacion', 'vencimiento', 'reunion', 'cambio_estado', 'incidente'])), name='ck_notificacion_tipo'), models.CheckConstraint(condition=models.Q(('canal__in', ['app', 'correo', 'dispositivo'])), name='ck_notificacion_canal')],
            },
        ),
    ]
