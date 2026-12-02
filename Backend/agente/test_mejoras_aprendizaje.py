"""Pruebas del plan para que Tmo-T AI aprenda de verdad (docs/plan-aprendizaje-agente/PLAN.md), una clase por etapa."""
from io import StringIO

from django.core.management import call_command

from . import tests as base
from .interprete import normalizar
from .models import AprendizajeAgente, PreguntaAgente, RespuestaBanco

ELIAS, MAURICIO = base.ELIAS, base.MAURICIO


def frase(texto, tool='consultar_reuniones', argumentos=None, tipo='consulta', origen='consola', activa=True):
    return AprendizajeAgente.objects.create(frase=texto, frase_normal=normalizar(texto), tool=tool,
                                            argumentos=argumentos if argumentos is not None else {}, tipo=tipo,
                                            origen=origen, activa=activa, variantes_generadas=True)


def banco(pregunta, respuesta):
    return RespuestaBanco.objects.create(pregunta=pregunta, pregunta_normal=normalizar(pregunta), respuesta=respuesta)


# ===================== Etapa 0: medir y revisar =====================

class Etapa0MedirYRevisar(base.AprendizajeTestCase):
    def test_medir_cuenta_lo_resuelto_sin_ia(self):
        from .revision import medir

        PreguntaAgente.objects.all().delete()
        for via in ('atajo', 'atajo', 'ia', 'fuera'):
            PreguntaAgente.objects.create(usuario_id=ELIAS, mensaje='hola', respuesta='x', via=via, canal='web')
        m = medir(30)
        self.assertEqual((m['total'], m['sin_ia'], m['con_ia'], m['sin_respuesta']), (4, 2, 1, 1))
        self.assertEqual(m['porcentaje_sin_ia'], 50.0)
        salida = StringIO()
        call_command('medir_agente', stdout=salida)
        self.assertIn('Sin IA: 2 (50.0 %)', salida.getvalue())

    def test_revisar_encuentra_fechas_fijas_errores_de_transcripcion_y_banco_sospechoso(self):
        from .revision import revisar

        frase('y esta semana?', argumentos={'desde': 'hoy', 'hasta': '2026-11-27'})
        frase('Manda un aviso.', tool='preparar_aviso', tipo='intencion', argumentos=None)
        frase('Amanda un aviso.', tool='preparar_aviso', tipo='intencion', argumentos=None)
        frase('Agrega una nueva actividad', tool='preparar_asignar_actividad', tipo='intencion', argumentos=None)
        frase('Hazme una nueva actividad', tool='preparar_asignar_actividad', tipo='intencion', argumentos=None)
        banco('Que onda_', 'Hola')
        banco('Qué actividades tengo pendientes', 'Tienes 3 sin terminar')
        tipos = {(h['tipo'], h['texto']) for h in revisar()}
        self.assertIn(('fecha_fija', 'y esta semana?'), tipos)
        self.assertIn(('duplicado', 'Amanda un aviso.'), tipos)
        self.assertIn(('banco_signos', 'Que onda_'), tipos)
        self.assertIn(('banco_caduca', 'Qué actividades tengo pendientes'), tipos)
        # Dos formas distintas de pedir lo mismo no son un error de transcripción
        self.assertNotIn(('duplicado', 'Hazme una nueva actividad'), tipos)

    def test_revisar_no_cambia_nada(self):
        frase('Amanda un aviso.', tool='preparar_aviso', tipo='intencion', argumentos=None)
        antes = list(AprendizajeAgente.objects.values_list('id', 'activa'))
        call_command('revisar_aprendizaje', stdout=StringIO())
        self.assertEqual(list(AprendizajeAgente.objects.values_list('id', 'activa')), antes)


# ===================== Etapa 1: orden, comparación flexible y que se note =====================

class Etapa1OrdenYLimpieza(base.AprendizajeTestCase):
    def setUp(self):
        super().setUp()
        from usuarios.models import Usuario

        Usuario.objects.filter(pk=ELIAS).update(admin_agente=True)
        self.entrar(ELIAS)

    def test_el_atajo_del_sistema_gana_al_banco(self):
        from .banco import banco as banco_memoria

        atajo = banco_memoria()['atajos'][0]['texto']
        banco(atajo, 'Respuesta fija de la consola')
        c = self.chat(atajo)
        self.assertNotEqual(c['respuesta'], 'Respuesta fija de la consola')
        self.assertEqual(c.get('atajo'), 'resumen', c)

    def test_el_atajo_del_sistema_gana_a_la_aprendida(self):
        from .banco import banco as banco_memoria

        atajo = banco_memoria()['atajos'][0]['texto']
        frase(atajo, tool='leer_avisos')
        c = self.chat(atajo)
        self.assertEqual(c.get('atajo'), 'resumen', c)

    def test_el_banco_gana_a_la_aprendida_si_el_sistema_no_la_conoce(self):
        banco('consulta rara de prueba', 'Respuesta del banco')
        frase('consulta rara de prueba', tool='leer_avisos')
        c = self.chat('consulta rara de prueba')
        self.assertEqual(c['respuesta'], 'Respuesta del banco')
        self.assertEqual(PreguntaAgente.objects.latest('id').via, 'banco')

    def test_la_aprendida_funciona_si_el_sistema_no_la_conoce(self):
        frase('mi frase unica de prueba', tool='leer_avisos')
        c = self.chat('mi frase unica de prueba')
        self.assertEqual(c.get('tool'), 'leer_avisos', c)

    def test_el_banco_funciona_si_el_sistema_no_lo_conoce(self):
        banco('pregunta rara de prueba', 'Respuesta del banco')
        c = self.chat('pregunta rara de prueba')
        self.assertEqual(c['respuesta'], 'Respuesta del banco')

    def test_el_banco_no_depende_de_signos_ni_espacios(self):
        banco('precio_final', 'Precio final')
        banco('2 + 2', '4')
        self.assertEqual(self.chat('precio final')['respuesta'], 'Precio final')
        self.assertEqual(self.chat('2+2')['respuesta'], '4')

    def test_lo_aprendido_no_depende_de_signos(self):
        from . import aprendizaje

        aprendida = frase('mis juntas_')
        self.assertEqual(aprendizaje.buscar('mis juntas'), aprendida)

    def test_un_saludo_con_pregunta_pendiente_repite_la_pregunta(self):
        contexto = {'pendiente': {'tool': 'preparar_reunion', 'argumentos': {}, 'falta': 'proyecto'},
                    'ultima': '¿De cuál proyecto?'}
        c = self.chat('hola', contexto)
        self.assertIn('¿De cuál proyecto?', c['respuesta'])
        self.assertNotIn('No entendí', c['respuesta'])

    def test_una_intencion_aprendida_queda_como_aprendida_en_el_registro(self):
        aprendida = frase('hazme el mandado', tool='preparar_reunion', tipo='intencion', argumentos=None)
        self.chat('hazme el mandado')
        self.assertEqual(PreguntaAgente.objects.latest('id').via, 'aprendida')
        aprendida.refresh_from_db()
        self.assertEqual(aprendida.usos, 1)

    def test_las_fechas_se_aprenden_relativas(self):
        from datetime import timedelta

        from django.utils import timezone

        from .aprendizaje import fecha_relativa
        from .tools import leer_fecha

        hoy = timezone.localdate()
        self.assertEqual(fecha_relativa(hoy.isoformat()), 'hoy')
        self.assertEqual(fecha_relativa((hoy + timedelta(days=1)).isoformat()), 'mañana')
        en_tres = hoy + timedelta(days=3)
        self.assertEqual(leer_fecha(fecha_relativa(en_tres.isoformat()), 'hasta'), en_tres)
        lejana = (hoy + timedelta(days=40)).isoformat()
        self.assertEqual(fecha_relativa(lejana), lejana)
        self.assertEqual(fecha_relativa('hoy'), 'hoy')

    def test_aprender_guarda_la_fecha_relativa(self):
        from django.utils import timezone

        from . import aprendizaje

        aprendida = aprendizaje.aprender('y hoy?', 'consultar_reuniones', {'desde': timezone.localdate().isoformat()},
                                         AprendizajeAgente.Origen.CONSOLA)
        self.assertEqual(aprendida.argumentos, {'desde': 'hoy'})

    def test_borrar_varias_frases_y_revision_solo_para_quien_administra(self):
        a, b, c = frase('uno uno'), frase('dos dos'), frase('tres tres')
        r = self.client.post('/api/agente/consola/aprendizaje/borrar/', {'ids': [a.pk, b.pk]}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(list(AprendizajeAgente.objects.values_list('id', flat=True)), [c.pk])
        self.assertEqual(self.client.post('/api/agente/consola/aprendizaje/borrar/', {'ids': []}, format='json').status_code, 400)
        self.assertEqual(self.client.get('/api/agente/consola/aprendizaje/revision/').status_code, 200)
        self.entrar(MAURICIO)
        self.assertEqual(self.client.post('/api/agente/consola/aprendizaje/borrar/', {'ids': [c.pk]}, format='json').status_code, 403)
        self.assertEqual(self.client.get('/api/agente/consola/aprendizaje/revision/').status_code, 403)

    def test_el_banco_avisa_si_la_respuesta_tiene_datos_que_cambian(self):
        banco('qué tengo pendiente', 'Tienes 3 actividades sin terminar')
        banco('hola', '¡Hola!')
        filas = {f['pregunta']: f for f in self.client.get('/api/agente/consola/banco/').json()}
        self.assertTrue(filas['qué tengo pendiente']['advertencia'])
        self.assertIsNone(filas['hola']['advertencia'])
