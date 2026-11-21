"""Pruebas del programa de la laptop, sin red, sin NetworkManager y sin Stick: todo simulado.

Uso:  python3 -m unittest IoT/laptop/test_tmo_laptop.py
"""
import json
import os
import stat
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import tmo_laptop as tl  # noqa: E402


class ConCarpetaTemporal(unittest.TestCase):
    def setUp(self):
        self.carpeta = tempfile.TemporaryDirectory()
        base = Path(self.carpeta.name)
        for nombre, valor in (('ESTADO', base / 'estado' / 'estado.json'), ('BANDAS', base / 'estado' / 'bandas.json')):
            parche = mock.patch.object(tl, nombre, valor)
            parche.start()
            self.addCleanup(parche.stop)
        self.addCleanup(self.carpeta.cleanup)
        parche = mock.patch.object(tl, 'registrar')
        self.registro = parche.start()
        self.addCleanup(parche.stop)


def nmcli_falso(perfiles, activas=(), escaneo=''):
    """perfiles: {nombre: (ssid, key_mgmt, psk)}"""
    def falso(*args):
        if args[:5] == ('-t', '-f', 'NAME,TYPE', 'connection', 'show'):
            nombres = activas if '--active' in args else perfiles
            return '\n'.join(f'{n}:802-11-wireless' for n in nombres)
        if args[:3] == ('-t', '-f', 'FREQ,SSID'):
            return escaneo
        conexion = args[-1]
        ssid, seguridad, clave = perfiles[conexion]
        if '802-11-wireless.ssid' in args:
            return ssid
        if '802-11-wireless-security.key-mgmt' in args:
            return seguridad
        if '802-11-wireless-security.psk' in args:
            return clave
        return ''
    return falso


class FiltradoDeRedes(ConCarpetaTemporal):
    def test_solo_2_4_ghz_sin_empresariales_y_la_actual_primero(self):
        perfiles = {
            'Casa': ('Casa', 'wpa-psk', 'clave-casa'),
            'Casa 5G': ('Casa_5G', 'wpa-psk', 'clave5'),
            'Escuela': ('UTT-CUERVOS', 'wpa-psk', 'clave-utt'),
            'Eduroam': ('eduroam', 'wpa-eap', ''),
            'Cafe': ('Cafe', '', ''),
            'Mega': ('Mega_2.4G', 'wpa-psk', 'clave-mega'),
            'Oficina5': ('Oficina', 'wpa-psk', 'x'),
        }
        escaneo = '5180 MHz:Oficina\n2437 MHz:Mega_2.4G'
        with mock.patch.object(tl, 'nmcli', nmcli_falso(perfiles, activas=['Escuela'], escaneo=escaneo)):
            redes = tl.redes_linux()
        self.assertEqual(redes, [('UTT-CUERVOS', 'clave-utt'), ('Casa', 'clave-casa'), ('Cafe', ''),
                                 ('Mega_2.4G', 'clave-mega')])

    def test_maximo_diez(self):
        datos = [(f'red{i}', 'clave123') for i in range(15)]
        self.assertEqual(len(tl.filtrar(datos, {})), tl.MAX_REDES)

    def test_red_vista_en_ambas_bandas_se_queda(self):
        self.assertFalse(tl.es_5ghz('Casa-5G', {'Casa-5G': {'24': True, '5': True}}))
        self.assertTrue(tl.es_5ghz('Oficina', {'Oficina': {'24': False, '5': True}}))


class StickPorUsb(ConCarpetaTemporal):
    PUERTO = '/dev/serial/by-id/usb-Espressif_x-if00'

    def preparar(self, wifi=None, tmo=True, puerto=PUERTO):
        archivos = {'/wifi_usb.json': wifi}
        llamadas = []

        def falso(_puerto, *comando):
            llamadas.append(comando)
            if comando[:2] == ('fs', 'ls'):
                if not tmo:
                    raise tl.subprocess.SubprocessError
                return 'ls :/tmo\n        3227 credenciales.py\n       20593 puente.py\n'
            if comando[:2] == ('fs', 'cat'):
                contenido = archivos.get(comando[2].lstrip(':'))
                if contenido is None:
                    raise tl.subprocess.SubprocessError
                return json.dumps(contenido)
            if comando[:2] == ('fs', 'cp'):
                archivos['/wifi_usb.json'] = json.loads(Path(comando[2]).read_text())
            return ''
        self.enterContext(mock.patch.object(tl, 'puerto_stick', return_value=puerto))
        self.enterContext(mock.patch.object(tl, 'mpremote', side_effect=falso))
        return archivos, llamadas

    def test_fusiona_sin_borrar_y_reinicia_solo_si_cambio(self):
        archivos, llamadas = self.preparar({'redes': [{'ssid': 'Hotel', 'clave': 'h'}, {'ssid': 'Casa', 'clave': 'vieja'}]})
        estado = {}
        self.assertTrue(tl.sincronizar_usb(estado, [('UTT', 'u'), ('Casa', 'nueva')]))
        self.assertEqual(archivos['/wifi_usb.json']['redes'], [
            {'ssid': 'UTT', 'clave': 'u'}, {'ssid': 'Casa', 'clave': 'nueva'}, {'ssid': 'Hotel', 'clave': 'h'}])
        self.assertIn(('reset',), llamadas)
        self.assertNotIn('nueva', str(self.registro.call_args_list))
        # Sigue conectado con la misma lista: no vuelve a leer ni a reiniciar el Stick
        llamadas.clear()
        self.assertFalse(tl.sincronizar_usb(estado, [('UTT', 'u'), ('Casa', 'nueva')]))
        self.assertEqual(llamadas, [])

    def test_stick_sin_redes_previas(self):
        archivos, _ = self.preparar(None)
        self.assertTrue(tl.sincronizar_usb({}, [('UTT', 'u')]))
        self.assertEqual(archivos['/wifi_usb.json'], {'redes': [{'ssid': 'UTT', 'clave': 'u'}]})

    def test_no_reinicia_si_el_stick_ya_tiene_esas_redes(self):
        _, llamadas = self.preparar({'redes': [{'ssid': 'UTT', 'clave': 'u'}]})
        self.assertFalse(tl.sincronizar_usb({}, [('UTT', 'u')]))
        self.assertNotIn(('reset',), llamadas)

    def test_ignora_dispositivos_sin_firmware_tmo(self):
        archivos, llamadas = self.preparar({'redes': []}, tmo=False)
        self.assertFalse(tl.sincronizar_usb({}, [('UTT', 'u')]))
        self.assertEqual([c for c in llamadas if c[:2] != ('fs', 'ls')], [])
        self.assertEqual(archivos['/wifi_usb.json'], {'redes': []})

    def test_al_desconectar_y_reconectar_revisa_otra_vez(self):
        _, llamadas = self.preparar({'redes': [{'ssid': 'UTT', 'clave': 'u'}]})
        estado = {}
        tl.sincronizar_usb(estado, [('UTT', 'u')])
        with mock.patch.object(tl, 'puerto_stick', return_value=None):
            tl.sincronizar_usb(estado, [])
        self.assertNotIn('usb', estado)
        llamadas.clear()
        tl.sincronizar_usb(estado, [('UTT', 'u')])
        self.assertIn(('fs', 'ls', ':/tmo'), llamadas)

    def test_otro_stick_en_otro_puerto_tambien_recibe_las_redes(self):
        archivos, _ = self.preparar(None)
        estado = {'usb': {'/dev/serial/by-id/usb-Espressif_otro-if00': tl.huella([('UTT', 'u')])}}
        self.assertTrue(tl.sincronizar_usb(estado, [('UTT', 'u')]))
        self.assertEqual(archivos['/wifi_usb.json'], {'redes': [{'ssid': 'UTT', 'clave': 'u'}]})


class SinConfiguracion(ConCarpetaTemporal):
    def test_sin_token_sincroniza_por_usb(self):
        with mock.patch.object(tl, 'puerto_stick', return_value='/dev/serial/by-id/usb-Espressif_x-if00'), \
                mock.patch.object(tl, 'redes_laptop', return_value=[('UTT', 'u')]), \
                mock.patch.object(tl, 'sincronizar_usb') as usb:
            self.assertEqual(tl.ejecutar(una_vez=True), 0)
        usb.assert_called_once_with({}, [('UTT', 'u')])

    def test_sin_stick_no_lee_redes(self):
        with mock.patch.object(tl, 'puerto_stick', return_value=None), \
                mock.patch.object(tl, 'redes_laptop') as redes:
            self.assertEqual(tl.ejecutar(una_vez=True), 0)
        redes.assert_not_called()

    def test_el_estado_es_privado_y_sin_claves(self):
        tl.guardar_estado({'usb': {'p': tl.huella([('Casa', 'clave-secreta')])}})
        self.assertEqual(stat.S_IMODE(os.stat(tl.ESTADO).st_mode), 0o600)
        self.assertNotIn('clave-secreta', tl.ESTADO.read_text())


class Windows(ConCarpetaTemporal):
    def test_netsh_basico(self):
        salidas = {
            ('show', 'profiles'): 'Perfiles de usuario\n    Perfil de todos los usuarios     : Casa\n'
                                  '    Perfil de todos los usuarios     : Empresa\n',
            ('show', 'interfaces'): '    SSID                   : Casa\n',
            ('show', 'profile', 'name=Casa', 'key=clear'):
                '    Nombre de SSID         : "Casa"\n    Autenticación          : WPA2-Personal\n'
                '    Contenido de la clave  : clave-casa\n',
            ('show', 'profile', 'name=Empresa', 'key=clear'):
                '    Nombre de SSID         : "Empresa"\n    Autenticación          : WPA2-Enterprise\n',
        }
        with mock.patch.object(tl, 'netsh', side_effect=lambda *a: salidas.get(a, '')):
            self.assertEqual(tl.redes_windows(), [('Casa', 'clave-casa')])


if __name__ == '__main__':
    unittest.main()


class RedPropiaVieja(unittest.TestCase):
    def test_no_copia_la_red_propia_de_los_stick(self):
        with mock.patch.object(tl.platform, 'system', return_value='Linux'), \
                mock.patch.object(tl, "redes_linux", return_value=[('Casa', 'clave1234'), ('TMO-StickS3', 'abc')]):
            self.assertEqual(tl.redes_laptop(), [('Casa', 'clave1234')])
