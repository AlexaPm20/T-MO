"""Guarda un ejemplo de cada correo de T-MO como .html para revisarlo en el navegador. No envía nada."""
import tempfile
from pathlib import Path

from django.core.management.base import BaseCommand

from comun.correo import armar_html

EJEMPLOS = {
    'verificar': dict(asunto='Activa tu cuenta', nombre='Luis',
                      parrafos=["Soy Tmo-T AI. Para terminar de crear tu cuenta en T'MO, confirma tu correo."],
                      boton=('Activar mi cuenta', 'https://tmo.ejemplo/verificar?token=abc'),
                      nota='El enlace vence en 3 días.', motivo='Ejemplo de verificación.'),
    'recuperar': dict(asunto='Crea una contraseña nueva', nombre='Luis',
                      parrafos=["Recibí una solicitud para cambiar tu contraseña de T'MO."],
                      boton=('Crear contraseña nueva', 'https://tmo.ejemplo/restablecer?uid=1&token=abc'),
                      nota='Si no fuiste tú, ignora este correo: tu contraseña no cambia.', motivo='Ejemplo.'),
    'invitacion': dict(asunto='Te invitaron a «App de inventario»',
                       parrafos=['Elías Gómez te invitó a unirte al proyecto «App de inventario».',
                                 'Inicia sesión para aceptarla o rechazarla:'],
                       datos=[('Proyecto', 'App de inventario'), ('Área', 'Planeación'), ('Invitado por', 'Elías Gómez')],
                       boton=('Ver invitación', 'https://tmo.ejemplo/invitaciones'),
                       nota='La invitación vence en 14 días.', motivo='Ejemplo.'),
    'recordatorio': dict(asunto='Recordatorio: Revisión de avances', nombre='Luis', parrafos=['Te recuerdo tu reunión.'],
                         datos=[('Reunión', 'Revisión de avances'), ('Cuándo', '01/12/2026 a las 10:00 (hora local)'),
                                ('Modalidad', 'Virtual'), ('Videollamada', 'https://meet.google.com/abc-defg-hij')],
                         boton=('Ver en el calendario', 'https://tmo.ejemplo/calendario?reunion=1'), motivo='Ejemplo.'),
    'aviso': dict(asunto='Aviso urgente de Elías Gómez', nombre='Luis', urgente=True,
                  parrafos=['Elías Gómez te envió este aviso por medio de Tmo-T AI:'],
                  datos=[('Mensaje', 'La entrega se adelantó al viernes.\nRevisa tus pendientes.')],
                  boton=("Abrir T'MO", 'https://tmo.ejemplo/'), motivo='Ejemplo.'),
    'incidente': dict(asunto='Incidente reportado', nombre='Elías', parrafos=['Se reportó un incidente en un proyecto que lideras.'],
                      datos=[('Incidente', 'Servidor caído'), ('Prioridad', 'alta'), ('Actividad', 'Tablero'),
                             ('Reportó', 'Mauricio Romero'), ('Descripción', 'No carga el tablero desde la mañana.')],
                      boton=('Ver incidentes', 'https://tmo.ejemplo/incidentes'), motivo='Ejemplo.'),
}


class Command(BaseCommand):
    help = 'Guarda un ejemplo de cada correo como .html (por defecto en /tmp/correos-tmo/).'

    def add_arguments(self, parser):
        parser.add_argument('--carpeta', default=str(Path(tempfile.gettempdir()) / 'correos-tmo'))

    def handle(self, *args, carpeta, **opciones):
        destino = Path(carpeta)
        destino.mkdir(parents=True, exist_ok=True)
        for nombre, datos in EJEMPLOS.items():
            datos = dict(datos)
            ruta = destino / f'{nombre}.html'
            ruta.write_text(armar_html(datos.pop('asunto'), datos.pop('parrafos'), **datos), encoding='utf-8')
            self.stdout.write(str(ruta))
