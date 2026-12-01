from datetime import date, time, timedelta

from django.core import mail
from django.core.management import call_command
import time as reloj

from django.test import RequestFactory, TestCase, TransactionTestCase
from django.utils import timezone
from rest_framework.test import APIClient

from basedatos import datos_prueba
from notificaciones.models import Notificacion

from usuarios.models import Usuario

from .google import inicio
from .management.commands.enviar_recordatorios import escuchar, esperar
from .models import Reunion, RecordatorioReunion, UsuarioReunion
from .recordatorios import Aviso, enviar, enviar_vencidos, pendientes, proximo_vencimiento
from .serializers import ReunionSerializer


class Base:
    """Utilidades de reuniones para las pruebas."""

    def _reunion(self, dentro_de, virtual=True, participantes=(2,), aprobada=True, creador=1):
        """Reunión creada por `creador` (1 = líder) con participantes; `dentro_de` es cuándo empieza."""
        empieza = timezone.localtime(timezone.now()) + dentro_de
        reunion = Reunion.objects.create(titulo='Revisión de avances', fecha=empieza.date(), hora=empieza.time(),
                                         modalidad='virtual' if virtual else 'presencial', proyecto_id=1,
                                         creado_por_id=creador)
        if aprobada:  # como lo haría el trigger de SQL si el creador es líder
            Reunion.objects.filter(id=reunion.id).update(estado=Reunion.Estado.APROBADA)
            reunion.refresh_from_db(fields=['estado'])
        UsuarioReunion.objects.bulk_create([UsuarioReunion(reunion=reunion, usuario_id=u)
                                            for u in dict.fromkeys([creador, *participantes])])
        return reunion

    def _recordatorios(self, reunion):
        call_command('enviar_recordatorios', una_vez=True, stdout=__import__('io').StringIO())


class ConReunion(Base, TestCase):
    """Base de pruebas con los datos de prueba y utilidades de reuniones."""
    @classmethod
    def setUpTestData(cls):
        datos_prueba.cargar()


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

    def test_preferencia_de_correo_desactiva_el_recordatorio(self):
        Usuario.objects.filter(pk=2).update(recibir_correos=False)
        reunion = self._reunion(timedelta(minutes=10), virtual=False)
        self._recordatorios(reunion)
        self.assertEqual([m.to[0] for m in mail.outbox], ['elias@ut-tijuana.edu.mx'])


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


class Vigilante(ConReunion):
    """Cálculo del próximo aviso y revalidación antes de enviar."""

    def setUp(self):
        Reunion.objects.all().delete()  # solo cuentan las reuniones de cada prueba

    def test_proximo_vencimiento_es_el_aviso_mas_cercano(self):
        lejana = self._reunion(timedelta(days=3))
        cercana = self._reunion(timedelta(days=2))
        proximo = proximo_vencimiento()
        self.assertEqual((proximo.reunion_id, proximo.tipo), (cercana.id, '1dia'))
        self.assertEqual(proximo.toca, inicio(cercana) - timedelta(days=1))
        self.assertGreater(min(a.toca for a in pendientes() if a.reunion_id == lejana.id), proximo.toca)

    def test_tras_enviar_lo_vencido_sigue_el_siguiente_punto(self):
        reunion = self._reunion(timedelta(hours=2))  # el de 1 día ya tocó; el de 1 hora toca en 1 hora
        self.assertEqual([a.tipo for a in enviar_vencidos()], ['1dia'])
        proximo = proximo_vencimiento()
        self.assertEqual((proximo.tipo, proximo.toca), ('1hora', inicio(reunion) - timedelta(hours=1)))

    def test_sin_reuniones_no_hay_proximo(self):
        self.assertIsNone(proximo_vencimiento())

    def test_no_reenvia_el_mismo_aviso(self):
        reunion = self._reunion(timedelta(minutes=10), participantes=(2, 3))
        aviso = Aviso(reunion.id, '15min', inicio(reunion) - timedelta(minutes=15))
        antes = Notificacion.objects.count()
        self.assertTrue(enviar(aviso))
        self.assertFalse(enviar(aviso))  # la marca ya existe
        self.assertEqual(Notificacion.objects.count() - antes, 3)
        self.assertEqual(len(mail.outbox), 3)
        self.assertEqual(RecordatorioReunion.objects.filter(reunion=reunion, tipo='15min').count(), 1)

    def test_revalida_y_descarta_reunion_reprogramada_o_borrada(self):
        reunion = self._reunion(timedelta(minutes=10))
        aviso = proximo_vencimiento()
        nueva = timezone.localtime(timezone.now()) + timedelta(days=3)
        Reunion.objects.filter(id=reunion.id).update(fecha=nueva.date(), hora=nueva.time())
        self.assertFalse(enviar(aviso))  # ya no toca: se movió a dentro de 3 días
        Reunion.objects.filter(id=reunion.id).delete()
        self.assertFalse(enviar(aviso))  # cancelada
        self.assertFalse(RecordatorioReunion.objects.exists())

    def test_revalida_y_descarta_reunion_no_aprobada(self):
        reunion = self._reunion(timedelta(minutes=10), aprobada=False, creador=2)  # miembro: queda propuesta
        self.assertEqual(reunion.estado, Reunion.Estado.PROPUESTA)
        self.assertFalse(enviar(Aviso(reunion.id, '15min', inicio(reunion) - timedelta(minutes=15))))
        self.assertEqual(pendientes(), [])

    def test_no_avisa_a_participantes_inactivos(self):
        reunion = self._reunion(timedelta(minutes=10), participantes=(2, 3))
        Usuario.objects.filter(id=3).update(estado=Usuario.Estado.INACTIVO)
        antes = Notificacion.objects.order_by('-id').values_list('id', flat=True).first() or 0
        enviar_vencidos()
        self.assertFalse(Notificacion.objects.filter(usuario_id=3, id__gt=antes).exists())
        self.assertEqual(sorted({m.to[0] for m in mail.outbox}), ['elias@ut-tijuana.edu.mx', 'luis@ut-tijuana.edu.mx'])


class Notify(Base, TransactionTestCase):
    """Los triggers despiertan al vigilante por LISTEN/NOTIFY (necesita transacciones confirmadas)."""

    def setUp(self):
        datos_prueba.cargar()
        self.escucha = escuchar()

    def tearDown(self):
        self.escucha.close()

    def test_el_notify_despierta_al_vigilante(self):
        empezo = reloj.monotonic()
        reunion = self._reunion(timedelta(days=2))
        self.assertIn(f'reunion:{reunion.id}', esperar(self.escucha, 10))
        self.assertLess(reloj.monotonic() - empezo, 5)  # despertó por el aviso, no por la espera de 10 s
        self.assertEqual(esperar(self.escucha, 0.2), [])  # sin cambios no hay nada

        Reunion.objects.filter(id=reunion.id).update(titulo='Otro título')  # no mueve horarios: no despierta
        self.assertEqual(esperar(self.escucha, 0.3), [])
        Reunion.objects.filter(id=reunion.id).update(hora=time(9, 30))
        self.assertIn(f'reunion:{reunion.id}', esperar(self.escucha, 10))

        RecordatorioReunion.objects.create(reunion=reunion, tipo='1dia')  # enviar no se despierta a sí mismo
        self.assertEqual(esperar(self.escucha, 0.3), [])
        reunion.recordatorios.all().delete()  # editar la reunión borra marcas: despierta
        self.assertIn('marcas', esperar(self.escucha, 10))


class AvisosSoloParticipantes(ConReunion):
    """Las reuniones avisan solo a sus participantes, nunca al resto del proyecto."""

    def _avisados(self, desde_id):
        return set(Notificacion.objects.filter(tipo='reunion', id__gt=desde_id).values_list('usuario_id', flat=True))

    def _ultimo_id(self):
        return Notificacion.objects.order_by('-id').values_list('id', flat=True).first() or 0

    def test_crear_desde_calendario_avisa_solo_a_participantes(self):
        cliente = APIClient()
        cliente.force_authenticate(Usuario.objects.get(pk=1))
        antes = self._ultimo_id()
        manana = timezone.localdate() + timedelta(days=1)
        r = cliente.post('/api/reuniones/', {'titulo': 'Solo con 3', 'fecha': manana.isoformat(), 'hora': '10:00',
                                             'modalidad': 'presencial', 'proyecto': 1, 'participantes': [3]},
                         format='json')
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(self._avisados(antes), {3})

    def test_recordatorios_solo_a_participantes(self):
        reunion = self._reunion(timedelta(minutes=10), participantes=(3,))
        antes = self._ultimo_id()
        enviar_vencidos()
        self.assertEqual(self._avisados(antes), {1, 3})
        self.assertTrue(Reunion.objects.filter(pk=reunion.pk).exists())

    def test_reprogramar_avisa_solo_a_participantes(self):
        reunion = self._reunion(timedelta(days=2), virtual=False, participantes=(3,))
        antes = self._ultimo_id()
        peticion = RequestFactory().put('/')
        peticion.user = Usuario.objects.get(pk=1)
        s = ReunionSerializer(reunion, data={'hora': '18:30'}, partial=True, context={'request': peticion})
        s.is_valid(raise_exception=True)
        s.save()
        self.assertEqual(self._avisados(antes), {3})

    def test_reprogramar_y_quitar_participante_no_avisa_al_que_sale(self):
        reunion = self._reunion(timedelta(days=2), virtual=False, participantes=(2, 3))
        # La vista entrega la reunión con los participantes precargados; así se reproduce el caché viejo
        reunion = Reunion.objects.prefetch_related('participantes').get(pk=reunion.pk)
        antes = self._ultimo_id()
        peticion = RequestFactory().put('/')
        peticion.user = Usuario.objects.get(pk=1)
        s = ReunionSerializer(reunion, data={'hora': '18:30', 'participantes': [1, 2]}, partial=True,
                              context={'request': peticion})
        s.is_valid(raise_exception=True)
        s.save()
        self.assertEqual(self._avisados(antes), {2})


class Terminar(ConReunion):
    """Solo el líder del proyecto termina una reunión aprobada que ya empezó."""

    def _terminar(self, reunion, usuario):
        cliente = APIClient()
        cliente.force_authenticate(Usuario.objects.get(pk=usuario))
        return cliente.post(f'/api/reuniones/{reunion.pk}/terminar/')

    def test_lider_termina_y_la_oficina_usa_esa_hora(self):
        from agente.oficina import _reuniones
        reunion = self._reunion(timedelta(minutes=-5), virtual=False)
        r = self._terminar(reunion, 1)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertIsNotNone(r.json()['terminada_en'])
        reunion.refresh_from_db()
        oficina = next(x for x in _reuniones(reunion.proyecto, reunion.fecha, {1, 2}) if x['id'] == reunion.pk)
        self.assertTrue(oficina['terminada'])
        self.assertEqual(oficina['fin'], reunion.terminada_en)

    def test_miembro_no_puede_terminar(self):
        reunion = self._reunion(timedelta(minutes=-5), virtual=False)
        self.assertEqual(self._terminar(reunion, 2).status_code, 403)

    def test_no_se_termina_antes_de_empezar_ni_dos_veces(self):
        futura = self._reunion(timedelta(hours=2), virtual=False)
        self.assertEqual(self._terminar(futura, 1).status_code, 400)
        reunion = self._reunion(timedelta(minutes=-5), virtual=False)
        self.assertEqual(self._terminar(reunion, 1).status_code, 200)
        self.assertEqual(self._terminar(reunion, 1).status_code, 400)
