from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [('notificaciones', '0006_remove_notificacion_ck_notificacion_tipo_and_more')]

    operations = [
        migrations.RemoveConstraint(model_name='notificacion', name='ck_notificacion_tipo'),
        migrations.AlterField(
            model_name='notificacion',
            name='tipo',
            field=models.CharField(choices=[('asignacion', 'Asignación'), ('vencimiento', 'Vencimiento'),
                                            ('reunion', 'Reunión'), ('cambio_estado', 'Cambio de estado'),
                                            ('incidente', 'Incidente'), ('invitacion', 'Invitación'),
                                            ('aviso', 'Aviso'), ('comentario', 'Comentario'),
                                            ('proyecto', 'Proyecto'), ('gasto', 'Gasto')], max_length=25),
        ),
        migrations.AddConstraint(
            model_name='notificacion',
            constraint=models.CheckConstraint(
                condition=models.Q(('tipo__in', ['asignacion', 'vencimiento', 'reunion', 'cambio_estado',
                                                  'incidente', 'invitacion', 'aviso', 'comentario', 'proyecto',
                                                  'gasto'])),
                name='ck_notificacion_tipo'),
        ),
    ]
