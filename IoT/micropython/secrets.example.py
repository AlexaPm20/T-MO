"""Plantilla de credenciales del puente de Tmo-T AI. Copiar como secrets.py y completar; secrets.py no se versiona."""

WIFI_SSID = "nombre-de-la-red"
WIFI_PASSWORD = "contraseña-wifi"
# Redes conocidas, en orden de preferencia (además de WIFI_SSID):
# REDES = [("oficina", "contraseña"), ("celular", "contraseña")]

# Servidor de TMO (sin https://). Todo va por HTTPS validando el certificado.
PUENTE_HOST = "tmo.<tailnet>.ts.net"
# IA_PUENTE_CLAVE de Backend/.env del servidor: abre la ruta /puente-ia/ hacia la IA local.
PUENTE_CLAVE = "clave-del-puente"

# Dispositivo registrado en Mi agente: identificador y clave que muestra la web al generarla.
DISPOSITIVO = "M5S3-XXXXXXXX"
CLAVE_DISPOSITIVO = "clave-del-dispositivo"

# LED que se enciende mientras la IA trabaja
LED_PIN = 2
