import usuarios.models
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = [
    ]

    operations = [
        migrations.CreateModel(
            name='Usuario',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('nombre_pila', models.CharField(db_column='nombrePila', max_length=80)),
                ('pri_ape', models.CharField(db_column='priApe', max_length=80)),
                ('seg_ape', models.CharField(blank=True, db_column='segApe', max_length=80, null=True)),
                ('correo', models.EmailField(max_length=150, unique=True)),
                ('password', models.CharField(max_length=255)),
                ('foto', models.URLField(blank=True, max_length=500, null=True)),
                ('estado', models.CharField(choices=[('activo', 'Activo'), ('inactivo', 'Inactivo')], db_default='activo', default='activo', max_length=20)),
                ('rol', models.CharField(choices=[('lider', 'Líder'), ('miembro', 'Miembro')], db_default='miembro', default='miembro', max_length=20)),
                ('debe_cambiar_password', models.BooleanField(db_column='debeCambiarPassword', db_default=True, default=True)),
            ],
            options={
                'db_table': 'USUARIO',
                'constraints': [models.CheckConstraint(condition=models.Q(('estado__in', ['activo', 'inactivo'])), name='ck_usuario_estado'), models.CheckConstraint(condition=models.Q(('rol__in', ['lider', 'miembro'])), name='ck_usuario_rol'), models.CheckConstraint(condition=models.Q(('correo__regex', '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$')), name='ck_usuario_correo')],
            },
            managers=[
                ('objects', usuarios.models.UsuarioManager()),
            ],
        ),
    ]
