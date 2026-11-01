from types import SimpleNamespace
from unittest.mock import patch

from django.test import SimpleTestCase
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.test import APIRequestFactory

from .dispositivo import AutenticacionDispositivo, LatidoView, PendientesDispositivoView, huella


class CredencialesDispositivoTests(SimpleTestCase):
    def setUp(self):
        self.factory = APIRequestFactory()
        self.auth = AutenticacionDispositivo()

    def test_hash_determinista_no_guarda_secreto(self):
        self.assertEqual(len(huella('a' * 64)), 64)
        self.assertNotEqual(huella('a' * 64), 'a' * 64)
        self.assertNotEqual(huella('a' * 64), huella('b' * 64))

    def test_credenciales_ajenas_y_malformadas(self):
        self.assertIsNone(self.auth.authenticate(self.factory.get('/', HTTP_AUTHORIZATION='Bearer web-jwt')))
        for valor in ('Device', 'Device corto', 'Device uno dos'):
            with self.subTest(valor=valor), self.assertRaises(AuthenticationFailed):
                self.auth.authenticate(self.factory.get('/', HTTP_AUTHORIZATION=valor))

    @patch('agente.dispositivo.Agente.objects.select_related')
    def test_identidad_se_obtiene_del_token(self, select):
        usuario = SimpleNamespace(is_active=True, pk=8)
        agente = SimpleNamespace(usuario=usuario)
        select.return_value.filter.return_value.first.return_value = agente
        resultado = self.auth.authenticate(self.factory.get('/?usuario=999', HTTP_AUTHORIZATION='Device ' + 'a' * 64))
        self.assertEqual(resultado, (usuario, agente))
        select.return_value.filter.assert_called_once_with(credencial_hash=huella('a' * 64))

    @patch('agente.dispositivo.Agente.objects.select_related')
    def test_revocado_y_usuario_inactivo_son_rechazados(self, select):
        for agente in (None, SimpleNamespace(usuario=SimpleNamespace(is_active=False))):
            select.return_value.filter.return_value.first.return_value = agente
            with self.assertRaises(AuthenticationFailed):
                self.auth.authenticate(self.factory.get('/', HTTP_AUTHORIZATION='Device ' + 'a' * 64))

    def test_rutas_no_aceptan_sesion_web_ni_anonimo(self):
        for vista in (LatidoView, PendientesDispositivoView):
            request = self.factory.get('/', HTTP_AUTHORIZATION='Bearer web-jwt')
            self.assertEqual(vista.as_view()(request).status_code, 401)
