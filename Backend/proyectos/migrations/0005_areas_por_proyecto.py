import django.db.models.deletion
import django.db.models.functions.text
from django.db import migrations, models

from basedatos.sql_migracion import CARPETA_SQL


def repartir_areas(apps, schema_editor):
    """Copia cada función global a los proyectos que la usan y da a cada persona el área de su primer equipo."""
    Funcion = apps.get_model('proyectos', 'Funcion')
    UsuarioEquipo = apps.get_model('proyectos', 'UsuarioEquipo')
    ProyectoMiembro = apps.get_model('proyectos', 'ProyectoMiembro')
    Invitacion = apps.get_model('proyectos', 'Invitacion')
    Actividad = apps.get_model('actividades', 'Actividad')
    usos = set(UsuarioEquipo.objects.values_list('funcion_id', 'equipo__proyecto_id'))
    usos |= set(Actividad.objects.values_list('funcion_id', 'proyecto_id'))
    nueva = {}
    for funcion in Funcion.objects.filter(proyecto__isnull=True):
        proyectos = sorted(p for f, p in usos if f == funcion.pk)
        if not proyectos:
            funcion.delete()
            continue
        Funcion.objects.filter(pk=funcion.pk).update(proyecto_id=proyectos[0])
        nueva[funcion.pk, proyectos[0]] = funcion.pk
        for p in proyectos[1:]:
            nueva[funcion.pk, p] = Funcion.objects.create(nombre=funcion.nombre, color=funcion.color, proyecto_id=p).pk
    for a_id, f_id, p_id in Actividad.objects.values_list('id', 'funcion_id', 'proyecto_id'):
        if nueva[f_id, p_id] != f_id:
            Actividad.objects.filter(pk=a_id).update(funcion_id=nueva[f_id, p_id])
    for usuario, funcion, proyecto in (UsuarioEquipo.objects.order_by('equipo_id')
                                       .values_list('usuario_id', 'funcion_id', 'equipo__proyecto_id')):
        ProyectoMiembro.objects.filter(proyecto_id=proyecto, usuario_id=usuario, funcion__isnull=True).update(
            funcion_id=nueva[funcion, proyecto])
    Invitacion.objects.filter(estado='pendiente').update(rol='miembro')


class Migration(migrations.Migration):

    dependencies = [
        ('proyectos', '0004_archivoproyecto_tipo'),
        ('actividades', '0002_actividad_fecha_terminada'),
        ('basedatos', '0008_roles_por_proyecto'),
    ]

    operations = [
        migrations.RemoveConstraint(model_name='funcion', name='uq_funcion_nombre'),
        migrations.AddField(
            model_name='funcion', name='proyecto',
            field=models.ForeignKey(db_column='proyectoId', null=True, on_delete=django.db.models.deletion.DB_CASCADE,
                                    related_name='funciones', to='proyectos.proyecto')),
        migrations.AddField(
            model_name='proyectomiembro', name='funcion',
            field=models.ForeignKey(blank=True, db_column='funcionId', null=True,
                                    on_delete=django.db.models.deletion.DO_NOTHING, related_name='miembros',
                                    to='proyectos.funcion')),
        migrations.AddField(
            model_name='invitacion', name='funcion',
            field=models.ForeignKey(blank=True, db_column='funcionId', null=True,
                                    on_delete=django.db.models.deletion.DO_NOTHING, related_name='invitaciones',
                                    to='proyectos.funcion')),
        migrations.RunPython(repartir_areas, migrations.RunPython.noop),
        migrations.AlterField(
            model_name='funcion', name='proyecto',
            field=models.ForeignKey(db_column='proyectoId', on_delete=django.db.models.deletion.DB_CASCADE,
                                    related_name='funciones', to='proyectos.proyecto')),
        migrations.AddConstraint(
            model_name='funcion',
            constraint=models.UniqueConstraint(models.F('proyecto'), django.db.models.functions.text.Lower('nombre'),
                                               name='uq_funcion_nombre')),
        migrations.RunSQL([(CARPETA_SQL / '0009_areas_por_proyecto.sql').read_text(encoding='utf-8')],
                          migrations.RunSQL.noop),
        migrations.RemoveField(model_name='usuarioequipo', name='funcion'),
    ]
