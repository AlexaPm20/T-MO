from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.db import models
from django.db.models import Q

from comun.modelos import check_choices


class UsuarioManager(BaseUserManager):
    """Crea usuarios normales y líderes."""
    use_in_migrations = True

    @classmethod
    def normalize_email(cls, email):
        return (email or '').strip().lower()

    def get_by_natural_key(self, correo):
        return self.get(correo=self.normalize_email(correo))

    def create_user(self, correo, password=None, **extra):
        if not correo:
            raise ValueError('El correo es obligatorio.')
        usuario = self.model(correo=self.normalize_email(correo), **extra)
        usuario.set_password(password)
        usuario.save(using=self._db)
        return usuario

    def create_superuser(self, correo, password=None, **extra):
        extra.setdefault('debe_cambiar_password', False)
        extra.setdefault('correo_verificado', True)
        return self.create_user(correo, password, **extra)


class EstadoUsuario(models.TextChoices):
    """Estados de una cuenta: activa o inactiva."""
    ACTIVO = 'activo', 'Activo'
    INACTIVO = 'inactivo', 'Inactivo'


class Usuario(AbstractBaseUser):
    """Usuario del sistema; inicia sesión con su correo. Su rol (líder o miembro) es por proyecto."""

    Estado = EstadoUsuario
    last_login = None

    nombre_pila = models.CharField(max_length=80, db_column='nombrePila')
    pri_ape = models.CharField(max_length=80, db_column='priApe')
    seg_ape = models.CharField(max_length=80, null=True, blank=True, db_column='segApe')
    correo = models.EmailField(max_length=150, unique=True)
    password = models.CharField(max_length=255)
    foto = models.URLField(max_length=500, null=True, blank=True)
    estado = models.CharField(max_length=20, choices=Estado, default=Estado.ACTIVO, db_default=Estado.ACTIVO)
    correo_verificado = models.BooleanField(default=False, db_default=False, db_column='correoVerificado')
    debe_cambiar_password = models.BooleanField(default=True, db_default=True, db_column='debeCambiarPassword')
    # Administra la consola del agente (/consola): dashboard, banco de respuestas y registro de preguntas
    admin_agente = models.BooleanField(default=False, db_default=False, db_column='adminAgente')
    # Último uso de la web (como máximo se actualiza una vez por minuto); la oficina virtual lo usa para «en línea»
    ultima_actividad = models.DateTimeField(null=True, blank=True, db_column='ultimaActividad')
    # Apariencia elegida para su monito de la oficina; vacía = la automática (por su id)
    apariencia = models.JSONField(null=True, blank=True, db_column='apariencia')
    # Preferencia personal: los avisos de la app siempre llegan; este campo solo controla el correo
    recibir_correos = models.BooleanField(default=True, db_default=True, db_column='recibirCorreos')
    # Se incrementa en cada inicio de sesión: invalida el navegador anterior y sus tokens.
    sesion_version = models.PositiveBigIntegerField(default=0, db_default=0, db_column='sesionVersion')
    # Hay una sesión web abierta y no se ha cerrado desde este u otro dispositivo.
    sesion_activa = models.BooleanField(default=False, db_default=False, db_column='sesionActiva')
    # Código temporal para liberar la sesión desde el login si se perdió el otro dispositivo.
    sesion_codigo_hash = models.CharField(max_length=128, null=True, blank=True, db_column='sesionCodigoHash')
    sesion_codigo_expira = models.DateTimeField(null=True, blank=True, db_column='sesionCodigoExpira')
    sesion_codigo_intentos = models.PositiveSmallIntegerField(default=0, db_default=0, db_column='sesionCodigoIntentos')

    objects = UsuarioManager()

    USERNAME_FIELD = 'correo'
    EMAIL_FIELD = 'correo'
    REQUIRED_FIELDS = ['nombre_pila', 'pri_ape']

    class Meta:
        db_table = 'USUARIO'
        constraints = [
            check_choices('estado', EstadoUsuario, 'ck_usuario_estado'),
            models.CheckConstraint(condition=Q(correo__regex=r'^[^@\s]+@[^@\s]+\.[^@\s]+$'), name='ck_usuario_correo'),
        ]

    def __str__(self):
        return self.nombre_completo

    @property
    def is_active(self):
        return self.estado == self.Estado.ACTIVO

    @property
    def es_lider(self):
        """Lidera al menos un proyecto (catálogos generales, analítica y agente)."""
        return self.participaciones.filter(rol='lider').exists()

    def es_lider_de(self, proyecto):
        return self.participaciones.filter(proyecto=proyecto, rol='lider').exists()

    def rol_en(self, proyecto):
        return self.participaciones.filter(proyecto=proyecto).values_list('rol', flat=True).first()

    @property
    def nombre_completo(self) -> str:
        return f'{self.nombre_pila} {self.pri_ape}'
