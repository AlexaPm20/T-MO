from types import SimpleNamespace
from unittest.mock import Mock

from django.test import SimpleTestCase
from rest_framework.exceptions import PermissionDenied

from .views import ComentarioViewSet


class ModeracionComentariosTests(SimpleTestCase):
    def test_autores_y_lider_pueden_eliminar(self):
        for usuario_id, lider in ((1, False), (2, False), (3, True)):
            with self.subTest(usuario=usuario_id):
                comentario = SimpleNamespace(usuario_id=1, actividad=SimpleNamespace(creado_por_id=2),
                                             reporte=None, minuta=None, delete=Mock())
                vista = ComentarioViewSet()
                vista.request = SimpleNamespace(user=SimpleNamespace(pk=usuario_id, es_lider=lider))
                vista.perform_destroy(comentario)
                comentario.delete.assert_called_once()

    def test_otro_miembro_no_puede_eliminar(self):
        comentario = SimpleNamespace(usuario_id=1, actividad=None, reporte=SimpleNamespace(creado_por_id=2),
                                     minuta=None, delete=Mock())
        vista = ComentarioViewSet()
        vista.request = SimpleNamespace(user=SimpleNamespace(pk=9, es_lider=False))
        with self.assertRaises(PermissionDenied):
            vista.perform_destroy(comentario)
        comentario.delete.assert_not_called()
