"""Variantes por revisar, coincidencias sin importar los espacios y el historial corto de la voz."""
import json
from unittest import mock

from usuarios.models import Usuario

from .interprete import normalizar
from . import tests as base
from .models import Agente, AprendizajeAgente

ELIAS, MAURICIO = base.ELIAS, base.MAURICIO

RUTA = '/api/agente/consola/aprendizaje/'


def frase(texto, origen='like', madre=None, activa=True, tool='consultar_reuniones'):
    return AprendizajeAgente.objects.create(frase=texto, frase_normal=normalizar(texto), tool=tool, argumentos={},
                                            tipo='consulta', origen=origen, madre=madre, activa=activa,
                                            variantes_generadas=True)


class VariantesPorRevisar(base.AprendizajeTestCase):
    def setUp(self):
        super().setUp()
        Usuario.objects.filter(pk=ELIAS).update(admin_agente=True)
        self.madre = frase('Mis juntas')
        self.variantes = [frase(t, 'variante', self.madre, activa=False) for t in ('mis reuniones próximas', 'qué juntas tengo')]
        self.entrar(ELIAS)

    def test_las_variantes_nuevas_quedan_inactivas(self):
        from . import aprendizaje

        nueva = frase('Juntas de la semana')
        AprendizajeAgente.objects.filter(pk=nueva.pk).update(variantes_generadas=False)
        respuesta = ({'role': 'assistant', 'content': json.dumps(['Enséñame las juntas que siguen'])}, 1, 1)
        with mock.patch('agente.aprendizaje.puente.pedir', return_value=respuesta):
            self.assertEqual(aprendizaje.generar_variantes(nueva), 1)
        variante = AprendizajeAgente.objects.get(madre=nueva)
        self.assertFalse(variante.activa)
        self.assertIsNone(aprendizaje.buscar('enseñame las juntas que siguen'))
        fila = next(f for f in self.client.get(RUTA).json() if f['id'] == variante.pk)
        self.assertTrue(fila['por_revisar'])

    def test_activar_la_madre_no_aprueba_y_desactivarla_apaga(self):
        ruta = f'{RUTA}{self.madre.pk}/'
        aprobada = self.variantes[0]
        r = self.client.patch(f'{RUTA}{aprobada.pk}/', {'activa': True}, format='json')
        self.assertEqual((r.status_code, r.json()['activa'], r.json()['por_revisar']), (200, True, False))

        self.assertEqual(self.client.patch(ruta, {'activa': False}, format='json').status_code, 200)
        self.assertFalse(AprendizajeAgente.objects.filter(activa=True).exists())

        self.assertEqual(self.client.patch(ruta, {'activa': True}, format='json').status_code, 200)
        self.assertEqual(list(AprendizajeAgente.objects.filter(activa=True)), [self.madre])

    def test_filtro_por_revisar(self):
        self.client.patch(f'{RUTA}{self.variantes[0].pk}/', {'activa': True}, format='json')
        lista = self.client.get(RUTA).json()
        self.assertEqual({f['frase']: f['por_revisar'] for f in lista},
                         {'Mis juntas': False, 'mis reuniones próximas': False, 'qué juntas tengo': True})
        pendientes = self.client.get(RUTA + '?por_revisar=1').json()
        self.assertEqual([f['frase'] for f in pendientes], ['qué juntas tengo'])
        self.assertEqual(len(self.client.get(RUTA + '?por_revisar=').json()), 3)


class SinImportarEspacios(base.AprendizajeTestCase):
    def test_atajo_sin_espacios(self):
        from . import banco, sugerencias

        usuario = Usuario.objects.get(pk=MAURICIO)
        atajo = next(a for a in banco.banco()['atajos'] if ' ' in sugerencias._limpio(a['texto'])
                     and sugerencias._tipo(a) != 'completar' and 'miembro' in a.get('roles', ['lider', 'miembro']))
        esperado = sugerencias.atajo_de_texto(usuario, atajo['texto'])
        self.assertIsNotNone(esperado)
        limpio = sugerencias._limpio(atajo['texto'])
        pegado = limpio.replace(' ', '', 1)
        self.assertEqual(sugerencias.atajo_de_texto(usuario, pegado), esperado)
        self.assertEqual(sugerencias.atajo_de_texto(usuario, limpio.replace(' ', ''), exacto=True), esperado)
        self.assertIsNone(sugerencias.atajo_de_texto(usuario, limpio.replace(' ', '') + 'zz'))

    def test_frase_aprendida_sin_espacios(self):
        from . import aprendizaje

        juntas = frase('que chamba tengo', tool='consultar_actividades')
        pegada = frase('misjuntas hoy')
        self.assertEqual(aprendizaje.buscar('¿Qué chambatengo?'), juntas)
        self.assertEqual(aprendizaje.buscar('quechamba tengo'), juntas)
        self.assertEqual(aprendizaje.buscar('mis juntas hoy'), pegada)
        self.assertIsNone(aprendizaje.buscar('que chamba tengo hoy'))
        AprendizajeAgente.objects.filter(pk=juntas.pk).update(activa=False)
        self.assertIsNone(aprendizaje.buscar('que chambatengo'))

    def test_el_chat_responde_sin_ia(self):
        frase('que chamba tengo', tool='consultar_actividades')
        self.entrar(MAURICIO)
        with mock.patch('agente.chat.ollama') as ia:
            self.assertEqual(self.chat('que chambatengo')['tool'], 'consultar_actividades')
        ia.assert_not_called()


class HistorialCortoDeVoz(base.ToolsTestCase):
    # Mismo arranque que base.VozDispositivo, sin heredar (y repetir) sus pruebas
    AUDIO = base.VozDispositivo.AUDIO
    PREGUNTA = base.VozDispositivo.PREGUNTA
    enviar = base.VozDispositivo.enviar

    def setUp(self):
        super().setUp()
        from django.core.cache import cache
        from rest_framework.test import APIClient

        cache.clear()
        agente = Agente.objects.get(pk=1)
        clave = agente.generar_clave()
        agente.save(update_fields=['clave_hash'])
        self.esp = APIClient()
        self.esp.credentials(HTTP_AUTHORIZATION=f'Dispositivo {agente.identificador_dispositivo}:{clave}')

    def test_la_voz_manda_solo_dos_turnos(self):
        from . import chat

        real = chat.conversar_web
        historiales = []

        def espia(*args, **kwargs):
            historiales.append(kwargs.get('historial'))
            return real(*args, **kwargs)

        with mock.patch('agente.voz.transcribir', return_value=self.PREGUNTA), \
                mock.patch('agente.chat.conversar_web', side_effect=espia):
            for _ in range(4):
                self.assertEqual(self.enviar().status_code, 200)
        self.assertEqual([len(h) for h in historiales], [0, 2, 4, 4])

    def test_la_web_sigue_con_seis_turnos(self):
        from . import conversaciones
        from .models import ConversacionAgente

        usuario = Usuario.objects.get(pk=ELIAS)
        conversacion = ConversacionAgente.objects.create(usuario=usuario, titulo='Web')
        for i in range(8):
            conversacion.turnos.create(mensaje=f'pregunta {i}', resultado={'respuesta': f'respuesta {i}'})
        with mock.patch('agente.chat.conversar_web', return_value={'respuesta': 'ok', 'contexto': {}}) as conversar:
            conversaciones.responder(usuario, conversacion.pk, 'otra', None)
        self.assertEqual(len(conversar.call_args.kwargs['historial']), 12)
