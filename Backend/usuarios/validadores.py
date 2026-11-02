from django.contrib.auth.password_validation import UserAttributeSimilarityValidator
from django.core.exceptions import ValidationError

NOMBRES = {'correo': 'tu correo', 'nombre pila': 'tu nombre', 'pri ape': 'tu primer apellido'}


class SimilitudConDatos(UserAttributeSimilarityValidator):
    """Rechaza contraseñas parecidas a los datos del usuario, nombrando el dato en lenguaje natural."""

    def validate(self, password, user=None):
        try:
            super().validate(password, user)
        except ValidationError as error:
            dato = NOMBRES.get(error.params['verbose_name'], 'tus datos')
            raise ValidationError(f'La contraseña se parece demasiado a {dato}.', code=error.code)

    def get_help_text(self):
        return 'La contraseña no puede parecerse a tu nombre, apellido o correo.'
