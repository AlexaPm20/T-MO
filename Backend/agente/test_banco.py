"""Integridad del banco de memoria: los atajos no chocan entre sí ni con «sí/no», la lectura sin IA no les cambia el
sentido y cada tool de consulta tiene una intención o un atajo que la describe."""
from django.test import SimpleTestCase

from . import banco, campos, tools
from .interprete import normalizar
from .sugerencias import _limpio, _tipo


def _frases(atajo):
    return [_limpio(f) for f in (atajo['texto'], *atajo.get('frases', []))]


class Banco(SimpleTestCase):
    def setUp(self):
        self.datos = banco.banco()
        self.atajos = [a for a in self.datos['atajos'] if _tipo(a) != 'completar']

    def test_ids_de_atajo_unicos(self):
        ids = [a['id'] for a in self.datos['atajos']]
        self.assertEqual(len(ids), len(set(ids)), sorted({i for i in ids if ids.count(i) > 1}))

    def test_ninguna_frase_lleva_a_dos_atajos(self):
        duenos = {}
        for atajo in self.atajos:
            for frase in set(_frases(atajo)):
                duenos.setdefault(frase, set()).add(atajo['id'])
        repetidas = {f: sorted(ids) for f, ids in duenos.items() if f and len(ids) > 1}
        self.assertEqual(repetidas, {})

    def test_ninguna_frase_de_atajo_es_un_si_o_un_no(self):
        # «ok gracias» confirma una acción pendiente (se revisa antes que los atajos) y, sin acción, es el
        # agradecimiento: el atajo «gracias» puede tenerla
        chocan = [(a['id'], f) for a in self.atajos for f in _frases(a) if a['id'] != 'gracias'
                  and f and (campos.es_confirmacion(f) or campos.es_negacion(f))]
        self.assertEqual(chocan, [])

    def test_las_tools_de_los_atajos_existen(self):
        faltan = [(a['id'], a['tool']) for a in self.datos['atajos'] if a.get('tool') and a['tool'] not in tools.TOOLS]
        self.assertEqual(faltan, [])

    def test_cada_consulta_tiene_intencion_o_atajo(self):
        descritas = {i.get('tool') for i in self.datos['intenciones'].values()}
        descritas |= {a.get('tool') for a in self.datos['atajos']}
        # Auxiliares que la IA usa para resolver un nombre a id; nadie las pide así
        internas = {'consultar_banco_memoria', 'confirmar_accion', 'cancelar_accion', 'buscar_actividad', 'buscar_miembro'}
        consultas = {n for n, t in tools.TOOLS.items() if not t.modifica and n not in internas}
        self.assertEqual(sorted(consultas - descritas), [])

    def test_las_intenciones_apuntan_a_tools_y_campos_reales(self):
        malas = []
        for nombre, intencion in self.datos['intenciones'].items():
            if not (tool := intencion.get('tool')):
                continue
            if tool not in tools.TOOLS:
                malas.append((nombre, tool))
                continue
            propiedades = tools.TOOLS[tool].propiedades
            for campo in (*intencion.get('obligatorios', {}), *intencion.get('opcionales', {})):
                if campo.split('.')[0] not in propiedades:
                    malas.append((nombre, campo))
        self.assertEqual(malas, [])

    def test_los_errores_usados_estan_en_el_banco(self):
        for codigo in ('datos_faltantes', 'sin_permiso', 'fuera_de_alcance', 'ia_no_disponible', 'conflicto_horario',
                       'fecha_pasada', 'accion_vencida'):
            self.assertIn(codigo, self.datos['errores'])

    def test_la_lectura_sin_ia_no_contradice_un_atajo(self):
        """Una frase de atajo que también entiende extraer.peticion debe ir a la misma tool."""
        from unittest import mock

        from . import extraer
        distintos = []
        with mock.patch('agente.extraer.buscar_personas', return_value=([], '')), \
                mock.patch('agente.extraer._proyecto', return_value=None):
            for atajo in self.atajos:
                if not atajo.get('tool'):
                    continue
                for frase in atajo.get('frases', []):
                    normal = normalizar(frase)
                    if (leido := extraer.peticion(None, frase, normal)) and leido[0] != atajo['tool']:
                        distintos.append((atajo['id'], frase, leido[0]))
        self.assertEqual(distintos, [])
