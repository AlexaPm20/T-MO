import csv
import io
import re
import shutil
import tempfile
import zipfile
from datetime import date, datetime, time, timedelta
from unittest import mock
from urllib.parse import unquote

from django.core import mail
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase

from actividades.models import Actividad, Entregable
from documentos.models import Minuta, Reporte
from incidentes.models import Incidente
from agente.models import Agente, PeticionAgente
from basedatos import datos_prueba
from notificaciones.models import Notificacion
from proyectos.models import Equipo, Funcion, Proyecto, ProyectoMiembro
from reuniones.models import Reunion
from usuarios.models import Usuario

PASSWORD = datos_prueba.PASSWORD_DEMO



def dia(n):
    """Fecha ISO a n días de hoy (las actividades nuevas no aceptan fechas pasadas)."""
    return (timezone.localdate() + timedelta(days=n)).isoformat()

class ApiTestCase(APITestCase):
    """Base de pruebas de la API con datos de prueba y login."""
    @classmethod
    def setUpTestData(cls):
        datos_prueba.cargar()

    def entrar(self, usuario_id):
        self.client.force_authenticate(Usuario.objects.get(pk=usuario_id))

    def detalle(self, respuesta):
        return respuesta.json().get('detail', '')


class Autenticacion(ApiTestCase):
    """Pruebas de login, tokens y contraseñas."""
    def test_login_devuelve_tokens_y_usuario(self):
        r = self.client.post('/api/auth/login/', {'correo': 'Elias@UT-Tijuana.edu.mx', 'password': PASSWORD})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(set(r.json()), {'access', 'refresh', 'usuario'})
        self.assertTrue(r.json()['usuario']['correo_verificado'])

        self.client.credentials(HTTP_AUTHORIZATION='Bearer ' + r.json()['access'])
        self.assertEqual(self.client.get('/api/auth/yo/').json()['correo'], 'elias@ut-tijuana.edu.mx')
        refresco = self.client.post('/api/auth/refresh/', {'refresh': r.json()['refresh']})
        self.assertIn('access', refresco.json())

    def test_login_incorrecto(self):
        r = self.client.post('/api/auth/login/', {'correo': 'elias@ut-tijuana.edu.mx', 'password': 'otra'})
        self.assertEqual(r.status_code, 401)
        self.assertIn('incorrectos', self.detalle(r))

    def test_un_segundo_login_se_bloquea_si_la_sesion_sigue_activa(self):
        primero = self.client.post('/api/auth/login/', {'correo': 'elias@ut-tijuana.edu.mx', 'password': PASSWORD})
        self.assertEqual(primero.status_code, 200, primero.content)
        tokens = primero.json()
        segundo = self.client.post('/api/auth/login/', {'correo': 'elias@ut-tijuana.edu.mx', 'password': PASSWORD})
        self.assertEqual(segundo.status_code, 409, segundo.content)
        # La sesión anterior sigue funcionando.
        self.client.credentials(HTTP_AUTHORIZATION='Bearer ' + tokens['access'])
        self.assertEqual(self.client.get('/api/auth/yo/').status_code, 200)
        self.assertEqual(self.client.post('/api/auth/refresh/', {'refresh': tokens['refresh']}).status_code, 200)

    def test_logout_cierra_la_sesion_en_el_servidor(self):
        entrada = self.client.post('/api/auth/login/', {'correo': 'elias@ut-tijuana.edu.mx', 'password': PASSWORD})
        tokens = entrada.json()
        self.client.credentials(HTTP_AUTHORIZATION='Bearer ' + tokens['access'])
        self.assertEqual(self.client.post('/api/auth/logout/').status_code, 204)
        self.assertEqual(self.client.get('/api/auth/yo/').status_code, 401)
        self.assertEqual(self.client.post('/api/auth/refresh/', {'refresh': tokens['refresh']}).status_code, 401)
        self.assertEqual(self.client.post('/api/auth/login/', {'correo': 'elias@ut-tijuana.edu.mx', 'password': PASSWORD}).status_code, 200)

    def test_el_codigo_del_correo_libera_la_sesion_y_permite_entrar(self):
        from usuarios.serializers import crear_codigo_sesion

        primero = self.client.post('/api/auth/login/', {'correo': 'elias@ut-tijuana.edu.mx', 'password': PASSWORD})
        self.assertEqual(primero.status_code, 200, primero.content)
        usuario = Usuario.objects.get(pk=1)
        codigo = crear_codigo_sesion(usuario)
        self.assertEqual(self.client.post('/api/auth/sesion/liberar/',
                                          {'correo': usuario.correo, 'codigo': codigo}).status_code, 204)
        segundo = self.client.post('/api/auth/login/', {'correo': usuario.correo, 'password': PASSWORD})
        self.assertEqual(segundo.status_code, 200, segundo.content)

    def test_reenviar_manda_el_mismo_codigo_y_cualquier_correo_sirve(self):
        from usuarios.serializers import crear_codigo_sesion

        self.client.post('/api/auth/login/', {'correo': 'elias@ut-tijuana.edu.mx', 'password': PASSWORD})
        usuario = Usuario.objects.get(pk=1)
        primero = crear_codigo_sesion(usuario)
        self.assertEqual(crear_codigo_sesion(usuario), primero)
        self.assertEqual(self.client.post('/api/auth/sesion/liberar/',
                                          {'correo': usuario.correo, 'codigo': primero}).status_code, 204)

    def test_cinco_codigos_equivocados_anulan_el_codigo(self):
        from usuarios.serializers import crear_codigo_sesion

        self.client.post('/api/auth/login/', {'correo': 'elias@ut-tijuana.edu.mx', 'password': PASSWORD})
        usuario = Usuario.objects.get(pk=1)
        codigo = crear_codigo_sesion(usuario)
        malo = f'{(int(codigo) + 1) % 1_000_000:06d}'
        for _ in range(5):
            r = self.client.post('/api/auth/sesion/liberar/', {'correo': usuario.correo, 'codigo': malo})
            self.assertEqual(r.status_code, 400)
        self.assertIn('Demasiados intentos', str(r.json()))
        r = self.client.post('/api/auth/sesion/liberar/', {'correo': usuario.correo, 'codigo': codigo})
        self.assertEqual(r.status_code, 400)
        self.assertNotEqual(crear_codigo_sesion(usuario), '')  # se puede pedir uno nuevo
        self.assertTrue(Usuario.objects.get(pk=1).sesion_activa)

    def test_sin_token_no_hay_acceso(self):
        self.assertEqual(self.client.get('/api/proyectos/').status_code, 401)

    def test_bootstrap_trae_usuario_proyectos_y_avisos(self):
        self.entrar(3)
        r = self.client.get('/api/bootstrap/')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()['usuario']['id'], 3)
        self.assertEqual([p['id'] for p in r.json()['proyectos']], [1, 3])
        self.assertIsInstance(r.json()['no_leidas'], int)
        self.assertEqual(r['Cache-Control'], 'private, no-store')

    def test_cambio_de_contrasena_temporal_sin_la_actual(self):
        self.entrar(3)
        r = self.client.post('/api/auth/cambiar-password/', {'nueva': 'NuevaClave2026'})
        self.assertEqual(r.status_code, 204)
        alexa = Usuario.objects.get(pk=3)
        self.assertTrue(alexa.check_password('NuevaClave2026'))
        self.assertFalse(alexa.debe_cambiar_password)

    def test_cambio_de_contrasena_exige_la_actual(self):
        self.entrar(2)
        r = self.client.post('/api/auth/cambiar-password/', {'actual': 'mal', 'nueva': 'NuevaClave2026'})
        self.assertEqual(r.status_code, 400)
        self.assertIn('actual', r.json())

    def test_recuperar_y_restablecer_contrasena(self):
        self.assertEqual(self.client.post('/api/auth/recuperar/', {'correo': 'luis@ut-tijuana.edu.mx'}).status_code, 204)
        self.assertEqual(self.client.post('/api/auth/recuperar/', {'correo': 'nadie@ut.mx'}).status_code, 204)
        self.assertEqual(len(mail.outbox), 1)
        uid, token = re.search(r'uid=([\w-]+)&token=([\w-]+)', mail.outbox[0].body).groups()
        r = self.client.post('/api/auth/restablecer/', {'uid': uid, 'token': token, 'nueva': 'OtraClave2026'})
        self.assertEqual(r.status_code, 204)
        self.assertTrue(Usuario.objects.get(pk=2).check_password('OtraClave2026'))
        r = self.client.post('/api/auth/restablecer/', {'uid': uid, 'token': token, 'nueva': 'OtraClave2027'})
        self.assertEqual(r.status_code, 400)

    def test_perfil_solo_cambia_la_foto(self):
        self.entrar(4)
        r = self.client.patch('/api/auth/yo/', {'foto': 'https://res.cloudinary.com/demo/m.png', 'correo_verificado': False})
        self.assertEqual(r.status_code, 200)
        self.assertEqual((r.json()['foto'], r.json()['correo_verificado']), ('https://res.cloudinary.com/demo/m.png', True))


def token_de(correo, ruta):
    return unquote(re.search(rf'{ruta}\?\S*?(?:token|invitacion)=([^&\s]+)', correo.body).group(1))


class Registro(ApiTestCase):
    """Pruebas del registro, la verificación del correo y las invitaciones."""
    NUEVA = {'nombre_pila': 'Ana', 'pri_ape': 'Ruiz', 'correo': 'ANA@ut.mx', 'password': 'Clave-Segura-2026'}

    def entrar_con(self, correo, password):
        return self.client.post('/api/auth/login/', {'correo': correo, 'password': password})

    def test_registro_pide_verificar_el_correo_antes_de_entrar(self):
        r = self.client.post('/api/auth/registro/', self.NUEVA)
        self.assertEqual(r.status_code, 201, r.json())
        self.assertEqual(r.json(), {'correo': 'ana@ut.mx', 'verificado': False, 'proyecto': None})
        r = self.entrar_con('ana@ut.mx', self.NUEVA['password'])
        self.assertEqual((r.status_code, r.json()['codigo']), (403, 'correo_no_verificado'))

        token = token_de(mail.outbox[-1], '/verificar')
        self.assertEqual(self.client.post('/api/auth/verificar/', {'token': token + 'x'}).status_code, 400)
        self.assertEqual(self.client.post('/api/auth/verificar/', {'token': token}).status_code, 204)
        r = self.entrar_con('ana@ut.mx', self.NUEVA['password'])
        self.assertEqual(r.status_code, 200)
        self.client.credentials(HTTP_AUTHORIZATION='Bearer ' + r.json()['access'])
        self.assertEqual(self.client.get('/api/proyectos/').json(), [])

    def test_reenviar_verificacion(self):
        self.client.post('/api/auth/registro/', self.NUEVA)
        enviados = len(mail.outbox)
        self.assertEqual(self.client.post('/api/auth/reenviar-verificacion/', {'correo': 'ana@ut.mx'}).status_code, 204)
        self.assertEqual(self.client.post('/api/auth/reenviar-verificacion/', {'correo': 'nadie@ut.mx'}).status_code, 204)
        self.assertEqual(len(mail.outbox), enviados + 1)

    def test_registro_valida_los_datos(self):
        r = self.client.post('/api/auth/registro/', {**self.NUEVA, 'correo': 'LUIS@ut-tijuana.edu.mx'})
        self.assertIn('Ya existe', r.json()['correo'][0])
        r = self.client.post('/api/auth/registro/', {**self.NUEVA, 'password': '123'})
        self.assertIn('password', r.json())
        r = self.client.post('/api/auth/registro/', {**self.NUEVA, 'nombre_pila': '  '})
        self.assertEqual(r.status_code, 400)

    def test_invitacion_a_un_correo_sin_cuenta(self):
        self.entrar(1)
        area = Funcion.objects.create(nombre='Ventas', color='#2a8a68', proyecto_id=2).pk
        self.assertIn('funcion', self.client.post('/api/proyectos/2/invitaciones/', {'correo': 'Ana@UT.mx'}).json())
        # Siempre invita como miembro, aunque pida líder
        r = self.client.post('/api/proyectos/2/invitaciones/', {'correo': 'Ana@UT.mx', 'rol': 'lider', 'funcion': area})
        self.assertEqual((r.status_code, r.json()['rol'], r.json()['tiene_cuenta']), (201, 'miembro', False))
        self.assertIn('Ventas', mail.outbox[-1].body)
        r = self.client.post('/api/proyectos/2/invitaciones/', {'correo': 'ana@ut.mx', 'funcion': area})
        self.assertEqual(r.status_code, 400)

        # Registrarse desde el enlace de la invitación deja el correo verificado
        token = token_de(mail.outbox[-1], '/registro')
        self.client = self.client_class()
        r = self.client.post('/api/auth/registro/', {**self.NUEVA, 'invitacion': token})
        # Crear la cuenta desde el enlace acepta la invitación: entra directo al proyecto
        self.assertEqual((r.json()['verificado'], r.json()['proyecto']), (True, 2))
        self.entrar(Usuario.objects.get(correo='ana@ut.mx').pk)
        self.assertEqual(self.client.get('/api/invitaciones/').json(), [])
        self.assertEqual([(p['id'], p['mi_rol']) for p in self.client.get('/api/proyectos/').json()], [(2, 'miembro')])
        self.assertEqual(ProyectoMiembro.objects.get(proyecto_id=2, usuario__correo='ana@ut.mx').funcion_id, area)
        self.assertTrue(Notificacion.objects.filter(usuario_id=1, mensaje__contains='aceptó').exists())

    def test_invitacion_a_una_cuenta_existente(self):
        self.entrar(1)
        area = Funcion.objects.create(nombre='QA', color='#2a8a68', proyecto_id=4).pk
        self.assertIn('funcion', self.client.post('/api/proyectos/4/invitaciones/', {
            'correo': 'mauricio@ut-tijuana.edu.mx', 'funcion': 1}).json())
        r = self.client.post('/api/proyectos/4/invitaciones/', {'correo': 'mauricio@ut-tijuana.edu.mx', 'funcion': area})
        self.assertEqual((r.status_code, r.json()['tiene_cuenta']), (201, True))
        self.assertIn('/invitaciones', mail.outbox[-1].body)
        self.assertTrue(Notificacion.objects.filter(usuario_id=4, tipo='invitacion').exists())

        self.entrar(2)
        self.assertEqual(self.client.post(f'/api/invitaciones/{r.json()["id"]}/aceptar/').status_code, 404)
        self.entrar(4)
        self.assertEqual(self.client.post(f'/api/invitaciones/{r.json()["id"]}/rechazar/').status_code, 204)
        self.assertEqual(self.client.get('/api/proyectos/4/').status_code, 404)

    def test_solo_el_lider_invita_y_no_a_quien_ya_es_parte(self):
        self.entrar(2)
        self.assertEqual(self.client.post('/api/proyectos/1/invitaciones/', {'correo': 'x@ut.mx', 'funcion': 1}).status_code, 403)
        self.entrar(1)
        r = self.client.post('/api/proyectos/1/invitaciones/', {'correo': 'luis@ut-tijuana.edu.mx', 'funcion': 1})
        self.assertIn('ya es parte', self.detalle(r))

    def test_cancelar_invitacion(self):
        self.entrar(1)
        area = Funcion.objects.create(nombre='Ventas', color='#2a8a68', proyecto_id=2).pk
        invitacion = self.client.post('/api/proyectos/2/invitaciones/', {'correo': 'x@ut.mx', 'funcion': area}).json()
        self.assertEqual(self.client.delete(f'/api/proyectos/2/invitaciones/{invitacion["id"]}/').status_code, 204)
        self.assertEqual(self.client.get('/api/proyectos/2/invitaciones/').json(), [])

    def test_reenviar_y_correo_que_no_sale(self):
        self.entrar(1)
        area = Funcion.objects.create(nombre='Ventas', color='#2a8a68', proyecto_id=2).pk
        # Sin SMTP real (en pruebas) el correo no cuenta como enviado y el líder recibe el enlace para compartirlo
        r = self.client.post('/api/proyectos/2/invitaciones/', {'correo': 'x@ut.mx', 'funcion': area}).json()
        self.assertEqual(r['correo_enviado'], False)
        self.assertIn('/registro', r['enlace'])
        enviados = len(mail.outbox)
        r = self.client.post(f'/api/proyectos/2/invitaciones/{r["id"]}/reenviar/')
        self.assertEqual((r.status_code, len(mail.outbox)), (200, enviados + 1))
        # Si el servidor de correo falla, la invitación queda creada y no hay error 500
        with mock.patch('comun.correo.EmailMultiAlternatives.send', side_effect=OSError('SMTP caído')), self.assertLogs('comun.correo'):
            r = self.client.post('/api/proyectos/2/invitaciones/', {'correo': 'y@ut.mx', 'funcion': area})
        self.assertEqual((r.status_code, r.json()['correo_enviado']), (201, False))
        self.entrar(2)
        self.assertEqual(self.client.post(f'/api/proyectos/2/invitaciones/{r.json()["id"]}/reenviar/').status_code, 404)  # no es de ese proyecto


class Usuarios(ApiTestCase):
    """Pruebas de la API de usuarios."""
    def test_las_cuentas_no_se_crean_desde_usuarios(self):
        self.entrar(1)
        r = self.client.post('/api/usuarios/', {'nombre_pila': 'X', 'pri_ape': 'Y', 'correo': 'x@ut.mx'})
        self.assertEqual(r.status_code, 405)

    def test_solo_veo_a_quienes_comparten_proyecto_conmigo(self):
        self.entrar(1)
        self.client.post('/api/proyectos/', {'nombre': 'Solo mío', 'objetivos': 'x', 'fecha_inicio': '2026-11-01'})
        self.entrar(2)
        self.assertEqual(sorted(u['id'] for u in self.client.get('/api/usuarios/').json()), [1, 2, 3, 4])

    def test_desactivar_usuario_y_no_desactivarse_a_si_mismo(self):
        self.entrar(1)
        self.assertEqual(self.client.post('/api/usuarios/4/estado/', {'activo': False}).json()['estado'], 'inactivo')
        r = self.client.post('/api/usuarios/1/estado/', {'activo': False})
        self.assertEqual(r.status_code, 400)
        self.assertIn('propia cuenta', self.detalle(r))

    def test_mi_perfil_guarda_la_preferencia_de_correo(self):
        self.entrar(1)
        r = self.client.patch('/api/auth/yo/', {'recibir_correos': False}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertFalse(r.json()['recibir_correos'])
        self.assertFalse(Usuario.objects.get(pk=1).recibir_correos)


class Proyectos(ApiTestCase):
    """Pruebas de la API de proyectos y equipos."""
    def test_miembro_solo_ve_sus_proyectos(self):
        self.entrar(3)
        self.assertEqual([p['id'] for p in self.client.get('/api/proyectos/').json()], [1, 3])
        self.assertEqual(self.client.get('/api/proyectos/2/').status_code, 404)
        self.entrar(1)
        self.assertEqual(len(self.client.get('/api/proyectos/').json()), 5)

    def test_lider_crea_proyecto(self):
        self.entrar(1)
        r = self.client.post('/api/proyectos/', {'nombre': 'Nuevo', 'objetivos': 'x', 'fecha_inicio': '2026-11-01',
                                                 'presupuesto': '1000.00'})
        self.assertEqual(r.status_code, 201)
        self.assertEqual((r.json()['creado_por'], r.json()['estado'], r.json()['mi_rol']), (1, 'pendiente', 'lider'))

    def test_el_rol_es_por_proyecto(self):
        # Luis es miembro de «App de inventario» y líder del proyecto que crea
        self.entrar(2)
        nuevo = self.client.post('/api/proyectos/', {'nombre': 'De Luis', 'objetivos': 'x', 'fecha_inicio': '2026-11-01'}).json()
        roles = {p['id']: p['mi_rol'] for p in self.client.get('/api/proyectos/').json()}
        self.assertEqual(roles, {1: 'miembro', 3: 'miembro', nuevo['id']: 'lider'})
        self.assertEqual(self.client.get(f'/api/proyectos/{nuevo["id"]}/dashboard/').status_code, 200)
        self.assertEqual(self.client.get('/api/proyectos/1/dashboard/').status_code, 403)
        area = self.client.post('/api/funciones/', {'nombre': 'General', 'color': '#2a8a68', 'proyecto': nuevo['id']}).json()
        actividad = {'titulo': 'X', 'fecha_inicio': dia(0), 'fecha_limite': dia(4), 'prioridad': 'media',
                     'responsable': 2, 'funcion': area['id']}
        self.assertEqual(self.client.post('/api/actividades/', {**actividad, 'proyecto': nuevo['id']}).status_code, 201)
        self.assertEqual(self.client.post('/api/actividades/', {**actividad, 'proyecto': nuevo['id'], 'funcion': 1}).status_code, 400)
        self.assertEqual(self.client.post('/api/actividades/', {**actividad, 'proyecto': 1, 'funcion': 1}).status_code, 403)
        self.assertEqual(self.client.patch('/api/proyectos/1/', {'nombre': 'Otro'}).status_code, 403)

    def test_colaboradores_y_areas(self):
        self.entrar(1)
        nombres = [(c['nombre'], c['rol'], c['funcion']) for c in self.client.get('/api/proyectos/3/colaboradores/').json()]
        self.assertEqual(nombres, [('Elías Gómez', 'lider', 5), ('Alexa Pérez', 'miembro', 4), ('Luis Morales', 'miembro', 5)])
        self.assertEqual(self.client.patch('/api/proyectos/1/colaboradores/2/', {'funcion': 2}).json()['funcion'], 2)
        self.assertIn('funcion', self.client.patch('/api/proyectos/1/colaboradores/2/', {'funcion': 4}).json())
        self.entrar(2)
        self.assertEqual(self.client.patch('/api/proyectos/1/colaboradores/3/', {'funcion': 1}).status_code, 403)

    def test_archivos_del_proyecto_se_listan_y_cuentan(self):
        self.entrar(1)
        antes = len(self.client.get('/api/archivos-proyecto/?proyecto=1').json())
        r = self.client.post('/api/archivos-proyecto/', {'nombre': 'Carpeta', 'tipo': 'enlace', 'url': 'https://ejemplo.com', 'proyecto': 1})
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(len(self.client.get('/api/archivos-proyecto/?proyecto=1').json()), antes + 1)

    def test_quitar_y_salir_del_proyecto(self):
        self.entrar(1)
        self.assertIn('Reasigna', self.detalle(self.client.delete('/api/proyectos/1/colaboradores/4/')))
        self.assertEqual(self.client.delete('/api/proyectos/3/colaboradores/2/').status_code, 204)
        self.assertFalse(Equipo.objects.get(pk=2).integrantes.filter(usuario_id=2).exists())
        self.entrar(3)
        self.assertEqual(self.client.delete('/api/proyectos/1/colaboradores/2/').status_code, 403)
        # Un miembro no sale directo: pide su salida y el líder la aprueba o la rechaza
        self.entrar(2)
        self.assertEqual(self.client.delete('/api/proyectos/1/colaboradores/2/').status_code, 202)
        self.assertTrue(ProyectoMiembro.objects.filter(proyecto_id=1, usuario_id=2, salida_solicitada__isnull=False).exists())
        self.assertTrue(next(p for p in self.client.get('/api/proyectos/').json() if p['id'] == 1)['salida_pendiente'])
        self.assertTrue(Notificacion.objects.filter(usuario_id=1, mensaje__contains='pidió salir').exists())
        self.assertEqual(self.client.post('/api/proyectos/1/colaboradores/2/salida/', {'aprobar': True}).status_code, 403)
        self.entrar(1)
        self.assertIn('Reasigna', self.detalle(self.client.post('/api/proyectos/1/colaboradores/2/salida/', {'aprobar': True})))
        self.assertEqual(self.client.post('/api/proyectos/1/colaboradores/2/salida/', {'aprobar': False}).status_code, 204)
        self.assertTrue(ProyectoMiembro.objects.filter(proyecto_id=1, usuario_id=2, salida_solicitada__isnull=True).exists())

    def test_fechas_invalidas(self):
        self.entrar(1)
        r = self.client.patch('/api/proyectos/1/', {'fecha_fin': '2020-01-01'})
        self.assertEqual(r.status_code, 400)

    def test_dashboard_y_presupuesto(self):
        self.entrar(1)
        tablero = self.client.get('/api/proyectos/1/dashboard/').json()
        self.assertEqual(tablero['resumen']['avance'], '25.00')
        self.assertEqual(len(tablero['carga']), 4)
        self.assertEqual(tablero['peticiones_pendientes'], 2)
        presupuesto = self.client.get('/api/proyectos/1/presupuesto/').json()
        self.assertEqual(presupuesto['resumen']['disponible'], '38400.00')
        self.entrar(2)
        self.assertEqual(self.client.get('/api/proyectos/1/dashboard/').status_code, 403)

    def test_calendario(self):
        self.entrar(2)
        eventos = self.client.get('/api/proyectos/1/calendario/?desde=2026-10-01&hasta=2026-10-31').json()
        self.assertEqual(sum(e['tipo'] == 'reunion' for e in eventos), 5)

    def test_equipo_con_integrantes(self):
        ProyectoMiembro.objects.bulk_create([ProyectoMiembro(proyecto_id=2, usuario_id=u) for u in (2, 4)])
        self.entrar(1)
        r = self.client.post('/api/equipos/', {'nombre': 'QA', 'proyecto': 2, 'usuarios': [2, 4]}, format='json')
        self.assertEqual(r.status_code, 201, r.json())
        equipo = r.json()['id']
        self.assertEqual(len(r.json()['integrantes']), 2)
        r = self.client.delete(f'/api/equipos/{equipo}/integrantes/2/')
        self.assertEqual(len(r.json()['integrantes']), 1)
        self.assertEqual(self.client.post(f'/api/equipos/{equipo}/integrantes/', {'usuario': 2}).status_code, 201)

    def test_no_se_borra_un_equipo_con_documentos(self):
        self.entrar(1)
        self.assertEqual(self.client.delete('/api/equipos/1/').status_code, 409)

    def test_salir_de_un_equipo_no_saca_del_proyecto(self):
        self.entrar(1)
        self.assertEqual(self.client.delete('/api/equipos/1/integrantes/4/').status_code, 200)
        self.assertTrue(ProyectoMiembro.objects.filter(proyecto_id=1, usuario_id=4).exists())

    def test_funcion_en_uso_no_se_elimina(self):
        self.entrar(1)
        r = self.client.delete('/api/funciones/1/')
        self.assertEqual(r.status_code, 409)
        nueva = self.client.post('/api/funciones/', {'nombre': 'QA', 'color': '#2a8a68', 'proyecto': 1}).json()
        self.assertEqual(self.client.delete(f'/api/funciones/{nueva["id"]}/').status_code, 204)
        r = self.client.post('/api/funciones/', {'nombre': 'backend', 'color': '#2a8a68', 'proyecto': 1})
        self.assertEqual(r.status_code, 400)
        # Cada proyecto tiene sus propias áreas
        self.assertEqual(self.client.post('/api/funciones/', {'nombre': 'Backend', 'color': '#2a8a68', 'proyecto': 2}).status_code, 201)
        self.assertEqual([f['nombre'] for f in self.client.get('/api/funciones/?proyecto=3').json()], ['Diseño', 'Redacción'])
        self.entrar(2)
        r = self.client.post('/api/funciones/', {'nombre': 'Otra', 'color': '#2a8a68', 'proyecto': 1})
        self.assertEqual(r.status_code, 403)

    def test_gasto_lo_registra_cualquiera_y_lo_valida_el_lider(self):
        self.entrar(2)
        r = self.client.post('/api/gastos/', {'monto': '100.00', 'concepto': 'Cables', 'categoria': 'Equipo',
                                              'fecha_gasto': '2026-10-20', 'proyecto': 1,
                                              'evidencia': 'https://res.cloudinary.com/demo/t.jpg'})
        self.assertEqual(r.status_code, 201, r.json())
        gasto = r.json()
        self.assertEqual(gasto['estado'], 'pendiente')
        # El miembro ya puede consultar los gastos del proyecto y su resumen.
        self.assertEqual(self.client.get('/api/gastos/?proyecto=1').status_code, 200)
        self.assertIn(gasto['id'], [g['id'] for g in self.client.get('/api/gastos/?proyecto=1').json()])
        self.assertEqual(self.client.get('/api/proyectos/1/presupuesto/').status_code, 200)
        # Un gasto pendiente no descuenta el presupuesto.
        self.assertEqual(self.client.get('/api/proyectos/1/presupuesto/').json()['resumen']['disponible'], '38400.00')
        # Solo el líder lo aprueba y entonces sí cuenta.
        self.assertEqual(self.client.post(f'/api/gastos/{gasto["id"]}/aprobar/').status_code, 403)
        self.entrar(1)
        aprobado = self.client.post(f'/api/gastos/{gasto["id"]}/aprobar/')
        self.assertEqual(aprobado.status_code, 200, aprobado.json())
        self.assertEqual(aprobado.json()['estado'], 'aprobado')
        self.assertEqual(self.client.get('/api/proyectos/1/presupuesto/').json()['resumen']['disponible'], '38300.00')
        # Un gasto aprobado ya no se corrige ni se elimina; solo se archiva.
        self.entrar(2)
        self.assertEqual(self.client.patch(f'/api/gastos/{gasto["id"]}/', {'concepto': 'Otro'}).status_code, 400)
        self.assertEqual(self.client.delete(f'/api/gastos/{gasto["id"]}/').status_code, 400)
        r = self.client.post('/api/gastos/', {'monto': '0', 'concepto': 'x', 'categoria': 'Otros',
                                              'fecha_gasto': '2026-10-20', 'proyecto': 1,
                                              'evidencia': 'https://res.cloudinary.com/demo/t.jpg'})
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.detalle(r), 'El monto debe ser mayor a cero.')

    def test_gasto_rechazado_se_corrige_y_vuelve_a_pendiente(self):
        self.entrar(2)
        r = self.client.post('/api/gastos/', {'monto': '75.00', 'concepto': 'Transporte', 'categoria': 'Viáticos',
                                              'fecha_gasto': '2026-10-21', 'proyecto': 1,
                                              'evidencia': 'https://res.cloudinary.com/demo/t.jpg'})
        gasto = r.json()
        self.entrar(1)
        sin_motivo = self.client.post(f'/api/gastos/{gasto["id"]}/rechazar/', {})
        self.assertEqual(sin_motivo.status_code, 400)
        rechazado = self.client.post(f'/api/gastos/{gasto["id"]}/rechazar/', {'nota': 'Falta la factura'})
        self.assertEqual(rechazado.status_code, 200, rechazado.json())
        self.assertEqual((rechazado.json()['estado'], rechazado.json()['nota_validacion']),
                         ('rechazado', 'Falta la factura'))
        self.entrar(2)
        corregido = self.client.patch(f'/api/gastos/{gasto["id"]}/',
                                      {'concepto': 'Transporte corregido', 'nota_validacion': 'ignorar'})
        self.assertEqual(corregido.status_code, 200, corregido.json())
        self.assertEqual(corregido.json()['estado'], 'pendiente')
        self.assertIsNone(corregido.json()['nota_validacion'])


class ArchivosDeActividades(ApiTestCase):
    """Entregables de las actividades del proyecto para el módulo Archivos."""

    def test_miembro_ve_solo_los_entregables_de_su_proyecto(self):
        self.entrar(4)  # Mauricio solo pertenece al proyecto 1
        r = self.client.get('/api/entregables/?proyecto=1')
        self.assertEqual(r.status_code, 200)
        ids = {e['id'] for e in r.json()}
        esperados = set(Entregable.objects.filter(actividad__proyecto=1).values_list('id', flat=True))
        self.assertEqual(ids, esperados)
        fila = r.json()[0]
        self.assertEqual(set(fila['actividad']), {'id', 'titulo'})
        self.assertEqual(set(fila['usuario']), {'id', 'nombre', 'foto'})
        self.assertEqual(self.client.get('/api/entregables/?proyecto=2').status_code, 404)

    def test_filtra_por_tipo_usuario_y_actividad(self):
        enlace = Entregable.objects.create(nombre='Figma', tipo='enlace', url='https://figma.com/proyecto',
                                           actividad_id=4, usuario_id=4)
        self.entrar(1)
        r = self.client.get('/api/entregables/?proyecto=1&tipo=enlace')
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.json())
        self.assertTrue(all(e['tipo'] == 'enlace' for e in r.json()))
        self.assertIn(enlace.pk, {e['id'] for e in r.json()})

        r = self.client.get('/api/entregables/?proyecto=1&usuario=4')
        self.assertTrue(all(e['usuario']['id'] == 4 for e in r.json()))

        r = self.client.get('/api/entregables/?proyecto=1&actividad=4')
        self.assertTrue(all(e['actividad']['id'] == 4 for e in r.json()))

    def test_exige_el_proyecto(self):
        self.entrar(1)
        self.assertEqual(self.client.get('/api/entregables/').status_code, 400)


class Actividades(ApiTestCase):
    ARCHIVO = {'nombre': 'Avance.pdf', 'tipo': 'archivo', 'url': 'https://ejemplo.com/avance.pdf'}

    def test_entregar_guarda_los_archivos_y_termina_la_actividad(self):
        self.entrar(3)  # Alexa es responsable de la actividad 3, sin entregables
        r = self.client.post('/api/actividades/3/entregar/', {'entregables': [
            self.ARCHIVO, {'nombre': 'Prototipo', 'tipo': 'enlace', 'url': 'https://figma.com/x'}]}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()['estado'], 'terminada')
        self.assertEqual([e['nombre'] for e in r.json()['entregables']], ['Avance.pdf', 'Prototipo'])
        # Ya terminada no se vuelve a entregar
        self.assertEqual(self.client.post('/api/actividades/3/entregar/', {'entregables': [self.ARCHIVO]},
                                          format='json').status_code, 400)

    def test_entregar_sin_archivos_ni_entregables_previos(self):
        self.entrar(3)
        r = self.client.post('/api/actividades/3/entregar/', {'entregables': []}, format='json')
        self.assertEqual(r.status_code, 400)
        self.assertIn('al menos un entregable', self.detalle(r))
        # Con un entregable previo, la lista puede ir vacía
        self.entrar(4)
        r = self.client.post('/api/actividades/4/entregar/', {}, format='json')
        self.assertEqual((r.status_code, r.json()['estado']), (200, 'terminada'))

    def test_entregar_es_todo_o_nada(self):
        self.entrar(4)  # Mauricio no es responsable de la actividad 3
        r = self.client.post('/api/actividades/3/entregar/', {'entregables': [self.ARCHIVO]}, format='json')
        self.assertEqual(r.status_code, 400)
        self.assertFalse(Entregable.objects.filter(actividad_id=3).exists())
        self.assertEqual(Actividad.objects.get(pk=3).estado, 'en_proceso')
        self.entrar(3)
        r = self.client.post('/api/actividades/3/entregar/', {'entregables': [{**self.ARCHIVO, 'url': 'no-es-url'}]}, format='json')
        self.assertEqual(r.status_code, 400)
        self.assertFalse(Entregable.objects.filter(actividad_id=3).exists())

    def test_quitar_entregable(self):
        entregable = Entregable.objects.filter(actividad_id=4).first()  # lo subió Mauricio
        self.entrar(2)
        self.assertEqual(self.client.delete(f'/api/actividades/4/entregables/{entregable.pk}/').status_code, 403)
        self.entrar(4)
        self.assertEqual(self.client.delete(f'/api/actividades/4/entregables/{entregable.pk}/').status_code, 204)
        self.assertEqual(self.client.delete(f'/api/actividades/4/entregables/{entregable.pk}/').status_code, 404)
        # En una actividad terminada no se quita: hay que regresarla a «en proceso»
        terminado = Entregable.objects.filter(actividad_id=8).first()
        self.entrar(1)
        r = self.client.delete(f'/api/actividades/8/entregables/{terminado.pk}/')
        self.assertEqual(r.status_code, 400)
        self.assertIn('en proceso', self.detalle(r))

    def test_no_se_asignan_actividades_en_fechas_pasadas(self):
        self.entrar(1)
        datos = {'titulo': 'Atrasada', 'fecha_inicio': dia(-1), 'fecha_limite': dia(-1), 'responsable': 4, 'proyecto': 1,
                 'funcion': 1, 'prioridad': 'media'}
        r = self.client.post('/api/actividades/', datos)
        self.assertEqual(r.status_code, 400)
        self.assertEqual(set(r.json()), {'fecha_inicio', 'fecha_limite'})
        # Al editar, la fecha de inicio pasada que no cambia se respeta; cambiarla a otra pasada no
        self.assertEqual(self.client.patch('/api/actividades/4/', {'titulo': 'Tablero', 'fecha_inicio': '2026-10-17'},
                                           format='json').status_code, 200)
        self.assertEqual(self.client.patch('/api/actividades/4/', {'fecha_inicio': '2026-10-10'}, format='json').status_code, 400)

    """Pruebas de la API de actividades."""
    def test_tablero_requiere_proyecto(self):
        self.entrar(3)
        self.assertEqual(self.client.get('/api/actividades/').status_code, 400)
        self.assertEqual(len(self.client.get('/api/actividades/?proyecto=1').json()), 8)
        self.assertEqual(self.client.get('/api/actividades/?proyecto=2').status_code, 404)

    def test_solo_el_lider_crea_actividades(self):
        datos = {'titulo': 'Pruebas', 'fecha_inicio': dia(0), 'fecha_limite': dia(5),
                 'responsable': 4, 'proyecto': 1, 'funcion': 1, 'prioridad': 'alta'}
        self.entrar(3)
        self.assertEqual(self.client.post('/api/actividades/', datos).status_code, 403)
        self.entrar(1)
        r = self.client.post('/api/actividades/', datos)
        self.assertEqual(r.status_code, 201)
        aviso = Notificacion.objects.get(usuario_id=4, mensaje__contains='Pruebas')
        # Al abrirla lleva a esa actividad
        self.assertEqual(aviso.enlace, f'/actividades?actividad={r.json()["id"]}')
        self.entrar(4)
        self.assertIn(aviso.enlace, [n['enlace'] for n in self.client.get('/api/notificaciones/').json()])

    def test_responsable_fuera_del_proyecto(self):
        self.entrar(1)
        r = self.client.patch('/api/actividades/9/', {'responsable': 4})
        self.assertEqual(r.status_code, 400)
        self.assertTrue(self.detalle(r))

    def test_abrir_el_detalle_registra_la_vista(self):
        self.entrar(3)
        antes = self.client.get('/api/actividades/?proyecto=1').json()
        vistas = next(a['vistas'] for a in antes if a['id'] == 3)
        self.assertEqual(self.client.get('/api/actividades/3/').status_code, 200)
        self.assertEqual(self.client.get('/api/actividades/3/').json()['vistas'], vistas + 1)  # la misma persona cuenta una vez

    def test_cambio_de_estado(self):
        self.entrar(3)
        # Sin entregables no se puede terminar
        r = self.client.post('/api/actividades/3/estado/', {'estado': 'terminada'})
        self.assertEqual(r.status_code, 400)
        self.assertIn('al menos un entregable', self.detalle(r))
        self.assertEqual(self.client.post('/api/actividades/3/estado/', {'estado': 'en_proceso'}).status_code, 200)
        self.client.post('/api/actividades/3/entregables/', {'nombre': 'Login', 'tipo': 'enlace', 'url': 'https://figma.com/l'})
        r = self.client.post('/api/actividades/3/estado/', {'estado': 'terminada'})
        self.assertEqual(r.json()['estado'], 'terminada')
        r = self.client.post('/api/actividades/2/estado/', {'estado': 'terminada'})
        self.assertEqual(r.status_code, 403)

    def test_entregables(self):
        self.entrar(4)
        r = self.client.post('/api/actividades/4/entregables/', {'nombre': 'Figma', 'tipo': 'enlace',
                                                                  'url': 'https://figma.com/x'})
        self.assertEqual(r.status_code, 201)
        r = self.client.post('/api/actividades/3/entregables/', {'nombre': 'x', 'tipo': 'enlace',
                                                                  'url': 'https://figma.com/y'})
        self.assertEqual(r.status_code, 400)

    def test_comentarios(self):
        self.entrar(3)
        r = self.client.post('/api/comentarios/', {'contenido': 'Listo', 'actividad': 3})
        self.assertEqual(r.status_code, 201)
        self.assertTrue(Notificacion.objects.filter(
            tipo=Notificacion.Tipo.COMENTARIO, usuario_id=1,
            mensaje__contains='Pantalla de inicio de sesión').exists())
        self.assertEqual(len(self.client.get('/api/comentarios/?actividad=2').json()), 2)
        self.assertEqual(self.client.delete('/api/comentarios/1/').status_code, 403)
        self.assertEqual(self.client.delete(f'/api/comentarios/{r.json()["id"]}/').status_code, 204)
        self.entrar(1)
        self.assertEqual(self.client.delete('/api/comentarios/3/').status_code, 204)


class Documentos(ApiTestCase):
    """Pruebas de la API de reportes y minutas."""
    def test_ver_registra_la_vista(self):
        self.entrar(2)
        reportes = {r['id']: r for r in self.client.get('/api/reportes/?proyecto=1').json()}
        self.assertNotIn(2, reportes[1]['vistos_por'])
        self.assertIn(2, self.client.get('/api/reportes/1/').json()['vistos_por'])

    def test_comentario_avisa_al_autor_del_documento(self):
        self.entrar(3)
        self.assertEqual(self.client.post('/api/comentarios/', {'contenido': 'Revisado', 'reporte': 1}).status_code, 201)
        self.assertTrue(Notificacion.objects.filter(
            tipo=Notificacion.Tipo.COMENTARIO, usuario_id=4,
            mensaje__contains='Avance semanal').exists())
        self.assertEqual(self.client.post('/api/comentarios/', {'contenido': 'Acuerdos', 'minuta': 1}).status_code, 201)
        self.assertTrue(Notificacion.objects.filter(
            tipo=Notificacion.Tipo.COMENTARIO, usuario_id=1,
            mensaje__contains='Reunión de arranque').exists())

    def test_minuta_valida_los_campos_de_la_plantilla(self):
        Reunion.objects.create(titulo='Daily', fecha='2026-11-03', hora='09:00', modalidad='virtual', proyecto_id=1,
                               creado_por_id=1)
        self.entrar(4)
        ok = {'nombre': 'Daily', 'equipo': 1, 'plantilla_documento': 1, 'contenido': {'acu': '<p>Hecho</p>'},
              'fecha_inicio': '2026-11-03T09:00:00-08:00'}
        self.assertEqual(self.client.post('/api/minutas/', ok, format='json').status_code, 201)
        mal = {**ok, 'contenido': {'inventado': 'x'}}
        self.assertEqual(self.client.post('/api/minutas/', mal, format='json').status_code, 400)

    def test_plantillas(self):
        self.entrar(1)
        r = self.client.post('/api/plantillas/', {'nombre': 'Daily', 'tipo': 'minuta', 'campos': ['Ayer', 'Hoy']},
                             format='json')
        self.assertEqual(r.json()['campos'], [{'clave': 'c0', 'etiqueta': 'Ayer'}, {'clave': 'c1', 'etiqueta': 'Hoy'}])
        self.entrar(2)
        self.assertEqual(len(self.client.get('/api/plantillas/?tipo=reporte&proyecto=1').json()), 2)


def docx(texto='Formato oficial'):
    w = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
    salida = io.BytesIO()
    with zipfile.ZipFile(salida, 'w') as z:
        z.writestr('[Content_Types].xml',
                   '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                   '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                   '<Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" '
                   'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
        z.writestr('_rels/.rels',
                   '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   '<Relationship Id="r1" Target="word/document.xml" Type="http://schemas.openxmlformats.org/'
                   'officeDocument/2006/relationships/officeDocument"/></Relationships>')
        z.writestr('word/document.xml', f'<?xml version="1.0"?><w:document {w}><w:body><w:p><w:r><w:t>{texto}'
                                        '</w:t></w:r></w:p></w:body></w:document>')
    return salida.getvalue()


class PlantillasWord(ApiTestCase):
    """Pruebas de las plantillas Word."""

    def subir(self, nombre, contenido):
        return self.client.post('/api/archivos/', {'archivo': SimpleUploadedFile(nombre, contenido),
                                                   'carpeta': 'documentos'}, format='multipart')

    def test_subida_solo_acepta_docx(self):
        carpeta = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, carpeta)
        self.entrar(1)
        with override_settings(MEDIA_ROOT=carpeta, CLOUDINARY_URL=''):
            self.assertEqual(self.subir('avance.docx', docx()).status_code, 201)
            r = self.subir('avance.pdf', b'%PDF-1.7')
            self.assertEqual(r.status_code, 400)
            self.assertIn('no son documentos editables', r.json()['archivo'])
            self.assertIn('es un PDF', self.subir('disfrazado.docx', b'%PDF-1.4 ...').json()['archivo'])
            self.assertIn('.docx', self.subir('viejo.doc', b'x').json()['archivo'])
            self.assertIn('no es un documento Word', self.subir('roto.docx', b'hola').json()['archivo'])

    def crear_plantilla(self, archivo='https://x.test/formato.docx'):
        self.entrar(1)
        return self.client.post('/api/plantillas/', {'nombre': 'Formato oficial', 'tipo': 'reporte',
                                                     'archivo': archivo}, format='json')

    def reporte(self, plantilla, **extra):
        equipo = Equipo.objects.filter(proyecto_id=1).first().id
        return self.client.post('/api/reportes/', {'nombre': 'Semana 1', 'equipo': equipo,
                                                   'plantilla_documento': plantilla, **extra}, format='json')

    def test_reporte_guarda_su_docx(self):
        r = self.crear_plantilla()
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(r.json()['campos'], [])
        r = self.reporte(r.json()['id'], archivo='https://x.test/semana1.docx')
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(r.json()['contenido'], {})

    def test_reporte_sin_docx_lo_rechaza_la_bd(self):
        r = self.reporte(self.crear_plantilla().json()['id'])
        self.assertEqual(r.status_code, 400)
        self.assertIn('documento Word', self.detalle(r))

    def test_plantilla_word_no_cambia_de_tipo_ni_acepta_pdf(self):
        plantilla = self.crear_plantilla().json()['id']
        r = self.client.patch(f'/api/plantillas/{plantilla}/', {'archivo': None, 'campos': ['A']}, format='json')
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.crear_plantilla('https://x.test/formato.pdf').status_code, 400)


class IncidentesYReuniones(ApiTestCase):
    """Pruebas de la API de incidentes y reuniones."""
    def test_solo_el_lider_cambia_el_estado_del_incidente(self):
        self.entrar(4)
        self.assertEqual(self.client.post('/api/incidentes/', {'nombre': 'Falla', 'descripcion': 'x', 'equipo': 1,
                                                                'actividad': 4}).status_code, 400)
        r = self.client.post('/api/incidentes/', {'nombre': 'Falla', 'descripcion': 'x', 'equipo': 1, 'actividad': 4,
                                                  'evidencia': 'https://ejemplo.com/captura.png'})
        self.assertEqual(r.status_code, 201)
        self.assertEqual(self.client.post('/api/incidentes/1/estado/', {'estado': 'resuelto'}).status_code, 403)
        self.entrar(1)
        self.assertEqual(self.client.post('/api/incidentes/1/estado/', {'estado': 'resuelto'}).json()['estado'],
                         'resuelto')

    def test_solo_el_lider_edita_y_elimina_incidentes(self):
        self.entrar(3)  # lo reportó, pero es miembro
        self.assertEqual(self.client.patch('/api/incidentes/1/', {'nombre': 'Otro'}).status_code, 403)
        self.assertEqual(self.client.delete('/api/incidentes/1/').status_code, 403)
        self.entrar(1)
        r = self.client.patch('/api/incidentes/1/', {'nombre': 'Error al subir archivos', 'prioridad': 'alta'})
        self.assertEqual((r.status_code, r.json()['prioridad']), (200, 'alta'))
        self.assertEqual(self.client.delete('/api/incidentes/1/').status_code, 204)
        self.assertFalse(Incidente.objects.filter(pk=1).exists())

    def test_archivar_incidentes_y_gastos(self):
        self.entrar(3)
        self.assertEqual(self.client.post('/api/incidentes/1/archivar/').status_code, 403)
        self.entrar(1)
        self.assertTrue(self.client.post('/api/incidentes/1/archivar/').json()['archivado'])
        self.assertNotIn(1, [i['id'] for i in self.client.get('/api/incidentes/?proyecto=1').json()])
        self.assertIn(1, [i['id'] for i in self.client.get('/api/incidentes/?proyecto=1&archivados=1').json()])
        self.assertFalse(self.client.post('/api/incidentes/1/archivar/', {'archivado': False}).json()['archivado'])
        gasto = self.client.get('/api/gastos/?proyecto=1').json()[0]['id']
        self.assertTrue(self.client.post(f'/api/gastos/{gasto}/archivar/').json()['archivado'])
        self.assertNotIn(gasto, [g['id'] for g in self.client.get('/api/gastos/?proyecto=1').json()])
        self.assertIn(gasto, [g['id'] for g in self.client.get('/api/gastos/?proyecto=1&archivados=1').json()])

    def test_quien_reporta_adjunta_la_evidencia_que_falto(self):
        self.entrar(3)  # reportó el incidente 1, que no tiene evidencia
        r = self.client.post('/api/incidentes/1/evidencia/', {'evidencia': 'https://ejemplo.com/captura.png'})
        self.assertEqual(r.status_code, 200, r.json())
        self.assertEqual(r.json()['evidencia'], 'https://ejemplo.com/captura.png')
        incidente = Incidente.objects.get(pk=1)
        self.assertEqual((incidente.nombre, incidente.descripcion),
                         ('Error al subir archivos grandes', 'Falla al adjuntar archivos de más de 10 MB.'))

    def test_solo_quien_reporta_o_el_lider_adjunta_evidencia(self):
        self.entrar(2)  # es miembro del proyecto, pero no reportó el incidente 1
        self.assertEqual(self.client.post('/api/incidentes/1/evidencia/',
                                          {'evidencia': 'https://ejemplo.com/captura.png'}).status_code, 403)
        self.entrar(1)  # líder del proyecto; el incidente 2 tampoco tiene evidencia
        r = self.client.post('/api/incidentes/2/evidencia/', {'evidencia': 'https://ejemplo.com/aviso.png'})
        self.assertEqual(r.status_code, 200, r.json())
        self.assertEqual(r.json()['evidencia'], 'https://ejemplo.com/aviso.png')

    def test_la_evidencia_solo_se_adjunta_una_vez(self):
        self.entrar(3)
        self.assertEqual(self.client.post('/api/incidentes/1/evidencia/',
                                          {'evidencia': 'https://ejemplo.com/captura.png'}).status_code, 200)
        r = self.client.post('/api/incidentes/1/evidencia/', {'evidencia': 'https://ejemplo.com/otra.png'})
        self.assertEqual(r.status_code, 400)
        self.assertEqual(r.json()['evidencia'], 'Este incidente ya tiene evidencia.')
        self.assertEqual(Incidente.objects.get(pk=1).evidencia, 'https://ejemplo.com/captura.png')

    def test_la_evidencia_debe_ser_una_url_valida(self):
        self.entrar(3)
        r = self.client.post('/api/incidentes/1/evidencia/', {'evidencia': 'no-es-una-url'})
        self.assertEqual(r.status_code, 400)
        self.assertIn('evidencia', r.json())
        self.assertFalse(Incidente.objects.get(pk=1).evidencia)

    def test_reunion_propuesta_y_aprobada(self):
        self.entrar(2)
        r = self.client.post('/api/reuniones/', {'titulo': 'Dudas', 'fecha': '2026-11-03', 'hora': '10:00',
                                                 'modalidad': 'virtual', 'proyecto': 1, 'participantes': [1]},
                             format='json')
        self.assertEqual(r.status_code, 201, r.json())
        self.assertEqual((r.json()['estado'], sorted(r.json()['participantes'])), ('propuesta', [1, 2]))
        reunion = r.json()['id']
        self.assertEqual(self.client.post(f'/api/reuniones/{reunion}/decision/', {'aprobar': True}).status_code, 403)
        self.entrar(1)
        r = self.client.post(f'/api/reuniones/{reunion}/decision/', {'aprobar': True})
        self.assertEqual(r.json()['estado'], 'aprobada')
        self.assertEqual(Reunion.objects.get(pk=reunion).estado, 'aprobada')


class AgenteYNotificaciones(ApiTestCase):
    """Pruebas de la API del agente y las notificaciones."""
    def test_vincular_y_desvincular_dispositivo(self):
        self.entrar(3)
        self.assertEqual(self.client.get('/api/agente/').status_code, 204)
        r = self.client.post('/api/agente/', {'nombre': 'M5 de Alexa', 'identificador_dispositivo': 'm5s3-nuevo'})
        self.assertEqual(r.json()['identificador_dispositivo'], 'M5S3-NUEVO')
        self.assertEqual(self.client.post('/api/agente/', {'nombre': 'x', 'identificador_dispositivo': 'y'}).status_code,
                         400)
        self.assertEqual(self.client.delete('/api/agente/').status_code, 204)

    def test_resolver_peticiones(self):
        self.entrar(4)
        peticiones = self.client.get('/api/peticiones/').json()
        self.assertEqual([p['id'] for p in peticiones], [2, 3])
        self.assertEqual(peticiones[0]['usuario_nombre'], 'Mauricio Romero')
        self.assertEqual(self.client.post('/api/peticiones/2/resolver/', {'aprobar': True}).status_code, 403)
        self.entrar(1)
        r = self.client.post('/api/peticiones/2/resolver/', {'aprobar': False})
        self.assertEqual((r.json()['estado'], r.json()['respuesta']), ('rechazada', 'El líder rechazó la petición.'))

    def test_editar_mi_perfil(self):
        self.entrar(3)
        r = self.client.patch('/api/auth/yo/', {'nombre_pila': ' Alexa ', 'seg_ape': '', 'correo': 'otro@x.com'})
        self.assertEqual(r.status_code, 200, r.json())
        self.assertEqual((r.json()['nombre_pila'], r.json()['seg_ape']), ('Alexa', None))
        self.assertNotEqual(r.json()['correo'], 'otro@x.com')
        self.assertEqual(self.client.patch('/api/auth/yo/', {'pri_ape': '  '}).status_code, 400)

    def test_notificaciones(self):
        self.entrar(3)
        self.assertGreater(self.client.get('/api/notificaciones/resumen/').json()['no_leidas'], 0)
        self.assertEqual(self.client.post('/api/notificaciones/leer-todas/').status_code, 204)
        self.assertEqual(self.client.get('/api/notificaciones/resumen/').json()['no_leidas'], 0)

    def test_notificacion_de_reunion_trae_proyecto(self):
        self.entrar(1)
        manana = timezone.localdate() + timedelta(days=1)
        r = self.client.post('/api/reuniones/', {'titulo': 'Reunión con proyecto', 'fecha': manana.isoformat(),
                                                 'hora': '10:00', 'modalidad': 'presencial', 'proyecto': 1,
                                                 'participantes': [3]}, format='json')
        self.assertEqual(r.status_code, 201, r.content)
        self.entrar(3)
        avisos = self.client.get('/api/notificaciones/?limite=5').json()
        aviso = next(n for n in avisos if n['tipo'] == 'reunion' and 'Reunión con proyecto' in n['mensaje'])
        self.assertEqual(aviso['proyecto'], 1)
        self.assertEqual(aviso['proyecto_nombre'], Proyecto.objects.get(pk=1).nombre)

    def test_notificacion_de_actividad_trae_proyecto(self):
        self.entrar(1)
        datos = {'titulo': 'Actividad con proyecto', 'fecha_inicio': dia(0), 'fecha_limite': dia(5),
                 'responsable': 4, 'proyecto': 1, 'funcion': 1, 'prioridad': 'media'}
        r = self.client.post('/api/actividades/', datos)
        self.assertEqual(r.status_code, 201, r.content)
        self.entrar(4)
        avisos = self.client.get('/api/notificaciones/?limite=5').json()
        aviso = next(n for n in avisos if n['tipo'] == 'asignacion' and 'Actividad con proyecto' in n['mensaje'])
        self.assertEqual(aviso['proyecto'], 1)
        self.assertEqual(aviso['proyecto_nombre'], Proyecto.objects.get(pk=1).nombre)

    def test_aviso_general_sin_proyecto(self):
        aviso = Notificacion.objects.create(usuario_id=3, tipo=Notificacion.Tipo.AVISO, mensaje='Aviso general')
        self.entrar(3)
        datos = next(n for n in self.client.get('/api/notificaciones/?limite=5').json() if n['id'] == aviso.id)
        self.assertIsNone(datos['proyecto'])
        self.assertIsNone(datos['proyecto_nombre'])




class AgenteDispositivo(ApiTestCase):
    """Pruebas de las rutas del dispositivo, el intérprete y la ejecución de peticiones aprobadas."""
    def dispositivo(self, identificador, clave):
        """Cliente que se autentica como el dispositivo (sin la sesión del usuario)."""
        cliente = APIClient()
        cliente.credentials(HTTP_AUTHORIZATION=f'Dispositivo {identificador}:{clave}')
        return cliente

    def setUp(self):
        # Mauricio genera la clave de su M5Stack (los datos de prueba no traen clave)
        self.entrar(4)
        self.esp = self.dispositivo('M5S3-7E01D2C4', self.client.post('/api/agente/clave/').json()['clave'])

    def decir(self, texto):
        r = self.esp.post('/api/dispositivo/entrada/', {'texto': texto})
        self.assertEqual(r.status_code, 200, r.content)
        return r.json()

    def aprobar(self, peticion_id, lider=1):
        self.entrar(lider)
        return self.client.post(f'/api/peticiones/{peticion_id}/resolver/', {'aprobar': True})

    def test_vincular_regresa_la_clave_y_el_dispositivo_se_autentica_con_ella(self):
        self.entrar(3)
        r = self.client.post('/api/agente/', {'nombre': 'M5 de Alexa', 'identificador_dispositivo': 'm5s3-alexa'})
        clave = r.json()['clave']
        self.assertTrue(r.json()['tiene_clave'])
        self.assertNotIn('clave', self.client.get('/api/agente/').json())
        self.assertEqual(self.dispositivo('M5S3-ALEXA', 'incorrecta').post('/api/dispositivo/conexion/').status_code, 401)
        self.assertEqual(self.dispositivo('m5s3-alexa', clave).post('/api/dispositivo/conexion/').status_code, 200)
        self.assertEqual(Agente.objects.get(usuario_id=3).estado_conexion, 'conectado')

    def test_consulta_se_responde_al_momento(self):
        r = self.decir('¿Qué actividades tengo?')
        self.assertIn('Tablero de actividades', r['respuesta'])
        self.assertEqual((r['peticion']['tipo'], r['peticion']['estado']), ('consultar', 'respondida'))

    def test_comando_no_entendido_no_guarda_peticion(self):
        antes = PeticionAgente.objects.count()
        r = self.decir('Cuéntame un chiste')
        self.assertIsNone(r['peticion'])
        self.assertIn('Puedes pedirme', r['respuesta'])
        self.assertEqual(PeticionAgente.objects.count(), antes)

    def test_asignar_de_miembro_se_rechaza_sin_peticion(self):
        # Decisión del usuario: las actividades son solo de líderes; el miembro no deja una propuesta.
        antes = PeticionAgente.objects.count()
        r = self.decir('Asigna plantillas de minuta a Luis')
        self.assertIsNone(r['peticion'])
        self.assertIn('Solo un líder de «App de inventario» puede asignar o reasignar actividades', r['respuesta'])
        self.assertIn('miembro', r['respuesta'])
        self.assertNotIn('alto riesgo', r['respuesta'])
        self.assertEqual(PeticionAgente.objects.count(), antes)
        self.assertEqual(Actividad.objects.get(pk=6).responsable_id, 4)

    def test_al_aprobar_avisa_al_dispositivo(self):
        # Petición pendiente antigua: al aprobarla se ejecuta y el dispositivo de quien la pidió recibe el aviso.
        peticion = PeticionAgente.objects.create(
            comando='Asigna plantillas de minuta a Luis', tipo='asignar_actividad', accion='reasignar_actividad',
            riesgo='alto', estado='pendiente', usuario_id=4, agente_id=2, actividad_id=6)
        self.aprobar(peticion.pk)
        avisos = self.esp.post('/api/dispositivo/conexion/').json()['avisos']
        self.assertIn('Se asignó «Plantillas de minuta» a Luis Morales.', [a['mensaje'] for a in avisos])
        self.assertEqual(self.esp.post('/api/dispositivo/conexion/').json()['avisos'], [])

    def test_agendar_reunion_es_de_riesgo_bajo_y_un_miembro_la_propone(self):
        r = self.decir('Agenda reunión de seguimiento el viernes a las diez')
        peticion = r['peticion']
        self.assertEqual((peticion['estado'], peticion['riesgo']), ('ejecutada', 'bajo'))
        self.assertIn('Propuse', r['respuesta'])
        reunion = Reunion.objects.get(pk=peticion['reunion'])
        self.assertEqual((reunion.titulo, reunion.hora, reunion.estado, reunion.fecha.weekday(), reunion.creado_por_id),
                         ('Reunión de seguimiento', time(10, 0), 'propuesta', 4, 4))
        self.assertEqual(set(reunion.participantes.values_list('usuario_id', flat=True)), {1, 2, 3, 4})

    def test_el_lider_asigna_y_agenda_sin_aprobacion(self):
        self.entrar(1)
        r = self.client.post('/api/agente/probar/', {'texto': 'Asigna plantillas de minuta a Luis'}).json()
        self.assertEqual((r['peticion']['estado'], r['peticion']['riesgo']), ('ejecutada', 'bajo'))
        self.assertEqual(Actividad.objects.get(pk=6).responsable_id, 2)
        r = self.client.post('/api/agente/probar/', {'texto': 'Agenda reunión de cierre el viernes a las diez en el proyecto App de inventario'}).json()
        self.assertEqual(Reunion.objects.get(pk=r['peticion']['reunion']).estado, 'aprobada')
        self.assertEqual(PeticionAgente.objects.filter(estado='pendiente').count(), 2)  # solo las de los datos de prueba

    def test_historial_con_filtros(self):
        self.entrar(1)
        self.assertEqual([p['id'] for p in self.client.get('/api/peticiones/?riesgo=alto&estado=pendiente').json()], [1, 2])
        self.assertEqual([p['id'] for p in self.client.get('/api/peticiones/?q=gastos').json()], [4])
        self.assertEqual(len(self.client.get('/api/peticiones/?limite=2').json()), 2)

    def test_peticion_vieja_con_fecha_pasada_no_se_puede_aprobar(self):
        r = self.aprobar(2)
        self.assertEqual(r.status_code, 400)
        self.assertIn('ya pasó', self.detalle(r))
        self.assertEqual(PeticionAgente.objects.get(pk=2).estado, 'pendiente')

    def test_interprete_horas_y_fechas(self):
        from agente.interprete import interpretar
        mauricio = Usuario.objects.get(pk=4)
        ahora = timezone.make_aware(datetime(2026, 11, 10, 9, 0))  # martes
        i = interpretar('Programa una reunión sobre el diseño mañana a las 4 y media de la tarde, virtual', mauricio, ahora)
        self.assertEqual((i.titulo, i.fecha, i.hora, i.modalidad),
                         ('Reunión sobre el diseño', date(2026, 11, 11), time(16, 30), 'virtual'))
        i = interpretar('Agenda reunión de cierre el 3 de diciembre a las 9 con Luis', mauricio, ahora)
        self.assertEqual((i.fecha, i.hora, [u.pk for u in i.participantes]), (date(2026, 12, 3), time(9, 0), [2]))
        self.assertIsNone(interpretar('Agenda una reunión el viernes', mauricio, ahora).tipo)

class EliminarDocumentos(ApiTestCase):
    """Pruebas de la eliminación de reportes y minutas."""
    def test_eliminar_minuta_libera_su_reunion(self):
        minuta = Minuta.objects.get(pk=1)
        self.entrar(2)  # miembro que no es el autor
        self.assertEqual(self.client.delete('/api/minutas/1/').status_code, 403)
        self.entrar(1)
        self.assertEqual(self.client.delete('/api/minutas/1/').status_code, 204)
        self.assertFalse(Minuta.objects.filter(pk=1).exists())
        # La reunión de esa fecha y hora vuelve a aceptar una minuta
        r = self.client.post('/api/minutas/', {
            'nombre': 'Arranque (nueva)', 'contenido': {}, 'equipo': minuta.equipo_id,
            'plantilla_documento': minuta.plantilla_documento_id, 'fecha_inicio': minuta.fecha_inicio.isoformat()},
            format='json')
        self.assertEqual(r.status_code, 201, r.content)

    def test_eliminar_reporte(self):
        reporte = Reporte.objects.first()
        self.entrar(reporte.creado_por_id)
        self.assertEqual(self.client.delete(f'/api/reportes/{reporte.pk}/').status_code, 204)
        self.assertFalse(Reporte.objects.filter(pk=reporte.pk).exists())


class Archivos(ApiTestCase):
    """Pruebas de la subida de archivos."""
    def test_subir_archivo_local(self):
        carpeta = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, carpeta)
        self.entrar(2)
        with override_settings(MEDIA_ROOT=carpeta, CLOUDINARY_URL=''):
            r = self.client.post('/api/archivos/', {'archivo': SimpleUploadedFile('ticket.jpg', b'x', 'image/jpeg'),
                                                    'carpeta': 'evidencias'}, format='multipart')
        self.assertEqual(r.status_code, 201)
        self.assertRegex(r.json()['url'], r'^http://localhost:8000/media/evidencias/\w+\.jpg$')


class Analitica(ApiTestCase):
    """Pruebas de la extracción de conocimientos del agente."""

    def setUp(self):
        carpeta = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, carpeta)
        ajustes = override_settings(MEDIA_ROOT=carpeta, CLOUDINARY_URL='')
        ajustes.enable()
        self.addCleanup(ajustes.disable)
        Usuario.objects.filter(pk=1).update(admin_agente=True)
        Usuario.objects.filter(pk=2).update(admin_agente=False)
        self.entrar(1)

    def extraer(self, **datos):
        return self.client.post('/api/analitica/extracciones/',
                                {'periodo_inicio': '2026-01-01', 'periodo_fin': '2026-12-31', **datos}, format='json')

    def test_solo_quien_administra_el_agente(self):
        self.entrar(2)
        self.assertEqual(self.client.get('/api/analitica/resumen/').status_code, 403)
        self.assertEqual(self.extraer().status_code, 403)
        self.assertEqual(self.client.get('/api/analitica/extracciones/1/csv/').status_code, 403)
        self.entrar(3)
        self.assertEqual(self.client.get('/api/analitica/resumen/').status_code, 403)

    def test_extraccion_de_preguntas_genera_los_tres_conjuntos(self):
        r = self.extraer(porcentaje_prueba=30)
        self.assertEqual(r.status_code, 201, r.content)
        datos = r.json()
        self.assertEqual(datos['fuente'], 'PREGUNTA_AGENTE')
        self.assertEqual(datos['estructura']['objetivo'], 'requirio_ia')
        conjuntos = {c['tipo']: c['cantidad_registros'] for c in datos['conjuntos']}
        self.assertEqual(set(conjuntos), {'objetivo', 'entrenamiento', 'prueba'})
        self.assertEqual(conjuntos['entrenamiento'] + conjuntos['prueba'], datos['estructura']['registros_utiles'])
        self.assertGreaterEqual(datos['estructura']['registros_utiles'], 20)
        self.assertEqual(datos['estructura']['descartados'], 2)

    def sembrar_preguntas(self, cantidad=30):
        """Agrega preguntas recientes para que el periodo de 30 días tenga datos suficientes para entrenar."""
        from agente.models import PreguntaAgente
        ahora = timezone.now()
        for i in range(cantidad):
            PreguntaAgente.objects.create(
                usuario_id=1, mensaje=f'¿Cómo va la actividad número {i} del proyecto?', respuesta='',
                via='ia' if i % 2 else 'banco', canal='web' if i % 3 else 'voz',
                fecha_registro=ahora - timedelta(days=i % 10))

    def test_periodo_sin_datos_suficientes(self):
        r = self.extraer(periodo_inicio='2020-01-01', periodo_fin='2020-12-31')
        self.assertEqual(r.status_code, 201, r.content)
        datos = r.json()
        self.assertEqual(datos['conjuntos'], [])
        self.assertTrue(datos['estructura']['sin_modelos'])
        self.assertEqual(datos['estructura']['reporte']['cifras']['preguntas'], 0)
        self.assertEqual(len(datos['estructura']['reporte']['por_dia']), 366)

    def test_entrenar_ajustar_y_resumen(self):
        extraccion = self.extraer().json()['id']
        def entrenar(algoritmo, **parametros):
            return self.client.post('/api/analitica/modelos/', {
                'extraccion': extraccion, 'algoritmo': algoritmo, 'parametros': parametros}, format='json')

        r = entrenar('arbol_decision', max_depth=3)
        self.assertEqual(r.status_code, 201, r.content)
        metricas = r.json()['metricas']
        self.assertTrue({'exactitud', 'precision', 'recall', 'f1', 'matriz_confusion', 'importancia',
                         'ejemplos', 'indicadores'} <= set(metricas))
        self.assertTrue(metricas['ejemplos'])
        self.assertEqual(entrenar('arbol_decision', max_depth=5).json()['version'], '2')

        r = entrenar('kmeans', n_clusters=3)
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(r.json()['tipo'], 'no_supervisado')
        self.assertEqual(sum(g['tamano'] for g in r.json()['metricas']['grupos']) + r.json()['metricas']['sin_tema'],
                         len([p for p in self._preguntas_utiles()]))
        self.assertTrue(all(g['palabras_clave'] for g in r.json()['metricas']['grupos']))
        self.assertEqual(entrenar('kmeans', n_clusters=50).status_code, 400)

        resumen = self.client.get('/api/analitica/resumen/').json()
        self.assertEqual(resumen['modelos'], 3)
        self.assertEqual(resumen['ultima_extraccion']['id'], extraccion)
        self.assertEqual(resumen['supervisado']['version'], '2')
        self.assertEqual(len(self.client.get('/api/analitica/algoritmos/').json()), 2)

    def test_no_ve_extracciones_del_modulo_anterior(self):
        from analitica.models import Extraccion
        Extraccion.objects.create(
            fuente='vw_dataset_actividades', usuario_id=1, periodo_inicio='2026-01-01', periodo_fin='2026-01-31',
            cantidad_registros=1, tipos_datos={}, estructura={})
        r = self.client.get('/api/analitica/extracciones/')
        self.assertEqual(r.status_code, 200)
        self.assertFalse(any(x['fuente'] != 'PREGUNTA_AGENTE' for x in r.json()))

    def test_analizar_en_un_paso(self):
        self.sembrar_preguntas(30)
        r = self.client.post('/api/analitica/analizar/', {'dias': 30}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        datos = r.json()
        self.assertIsNotNone(datos['supervisado'])
        self.assertIsNotNone(datos['no_supervisado'])
        self.assertTrue(datos['conclusiones'])
        self.assertIn(datos['confiabilidad'], ('buena', 'regular', 'baja'))
        reporte = datos['reporte']
        self.assertEqual(reporte['dias'], 30)
        self.assertEqual(len(reporte['por_dia']), 30)
        self.assertGreaterEqual(reporte['cifras']['preguntas'], 30)
        self.assertGreater(reporte['cifras']['anteriores']['preguntas'], 0)
        self.assertGreaterEqual(reporte['promedio_anterior'], 0)
        self.assertAlmostEqual(sum(item['pct'] for item in reporte['resolucion']), 100, delta=1)
        self.assertEqual(len(reporte['horas']), 7 * 16)
        self.assertTrue(2 <= datos['supervisado']['parametros']['max_depth'] <= 6)
        self.assertTrue(2 <= datos['no_supervisado']['parametros']['n_clusters'] <= 8)

    def test_analizar_solo_quien_administra_el_agente(self):
        self.entrar(2)
        r = self.client.post('/api/analitica/analizar/', {'dias': 30}, format='json')
        self.assertEqual(r.status_code, 403)

    def test_analizar_con_pocos_datos(self):
        self.sembrar_preguntas(2)
        r = self.client.post('/api/analitica/analizar/', {'dias': 7}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        datos = r.json()
        self.assertIsNone(datos['supervisado'])
        self.assertIsNone(datos['no_supervisado'])
        self.assertEqual(datos['reporte']['dias'], 7)
        self.assertEqual(len(datos['reporte']['por_dia']), 7)
        self.assertIn(0, [dia['preguntas'] for dia in datos['reporte']['por_dia']])
        self.assertIn('pocas preguntas', ' '.join(datos['reporte']['conclusiones']).lower())
        self.assertEqual(self.client.post('/api/analitica/analizar/', {'dias': 14}, format='json').status_code, 400)

    def test_temas_no_agrupan_saludos(self):
        from agente.models import PreguntaAgente
        self.sembrar_preguntas(30)
        ahora = timezone.now()
        PreguntaAgente.objects.create(usuario_id=1, mensaje='gracias', respuesta='', via='herramienta',
                                      canal='web', fecha_registro=ahora)
        PreguntaAgente.objects.create(usuario_id=1, mensaje='ok', respuesta='', via='herramienta',
                                      canal='web', fecha_registro=ahora)
        r = self.client.post('/api/analitica/analizar/', {'dias': 30}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        grupos = r.json()['no_supervisado']['metricas']['grupos']
        ejemplos = [e.lower() for g in grupos for e in g['ejemplos']]
        self.assertNotIn('gracias', ejemplos)
        self.assertNotIn('ok', ejemplos)
        self.assertGreaterEqual(r.json()['no_supervisado']['metricas']['sin_tema'], 2)

    def test_datos_de_origen(self):
        r = self.client.get('/api/analitica/datos/')
        self.assertEqual(r.status_code, 200)
        filas = r.json()
        self.assertTrue(filas)
        self.assertNotIn('inactivo', {f['via'] for f in filas})
        self.assertIn('requirio_ia', filas[0])
        self.assertIn('mensaje', filas[0])

    def test_resumen_de_una_extraccion(self):
        primera = self.extraer().json()['id']
        entrenar = self.client.post('/api/analitica/modelos/', {
            'extraccion': primera, 'algoritmo': 'arbol_decision', 'parametros': {'max_depth': 3}}, format='json')
        self.assertEqual(entrenar.status_code, 201, entrenar.content)
        segunda = self.extraer().json()['id']

        r = self.client.get(f'/api/analitica/resumen/?extraccion={primera}')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()['ultima_extraccion']['id'], primera)
        self.assertEqual(r.json()['supervisado']['extraccion'], primera)
        self.assertIn(r.json()['confiabilidad'], ('buena', 'regular', 'baja'))
        self.assertTrue(r.json()['conclusiones'])

        # La segunda extracción aún no tiene modelos: su resumen no toma los de la primera
        r = self.client.get(f'/api/analitica/resumen/?extraccion={segunda}')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()['ultima_extraccion']['id'], segunda)
        self.assertIsNone(r.json()['supervisado'])
        self.assertIsNone(r.json()['confiabilidad'])

        self.assertEqual(self.client.get('/api/analitica/resumen/?extraccion=999999').status_code, 404)
        self.assertEqual(self.client.get('/api/analitica/resumen/?extraccion=abc').status_code, 404)

    def test_csv_de_una_extraccion(self):
        extraccion = self.extraer().json()
        r = self.client.get(f"/api/analitica/extracciones/{extraccion['id']}/csv/")
        self.assertEqual(r.status_code, 200)
        self.assertIn('text/csv', r['Content-Type'])
        self.assertIn('attachment', r['Content-Disposition'])
        filas = list(csv.DictReader(io.StringIO(r.content.decode('utf-8'))))
        self.assertEqual(len(filas), extraccion['estructura']['registros_utiles'])
        self.assertTrue({'preguntaId', 'mensaje', 'via', 'requirio_ia'} <= set(filas[0]))
        self.assertNotIn('', {fila['via'] for fila in filas})
        self.assertEqual(self.client.get('/api/analitica/extracciones/999999/csv/').status_code, 404)

    @staticmethod
    def _preguntas_utiles():
        from agente.models import PreguntaAgente
        return list(PreguntaAgente.objects.exclude(via='inactivo').exclude(mensaje=''))


class AparienciaMonito(ApiTestCase):
    """Apariencia elegida para el monito de la oficina: solo la propia y con valores permitidos."""

    APARIENCIA = {
        'peinado': 'largo', 'piel': '#D9A47C', 'cabello': '#4A3026',
        'camisa': '#1F3A5F', 'pantalon': '#2E3A4F', 'lentes': True,
        'prenda': 'camisa', 'tipo_pantalon': 'largo', 'estilo_lentes': 'cuadrados', 'accesorios': [],
    }

    def test_guardar_apariencia_valida(self):
        self.entrar(1)
        r = self.client.patch('/api/auth/yo/apariencia/', self.APARIENCIA, format='json')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()['apariencia'], self.APARIENCIA)
        self.assertEqual(Usuario.objects.get(pk=1).apariencia, self.APARIENCIA)
        self.assertEqual(self.client.get('/api/auth/yo/').json()['apariencia'], self.APARIENCIA)

    def test_guardar_las_nuevas_opciones(self):
        self.entrar(1)
        datos = {**self.APARIENCIA, 'peinado': 'pelon', 'prenda': 'sudadera',
                 'tipo_pantalon': 'short', 'estilo_lentes': 'sol'}
        r = self.client.patch('/api/auth/yo/apariencia/', datos, format='json')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()['apariencia'], datos)
        self.assertEqual(Usuario.objects.get(pk=1).apariencia, datos)

    def test_guardar_accesorios_combinados(self):
        self.entrar(1)
        combinaciones = [
            ['audifonos', 'bufanda', 'mochila'],
            ['navidad', 'mochila'],
        ]
        for accesorios in combinaciones:
            with self.subTest(accesorios=accesorios):
                datos = {**self.APARIENCIA, 'accesorios': accesorios}
                r = self.client.patch('/api/auth/yo/apariencia/', datos, format='json')
                self.assertEqual(r.status_code, 200)
                self.assertEqual(r.json()['apariencia']['accesorios'], accesorios)
                self.assertEqual(Usuario.objects.get(pk=1).apariencia['accesorios'], accesorios)

    def test_no_permite_dos_accesorios_de_cabeza(self):
        self.entrar(1)
        r = self.client.patch('/api/auth/yo/apariencia/',
                              {**self.APARIENCIA, 'accesorios': ['audifonos', 'navidad']}, format='json')
        self.assertEqual(r.status_code, 400)
        self.assertIn('accesorios', r.json())

    def test_accesorio_fuera_de_la_lista(self):
        self.entrar(1)
        # «poncho» se retiró y «capa» nunca estuvo en la lista.
        for accesorio in ('poncho', 'capa'):
            with self.subTest(accesorio=accesorio):
                r = self.client.patch('/api/auth/yo/apariencia/', {**self.APARIENCIA, 'accesorios': [accesorio]},
                                      format='json')
                self.assertEqual(r.status_code, 400)
                self.assertIn('accesorios', r.json())
                self.assertIsNone(Usuario.objects.get(pk=1).apariencia)

    def test_color_fuera_de_la_lista(self):
        self.entrar(1)
        datos = {**self.APARIENCIA, 'piel': '#000000'}
        r = self.client.patch('/api/auth/yo/apariencia/', datos, format='json')
        self.assertEqual(r.status_code, 400)
        self.assertIn('piel', r.json())
        self.assertIsNone(Usuario.objects.get(pk=1).apariencia)

    def test_nuevas_opciones_fuera_de_la_lista(self):
        self.entrar(1)
        invalidos = {'peinado': 'calvo', 'prenda': 'abrigo', 'tipo_pantalon': 'capri',
                     'estilo_lentes': 'monoculo'}
        for campo, valor in invalidos.items():
            with self.subTest(campo=campo):
                r = self.client.patch('/api/auth/yo/apariencia/', {**self.APARIENCIA, campo: valor},
                                      format='json')
                self.assertEqual(r.status_code, 400)
                self.assertIn(campo, r.json())
                self.assertIsNone(Usuario.objects.get(pk=1).apariencia)

    def test_patch_parcial_conserva_lo_guardado(self):
        self.entrar(1)
        guardada = {**self.APARIENCIA, 'peinado': 'pelon', 'prenda': 'sudadera',
                    'tipo_pantalon': 'short', 'estilo_lentes': 'sol'}
        r = self.client.patch('/api/auth/yo/apariencia/', guardada, format='json')
        self.assertEqual(r.status_code, 200)
        r = self.client.patch('/api/auth/yo/apariencia/', {'camisa': '#6E2A2A'}, format='json')
        self.assertEqual(r.status_code, 200)
        esperada = {**guardada, 'camisa': '#6E2A2A'}
        self.assertEqual(r.json()['apariencia'], esperada)
        self.assertEqual(Usuario.objects.get(pk=1).apariencia, esperada)

    def test_json_antiguo_recibe_los_valores_por_defecto(self):
        self.entrar(1)
        antigua = {campo: self.APARIENCIA[campo] for campo in
                   ('peinado', 'piel', 'cabello', 'camisa', 'pantalon', 'lentes')}
        r = self.client.patch('/api/auth/yo/apariencia/', antigua, format='json')
        self.assertEqual(r.status_code, 200)
        esperada = {**antigua, 'prenda': 'camisa', 'tipo_pantalon': 'largo',
                    'estilo_lentes': 'cuadrados', 'accesorios': []}
        self.assertEqual(r.json()['apariencia'], esperada)
        self.assertEqual(Usuario.objects.get(pk=1).apariencia, esperada)

    def test_restablecer_apariencia(self):
        self.entrar(1)
        Usuario.objects.filter(pk=1).update(apariencia=self.APARIENCIA)
        r = self.client.patch('/api/auth/yo/apariencia/', {'apariencia': None}, format='json')
        self.assertEqual(r.status_code, 200)
        self.assertIsNone(r.json()['apariencia'])
        self.assertIsNone(Usuario.objects.get(pk=1).apariencia)

    def test_oficina_trae_la_apariencia(self):
        self.entrar(1)
        self.client.patch('/api/auth/yo/apariencia/', self.APARIENCIA, format='json')
        r = self.client.get('/api/agente/oficina/1/')
        self.assertEqual(r.status_code, 200)
        integrante = next(i for i in r.json()['integrantes'] if i['id'] == 1)
        self.assertEqual(integrante['apariencia'], self.APARIENCIA)


class Documentacion(ApiTestCase):
    """Pruebas de la documentación Swagger de la API."""
    def test_swagger(self):
        self.assertEqual(self.client.get('/api/docs/').status_code, 200)
        self.assertEqual(self.client.get('/api/schema/').status_code, 200)


class CorreoConDiseno(ApiTestCase):
    def test_recuperar_manda_html_texto_y_remitente(self):
        self.client.post('/api/auth/recuperar/', {'correo': 'luis@ut-tijuana.edu.mx'})
        correo = mail.outbox[-1]
        self.assertTrue(correo.subject.endswith("· T'MO"))
        self.assertTrue(correo.from_email.startswith("Tmo-T AI de T'MO <"))
        html, tipo = correo.alternatives[0]
        self.assertEqual(tipo, 'text/html')
        self.assertIn('/restablecer?uid=', html)
        self.assertIn('/restablecer?uid=', correo.body)
        self.assertIn('Tmo-T AI', html)

    def test_lo_que_escribe_el_usuario_va_escapado(self):
        from comun import correo as modulo
        modulo.enviar('a@ut-tijuana.edu.mx', 'Prueba', ['<script>alert(1)</script>'], motivo='Prueba')
        html = mail.outbox[-1].alternatives[0][0]
        self.assertNotIn('<script>', html)
        self.assertIn('&lt;script&gt;', html)
