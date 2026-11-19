"""Pruebas de la limpieza del texto transcrito. No cargan el modelo ni necesitan faster_whisper."""
import sys
from types import SimpleNamespace
from unittest import mock

from django.test import SimpleTestCase

from . import transcriptor
from .transcriptor import colapsar_repeticiones, corregir, filtrar_segmentos, limpiar, quitar_pista


def segmento(texto, sin_voz=0.1, logprob=-0.3, compresion=1.2):
    return SimpleNamespace(text=texto, no_speech_prob=sin_voz, avg_logprob=logprob, compression_ratio=compresion)


class Importacion(SimpleTestCase):
    def test_no_importa_faster_whisper_al_cargar(self):
        self.assertNotIn('faster_whisper', sys.modules)

    def test_usa_modelo_base_sin_pista(self):
        self.assertEqual(transcriptor.MODELO, 'base')
        self.assertNotIn('initial_prompt', transcriptor.OPCIONES_TRANSCRIPCION)
        self.assertTrue(transcriptor.OPCIONES_TRANSCRIPCION['vad_filter'])
        self.assertFalse(transcriptor.OPCIONES_TRANSCRIPCION['condition_on_previous_text'])


class FiltroSegmentos(SimpleTestCase):
    def test_une_los_segmentos_confiables(self):
        self.assertEqual(filtrar_segmentos([segmento(' Hola, '), segmento('buenas tardes. ')]), 'Hola, buenas tardes.')

    def test_descarta_silencio(self):
        self.assertEqual(filtrar_segmentos([segmento('Gracias.', sin_voz=0.8)]), '')

    def test_descarta_baja_confianza(self):
        self.assertEqual(filtrar_segmentos([segmento('Hola', logprob=-1.4), segmento('mundo')]), 'mundo')

    def test_descarta_repeticion_comprimible(self):
        self.assertEqual(filtrar_segmentos([segmento('T-Chamba, T-Chamba, T-Chamba', compresion=3.1)]), '')

    def test_respeta_los_limites(self):
        self.assertEqual(filtrar_segmentos([segmento('ok', sin_voz=0.6, logprob=-1.0, compresion=2.4)]), 'ok')

    def test_sin_segmentos(self):
        self.assertEqual(filtrar_segmentos([]), '')


class Repeticiones(SimpleTestCase):
    def test_bucle_completo_se_descarta(self):
        self.assertEqual(colapsar_repeticiones('T-Chamba, T-Chamba, T-Chamba, T-Chamba, T-Chamba.'), '')

    def test_frase_repetida_completa_se_descarta(self):
        self.assertEqual(colapsar_repeticiones('qué tengo, qué tengo, qué tengo'), '')

    def test_palabra_repetida_queda_una_vez(self):
        self.assertEqual(colapsar_repeticiones('Tengo tareas tareas tareas pendientes'), 'Tengo tareas pendientes')

    def test_frase_repetida_queda_una_vez(self):
        self.assertEqual(colapsar_repeticiones('Hola, buenas tardes, buenas tardes, buenas tardes.'),
                         'Hola, buenas tardes.')

    def test_dos_repeticiones_se_conservan(self):
        self.assertEqual(colapsar_repeticiones('muy muy bien'), 'muy muy bien')

    def test_texto_normal_no_cambia(self):
        texto = '¿Qué actividades tengo pendientes esta semana?'
        self.assertEqual(colapsar_repeticiones(texto), texto)

    def test_ignora_mayusculas_y_acentos(self):
        self.assertEqual(colapsar_repeticiones('Ver qué Que QUÉ pasa'), 'Ver QUÉ pasa')


class Pista(SimpleTestCase):
    def test_lista_de_la_pista_se_quita(self):
        texto = 'T-MO, actividades, proyecto, presupuesto, reuniones, minutas,'
        self.assertEqual(quitar_pista(texto), '')
        self.assertEqual(limpiar(texto), '')

    def test_lista_dentro_de_una_frase(self):
        self.assertEqual(quitar_pista('Hola. Actividades, reuniones, minutas. ¿Qué tengo?'), 'Hola. ¿Qué tengo?')

    def test_frase_con_terminos_sueltos_no_cambia(self):
        texto = 'Muéstrame las actividades del proyecto y las reuniones'
        self.assertEqual(quitar_pista(texto), texto)

    def test_dos_terminos_no_se_quitan(self):
        texto = 'Actividades, reuniones de hoy'
        self.assertEqual(quitar_pista(texto), texto)


class Correcciones(SimpleTestCase):
    def test_errores_conocidos(self):
        self.assertEqual(corregir('Fengo actividades pendientes'), 'Tengo actividades pendientes')
        self.assertEqual(corregir('Un opendiente es'), 'Un pendiente es')
        self.assertEqual(corregir('mis opendientes'), 'mis pendientes')
        self.assertEqual(corregir('¿Qué chambatengo?'), '¿Qué chamba tengo?')

    def test_sin_distinguir_mayusculas_ni_acentos(self):
        self.assertEqual(corregir('FENGO tareas'), 'TENGO tareas')
        self.assertEqual(corregir('chambatengó hoy'), 'chamba tengo hoy')

    def test_solo_palabra_completa(self):
        self.assertEqual(corregir('fengosa'), 'fengosa')

    def test_quita_el_nombre_al_inicio(self):
        self.assertEqual(corregir('T-MO, ¿qué tengo?'), '¿qué tengo?')
        self.assertEqual(corregir('tmo qué tengo'), 'Qué tengo')
        self.assertEqual(corregir('Temo, mis pendientes'), 'Mis pendientes')
        self.assertEqual(corregir('Te mo dame mis tareas'), 'Dame mis tareas')

    def test_no_quita_el_nombre_en_medio(self):
        self.assertEqual(corregir('Abre T-MO por favor'), 'Abre T-MO por favor')

    def test_no_quita_palabras_que_solo_empiezan_igual(self):
        self.assertEqual(corregir('Temor a perder datos'), 'Temor a perder datos')

    def test_diccionario_ampliable(self):
        with mock.patch.dict(transcriptor.CORRECCIONES, {'reunion': 'reunión'}):
            self.assertEqual(corregir('la reunion de hoy'), 'la reunión de hoy')


class Limpieza(SimpleTestCase):
    def test_frase_normal(self):
        self.assertEqual(limpiar('Hola, buenas tardes.'), 'Hola, buenas tardes.')

    def test_combina_todo(self):
        self.assertEqual(limpiar('T-MO, ¿Qué chambatengo? chamba chamba chamba'), '¿Qué chamba tengo? chamba')

    def test_solo_puntuacion_da_vacio(self):
        self.assertEqual(limpiar(' ... '), '')
        self.assertEqual(limpiar(''), '')


class Transcripcion(SimpleTestCase):
    def test_silencio_no_llama_al_modelo(self):
        modelo = mock.Mock()
        self.assertEqual(transcriptor.transcribir(modelo, bytes(32000)), '')
        self.assertEqual(transcriptor.transcribir(modelo, b''), '')
        modelo.transcribe.assert_not_called()
