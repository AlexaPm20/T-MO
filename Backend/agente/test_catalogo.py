"""Pruebas del inventario/fuente única del agente (`catalogo.py` y su comando de exportación)."""
import json
import tempfile
from io import StringIO
from pathlib import Path

from django.core.management import call_command

from comun.tests import ApiTestCase

from . import banco, catalogo, tools
from .aprendizaje import ETIQUETAS
from .models import AprendizajeAgente, PreguntaAgente

ELIAS = 1  # cuenta de prueba; no se usan datos de producción


class CatalogoAgente(ApiTestCase):
    def setUp(self):
        super().setUp()
        self.datos = catalogo.datos()

    def test_tools_incluidas_y_conteo_igual_a_tools(self):
        self.assertEqual(len(self.datos['tools']), len(tools.TOOLS))
        self.assertEqual(self.datos['resumen']['tools'], len(tools.TOOLS))
        self.assertEqual({t['nombre'] for t in self.datos['tools']}, set(tools.TOOLS))

        for herramienta in self.datos['tools']:
            self.assertEqual(set(herramienta), {
                'nombre', 'etiqueta', 'etiqueta_personalizada', 'descripcion', 'modifica', 'roles',
                'tipo_peticion', 'rama', 'ensenable', 'argumentos'})
            self.assertTrue(herramienta['rama'])
            for argumento in herramienta['argumentos']:
                self.assertEqual(set(argumento), {'nombre', 'tipo', 'requerido', 'opciones', 'descripcion'})
                self.assertIsInstance(argumento['requerido'], bool)

        actividades = next(t for t in self.datos['tools'] if t['nombre'] == 'consultar_actividades')
        self.assertEqual(actividades['etiqueta'], ETIQUETAS['consultar_actividades'])
        self.assertTrue(actividades['etiqueta_personalizada'])
        limite = next(a for a in actividades['argumentos'] if a['nombre'] == 'limite')
        self.assertEqual((limite['tipo'], limite['opciones'], limite['requerido']), ('numero', None, False))
        estado = next(a for a in actividades['argumentos'] if a['nombre'] == 'estado')
        self.assertEqual(estado['opciones'], ['pendiente', 'en_proceso', 'terminada'])

        reunion = next(t for t in self.datos['tools'] if t['nombre'] == 'preparar_reunion')
        self.assertTrue(reunion['modifica'])
        self.assertEqual(reunion['tipo_peticion'], 'agendar_reunion')
        self.assertEqual(reunion['rama'], 'Automatizar procesos')

        self.assertEqual(sum(self.datos['resumen']['tools_por_rama'].values()), len(tools.TOOLS))

    def test_guias_con_id_titulo_patron_pasos_y_variante(self):
        guias = {g['id']: g for g in self.datos['guias']}
        self.assertEqual(len(guias), len(self.datos['guias']))
        self.assertIn('reporte', guias)
        self.assertIn('minuta', guias)
        for id_, texto in (('reporte', 'Nuevo reporte'), ('minuta', 'Nueva minuta')):
            self.assertTrue(guias[id_]['titulo'])
            self.assertTrue(guias[id_]['coincidencia'])
            self.assertIn(texto, guias[id_]['guia'])
            self.assertGreater(len(guias[id_]['guia']), 80)
            self.assertFalse(guias[id_]['tiene_variante_miembro'])
            self.assertIsNone(guias[id_]['permiso_miembro'])
        self.assertIn('1.', guias['reporte']['guia'])  # la guía de reporte trae pasos numerados
        self.assertIn('Publicar para el equipo', guias['minuta']['guia'])
        self.assertTrue(guias['invitar']['tiene_variante_miembro'])
        self.assertFalse(guias['invitar']['permiso_miembro'])
        self.assertIn('Solo un líder', guias['invitar']['variante_miembro'])
        self.assertTrue(guias['calendario']['tiene_variante_miembro'])
        self.assertTrue(guias['calendario']['permiso_miembro'])
        self.assertIn('Proponer reunión', guias['calendario']['variante_miembro'])

    def test_atajos_y_dinamicas_completos(self):
        fuente = banco.banco()
        self.assertEqual(len(self.datos['atajos']), len(fuente['atajos']))
        self.assertEqual(self.datos['resumen']['atajos'], len(fuente['atajos']))
        for exportado, original in zip(self.datos['atajos'], fuente['atajos']):
            for clave in ('id', 'texto', 'frases', 'tool', 'argumentos'):
                self.assertIn(clave, exportado)
            self.assertEqual(exportado['id'], original['id'])
        atajos = {a['id']: a for a in self.datos['atajos']}
        self.assertIn('mis_actividades', atajos)
        self.assertEqual(atajos['mis_actividades']['tool'], 'consultar_actividades')
        self.assertIn('respuesta', atajos['solo_consultar_documentos'])  # respuesta fija conservada

        self.assertEqual(self.datos['dinamicas'], fuente['dinamicas'])
        self.assertEqual(self.datos['resumen']['dinamicas'], len(fuente['dinamicas']))
        self.assertIn('terminar_actividad', self.datos['dinamicas'])

    def test_aprendidas_activas_e_inactivas_con_origen_y_canal(self):
        pregunta_web = PreguntaAgente.objects.create(
            usuario_id=ELIAS, mensaje='consulta de prueba del catálogo', via=PreguntaAgente.Via.HERRAMIENTA,
            canal=PreguntaAgente.Canal.WEB, tool='consultar_actividades')
        activa = AprendizajeAgente.objects.create(
            frase='consulta de prueba del catálogo', frase_normal='consulta de prueba del catalogo',
            tool='consultar_actividades', argumentos={'estado': 'pendiente'}, tipo=AprendizajeAgente.Tipo.CONSULTA,
            origen=AprendizajeAgente.Origen.LIKE, pregunta=pregunta_web, creada_por_id=ELIAS, activa=True)
        AprendizajeAgente.objects.create(
            frase='variante de prueba del catálogo', frase_normal='variante de prueba del catalogo',
            tool='consultar_actividades', argumentos={'estado': 'pendiente'}, tipo=AprendizajeAgente.Tipo.CONSULTA,
            origen=AprendizajeAgente.Origen.VARIANTE, madre=activa, creada_por_id=ELIAS, activa=False)

        pregunta_consola = PreguntaAgente.objects.create(
            usuario_id=ELIAS, mensaje='consulta inactiva del catálogo', via=PreguntaAgente.Via.HERRAMIENTA,
            canal=PreguntaAgente.Canal.CONSOLA, tool='consultar_vencimientos')
        inactiva = AprendizajeAgente.objects.create(
            frase='consulta inactiva del catálogo', frase_normal='consulta inactiva del catalogo',
            tool='consultar_vencimientos', argumentos={'semana': True}, tipo=AprendizajeAgente.Tipo.CONSULTA,
            origen=AprendizajeAgente.Origen.CONSOLA, pregunta=pregunta_consola, creada_por_id=ELIAS, activa=False)

        datos = catalogo.datos()
        por_id = {a['id']: a for a in datos['aprendidas']}
        exportada = por_id[activa.pk]
        self.assertTrue(exportada['activa'])
        self.assertEqual(exportada['origen'], 'like')
        self.assertEqual(exportada['canal'], 'web')
        self.assertEqual(exportada['variantes'], 1)
        self.assertEqual(exportada['creada_por']['id'], ELIAS)
        self.assertTrue(exportada['fecha'])
        self.assertEqual(exportada['argumentos'], {'estado': 'pendiente'})
        variante = next(a for a in datos['aprendidas'] if a['madre'] == activa.pk)
        self.assertFalse(variante['activa'])
        self.assertIsNone(variante['canal'])
        self.assertTrue(variante['por_revisar'])
        desactivada = por_id[inactiva.pk]
        self.assertFalse(desactivada['activa'])
        self.assertEqual(desactivada['origen'], 'consola')
        self.assertEqual(desactivada['canal'], 'consola')
        self.assertEqual(desactivada['pregunta'], pregunta_consola.pk)
        self.assertGreaterEqual(datos['resumen']['aprendidas']['inactivas'], 2)

    def test_json_serializa_y_el_comando_produce_json_valido(self):
        texto = json.dumps(self.datos, ensure_ascii=False)
        self.assertIn('ó', texto)  # el catálogo tiene textos en español

        salida = StringIO()
        call_command('exportar_catalogo_agente', stdout=salida)
        datos_stdout = json.loads(salida.getvalue())
        self.assertEqual(set(datos_stdout), {
            'version_catalogo', 'version', 'generado_en', 'entorno', 'resumen', 'tools', 'atajos', 'dinamicas',
            'guias', 'aprendidas', 'limites', 'notas'})
        self.assertEqual(len(datos_stdout['tools']), len(tools.TOOLS))

        with tempfile.TemporaryDirectory() as carpeta:
            archivo = Path(carpeta) / 'catalogo.json'
            call_command('exportar_catalogo_agente', '--json', str(archivo), stdout=StringIO())
            contenido = archivo.read_text(encoding='utf-8')
            self.assertIn('ó', contenido)
            self.assertNotIn('\\u00f3', contenido)  # ensure_ascii=False
            datos_archivo = json.loads(contenido)
            self.assertEqual(datos_archivo['resumen']['tools'], len(tools.TOOLS))
            self.assertEqual(datos_archivo['version'], banco.banco().get('version'))

    def test_limites_y_notas_no_presentan_capacidades_retiradas(self):
        codigos = {limite['codigo'] for limite in self.datos['limites']}
        self.assertTrue({'crear_reporte', 'crear_minuta', 'invitar_personas', 'retirar_personas', 'subir_archivos',
                         'usar_plantillas'} <= codigos)
        self.assertTrue(any('producción' in nota for nota in self.datos['notas']))
        self.assertEqual(self.datos['entorno']['tipo'], 'instantanea')
