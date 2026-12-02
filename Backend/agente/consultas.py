"""Consultas de lectura con filtros y agrupaciones definidos por T-MO."""
from dataclasses import dataclass
from datetime import timedelta

from django.db.models import Count, Sum
from django.utils import timezone
from rest_framework import serializers

from actividades.models import Actividad
from .dia_libre import liderados as proyectos_liderados, visibles as proyectos_visibles
from documentos.models import Minuta, Reporte
from incidentes.models import Incidente
from proyectos.models import Gasto, Proyecto


@dataclass(frozen=True)
class Recurso:
    modelo: type
    proyecto: str
    fecha: str
    nombre: str
    campos: tuple
    excluir_archivados: bool = False


RECURSOS = {
    'proyectos': Recurso(Proyecto, 'pk', 'fecha_inicio', 'nombre', ('estado', 'prioridad'), True),
    'actividades': Recurso(Actividad, 'proyecto', 'fecha_limite', 'titulo', ('estado', 'prioridad')),
    'incidentes': Recurso(Incidente, 'equipo__proyecto', 'fecha_registro__date', 'nombre', ('estado', 'prioridad'), True),
    'minutas': Recurso(Minuta, 'equipo__proyecto', 'fecha_registro__date', 'nombre', ()),
    'reportes': Recurso(Reporte, 'equipo__proyecto', 'fecha_registro__date', 'nombre', ()),
    'gastos': Recurso(Gasto, 'proyecto', 'fecha_gasto', 'concepto', ('categoria', 'monto'), True),
}
AGRUPACIONES = ('proyecto', 'estado', 'prioridad', 'categoria', 'fecha')
PERIODOS = ('hoy', 'semana', 'mes', 'mes_pasado', 'todo')


def rango_periodo(periodo):
    """Fechas inclusivas de un periodo corto, en la zona local. «todo» no pone límites."""
    hoy = timezone.localdate()
    if periodo == 'hoy':
        return hoy, hoy
    if periodo == 'semana':
        return hoy - timedelta(days=hoy.weekday()), hoy
    if periodo == 'mes':
        return hoy.replace(day=1), hoy
    if periodo == 'mes_pasado':
        fin = hoy.replace(day=1) - timedelta(days=1)
        return fin.replace(day=1), fin
    return None, None


class FiltrosConsulta(serializers.Serializer):
    recurso = serializers.ChoiceField(choices=list(RECURSOS))
    operacion = serializers.ChoiceField(choices=['contar', 'listar', 'sumar'], default='contar')
    proyecto = serializers.CharField(max_length=150, required=False)
    texto = serializers.CharField(max_length=120, required=False)
    estados = serializers.ListField(child=serializers.CharField(max_length=20), max_length=10, required=False)
    prioridades = serializers.ListField(child=serializers.CharField(max_length=20), max_length=10, required=False)
    categoria = serializers.CharField(max_length=50, required=False)
    desde = serializers.DateField(required=False)
    hasta = serializers.DateField(required=False)
    antes_de = serializers.DateField(required=False)
    periodo = serializers.ChoiceField(choices=PERIODOS, required=False)
    solo_mias = serializers.BooleanField(required=False, default=False)
    agrupar_por = serializers.ChoiceField(choices=AGRUPACIONES, required=False)
    limite = serializers.IntegerField(min_value=1, max_value=20, default=10)

    def validate(self, attrs):
        recurso = RECURSOS[attrs['recurso']]
        if attrs.get('desde') and attrs.get('hasta') and attrs['desde'] > attrs['hasta']:
            raise serializers.ValidationError('La fecha inicial debe ser anterior o igual a la fecha final.')
        for parametro, campo in (('estados', 'estado'), ('prioridades', 'prioridad'), ('categoria', 'categoria')):
            if parametro not in attrs:
                continue
            if campo not in recurso.campos:
                raise serializers.ValidationError({parametro: 'Este recurso no admite este filtro.'})
            if parametro != 'categoria':
                permitidos = {v for v, _ in recurso.modelo._meta.get_field(campo).choices}
                if set(attrs[parametro]) - permitidos:
                    raise serializers.ValidationError({parametro: 'Usa los valores de T-MO para este recurso.'})
        if attrs['solo_mias'] and attrs['recurso'] != 'actividades':
            raise serializers.ValidationError({'solo_mias': 'Este filtro solo se aplica a actividades.'})
        grupo = attrs.get('agrupar_por')
        if grupo and grupo not in (*recurso.campos, 'proyecto', 'fecha'):
            raise serializers.ValidationError({'agrupar_por': 'Este recurso no admite esa agrupación.'})
        if grupo and attrs['operacion'] == 'listar':
            raise serializers.ValidationError({'operacion': 'Para agrupar usa contar o sumar.'})
        if attrs['operacion'] == 'sumar' and attrs['recurso'] != 'gastos':
            raise serializers.ValidationError({'operacion': 'La suma solo se admite para los importes de gastos.'})
        return attrs


def consultar(usuario, argumentos):
    from .tools import FallaTool, ok, resolver_proyecto

    datos = FiltrosConsulta(data=argumentos)
    datos.is_valid(raise_exception=True)
    a = datos.validated_data
    if a.get('periodo') and a['periodo'] != 'todo' and not (a.get('desde') or a.get('hasta') or a.get('antes_de')):
        a['desde'], a['hasta'] = rango_periodo(a['periodo'])
    recurso = RECURSOS[a['recurso']]
    gastos = a['recurso'] == 'gastos'
    proyectos = proyectos_liderados(usuario) if gastos else proyectos_visibles(usuario)
    if seleccionado := a.get('proyecto'):
        proyecto = resolver_proyecto(usuario, seleccionado, 'consultar_datos')
        proyectos = proyectos.filter(pk=proyecto.pk)
        if not proyectos.exists():
            mensaje = ('Solo un líder del proyecto puede consultar sus gastos.' if gastos
                       else 'Tu cuenta no tiene acceso al proyecto solicitado.')
            raise FallaTool('sin_permiso', mensaje)
    elif gastos and not proyectos.exists():
        raise FallaTool('sin_permiso', 'Solo puedes consultar gastos de proyectos que lideras.')

    qs = recurso.modelo.objects.filter(**{f'{recurso.proyecto}__in': proyectos.values('pk')})
    if recurso.excluir_archivados:
        qs = qs.filter(archivado=False)
    if a['solo_mias']:
        qs = qs.filter(responsable=usuario)
    for parametro, lookup in (
        ('texto', f'{recurso.nombre}__icontains'), ('estados', 'estado__in'), ('prioridades', 'prioridad__in'),
        ('categoria', 'categoria__iexact'), ('desde', f'{recurso.fecha}__gte'),
        ('hasta', f'{recurso.fecha}__lte'), ('antes_de', f'{recurso.fecha}__lt'),
    ):
        if parametro in a:
            qs = qs.filter(**{lookup: a[parametro]})

    operacion = a['operacion']
    campo_proyecto = 'nombre' if recurso.proyecto == 'pk' else f'{recurso.proyecto}__nombre'
    if operacion == 'listar':
        campos = tuple(dict.fromkeys((recurso.nombre, campo_proyecto, recurso.fecha, *recurso.campos)))
        filas = list(qs.order_by(f'-{recurso.fecha}', '-pk').values(*campos)[:a['limite']])
        cuenta = qs.count()
        items = [' · '.join(str(f[c]) for c in campos if f[c] is not None) for f in filas]
        if cuenta:
            texto = f'{cuenta} resultados de {a["recurso"]}.'
        elif a['recurso'] == 'actividades' and a.get('solo_mias') and 'terminada' not in (a.get('estados') or []):
            texto = 'Por el momento no tienes actividades pendientes.'
        elif a['recurso'] == 'actividades':
            texto = 'Por el momento no hay actividades que coincidan con esos filtros.'
        else:
            texto = f'Por el momento no hay {a["recurso"]} que coincidan con esos filtros.'
        if items:
            texto += '\n' + '\n'.join('- ' + i for i in items)
        if cuenta > len(filas):
            texto += f'\nSe muestran {len(filas)} de {cuenta} resultados.'
    else:
        medida = Sum('monto', default=0) if operacion == 'sumar' else Count('pk')
        total = qs.aggregate(valor=medida)['valor']
        dinero = operacion == 'sumar'
        def formato(valor):
            return f'${valor:,.2f}' if dinero else str(valor)
        filas = []
        texto = f'Total de {a["recurso"]}: {formato(total)}.'
        if grupo := a.get('agrupar_por'):
            campo = {'proyecto': campo_proyecto, 'fecha': recurso.fecha}.get(grupo, grupo)
            campos = (recurso.proyecto, campo) if grupo == 'proyecto' else (campo,)
            agrupadas = list(qs.values(*campos).annotate(valor=medida).order_by('-valor', *campos)[:a['limite'] + 1])
            filas = [{grupo: fila[campo], 'valor': fila['valor']} for fila in agrupadas[:a['limite']]]
            if filas:
                texto += '\n' + '\n'.join(f'- {fila[grupo] or "Sin valor"}: {formato(fila["valor"])}' for fila in filas)
            if len(agrupadas) > a['limite']:
                texto += '\nSe muestran los grupos con los valores más altos.'
        return ok(texto, {'total': total, 'grupos': filas})
    return ok(texto, {'total': cuenta, 'registros': filas})
