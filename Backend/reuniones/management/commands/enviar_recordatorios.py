"""Vigilante de recordatorios de reuniones (1 día, 1 hora y 15 minutos antes).

Proceso persistente: arranca Django una vez, envía lo que ya tocó, calcula el próximo aviso pendiente y
duerme hasta esa hora. Escucha el canal `tmo_recordatorios` de PostgreSQL (LISTEN/NOTIFY): los triggers
de `basedatos/sql/0016_recordatorios_notify.sql` lo despiertan cuando se crea, borra, reprograma, aprueba
o rechaza una reunión, así que sin cambios no consulta nada. Antes de enviar vuelve a validar cada aviso
(`reuniones/recordatorios.py`). Duerme como mucho `--tope` segundos (red de seguridad ante un NOTIFY
perdido) y, si se cae la base, reintenta con espera creciente y recalcula todo al volver.

En el servidor lo corre `deploy/tmo-recordatorios.service`. A mano:
  python manage.py enviar_recordatorios            # vigilante (Ctrl+C para salir)
  python manage.py enviar_recordatorios --una-vez  # una sola pasada: envía lo que toque y termina
"""

import signal
import time
from datetime import timedelta

import psycopg
from django.core.management.base import BaseCommand
from django.db import DatabaseError, InterfaceError, connection
from django.utils import timezone

from ...recordatorios import CANAL, enviar_vencidos, proximo_vencimiento

AGRUPAR = 1.0  # tras un NOTIFY espera esto por más cambios de la misma edición antes de recalcular


class Parar(BaseException):
    """SIGTERM/SIGINT mientras el vigilante duerme: interrumpe la espera."""


def escuchar():
    """Conexión aparte, en autocommit, suscrita al canal de los triggers."""
    datos = connection.settings_dict
    conexion = psycopg.connect(dbname=datos['NAME'], user=datos['USER'], password=datos['PASSWORD'],
                               host=datos['HOST'] or None, port=datos['PORT'] or None, autocommit=True,
                               application_name='tmo-recordatorios')
    conexion.execute(f'LISTEN {CANAL}')
    return conexion


def esperar(conexion, segundos):
    """Duerme hasta `segundos` o hasta que llegue un NOTIFY. Regresa los mensajes recibidos ([] si venció)."""
    mensajes = [n.payload for n in conexion.notifies(timeout=max(segundos, 0), stop_after=1)]
    if mensajes:  # una edición manda varios avisos seguidos: se juntan en una sola pasada
        mensajes += [n.payload for n in conexion.notifies(timeout=AGRUPAR)]
    return mensajes


class Command(BaseCommand):
    help = 'Vigilante de recordatorios de reuniones; con --una-vez hace una sola pasada.'

    def add_arguments(self, parser):
        parser.add_argument('--una-vez', action='store_true', help='Envía lo que toque y termina.')
        parser.add_argument('--tope', type=int, default=900,
                            help='Máximo de segundos dormido sin revisar (red de seguridad; 900 = 15 min).')

    def handle(self, *args, una_vez=False, tope=900, **options):
        if una_vez:
            self.pasada()
            return
        self.parar = self.durmiendo = False
        for senal in (signal.SIGTERM, signal.SIGINT):
            signal.signal(senal, self._senal)
        try:
            self.vigilar(tope)
        except Parar:
            pass
        self.log('Vigilante detenido.')

    def _senal(self, *_):
        self.parar = True
        if self.durmiendo:
            raise Parar

    def log(self, texto):
        self.stdout.write(texto)
        self.stdout.flush()

    def pasada(self):
        """Envía lo vencido y regresa el próximo aviso pendiente (o None)."""
        for aviso in enviar_vencidos():
            self.log(f'Enviado: {aviso.tipo} de la reunión {aviso.reunion_id}.')
        return proximo_vencimiento()

    def vigilar(self, tope):
        escucha, intentos, plan = None, 0, ...
        while not self.parar:
            try:
                if escucha is None:
                    escucha = escuchar()
                    self.log(f'Escuchando {CANAL}; recalculando todo.')
                    plan = ...  # vuelve a anunciar el plan tras (re)conectar
                proximo = self.pasada()
                connection.close()  # sin consultas mientras duerme: solo queda abierta la conexión de LISTEN
                intentos = 0
                ahora = timezone.now()
                espera = tope if proximo is None else min(max((proximo.toca - ahora).total_seconds(), 1), tope)
                if proximo != plan:
                    plan = proximo
                    self.log('Sin recordatorios pendientes.' if proximo is None else
                             f'Próximo: {proximo.tipo} de la reunión {proximo.reunion_id} a las '
                             f'{timezone.localtime(proximo.toca):%d/%m %H:%M}; duerme {timedelta(seconds=round(espera))}.')
                self.durmiendo = True
                try:
                    if self.parar:
                        raise Parar
                    mensajes = esperar(escucha, espera)
                finally:
                    self.durmiendo = False
                if mensajes:
                    self.log(f'Cambio en los datos ({", ".join(sorted(set(mensajes)))}); recalculando.')
            except (psycopg.Error, DatabaseError, InterfaceError) as error:
                intentos += 1
                pausa = min(5 * 2 ** (intentos - 1), 300)
                self.log(f'Sin base de datos ({error.__class__.__name__}: {str(error).strip()[:120]}); '
                         f'reintento en {pausa} s.')
                for conexion in (escucha, connection):
                    try:
                        conexion and conexion.close()
                    except Exception:
                        pass
                escucha = None
                self.durmiendo = True
                try:
                    if self.parar:
                        raise Parar
                    time.sleep(pausa)
                finally:
                    self.durmiendo = False
        if escucha is not None:
            escucha.close()
