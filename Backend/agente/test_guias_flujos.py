"""Pruebas de las guías manuales y del reconocimiento de frases naturales en `guia.py`."""
from django.test import SimpleTestCase

from . import catalogo, guia
from .interprete import normalizar


class GuiasFlujos(SimpleTestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        guia.repositorio.cache_clear()
        cls.guias = {g['id']: g for g in catalogo._guias()}

    def tema(self, frase):
        return guia.buscar(normalizar(frase))

    def test_frases_naturales_llegan_a_la_guia_correcta(self):
        casos = {
            'quiero invitar a una persona al proyecto': 'invitar',
            'necesito reportar un incidente': 'incidente',
            'ayudame a entregar una actividad': 'entregables',
            'dame los pasos para crear un reporte': 'reporte',
            'explicame como se agenda una reunion': 'calendario',
            'donde veo las minutas': 'minuta',
            'quien puede crear actividades': 'actividad',
            'necesito salir del proyecto': 'retirar',
            'quiero personalizar mi agente': 'oficina',
            'como reenvio una invitacion': 'reenviar_invitacion',
            'como cancelo una invitacion': 'reenviar_invitacion',
            'donde veo mis invitaciones': 'ver_invitaciones',
            'como acepto una invitacion': 'aceptar_invitacion',
            'como apruebo una propuesta de reunion': 'aprobar_reunion',
            'como termino una reunion': 'terminar_reunion',
            'como edito una reunion': 'reprogramar_reunion',
            'como registro un gasto': 'presupuesto',
            'como creo un equipo': 'areas_equipos',
            'como cambio mi foto': 'perfil',
            'como configuro el m5stack': 'dispositivo',
            'como entro a la consola': 'consola',
            'quiero que me expliques como invitar a alguien': 'invitar',
            'me ayudas a crear un reporte': 'reporte',
            'necesito los pasos para crear una minuta': 'minuta',
            'quien puede invitarme': 'invitar',
            'necesito saber quien puede invitar': 'invitar',
            'que pasos sigo para invitar a alguien': 'invitar',
        }
        for frase, id_ in casos.items():
            with self.subTest(frase=frase):
                tema = self.tema(frase)
                self.assertIsNotNone(tema, f'«{frase}» no llegó a ninguna guía')
                self.assertEqual(tema.guia, self.guias[id_]['guia'])

    def test_preguntas_de_datos_no_se_confunden_con_guias(self):
        casos = [
            'que actividades tengo',
            'que tareas tengo pendientes',
            'cuales son mis actividades',
            'cuando vence mi actividad',
            'dime que actividades tengo',
            'muestrame mis reportes',
            'quiero ver mis actividades',
            'necesito consultar mis gastos',
            'cuantos incidentes hay',
            'que reportes hay',
            'cuantas minutas hay',
            'como va el presupuesto',
            'que invitaciones tengo',
            'tengo invitaciones pendientes',
            'necesito saber quien es el lider',
        ]
        for frase in casos:
            with self.subTest(frase=frase):
                self.assertIsNone(self.tema(frase), f'«{frase}» se tomó como guía')

    def test_definiciones_siguen_siendo_guias(self):
        for frase, id_ in {'que es un reporte': 'reporte', 'que son las minutas': 'minuta'}.items():
            with self.subTest(frase=frase):
                tema = self.tema(frase)
                self.assertIsNotNone(tema)
                self.assertEqual(tema.guia, self.guias[id_]['guia'])

    def test_reporte_y_minuta_tienen_etiquetas_reales_y_no_los_crea_el_agente(self):
        reporte = self.guias['reporte']['guia']
        for texto in ('Nuevo reporte', 'Plantilla', 'Título', 'Descripción corta', 'Equipo',
                      'Publicar para el equipo', 'Editar', 'Guardar cambios', 'Eliminar',
                      'Ver y comentar', 'Comentar', 'PDF', 'Descargar PDF'):
            self.assertIn(texto, reporte)
        self.assertIn('Tmo-T AI no crea ni publica reportes', reporte)

        minuta = self.guias['minuta']['guia']
        for texto in ('Nueva minuta', 'Plantilla', 'Título', 'Equipo', 'Fecha de la reunión', 'Reunión',
                      'Publicar para el equipo', 'Editar', 'Guardar cambios', 'Eliminar', 'Descargar PDF'):
            self.assertIn(texto, minuta)
        self.assertIn('Tmo-T AI no crea ni publica minutas', minuta)
        self.assertIn('aprobadas', minuta)

        for texto in (reporte, minuta):
            bajo = texto.lower()
            for prohibido in ('tmo-t ai crea', 'el agente crea', 'puedo crear un reporte', 'puedo crear una minuta'):
                self.assertNotIn(prohibido, bajo)

    def test_actividades_solo_las_crea_un_lider_y_el_miembro_no_las_propone(self):
        actividad = self.guias['actividad']
        for texto in ('Nueva actividad', 'Título', 'Descripción', 'Fecha de inicio', 'Fecha límite',
                      'Responsable', 'Área de trabajo', 'Prioridad', 'Crear actividad', 'Editar', 'Eliminar'):
            self.assertIn(texto, actividad['guia'])
        self.assertTrue(actividad['tiene_variante_miembro'])
        self.assertTrue(actividad['permiso_miembro'])
        variante = actividad['variante_miembro']
        self.assertIn('no puedes crear', variante)
        self.assertIn('Pídele a un líder', variante)
        self.assertNotIn('puedes proponer', variante.lower())
        self.assertNotIn('preparar una propuesta', variante.lower())

    def test_invitar_es_solo_del_lider_y_el_miembro_pide_directo(self):
        invitar = self.guias['invitar']
        self.assertIn('Personas del proyecto', invitar['guia'])
        self.assertIn('Enviar invitación', invitar['guia'])
        self.assertIn('14 días', invitar['guia'])
        self.assertFalse(invitar['permiso_miembro'])
        variante = invitar['variante_miembro']
        self.assertIn('Solo un líder', variante)
        self.assertIn('Pídeselo directamente a un líder', variante)
        self.assertIn('no envía invitaciones', variante)
        self.assertNotIn('preparar', variante.lower())
        self.assertNotIn('propuesta', variante.lower())

    def test_reuniones_cubren_agendar_proponer_aprobar_reprogramar_y_terminar(self):
        calendario = self.guias['calendario']
        for texto in ('Agendar reunión', 'Título', 'Fecha', 'Hora', 'Modalidad', 'Participantes', 'Notas'):
            self.assertIn(texto, calendario['guia'])
        self.assertTrue(calendario['permiso_miembro'])
        self.assertIn('Proponer reunión', calendario['variante_miembro'])
        self.assertIn('Enviar propuesta', calendario['variante_miembro'])
        self.assertIn('RSVP', calendario['guia'])
        self.assertIn('No hay opción para cancelarla', calendario['guia'])

        aprobar = self.guias['aprobar_reunion']['guia']
        for texto in ('Reuniones por aprobar', 'Aprobar', 'Rechazar', 'Mis propuestas'):
            self.assertIn(texto, aprobar)

        reprogramar = self.guias['reprogramar_reunion']['guia']
        for texto in ('Editar', 'Fecha', 'Hora', 'Guardar cambios', 'No hay opción para cancelarla'):
            self.assertIn(texto, reprogramar)

        terminar = self.guias['terminar_reunion']
        for texto in ('Reuniones de hoy', 'Terminar', 'aprobada'):
            self.assertIn(texto, terminar['guia'])
        self.assertFalse(terminar['permiso_miembro'])
        self.assertIn('Solo un líder', terminar['variante_miembro'])

    def test_archivos_incidentes_presupuesto_y_administracion(self):
        archivos = self.guias['archivos']['guia']
        for texto in ('Tu trabajo', 'Archivos y enlaces', 'Editar proyecto', '10 MB', 'No se sube nada'):
            self.assertIn(texto, archivos)
        self.assertIn('no sube archivos', archivos)

        incidente = self.guias['incidente']
        for texto in ('Reportar incidente', 'Evidencia', 'obligatoria', '10 MB',
                      'Archivar/Desarchivar', 'Adjuntar evidencia'):
            self.assertIn(texto, incidente['guia'])
        self.assertIn('Cambiar el estado y archivar son acciones de un líder', incidente['variante_miembro'])

        presupuesto = self.guias['presupuesto']
        for texto in ('Registrar gasto', 'Concepto', 'Monto', 'Categoría', 'Fecha del gasto',
                      'no puede ser futura', 'Evidencia', 'Archivar', 'No se puede editar ni eliminar'):
            self.assertIn(texto, presupuesto['guia'])
        self.assertIn('reservados a los líderes', presupuesto['variante_miembro'])

        areas = self.guias['areas_equipos']
        for texto in ('Áreas de trabajo', 'Equipos', 'Personas del proyecto', 'un solo equipo'):
            self.assertIn(texto, areas['guia'])
        self.assertIn('Solo un líder', areas['variante_miembro'])

        retirar = self.guias['retirar']
        self.assertIn('Quitar', retirar['guia'])
        self.assertIn('actividades activas', retirar['guia'])
        self.assertIn('Aprobar salida', retirar['guia'])
        self.assertIn('Pedir salir del proyecto', retirar['variante_miembro'])
        self.assertIn('Pedir salida', retirar['variante_miembro'])

    def test_perfil_oficina_dispositivo_proyecto_y_notificaciones(self):
        perfil = self.guias['perfil']['guia']
        for texto in ('Mi perfil', '5 MB', 'Correo', 'no se puede cambiar', 'Cambiar contraseña', '8 caracteres'):
            self.assertIn(texto, perfil)

        oficina = self.guias['oficina']['guia']
        for texto in ('Oficina', 'Personalizar mi agente', 'no cambia tu nombre, tu rol ni tus permisos'):
            self.assertIn(texto, oficina)

        dispositivo = self.guias['dispositivo']['guia']
        for texto in ('Agente → Chat', 'Mis dispositivos', 'Web Serial', 'Chrome o Edge'):
            self.assertIn(texto, dispositivo)

        proyecto = self.guias['proyecto']['guia']
        for texto in ('Nuevo proyecto', 'Información general', 'Archivos y enlaces', 'Crear proyecto', 'no se eliminan'):
            self.assertIn(texto, proyecto)

        avisos = self.guias['avisos']['guia']
        for texto in ('Notificaciones', 'No leídas', 'Tipo', 'Marcar todas como leídas'):
            self.assertIn(texto, avisos)

    def test_todas_las_guias_tienen_estructura_completa(self):
        self.assertTrue(self.guias)
        for id_, guia_ in self.guias.items():
            with self.subTest(id=id_):
                self.assertTrue(guia_['titulo'])
                self.assertTrue(guia_['coincidencia'])
                self.assertTrue(guia_['guia'])
                self.assertGreater(len(guia_['guia']), 20)
                if guia_['tiene_variante_miembro']:
                    self.assertTrue(guia_['variante_miembro'])
