import os
from datetime import timedelta
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / '.env')


def env_list(nombre, defecto=''):
    return [x.strip() for x in os.getenv(nombre, defecto).split(',') if x.strip()]


SECRET_KEY = os.environ['DJANGO_SECRET_KEY']
DEBUG = os.getenv('DJANGO_DEBUG', 'False') == 'True'
ALLOWED_HOSTS = env_list('DJANGO_ALLOWED_HOSTS', 'localhost,127.0.0.1')

# Director de la oficina: «servidor» (servicio Node autoritativo) o «navegador» (rollback).
# En modo servidor todas las oficinas usan el mismo motor; solo cambian sus integrantes.
OFICINA_DIRECTOR = os.getenv('OFICINA_DIRECTOR', 'navegador').strip().lower()
# Servicio local que arranca y apaga una instancia de oficina por proyecto.
OFICINA_CONTROL_URL = os.getenv('OFICINA_CONTROL_URL', 'http://127.0.0.1:8011/').rstrip('/') + '/'
# Token interno del servicio de simulación. Nunca se expone al frontend.
OFICINA_SIM_TOKEN = os.getenv('OFICINA_SIM_TOKEN', '')

INSTALLED_APPS = [
    'django.contrib.contenttypes',
    'django.contrib.auth',
    'django.contrib.staticfiles',
    'django.contrib.postgres',
    'rest_framework',
    'corsheaders',
    'drf_spectacular',
    'usuarios',
    'proyectos',
    'actividades',
    'documentos',
    'incidentes',
    'reuniones',
    'agente',
    'notificaciones',
    'analitica',
    'basedatos',
]

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'corsheaders.middleware.CorsMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'config.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [],
        'APP_DIRS': True,
        'OPTIONS': {'context_processors': ['django.template.context_processors.request']},
    },
]

WSGI_APPLICATION = 'config.wsgi.application'

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.postgresql',
        'NAME': os.getenv('DB_NAME', 'gestion_equipos'),
        'USER': os.getenv('DB_USER', 'gestion'),
        'PASSWORD': os.getenv('DB_PASSWORD', ''),
        'HOST': os.getenv('DB_HOST', 'localhost'),
        'PORT': os.getenv('DB_PORT', '5432'),
    }
}

AUTH_USER_MODEL = 'usuarios.Usuario'

PASSWORD_HASHERS = [
    'django.contrib.auth.hashers.BCryptSHA256PasswordHasher',
    'django.contrib.auth.hashers.PBKDF2PasswordHasher',
]

AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'usuarios.validadores.SimilitudConDatos',
     'OPTIONS': {'user_attributes': ('correo', 'nombre_pila', 'pri_ape')}},
    {'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator', 'OPTIONS': {'min_length': 8}},
    {'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator'},
    {'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator'},
]

LANGUAGE_CODE = 'es-mx'
TIME_ZONE = 'America/Tijuana'
USE_I18N = True
USE_TZ = True

STATIC_URL = 'static/'
# collectstatic copia aquí los archivos estáticos; en producción los sirve Caddy.
STATIC_ROOT = BASE_DIR / 'staticfiles'

CLOUDINARY_URL = os.getenv('CLOUDINARY_URL', '')
MEDIA_URL = '/media/'
MEDIA_ROOT = BASE_DIR / 'media'
BACKEND_URL = os.getenv('BACKEND_URL', 'http://localhost:8000')
FRONTEND_URL = os.getenv('FRONTEND_URL', 'http://localhost:5173')

# Convertidor de documentos (Gotenberg con LibreOffice, contenedor tmo_convertidor solo en 127.0.0.1).
CONVERTIDOR_URL = os.getenv('CONVERTIDOR_URL', 'http://127.0.0.1:3010')
# PDFs de los documentos Word: caché privada fuera de media/ (Caddy sirve media/ sin sesión).
PDF_ROOT = BASE_DIR / 'privado' / 'pdf'

# Tmo-T AI: IA local del servidor (Ollama del host) a la que llega solo el ESP puente, por Caddy (/puente-ia/) con
# la cabecera X-Puente-Clave = IA_PUENTE_CLAVE. El chat web admite Ollama directo por IA_OLLAMA_URL (agente/chat.py).
# Mismo modelo y contexto que el otro agente del servidor: con OLLAMA_MAX_LOADED_MODELS=1, otro modelo u otro
# num_ctx/num_thread obligarían a Ollama a recargar en cada cambio. Los modelos que razonan (qwen3 híbrido) se piden
# con think=false (agente/puente.py).
IA_PUENTE_CLAVE = os.getenv('IA_PUENTE_CLAVE', '')
IA_PUENTE_DISPOSITIVOS = [x.upper() for x in env_list('IA_PUENTE_DISPOSITIVOS', '')]  # vacío: cualquiera
IA_MODELO = os.getenv('IA_MODELO', 'qwen3:4b-instruct')
IA_CONTEXTO = int(os.getenv('IA_CONTEXTO', '2048'))
IA_HILOS = int(os.getenv('IA_HILOS', '3'))
IA_ESPERA_SEGUNDOS = float(os.getenv('IA_ESPERA_SEGUNDOS', '40'))
# Muestras de voz para calibrar el M5: solo se guardan cuando se activa a mano. La carpeta está fuera de git.
VOZ_GUARDAR_MUESTRAS = os.getenv('VOZ_GUARDAR_MUESTRAS', '').strip().lower() in ('1', 'true', 'si')
VOZ_MUESTRAS_DIR = Path(os.getenv('VOZ_MUESTRAS_DIR', str(BASE_DIR / 'voces' / 'muestras')))

EMAIL_BACKEND = os.getenv('EMAIL_BACKEND', 'django.core.mail.backends.console.EmailBackend')
EMAIL_HOST = os.getenv('EMAIL_HOST', '')
EMAIL_PORT = int(os.getenv('EMAIL_PORT', '587'))
EMAIL_HOST_USER = os.getenv('EMAIL_HOST_USER', '')
EMAIL_HOST_PASSWORD = os.getenv('EMAIL_HOST_PASSWORD', '')
EMAIL_USE_TLS = os.getenv('EMAIL_USE_TLS', 'True') == 'True'
EMAIL_TIMEOUT = int(os.getenv('EMAIL_TIMEOUT', '20'))
DEFAULT_FROM_EMAIL = os.getenv('DEFAULT_FROM_EMAIL', 'Gestión de equipos <no-responder@ut-tijuana.edu.mx>')

# Reuniones virtuales: evento + link de Meet en el calendario de Google de tmo.avisos@gmail.com
# (OAuth de una sola vez con `manage.py autorizar_google`). Sin credenciales las reuniones se
# agendan sin enlace y se puede pegar un link a mano (reuniones/google.py).
GOOGLE_CLIENT_ID = os.getenv('GOOGLE_CLIENT_ID', '')
GOOGLE_CLIENT_SECRET = os.getenv('GOOGLE_CLIENT_SECRET', '')
GOOGLE_REFRESH_TOKEN = os.getenv('GOOGLE_REFRESH_TOKEN', '')
GOOGLE_CALENDAR_ID = os.getenv('GOOGLE_CALENDAR_ID', 'primary')
DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': ['comun.autenticacion.JWTConActividad'],
    'DEFAULT_PERMISSION_CLASSES': ['rest_framework.permissions.IsAuthenticated'],
    'DEFAULT_SCHEMA_CLASS': 'drf_spectacular.openapi.AutoSchema',
    'EXCEPTION_HANDLER': 'comun.api.manejar_errores',
}

SIMPLE_JWT = {
    'ACCESS_TOKEN_LIFETIME': timedelta(minutes=30),
    'REFRESH_TOKEN_LIFETIME': timedelta(days=1),
    'USER_ID_FIELD': 'id',
    'UPDATE_LAST_LOGIN': False,
}

SPECTACULAR_SETTINGS = {
    'TITLE': 'Sistema de Gestión de Equipos · API',
    'DESCRIPTION': 'Inicia sesión en POST /api/auth/login/ y usa el botón Authorize con el token access.',
    'VERSION': '0.20.13',
    'COMPONENT_SPLIT_REQUEST': True,
    'ENUM_NAME_OVERRIDES': {
        'EstadoActividadEnum': 'actividades.models.EstadoActividad',
        'EstadoProyectoEnum': 'proyectos.models.EstadoProyecto',
        'EstadoIncidenteEnum': 'incidentes.models.EstadoIncidente',
        'EstadoReunionEnum': 'reuniones.models.EstadoReunion',
        'EstadoPeticionEnum': 'agente.models.EstadoPeticionAgente',
        'EstadoUsuarioEnum': 'usuarios.models.EstadoUsuario',
        'TipoPlantillaEnum': 'documentos.models.TipoPlantillaDocumento',
        'TipoPeticionEnum': 'agente.models.TipoPeticionAgente',
        'TipoAprendizajeEnum': 'agente.models.TipoAprendizaje',
        'OrigenAprendizajeEnum': 'agente.models.OrigenAprendizaje',
        'PrioridadEnum': 'comun.modelos.Prioridad',
    },
    'SERVE_PERMISSIONS': ['rest_framework.permissions.AllowAny'],
}

CORS_ALLOWED_ORIGINS = env_list('CORS_ALLOWED_ORIGINS', 'http://localhost:5173')
CSRF_TRUSTED_ORIGINS = env_list('CSRF_TRUSTED_ORIGINS', '')

# Detrás de un proxy con HTTPS (Caddy + Tailscale Funnel) Django recibe HTTP; este
# encabezado le indica que la petición original llegó por HTTPS.
if os.getenv('DJANGO_TRUST_X_FORWARDED_PROTO', 'False') == 'True':
    SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
