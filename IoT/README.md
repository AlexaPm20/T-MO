# Puente de Tmo-T AI (ESP32)

El agente Tmo-T AI solo funciona mientras este ESP32 esté conectado: lleva cada petición del agente a la IA local del
servidor y devuelve la respuesta. Si se apaga o pierde la red, la pantalla del agente queda deshabilitada a los 30 s.

## Cómo funciona

1. Consulta `GET /api/dispositivo/puente/tomar/` (espera larga de hasta 15 s). Recibe `{id, ruta, cuerpo}` o 204.
2. Manda `cuerpo` tal cual a `https://<servidor>/puente-ia/api/chat` con la cabecera `X-Puente-Clave`.
3. Devuelve el `message` de la IA (con sus `tool_calls`) y los tokens con `POST /api/dispositivo/puente/entregar/`.

Todo va por HTTPS validando el certificado (raíces ISRG de Let's Encrypt en `tmo/isrg_raiz.pem`), así que funciona
desde cualquier red con internet. Una sola conexión TLS se reutiliza (keep-alive). El LED se enciende mientras la IA
trabaja y un watchdog reinicia el ESP si algo se cuelga.

## Cargarlo

Requisitos: MicroPython 1.29 para ESP32 y `mpremote` (`pip install mpremote`).

1. En la web, en «Mi agente», vincula el dispositivo y genera su clave (se muestra una sola vez).
2. Copia `micropython/secrets.example.py` como `micropython/secrets.py` y llena el Wi-Fi, el servidor, la clave del
   puente (`IA_PUENTE_CLAVE` de `Backend/.env` del servidor) y el identificador y la clave del dispositivo.
   `secrets.py` no se versiona.
3. Con el ESP conectado por USB, desde `IoT/micropython`:

   ```bash
   mpremote fs cp -r boot.py main.py secrets.py tmo :
   mpremote reset
   ```

4. `mpremote repl` muestra el registro: «Puente de Tmo-T AI listo en …» y una línea por petición atendida.

En el servidor, `IA_PUENTE_DISPOSITIVOS` puede limitar qué dispositivos sirven de puente (identificadores separados
por comas). Después de cambiar `IA_PUENTE_CLAVE`, corre `bash deploy/instalar.sh` para que Caddy tome la clave nueva.

## Wi-Fi de la laptop

`sincronizar_wifi.py` vigila el USB y, cuando el ESP está conectado, le copia la red Wi-Fi activa de la laptop en
`/wifi_usb.json` y lo reinicia. Solo lo hace si la red cambió. Requiere `mpremote` en el mismo entorno de Python y
puede correr como servicio de usuario de systemd. La contraseña de esa red queda guardada dentro del ESP.

## Voz

Mantén presionado el botón del pitido, habla hasta 8 segundos y suéltalo. El Stick envía el audio a
`POST /api/dispositivo/voz/`, el servidor lo transcribe con Whisper `tiny` y lo atiende como un mensaje del chat: las
acciones piden confirmación («sí» o «no», también por voz). La respuesta aparece en pantalla y el otro botón avanza.

En el servidor, la voz usa un entorno aparte y no cambia los servicios existentes:

```bash
cd Backend
python3.12 -m venv .venv-voz
.venv-voz/bin/python -m pip install -r requirements-voz.txt
.venv-voz/bin/python agente/transcriptor.py --preparar
```

`VOZ_VIGILAR_OLLAMA=127.0.0.1:11434` en `Backend/.env` pausa la voz mientras Ollama esté detenido. Para probar la voz
contra un servidor local, crea `/voz_local.json` en el ESP con `{"host": "<IP de la laptop>", "puerto": 8000}`.

## Pruebas con un servidor local

Con `/servidor_local.json` en el ESP (`{"host": "<IP de la laptop>", "puerto": 8000}`), el puente toma los trabajos de
ese servidor por HTTP y sigue pidiendo la IA a `PUENTE_HOST` por HTTPS. Mientras tanto, producción queda sin puente.
Para volver: `mpremote fs rm :/servidor_local.json` y `mpremote reset`.

## Red y energía

- El ESP solo necesita Wi-Fi con internet: el servidor es público, así que da igual a qué computadora o cargador esté
  conectado (el USB solo le da energía). Busca primero las redes conocidas de `secrets.py` (`REDES` y `WIFI_SSID`) que
  estén a su alcance, de mayor a menor señal; luego las conocidas ocultas y, al final, una red abierta. Si pierde la
  red, se vuelve a conectar solo.
- En Linux, ModemManager puede abrir el puerto del ESP y dejarlo en modo de descarga (sin salida ni Wi-Fi). Para
  evitarlo, instala esta regla en la computadora donde lo conectes:

  ```
  # /etc/udev/rules.d/99-espressif.rules
  SUBSYSTEM=="tty", ATTRS{idVendor}=="303a", MODE="0666", GROUP="dialout", ENV{ID_MM_DEVICE_IGNORE}="1"
  SUBSYSTEM=="usb", ATTRS{idVendor}=="303a", ENV{ID_MM_DEVICE_IGNORE}="1"
  ```

  y recarga con `sudo udevadm control --reload-rules && sudo udevadm trigger`. Si ya quedó en modo de descarga:
  `esptool --chip esp32s3 --port /dev/ttyACM0 --before no-reset --after watchdog-reset read-mac`.
