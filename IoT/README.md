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
   El Wi-Fi, el identificador y la clave del dispositivo son opcionales: las redes las copia el programa de la laptop
   (o el instalador web) y la clave se obtiene al vincularlo desde la web (ver «Vincular un Stick»). `secrets.py` no se
   versiona.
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

1. **Wi-Fi.** El Stick ya no tiene red propia ni portal: solo se conecta a redes guardadas. Sin ninguna conocida
   muestra «Sin Wi-Fi» en grande con «Conectalo a tu laptop» y sigue buscando. Las redes llegan por el programa de la
   laptop (por USB o por internet), por el instalador web o desde «Red Wi-Fi» en la web.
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
4. Lo reinicia. Las redes Wi-Fi las pone el instalador o el programa de la laptop (el Stick ya no tiene red propia).

Un Stick instalado así nunca es puente de la IA: no lleva `PUENTE_CLAVE`, y en producción `IA_PUENTE_DISPOSITIVOS`
limita el puente al Stick que sí la tiene.

## Carita y ajustes desde la web

La pantalla solo muestra la carita, sin textos. Hay cinco (`consola`, la de por defecto, `clasica`, `robot`, `gatito`
y `minimal`), todas dibujadas con figuras simples, con el color de fondo y el de la cara que se eligen en la web.
`consola` es una carita propia de «consolita amigable»: ojos grandes redondeados con brillo, mejillas y boca expresiva.

- **Iniciando:** al arrancar, «Iniciando» con puntos animados (ya no la cara con X).
- **Reposo:** parpadea, mira a los lados, sonríe, bosteza o baila un poco cada 7-15 s. A los 3 minutos sin uso se
  duerme (ojos cerrados y «z» que suben, brillo bajo) y despierta con un botón o cuando llega algo de la web.
- **Escuchando:** ojos más abiertos y un punto verde mientras grabas (se dibuja una vez para no perder audio).
- **Pensando:** mira hacia arriba y tres puntos se encienden por turnos mientras llega la respuesta.
- **Hablando:** la boca se abre según el volumen de la voz que suena, a la par de la bocina.
- **Reacciones:** sorpresa breve al pulsar un botón; alegría al terminar de responder o al recibir ajustes nuevos;
  tristeza breve (sin ojos en X) si la voz falla o la grabación fue muy corta.
- **Hora:** pequeña arriba a la derecha en reposo, cuando el reloj ya tiene la hora de internet (hora del Pacífico con
  horario de verano, o `zona_minutos` fija si el servidor la manda).
- **Avisos:** solo los de problema, en grande: «Sin Wi-Fi», «Sin conexion», «Actualizando» y el código de
  vinculación. La batería aparece como un icono cuando no está conectado por USB. Nunca se muestran IP.

En cada señal (`POST /api/dispositivo/conexion/`) la respuesta trae
`"ajustes": {"volumen": 0-100, "carita", "fondo": "#RRGGBB", "color": "#RRGGBB", "animaciones": bool, "hora": bool}`.
Se aplican al momento y se guardan en `/ajustes.json`; lo que falte o no sea válido se deja como estaba (por defecto
fondo `#101828`, color `#FFFFFF`, animaciones y hora encendidas). Sin animaciones, la carita queda quieta y no se
duerme. El volumen 100 equivale al máximo seguro de la bocina (37.5 % de la señal: más volumen reinicia el Stick por
caída de voltaje cuando va por USB); en 0 no suena, pero la boca se sigue moviendo. El saludo de encendido tiene su
propio tope (45) y una rampa corta, porque es lo primero que pide corriente al arrancar.

La pantalla solo se manda cuando algo cambia: en reposo, alrededor de un envío por segundo con animaciones y ninguno sin
ellas (antes, uno cada 2 s siempre).

Los cambios llegan en segundos: cuando se cambian en la web, la espera larga de `puente/tomar/` responde `205` y el
Stick manda la señal de inmediato (un Stick que no es puente también espera ahí hasta 15 s antes de recibir `403`).

Si el servidor se reinicia (por ejemplo, en un despliegue) y el Stick deja de poder abrir conexiones, tras 3 errores de
red seguidos rehace el Wi-Fi desde cero y sigue reintentando. Ya no se reinicia por fallos de red: la espera entre
intentos crece hasta un minuto, y el watchdog solo reinicia si el firmware se cuelga de verdad. Después del primer error
cada intento espera 15 s en lugar de 45.

### Red Wi-Fi desde la web

En cada señal el Stick reporta `{"red": {"ssid", "senal"}, "redes": [nombres]}`: la red a la que está conectado, la
señal en dBm y los nombres de sus redes guardadas, sin IP ni contraseñas. La web («Mis dispositivos» → «Red Wi-Fi»)
lo muestra y permite elegir una red o quitarla de las guardadas (las redes se agregan por USB con el programa de la laptop o en el instalador); el Stick recibe los cambios en `"redes"` de la respuesta y los guarda en
`/wifi_usb.json`. Las redes de `secrets.py` que se quitan desde la web se recuerdan en `/redes_quitadas.json`. Quitar la
red en uso no la desconecta: deja de usarla cuando pierda la señal.

Desde la web también se puede elegir una red (`"red_preferida"` en la respuesta de la señal, guardada en
`/red_preferida.json`): el Stick se cambia a ella en cuanto la recibe y la prueba primero en cada reconexión. Si no la
encuentra, no conecta o no llega a T-MO por ella (3 errores seguidos), vuelve a la conexión automática hasta el
siguiente arranque y lo reporta en `"red_error"`. Con «Automática» (`null`) elige la red con mejor señal, como antes. El programa de la laptop fusiona sus redes con las
de `/wifi_usb.json`, sin borrar las que ya tenía el Stick.

### Actualizar el firmware por Wi-Fi

El Stick guarda su versión en `/version.txt` (la escriben el instalador y la actualización) y la manda en cada señal
(`"version"`). Si la respuesta trae `"actualizar": {"version"}`, muestra «Actualizando» con una barra de avance:

1. Pide `GET /api/dispositivo/firmware/` → `{"version", "archivos": [{"ruta", "tamano", "sha256"}]}`. Solo acepta
   `boot.py`, `main.py` y `tmo/<archivo>.py|.pem`; nunca `secrets.py`, `/dispositivo.json`, `/ajustes.json` ni
   `/wifi_usb.json`.
2. Descarga cada archivo de `GET /api/dispositivo/firmware/archivo/?ruta=<ruta>` por trozos de 4 KB directo a
   `<ruta>.nuevo`, verificando el tamaño y el SHA-256.
3. Solo si todos llegaron bien, los pone encima, escribe `/version.txt` y se reinicia. Si algo falla, borra los
   `.nuevo`, sigue con su versión y manda el motivo en `"error_actualizacion"` en la siguiente señal.

Con `/servidor_local.json` (pruebas) la actualización por Wi-Fi no se hace.

### Saludo al encender

Al encender, el Stick dice un saludo corto de Tmo-T AI con el nombre de pila de su dueño, según la hora local: «¡Buenos
días, Alexa! Tmo-T AI listo para ayudarte.» (5:00–11:59), «¡Buenas tardes, Alexa! Aquí Tmo-T AI.» (12:00–18:59) o
«¡Buenas noches, Alexa! Tmo-T AI a tu servicio.» (19:00–4:59). Si a los 8 s del arranque todavía no tiene la hora de
internet, usa «¡Hola, Alexa! Soy Tmo-T AI.». Espera a que el Wi-Fi esté conectado (hasta 15 s) para no sumar la
conexión y la bocina, suena con un volumen máximo de 45 y una rampa corta, y un botón lo interrumpe. Si el Stick se
reinició 3 veces antes de llegar a los 60 s estables, arranca sin saludo para no repetir la caída; al minuto estable
se borra la cuenta y el saludo vuelve en el siguiente encendido.

Los cuatro audios (PCM de 16 bits, mono, 22050 Hz; unos 110–190 KB cada uno) viven en `/saludo/<franja>.pcm` con su
versión en `/saludo/version.txt`, así suenan aunque el servidor o la voz tarden. La señal trae `saludo_version`; solo
si cambia (otro nombre, otra cuenta o frases editadas), el puente descarga `GET /api/dispositivo/saludo/` y cada
`/api/dispositivo/saludo/audio/?franja=…` por trozos con su SHA-256, y los pone encima solo si llegaron todos. Si la voz
del servidor no está lista (503), conserva el saludo anterior y lo reintenta a los 5 minutos. Un Stick recién instalado
no dice nada la primera vez: lo descarga en segundo plano y saluda desde el siguiente encendido. Al desvincularse borra
el saludo, porque llevaba el nombre del dueño anterior.

### Diagnóstico de reinicios

El Stick guarda en su flash lo necesario para saber por qué se reinició, sin tener que reproducirlo con la computadora
conectada:

- `/arranques.txt`: las últimas 20 líneas `causa motivo libre=<bytes>`. Las causas son las de MicroPython:
  `1` encendido o caída de voltaje, `2` falla grave, `3` perro guardián, `4` reinicio por software, `5` despertar.
- `/eventos.txt`: las últimas 120 marcas con los ticks de ese arranque: `arranque`, `interfaz`, `saludo_inicio`,
  `saludo_fin`, `red_conectada`, `red_fallo`, `red_sin_servidor`, `red_recuperada`, `saludo_descarga`, `ota_inicio`,
  etc. El saludo anota batería, USB, si la lectura es válida, volumen y memoria libre antes y después de sonar.
- `/errores.txt`: las últimas excepciones con su traza (`interfaz`, `saludo`, `puente`).

Los fallos de red ya no reinician el Stick. `red_sin_servidor` se repite cada minuto mientras dure la caída y
`red_recuperada` marca cuándo volvió el servidor. `red_fallo` incluye `etapa=dns|tcp|tls|leer|escribir|http` para
saber dónde se quedó. El watchdog de 180 s solo reinicia si el firmware se cuelga de verdad.

Con el Stick por USB, desde `IoT/micropython`:

```bash
mpremote fs cat :/arranques.txt
mpremote fs cat :/eventos.txt
mpremote fs cat :/errores.txt
```

Si `/arranques.txt` repite `1` justo después de `saludo_inicio`, es caída de voltaje al sonar: baja el volumen en la
web, prueba otro cable o un puerto USB directo (sin hub) y revisa la batería en `saludo_fin`. Si repite `3`, algo se
quedó colgado y el perro guardián reinició; si repite `2`, mira la traza en `/errores.txt`. Una batería `4–8 mV` o
`bateria_valida=False` es una lectura inválida del PM1, no una batería descargada: el nivel se ignora con USB. Para
borrar la cuenta de reinicios y volver a probar el saludo: `mpremote fs rm :/interfaz_intentos`.

## Programa de la laptop

`laptop/tmo_laptop.py` corre en segundo plano en una computadora y, cuando se le conecta por USB un Stick con el
firmware de T-MO, le pasa las redes Wi-Fi guardadas en esa computadora. Así no hace falta agregarlas desde la web. No
usa internet, no necesita cuenta ni token y no manda nada al servidor.

- **Cuándo actúa:** revisa cada 5 s si hay un ESP conectado (`/dev/serial/by-id/*Espressif*`) y comprueba que tenga el
  firmware de T-MO (`/tmo/puente.py`). Las demás placas no se tocan.
- **Qué escribe:** fusiona en `/wifi_usb.json` del Stick las redes de la computadora (la actual primero, máximo 10) con
  las que el Stick ya tenía, sin borrarlas, y lo reinicia solo si cambió algo. Mientras siga conectado con la misma
  lista no lo vuelve a tocar; al desconectarlo y conectarlo de nuevo se revisa otra vez.
- **Qué redes:** solo de 2.4 GHz (descarta las vistas solo en 5 GHz o con nombre de 5 GHz) y nunca las empresariales
  802.1X, que el ESP no soporta. Linux con NetworkManager; Windows con `netsh`, soporte básico.
- **Privacidad:** el registro nunca muestra contraseñas y el estado (`~/.local/state/tmo-laptop/`) queda con permisos
  600 y sin contraseñas.

**Ojo:** conectar un Stick a tu computadora le pasa tus redes guardadas, con sus contraseñas, aunque el Stick sea de
otra persona. Conecta solo los Stick a los que quieras darles tus redes, o detén el servicio antes.

```bash
bash IoT/laptop/instalar.sh                # crea tmo-laptop.service (servicio de usuario, sin sudo)
journalctl --user -u tmo-laptop -f         # ver lo que hace
bash IoT/laptop/instalar.sh --desinstalar
```

Pruebas: `python3 -m unittest IoT/laptop/test_tmo_laptop.py`.

`tmo-laptop.service` reemplaza a `sincronizar_wifi.py` y su servicio `tmo-stick-wifi.service` (que solo copiaba al Stick
cuyo número de serie USB se configuraba). Cuando `tmo-laptop` funcione, detén el viejo con
`systemctl --user disable --now tmo-stick-wifi.service`.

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
