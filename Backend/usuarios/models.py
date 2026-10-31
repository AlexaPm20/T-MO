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
        extra.setdefault('rol', Usuario.Rol.LIDER)
        extra.setdefault('debe_cambiar_password', False)
        return self.create_user(correo, password, **extra)


class EstadoUsuario(models.TextChoices):
    """Estados de una cuenta: activa o inactiva."""
    ACTIVO = 'activo', 'Activo'
    INACTIVO = 'inactivo', 'Inactivo'


class RolUsuario(models.TextChoices):
    """Roles del sistema: líder o miembro."""
    LIDER = 'lider', 'Líder'
    MIEMBRO = 'miembro', 'Miembro'


class Usuario(AbstractBaseUser):
    """Usuario del sistema; inicia sesión con su correo."""

    Estado = EstadoUsuario
    Rol = RolUsuario
    last_login = None

    nombre_pila = models.CharField(max_length=80, db_column='nombrePila')
    pri_ape = models.CharField(max_length=80, db_column='priApe')
    seg_ape = models.CharField(max_length=80, null=True, blank=True, db_column='segApe')
    correo = models.EmailField(max_length=150, unique=True)
    password = models.CharField(max_length=255)
    foto = models.URLField(max_length=500, null=True, blank=True)
    estado = models.CharField(max_length=20, choices=Estado, default=Estado.ACTIVO, db_default=Estado.ACTIVO)
    rol = models.CharField(max_length=20, choices=Rol, default=Rol.MIEMBRO, db_default=Rol.MIEMBRO)
    debe_cambiar_password = models.BooleanField(default=True, db_default=True, db_column='debeCambiarPassword')

    objects = UsuarioManager()

    USERNAME_FIELD = 'correo'
    EMAIL_FIELD = 'correo'
    REQUIRED_FIELDS = ['nombre_pila', 'pri_ape']

    class Meta:
        db_table = 'USUARIO'
        constraints = [
            check_choices('estado', EstadoUsuario, 'ck_usuario_estado'),
            check_choices('rol', RolUsuario, 'ck_usuario_rol'),
            models.CheckConstraint(condition=Q(correo__regex=r'^[^@\s]+@[^@\s]+\.[^@\s]+$'), name='ck_usuario_correo'),
        ]

    def __str__(self):
        return self.nombre_completo

    @property
    def is_active(self):
        return self.estado == self.Estado.ACTIVO

    @property
    def es_lider(self):
        return self.rol == self.Rol.LIDER

    @property
    def nombre_completo(self) -> str:
        return f'{self.nombre_pila} {self.pri_ape}'
