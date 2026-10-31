import io
import re
import shutil
import tempfile
import zipfile

from django.core import mail
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from rest_framework.test import APITestCase

from basedatos import datos_prueba
from notificaciones.models import Notificacion
from proyectos.models import Equipo
from reuniones.models import Reunion
from usuarios.models import Usuario

PASSWORD = datos_prueba.PASSWORD_DEMO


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
        self.assertEqual(r.json()['usuario']['rol'], 'lider')

        self.client.credentials(HTTP_AUTHORIZATION='Bearer ' + r.json()['access'])
        self.assertEqual(self.client.get('/api/auth/yo/').json()['correo'], 'elias@ut-tijuana.edu.mx')
        refresco = self.client.post('/api/auth/refresh/', {'refresh': r.json()['refresh']})
        self.assertIn('access', refresco.json())

    def test_login_incorrecto(self):
        r = self.client.post('/api/auth/login/', {'correo': 'elias@ut-tijuana.edu.mx', 'password': 'otra'})
        self.assertEqual(r.status_code, 401)
        self.assertIn('incorrectos', self.detalle(r))

    def test_sin_token_no_hay_acceso(self):
        self.assertEqual(self.client.get('/api/proyectos/').status_code, 401)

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
        r = self.client.patch('/api/auth/yo/', {'foto': 'https://res.cloudinary.com/demo/m.png', 'rol': 'lider'})
        self.assertEqual(r.status_code, 200)
        self.assertEqual((r.json()['foto'], r.json()['rol']), ('https://res.cloudinary.com/demo/m.png', 'miembro'))


class Usuarios(ApiTestCase):
    """Pruebas de la API de usuarios."""
    @override_settings(DEBUG=True)
    def test_lider_crea_usuario_con_contrasena_temporal(self):
        self.entrar(1)
        r = self.client.post('/api/usuarios/', {'nombre_pila': 'Ana', 'pri_ape': 'Ruiz', 'correo': 'ANA@ut.mx'})
        self.assertEqual(r.status_code, 201, r.json())
        self.assertEqual(r.json()['correo'], 'ana@ut.mx')
        self.assertTrue(r.json()['debe_cambiar_password'])
        self.assertIn(r.json()['password_temporal'], mail.outbox[0].body)

    def test_correo_repetido(self):
        self.entrar(1)
        r = self.client.post('/api/usuarios/', {'nombre_pila': 'X', 'pri_ape': 'Y', 'correo': 'LUIS@ut-tijuana.edu.mx'})
        self.assertEqual(r.status_code, 400)
        self.assertIn('Ya existe', r.json()['correo'][0])

    def test_miembro_no_crea_usuarios(self):
        self.entrar(2)
        r = self.client.post('/api/usuarios/', {'nombre_pila': 'X', 'pri_ape': 'Y', 'correo': 'x@ut.mx'})
        self.assertEqual(r.status_code, 403)
        self.assertEqual(self.client.get('/api/usuarios/').status_code, 200)

    def test_desactivar_usuario_y_no_desactivarse_a_si_mismo(self):
        self.entrar(1)
        self.assertEqual(self.client.post('/api/usuarios/4/estado/', {'activo': False}).json()['estado'], 'inactivo')
        r = self.client.post('/api/usuarios/1/estado/', {'activo': False})
        self.assertEqual(r.status_code, 400)
        self.assertIn('propia cuenta', self.detalle(r))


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
        self.assertEqual((r.json()['creado_por'], r.json()['estado']), (1, 'pendiente'))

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
        self.assertEqual(sum(e['tipo'] == 'reunion' for e in eventos), 3)

    def test_equipo_con_integrantes(self):
        self.entrar(1)
        r = self.client.post('/api/equipos/', {'nombre': 'QA', 'proyecto': 2, 'usuarios': [2, 4], 'funcion': 1},
                             format='json')
        self.assertEqual(r.status_code, 201, r.json())
        equipo = r.json()['id']
        self.assertEqual(len(r.json()['integrantes']), 2)
        r = self.client.patch(f'/api/equipos/{equipo}/integrantes/4/', {'funcion': 2})
        self.assertEqual({i['usuario']: i['funcion'] for i in r.json()['integrantes']}[4], 2)
        r = self.client.delete(f'/api/equipos/{equipo}/integrantes/2/')
        self.assertEqual(len(r.json()['integrantes']), 1)

    def test_no_se_borra_un_equipo_con_documentos(self):
        self.entrar(1)
        self.assertEqual(self.client.delete('/api/equipos/1/').status_code, 409)

    def test_no_se_quita_a_quien_tiene_actividades_activas(self):
        self.entrar(1)
        r = self.client.delete('/api/equipos/1/integrantes/4/')
        self.assertEqual(r.status_code, 400)

    def test_funcion_en_uso_no_se_elimina(self):
        self.entrar(1)
        r = self.client.delete('/api/funciones/1/')
        self.assertEqual(r.status_code, 409)
        nueva = self.client.post('/api/funciones/', {'nombre': 'QA', 'color': '#2a8a68'}).json()
        self.assertEqual(self.client.delete(f'/api/funciones/{nueva["id"]}/').status_code, 204)
        r = self.client.post('/api/funciones/', {'nombre': 'backend', 'color': '#2a8a68'})
        self.assertEqual(r.status_code, 400)

    def test_gasto_lo_registra_cualquiera_y_lo_consulta_el_lider(self):
        self.entrar(2)
        r = self.client.post('/api/gastos/', {'monto': '100.00', 'concepto': 'Cables', 'categoria': 'Equipo',
                                              'fecha_gasto': '2026-10-20', 'proyecto': 1,
                                              'evidencia': 'https://res.cloudinary.com/demo/t.jpg'})
        self.assertEqual(r.status_code, 201, r.json())
        self.assertEqual(self.client.get('/api/gastos/?proyecto=1').status_code, 403)
        r = self.client.post('/api/gastos/', {'monto': '0', 'concepto': 'x', 'categoria': 'Otros',
                                              'fecha_gasto': '2026-10-20', 'proyecto': 1,
                                              'evidencia': 'https://res.cloudinary.com/demo/t.jpg'})
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.detalle(r), 'El monto debe ser mayor a cero.')


class Actividades(ApiTestCase):
    """Pruebas de la API de actividades."""
    def test_tablero_requiere_proyecto(self):
        self.entrar(3)
        self.assertEqual(self.client.get('/api/actividades/').status_code, 400)
        self.assertEqual(len(self.client.get('/api/actividades/?proyecto=1').json()), 8)
        self.assertEqual(self.client.get('/api/actividades/?proyecto=2').status_code, 404)

    def test_solo_el_lider_crea_actividades(self):
        datos = {'titulo': 'Pruebas', 'fecha_inicio': '2026-10-28', 'fecha_limite': '2026-11-02',
                 'responsable': 4, 'proyecto': 1, 'funcion': 1, 'prioridad': 'alta'}
        self.entrar(3)
        self.assertEqual(self.client.post('/api/actividades/', datos).status_code, 403)
        self.entrar(1)
        r = self.client.post('/api/actividades/', datos)
        self.assertEqual(r.status_code, 201)
        self.assertTrue(Notificacion.objects.filter(usuario_id=4, mensaje__contains='Pruebas').exists())

    def test_responsable_fuera_del_proyecto(self):
        self.entrar(1)
        r = self.client.patch('/api/actividades/9/', {'responsable': 4})
        self.assertEqual(r.status_code, 400)
        self.assertTrue(self.detalle(r))

    def test_cambio_de_estado(self):
        self.entrar(3)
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

    def test_minuta_valida_los_campos_de_la_plantilla(self):
        self.entrar(4)
        ok = {'nombre': 'Daily', 'equipo': 1, 'plantilla_documento': 1, 'contenido': {'acu': '<p>Hecho</p>'}}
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
        r = self.client.post('/api/incidentes/', {'nombre': 'Falla', 'descripcion': 'x', 'equipo': 1, 'actividad': 4})
        self.assertEqual(r.status_code, 201)
        self.assertEqual(self.client.post('/api/incidentes/1/estado/', {'estado': 'resuelto'}).status_code, 403)
        self.entrar(1)
        self.assertEqual(self.client.post('/api/incidentes/1/estado/', {'estado': 'resuelto'}).json()['estado'],
                         'resuelto')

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
        self.assertEqual([p['id'] for p in self.client.get('/api/peticiones/').json()], [2, 3])
        self.assertEqual(self.client.post('/api/peticiones/2/resolver/', {'aprobar': True}).status_code, 403)
        self.entrar(1)
        r = self.client.post('/api/peticiones/2/resolver/', {'aprobar': False})
        self.assertEqual((r.json()['estado'], r.json()['respuesta']), ('rechazada', 'El líder rechazó la petición.'))

    def test_notificaciones(self):
        self.entrar(3)
        self.assertGreater(self.client.get('/api/notificaciones/resumen/').json()['no_leidas'], 0)
        self.assertEqual(self.client.post('/api/notificaciones/leer-todas/').status_code, 204)
        self.assertEqual(self.client.get('/api/notificaciones/resumen/').json()['no_leidas'], 0)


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
    """Pruebas de la API de analítica."""
    def setUp(self):
        carpeta = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, carpeta)
        ajustes = override_settings(MEDIA_ROOT=carpeta, CLOUDINARY_URL='')
        ajustes.enable()
        self.addCleanup(ajustes.disable)
        self.entrar(1)

    def extraer(self, **datos):
        return self.client.post('/api/analitica/extracciones/',
                                {'periodo_inicio': '2026-01-01', 'periodo_fin': '2026-12-31', **datos}, format='json')

    def test_solo_el_lider(self):
        self.entrar(2)
        self.assertEqual(self.client.get('/api/analitica/resumen/').status_code, 403)
        self.assertEqual(self.extraer().status_code, 403)

    def test_extraccion_genera_los_tres_conjuntos(self):
        r = self.extraer(porcentaje_prueba=30)
        self.assertEqual(r.status_code, 201)
        datos = r.json()
        self.assertEqual(datos['cantidad_registros'], 9)
        self.assertEqual(datos['estructura']['objetivo'], 'vencida')
        self.assertNotIn('estado', datos['estructura']['columnas'])
        conjuntos = {c['tipo']: c['cantidad_registros'] for c in datos['conjuntos']}
        self.assertEqual(conjuntos, {'objetivo': 9, 'entrenamiento': 6, 'prueba': 3})

    def test_periodo_sin_datos_suficientes(self):
        r = self.extraer(periodo_inicio='2020-01-01', periodo_fin='2020-12-31')
        self.assertEqual(r.status_code, 400)
        self.assertIn('Amplía el periodo', self.detalle(r))

    def test_entrenar_reentrenar_y_resumen(self):
        extraccion = self.extraer().json()['id']
        entrenar = lambda algoritmo, **parametros: self.client.post('/api/analitica/modelos/', {
            'extraccion': extraccion, 'algoritmo': algoritmo, 'parametros': parametros}, format='json')

        r = entrenar('arbol_decision', max_depth=2)
        self.assertEqual(r.status_code, 201)
        metricas = r.json()['metricas']
        self.assertTrue({'exactitud', 'precision', 'recall', 'f1', 'matriz_confusion', 'importancia'} <= set(metricas))
        self.assertTrue(all('titulo' in p for p in metricas['predicciones']))
        self.assertEqual(entrenar('arbol_decision', max_depth=4).json()['version'], '2')

        r = entrenar('kmeans', n_clusters=3)
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.json()['tipo'], 'no_supervisado')
        self.assertEqual(sum(g['tamano'] for g in r.json()['metricas']['grupos']), 9)

        self.assertEqual(entrenar('kmeans', n_clusters=50).status_code, 400)
        r = self.client.post('/api/analitica/modelos/', {'extraccion': 1, 'algoritmo': 'kmeans'}, format='json')
        self.assertEqual(r.status_code, 400)
        resumen = self.client.get('/api/analitica/resumen/').json()
        self.assertEqual(resumen['modelos'], 3)
        self.assertEqual(resumen['ultima_extraccion']['id'], extraccion)
        self.assertEqual(resumen['supervisado']['version'], '2')
        self.assertEqual(len(self.client.get('/api/analitica/algoritmos/').json()), 3)


class Documentacion(ApiTestCase):
    """Pruebas de la documentación Swagger de la API."""
    def test_swagger(self):
        self.assertEqual(self.client.get('/api/docs/').status_code, 200)
        self.assertEqual(self.client.get('/api/schema/').status_code, 200)
