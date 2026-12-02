"""Alias de guías: frases nuevas que llevan a una guía, sin contradecir las del código."""
from unittest import mock

from . import guia
from .interprete import normalizar
from .models import AliasGuia
from .test_flujos import Flujos
from .tests import ELIAS, MAURICIO


class AliasGuiaAPI(Flujos):
    def setUp(self):
        super().setUp()
        from usuarios.models import Usuario

        Usuario.objects.filter(pk=ELIAS).update(admin_agente=True)
        self.entrar(ELIAS)

    def crear(self, frase, guia_id):
        return self.client.post('/api/agente/consola/guias/', {'frase': frase, 'guia': guia_id}, format='json')

    def test_crear_listar_editar_y_borrar_alias(self):
        r = self.crear('quiero aprender lo de las juntas', 'calendario')
        self.assertEqual(r.status_code, 201, r.content)
        alias = AliasGuia.objects.get()
        self.assertEqual((alias.frase_normal, alias.guia, alias.activa), ('quiero aprender lo de las juntas',
                                                                         'calendario', True))
        filas = self.client.get('/api/agente/consola/guias/').json()
        self.assertEqual([f['frase'] for f in filas], ['quiero aprender lo de las juntas'])
        self.assertEqual(filas[0]['guia_titulo'], 'Agendar o proponer una reunión')
        r = self.client.patch(f'/api/agente/consola/guias/{alias.pk}/', {'activa': False}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertFalse(AliasGuia.objects.get().activa)
        self.assertEqual(self.client.delete(f'/api/agente/consola/guias/{alias.pk}/').status_code, 204)
        self.assertFalse(AliasGuia.objects.exists())

    def test_no_puede_contradecir_una_guia_del_sistema(self):
        r = self.crear('cómo creo una nueva actividad', 'calendario')
        self.assertEqual(r.status_code, 400, r.content)
        r = self.crear('cómo creo una nueva actividad', 'actividad')
        self.assertEqual(r.status_code, 400, r.content)
        self.assertFalse(AliasGuia.objects.exists())

    def test_la_frase_tiene_que_pedir_una_guia(self):
        r = self.crear('mis actividades', 'actividad')
        self.assertEqual(r.status_code, 400, r.content)
        self.assertIn('guía', r.json()['frase'][0])

    def test_guia_inexistente(self):
        r = self.crear('paso a paso para lo mío', 'no-existe')
        self.assertEqual(r.status_code, 400, r.content)

    def test_solo_admin(self):
        self.entrar(MAURICIO)
        self.assertEqual(self.client.get('/api/agente/consola/guias/').status_code, 403)
        self.assertEqual(self.crear('paso a paso para lo mío', 'calendario').status_code, 403)


class AliasGuiaChat(Flujos):
    def alias(self, frase, guia_id):
        return AliasGuia.objects.create(frase=frase, frase_normal=normalizar(frase), guia=guia_id, activa=True)

    def test_el_alias_responde_la_guia_sin_ia(self):
        self.entrar(ELIAS)
        self.alias('quiero aprender lo de las juntas', 'calendario')
        with mock.patch('agente.chat.ollama') as ia:
            c = self.chat('quiero aprender lo de las juntas', sidebar=1)
        ia.assert_not_called()
        self.assertNotIn('tool', c)
        self.assertIn('Calendario', c['respuesta'])

    def test_el_alias_inactivo_no_se_usa(self):
        self.entrar(ELIAS)
        alias = self.alias('quiero aprender lo de las juntas', 'calendario')
        alias.activa = False
        alias.save(update_fields=['activa'])
        with mock.patch('agente.chat.ollama', return_value=({'role': 'assistant', 'content': 'No sé.'}, 2, 1)):
            c = self.chat('quiero aprender lo de las juntas', sidebar=1)
        self.assertNotIn('Calendario', c['respuesta'])

    def test_el_alias_cuenta_su_uso(self):
        alias = self.alias('quiero aprender lo de las juntas', 'calendario')
        self.assertEqual(guia.buscar('quiero aprender lo de las juntas').id, 'calendario')
        self.assertEqual(AliasGuia.objects.get(pk=alias.pk).usos, 0)
        self.assertEqual(guia.buscar('quiero aprender lo de las juntas', contar=True).id, 'calendario')
        self.assertEqual(AliasGuia.objects.get(pk=alias.pk).usos, 1)

    def test_el_catalogo_incluye_los_alias(self):
        from . import catalogo

        self.alias('quiero aprender lo de las juntas', 'calendario')
        guias = {g['id']: g for g in catalogo.datos()['guias']}
        self.assertIn('quiero aprender lo de las juntas', guias['calendario']['alias'])
