from datetime import date, time, timedelta

from django.core import mail
from django.core.management import call_command
from django.test import RequestFactory, TestCase
from django.utils import timezone

from basedatos import datos_prueba
from notificaciones.models import Notificacion

from .models import Reunion, RecordatorioReunion, UsuarioReunion
from .serializers import ReunionSerializer


class ConReunion(TestCase):
    """Base de pruebas con los datos de prueba y utilidades de reuniones."""
    @classmethod
    def setUpTestData(cls):
        datos_prueba.cargar()

    def _reunion(self, dentro_de, virtual=True, participantes=(2,), aprobada=True):
        """Reunión creada por el usuario 1 con participantes; `dentro_de` es cuándo empieza."""
        empieza = timezone.localtime(timezone.now()) + dentro_de
        reunion = Reunion.objects.create(titulo='Revisión de avances', fecha=empieza.date(), hora=empieza.time(),
                                         modalidad='virtual' if virtual else 'presencial', proyecto_id=1,
                                         creado_por_id=1)
        if aprobada:  # como lo haría el trigger de SQL si el creador es líder
            Reunion.objects.filter(id=reunion.id).update(estado=Reunion.Estado.APROBADA)
            reunion.refresh_from_db(fields=['estado'])
        UsuarioReunion.objects.bulk_create([UsuarioReunion(reunion=reunion, usuario_id=u)
                                            for u in dict.fromkeys([1, *participantes])])
        return reunion

    def _recordatorios(self, reunion):
        call_command('enviar_recordatorios', stdout=__import__('io').StringIO())


class Recordatorios(ConReunion):
    def test_los_tres_puntos_se_envian_una_sola_vez(self):
        reunion = self._reunion(timedelta(minutes=10), participantes=(2, 3))
        antes = Notificacion.objects.count()
        self._recordatorios(reunion)
        nuevas = Notificacion.objects.count() - antes  # 3 personas × 3 puntos
        self.assertEqual(nuevas, 9)
        self.assertEqual(sorted(RecordatorioReunion.objects.filter(reunion=reunion)
                                .values_list('tipo', flat=True)), ['15min', '1dia', '1hora'])
        self._recordatorios(reunion)  # segunda vuelta: nada nuevo
        self.assertEqual(Notificacion.objects.count() - antes, nuevas)

    def test_cuando_no_toca_aun_no_envia(self):
        reunion = self._reunion(timedelta(hours=25))
        self._recordatorios(reunion)
        self.assertFalse(RecordatorioReunion.objects.filter(reunion=reunion).exists())

    def test_reunion_pasada_no_avisa(self):
        reunion = self._reunion(timedelta(minutes=-90))
        self._recordatorios(reunion)
        self.assertFalse(RecordatorioReunion.objects.filter(reunion=reunion).exists())

    def test_correo_a_los_quince_minutos(self):
        reunion = self._reunion(timedelta(minutes=10), virtual=False)  # presencial: el correo no lleva link
        self._recordatorios(reunion)
        self.assertEqual(len(mail.outbox), 2)  # uno por participante
        self.assertEqual([m.to[0] for m in mail.outbox], ['elias@ut-tijuana.edu.mx', 'luis@ut-tijuana.edu.mx'])
        self.assertIn('Recordatorio: Revisión de avances', mail.outbox[0].subject)
        self.assertIn('Presencial', mail.outbox[0].body)
        self.assertIn('/calendario?reunion=', mail.outbox[0].body)


class Edicion(ConReunion):
    def _editor(self):
        fabrica = RequestFactory()
        peticion = fabrica.put('/api/reuniones/')
        peticion.user = type('U', (), {'pk': 1})()
        return {'request': peticion}

    def test_cambiar_fecha_borra_marcas_y_avisa_reprogramada(self):
        reunion = self._reunion(timedelta(minutes=10), participantes=(2, 3))
        self._recordatorios(reunion)
        self.assertTrue(RecordatorioReunion.objects.filter(reunion=reunion).exists())
        nueva = timezone.localtime(timezone.now()) + timedelta(days=2, hours=1)
        ReunionSerializer(context=self._editor()).update(reunion, {'fecha': nueva.date(), 'hora': nueva.time()})
        self.assertFalse(RecordatorioReunion.objects.filter(reunion=reunion).exists())
        aviso = Notificacion.objects.filter(mensaje__icontains='reprogramó').exclude(usuario_id=1)
        self.assertEqual(aviso.count(), 2)  # participantes 2 y 3, no el editor (1)
        self.assertTrue(aviso.filter(enlace=f'/calendario?reunion={reunion.id}').exists())

    def test_agregar_enlace_avisa_y_permanece_en_participantes(self):
        reunion = self._reunion(timedelta(days=3), virtual=True)
        ReunionSerializer(context=self._editor()).update(reunion, {'enlace': 'https://meet.google.com/abc-defg-hij'})
        reunion.refresh_from_db()
        self.assertEqual(reunion.enlace, 'https://meet.google.com/abc-defg-hij')
        self.assertTrue(Notificacion.objects.filter(mensaje__icontains='link de videollamada').exists())
