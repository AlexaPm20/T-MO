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

1. Copia `micropython/secrets.example.py` como `micropython/secrets.py` y llena el servidor (`PUENTE_HOST`) y, solo
   en el Stick que hará de puente de la IA, la clave del puente (`IA_PUENTE_CLAVE` de `Backend/.env` del servidor).
   El Wi-Fi, el identificador y la clave del dispositivo son opcionales: el Wi-Fi se configura desde la red propia
   del Stick y la clave se obtiene al vincularlo desde la web (ver «Vincular un Stick»). `secrets.py` no se versiona.
2. (Opcional, Sticks configurados antes) Si `secrets.py` trae `DISPOSITIVO` y `CLAVE_DISPOSITIVO`, se siguen usando.
3. Con el ESP conectado por USB, desde `IoT/micropython`:

   ```bash
   mpremote fs cp -r boot.py main.py secrets.py tmo :
   mpremote reset
   ```

4. `mpremote repl` muestra el registro: «Puente de Tmo-T AI listo en …» y una línea por petición atendida.

En el servidor, `IA_PUENTE_DISPOSITIVOS` puede limitar qué dispositivos sirven de puente (identificadores separados
por comas). Después de cambiar `IA_PUENTE_CLAVE`, corre `bash deploy/instalar.sh` para que Caddy tome la clave nueva.

## Vincular un Stick (sin terminal)

1. **Wi-Fi.** Sin red conocida, la carita muestra «Sin Wi-Fi: boton B». Con el botón B aparecen la red propia
   (`TMO-StickS3`) y su clave. Desde el celular, conéctate a esa red y abre `tmo.stick` en el navegador (el Stick
   responde el DNS de su red, así que cualquier nombre lleva a su portal); guarda la red Wi-Fi y el Stick se reinicia.
2. **Código.** Ya con internet y sin clave guardada, el Stick pide un código con
   `POST /api/dispositivo/vincular/iniciar/` (`{"identificador"}` → `{"codigo", "expira_en"}`) y lo muestra en grande.
3. **Web.** En «Mi agente» → «Vincular dispositivo», escribe el código. El Stick consulta cada 3 s
   `POST /api/dispositivo/vincular/estado/` (`{"identificador", "codigo"}` → `{"estado": "pendiente" | "vinculado" |
   "expirado", "clave"?}`); al quedar vinculado guarda la clave en `/dispositivo.json` y empieza a atender. Si el código
   expira, pide otro.

El identificador es el de `secrets.py` si lo trae; si no, uno fijo derivado del chip (`M5S3-` + 8 hexadecimales). Si
el servidor rechaza la clave dos veces seguidas (401, por ejemplo porque lo desvincularon en la web), el Stick la
olvida y vuelve a mostrar un código.

## Instalar un Stick nuevo desde la web

En «Agente → Mis dispositivos», una cuenta sin Stick ve «Instalar en un Stick nuevo». Funciona en Chrome o Edge
(Web Serial; Firefox no lo permite) con el Stick conectado por USB:

1. Borra el Stick e instala MicroPython 1.29 (`Frontend/public/firmware/`, variante `ESP32_GENERIC_S3`
   `SPIRAM_OCT`) con esptool-js.
2. El navegador pide elegir el Stick otra vez, porque MicroPython usa otro USB que el modo de descarga.
3. Lee el identificador del chip (`M5S3-` + 8 hexadecimales), lo liga a la cuenta con `POST /api/agente/instalar/`
   (sin código de 6 dígitos) y copia el firmware de `GET /api/agente/firmware/`, un `secrets.py` con solo
   `PUENTE_HOST`, la clave en `/dispositivo.json` y los ajustes en `/ajustes.json`.
4. Lo reinicia. El Wi-Fi no se instala: se configura en el Stick con el botón B y `tmo.stick`.

Un Stick instalado así nunca es puente de la IA: no lleva `PUENTE_CLAVE`, y en producción `IA_PUENTE_DISPOSITIVOS`
limita el puente al Stick que sí la tiene.

## Carita y ajustes desde la web

La pantalla muestra una carita en lugar de texto. Hay cuatro (`clasica`, `robot`, `gatito`, `minimal`), con estos
estados:

- **Reposo:** parpadea de vez en cuando; abajo, la batería o «USB».
- **Escuchando:** ojos más abiertos y un punto verde mientras grabas (se dibuja una vez para no perder audio).
- **Pensando:** mira hacia arriba y tres puntos se encienden por turnos mientras llega la respuesta.
- **Hablando:** la boca se abre según el volumen de la voz que suena, a la par de la bocina.
- **Error:** ojos en X o en línea, en rojo o ámbar, con un aviso corto («Sin Wi-Fi», «Sin conexion con T-MO»).

El texto queda para lo imprescindible: el código de vinculación, los avisos cortos y la última respuesta, que se puede
leer con el botón B (se muestra sola si la voz no llega). La pantalla ya no muestra direcciones IP; solo salen en el
registro por serie.

Cada minuto el Stick manda `POST /api/dispositivo/conexion/`; si la respuesta trae
`"ajustes": {"volumen": 0-100, "carita": "clasica" | "robot" | "gatito" | "minimal"}`, los aplica al momento y los
guarda en `/ajustes.json` para el próximo arranque. El volumen 100 equivale al máximo seguro de la bocina (37.5 % de la
señal: más volumen reinicia el Stick por caída de voltaje cuando va por USB); en 0 no suena, pero la boca se sigue
moviendo.

Los cambios llegan en segundos: cuando se cambian en la web, la espera larga de `puente/tomar/` responde `205` y el
Stick manda la señal de inmediato (un Stick que no es puente también espera ahí hasta 15 s antes de recibir `403`).

Si el servidor se reinicia (por ejemplo, en un despliegue) y el Stick deja de poder abrir conexiones, tras 3 errores de
red seguidos rehace el Wi-Fi desde cero y tras 6 se reinicia; después del primer error cada intento espera 15 s en lugar
de 45. Así se recupera en uno o dos minutos en lugar de quedarse en «Sin conexion con T-MO».

### Red Wi-Fi desde la web

En cada señal el Stick reporta `{"red": {"ssid", "senal"}, "redes": [nombres]}`: la red a la que está conectado, la
señal en dBm y los nombres de sus redes guardadas, sin IP ni contraseñas. La web («Mis dispositivos» → «Red Wi-Fi»)
lo muestra y permite agregar o quitar redes; el Stick recibe los cambios en `"redes"` de la respuesta y los guarda en
`/wifi_usb.json`. Las redes de `secrets.py` que se quitan desde la web se recuerdan en `/redes_quitadas.json`. Quitar la
red en uso no la desconecta: deja de usarla cuando pierda la señal.

Desde la web también se puede elegir una red (`"red_preferida"` en la respuesta de la señal, guardada en
`/red_preferida.json`): el Stick se cambia a ella en cuanto la recibe y la prueba primero en cada reconexión. Si no la
encuentra, no conecta o no llega a T-MO por ella (3 errores seguidos), vuelve a la conexión automática hasta el
siguiente arranque y lo reporta en `"red_error"`. Con «Automática» (`null`) elige la red con mejor señal, como antes. Si `sincronizar_wifi.py` vuelve a copiar las redes
de la laptop, reemplaza `/wifi_usb.json` con las de la laptop.

## Wi-Fi de la laptop

`sincronizar_wifi.py` vigila el USB y, cuando el ESP está conectado, le copia la red Wi-Fi activa de la laptop en
`/wifi_usb.json` y lo reinicia. Solo lo hace si la red cambió. Requiere `mpremote` en el mismo entorno de Python y
puede correr como servicio de usuario de systemd. La contraseña de esa red queda guardada dentro del ESP.

## Voz

Mantén presionado el botón del pitido, habla hasta 8 segundos y suéltalo. El Stick envía el audio a
`POST /api/dispositivo/voz/`, el servidor lo transcribe con Whisper `base` y lo atiende como un mensaje del chat: las
acciones piden confirmación («sí» o «no», también por voz). La respuesta se escucha mientras la carita mueve la
boca; con el otro botón se puede leer en texto.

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
