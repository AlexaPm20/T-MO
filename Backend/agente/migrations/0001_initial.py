import django.db.models.deletion
import django.db.models.functions.datetime
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        ('actividades', '0001_initial'),
        ('reuniones', '0001_initial'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='Agente',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('nombre', models.CharField(max_length=80)),
                ('fecha_registro', models.DateTimeField(db_column='fechaRegistro', db_default=django.db.models.functions.datetime.Now())),
                ('identificador_dispositivo', models.CharField(db_column='identificadorDispositivo', max_length=64, unique=True)),
                ('estado_conexion', models.CharField(choices=[('conectado', 'Conectado'), ('desconectado', 'Desconectado')], db_column='estadoConexion', db_default='desconectado', default='desconectado', max_length=15)),
                ('ultima_conexion', models.DateTimeField(blank=True, db_column='ultimaConexion', null=True)),
                ('usuario', models.OneToOneField(db_column='usuarioId', on_delete=django.db.models.deletion.DB_CASCADE, related_name='agente', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'db_table': 'AGENTE',
            },
        ),
        migrations.CreateModel(
            name='PeticionAgente',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('fecha_registro', models.DateTimeField(db_column='fechaRegistro', db_default=django.db.models.functions.datetime.Now())),
                ('comando', models.TextField()),
                ('accion', models.CharField(blank=True, max_length=100, null=True)),
                ('estado', models.CharField(choices=[('pendiente', 'Pendiente'), ('aprobada', 'Aprobada'), ('rechazada', 'Rechazada'), ('respondida', 'Respondida')], db_default='pendiente', default='pendiente', max_length=15)),
                ('tipo', models.CharField(choices=[('asignar_actividad', 'Asignar actividad'), ('agendar_reunion', 'Agendar reunión'), ('consultar', 'Consultar información')], max_length=25)),
                ('respuesta', models.TextField(blank=True, null=True)),
                ('actividad', models.ForeignKey(blank=True, db_column='actividadId', null=True, on_delete=django.db.models.deletion.DB_SET_NULL, related_name='peticiones_agente', to='actividades.actividad')),
                ('agente', models.ForeignKey(db_column='agenteId', on_delete=django.db.models.deletion.DB_CASCADE, related_name='peticiones', to='agente.agente')),
                ('reunion', models.ForeignKey(blank=True, db_column='reunionId', null=True, on_delete=django.db.models.deletion.DB_SET_NULL, related_name='peticiones_agente', to='reuniones.reunion')),
                ('usuario', models.ForeignKey(db_column='usuarioId', on_delete=django.db.models.deletion.DB_CASCADE, related_name='peticiones_agente', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'db_table': 'PETICION_AGENTE',
            },
        ),
        migrations.AddConstraint(
            model_name='agente',
            constraint=models.CheckConstraint(condition=models.Q(('estado_conexion__in', ['conectado', 'desconectado'])), name='ck_agente_estado_conexion'),
        ),
        migrations.AddIndex(
            model_name='peticionagente',
            index=models.Index(condition=models.Q(('estado', 'pendiente')), fields=['fecha_registro'], name='ix_peticion_agente_pendiente'),
        ),
        migrations.AddIndex(
            model_name='peticionagente',
            index=models.Index(fields=['usuario', '-fecha_registro'], name='ix_peticion_agente_usuario'),
        ),
        migrations.AddConstraint(
            model_name='peticionagente',
            constraint=models.CheckConstraint(condition=models.Q(('estado__in', ['pendiente', 'aprobada', 'rechazada', 'respondida'])), name='ck_peticion_agente_estado'),
        ),
        migrations.AddConstraint(
            model_name='peticionagente',
            constraint=models.CheckConstraint(condition=models.Q(('tipo__in', ['asignar_actividad', 'agendar_reunion', 'consultar'])), name='ck_peticion_agente_tipo'),
        ),
    ]
