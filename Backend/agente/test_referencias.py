"""Referencias por ordinal sobre la lista de reuniones del turno anterior."""
from datetime import time

from django.utils import timezone

from reuniones.models import Reunion, UsuarioReunion

from .test_flujos import Flujos
from .tests import ELIAS


class ReferenciasDeReuniones(Flujos):
    def reuniones(self, cuantas=2):
        hoy = timezone.localdate()
        for i in range(cuantas):
            reunion = Reunion.objects.create(
                titulo=f'Reunión {i + 1}', fecha=hoy, hora=time(9 + i, 0), modalidad='virtual',
                proyecto_id=1, creado_por_id=ELIAS, estado=Reunion.Estado.APROBADA)
            UsuarioReunion.objects.create(reunion=reunion, usuario_id=ELIAS)

    def test_la_segunda_reunion_abre_su_detalle(self):
        self.reuniones()
        self.entrar(ELIAS)
        primera = self.chat('¿Qué reuniones tengo hoy?')
        self.assertEqual(primera['tool'], 'consultar_reuniones', primera)
        self.assertEqual(primera['contexto']['entidades']['tipo'], 'reunion')
        segunda = self.chat('la segunda', primera['contexto'])
        self.assertEqual(segunda['tool'], 'consultar_reunion', segunda)
        self.assertIn('Reunión 2', segunda['respuesta'])
        self.sin_ia()

    def test_esa_reunion_con_una_sola(self):
        self.reuniones(1)
        self.entrar(ELIAS)
        primera = self.chat('¿Qué reuniones tengo hoy?')
        segunda = self.chat('esa', primera['contexto'])
        self.assertEqual(segunda['tool'], 'consultar_reunion', segunda)
        self.assertIn('Reunión 1', segunda['respuesta'])
        self.sin_ia()
