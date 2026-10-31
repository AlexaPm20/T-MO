from django.db import migrations

from basedatos.sql_migracion import ejecutar_archivo

VISTAS = [
    'vw_dataset_actividades', 'vw_notificaciones_pendientes', 'vw_peticiones_pendientes', 'vw_documentos',
    'vw_incidentes', 'vw_reuniones', 'vw_calendario', 'vw_carga_trabajo', 'vw_dashboard_proyecto',
    'vw_gastos_por_categoria', 'vw_presupuesto_proyecto', 'vw_actividades_por_vencer', 'vw_actividades',
    'vw_miembros_proyecto',
]


class Migration(migrations.Migration):

    dependencies = [('basedatos', '0002_triggers')]

    operations = [ejecutar_archivo('0003_vistas.sql', 'DROP VIEW IF EXISTS ' + ', '.join(VISTAS) + ' CASCADE;')]
