# Prompt: activar el ESP de Tmo-T AI

Copia todo lo que está debajo de la línea y pégalo en cualquier sesión de agente (Claude Code, OpenCode u otro) que
corra en la computadora donde está conectado el ESP. Si esa computadora tiene este repositorio, es más seguro pedirle
«lee y sigue `Tmo/IoT/ACTIVAR_ESP.md`»: al copiar desde un chat, los bloques de código a veces llegan cortados.

---

Necesito que el ESP32-S3 del puente de Tmo-T AI quede funcionando. Está conectado por USB a esta computadora. Hazlo en
este orden, sin saltarte pasos y sin hacer más de lo necesario.

QUÉ ES: un ESP32-S3 (USB de Espressif, fabricante 303a) con MicroPython. Al arrancar se conecta a una red Wi-Fi
conocida y consulta por HTTPS a tmo.tailb3f7d8.ts.net. Solo imprime al arrancar:
«Wi-Fi: conectado a <red> <ip>» y luego «Puente de Tmo-T AI listo en tmo.tailb3f7d8.ts.net». Después se queda callado,
y eso es normal. Si el puerto no imprime nada, no significa que esté mal.

REGLAS
- No mandes Ctrl-C ni Ctrl-D y no uses mpremote. Esas acciones detienen el puente.
- No reinicies el ESP si en el paso 0 te confirmo que el agente funciona.
- No muestres en pantalla las contraseñas de secrets.py.
- No cambies la configuración de la computadora (servicios, reglas udev) sin preguntarme.
- Si un paso falla 3 veces, detente y dime qué viste.

PASO 0. Pregúntame primero.
Pídeme que abra la página del Agente en la web de T'MO y que te diga si aparece «Tmo-T AI no está disponible».
- Si NO aparece, ya funciona: no toques nada y termina.
- Si aparece, sigue con el paso 1.

PASO 1. Encuentra el puerto.
- Linux: ls /dev/serial/by-id/ | grep -i espressif (normalmente es /dev/ttyACM0).
- macOS: ls /dev/cu.usbmodem*
- Windows: el puerto COM en el Administrador de dispositivos.
Si no aparece, pídeme que revise el cable (debe ser de datos, no solo de carga) y que lo vuelva a conectar.

PASO 2. Linux: que ModemManager no lo atore.
ModemManager abre el puerto de cada aparato USB nuevo por si es un módem, y eso deja el ESP en modo de descarga.
Revisa si esta computadora ya tiene la regla que lo evita:
    grep -s ID_MM_DEVICE_IGNORE /etc/udev/rules.d/99-espressif.rules
Si no sale nada, crea el archivo /tmp/99-espressif.rules con exactamente estas dos líneas:
    SUBSYSTEM=="tty", ATTRS{idVendor}=="303a", MODE="0666", GROUP="dialout", ENV{ID_MM_DEVICE_IGNORE}="1"
    SUBSYSTEM=="usb", ATTRS{idVendor}=="303a", ENV{ID_MM_DEVICE_IGNORE}="1"
Confirma que el archivo existe (cat /tmp/99-espressif.rules) y luego pídeme que corra yo este comando, porque pide sudo:
    sudo install -m 644 /tmp/99-espressif.rules /etc/udev/rules.d/99-espressif.rules && sudo udevadm control --reload-rules && sudo udevadm trigger
El comando copia la regla a la carpeta del sistema, la recarga y la aplica a lo que ya está conectado. No instala
programas ni toca la red. Para comprobarla:
    udevadm info -q property -n PUERTO | grep ID_MM_DEVICE_IGNORE
Debe mostrar =1. En Windows y macOS este paso no hace falta.

PASO 3. Sácalo del modo de descarga y escucha su arranque en un solo script.
Instala lo que falte: pip install pyserial esptool. Luego corre este script con Python, cambiando PUERTO por el puerto
del paso 1. Usa siempre --before no-reset --after watchdog-reset: conecta directo al ROM sin mover DTR/RTS y lo reinicia
sin borrar nada. NO uses --before default-reset (da EPROTO 71) ni --after hard-reset (lo vuelve a dejar en modo de
descarga). El script lee hasta 60 s de lo que imprime al arrancar:

    import subprocess, sys, time, serial
    PUERTO = '/dev/ttyACM0'
    r = subprocess.run([sys.executable, '-m', 'esptool', '--chip', 'esp32s3', '--port', PUERTO,
                        '--before', 'no-reset', '--after', 'watchdog-reset', 'read-mac'],
                       capture_output=True, text=True)
    print((r.stdout + r.stderr)[-600:])
    time.sleep(1)
    s = serial.Serial(); s.port = PUERTO; s.baudrate = 115200; s.timeout = 1; s.dtr = False; s.rts = False
    for _ in range(10):
        try:
            s.open(); break
        except Exception:
            time.sleep(1)
    fin, buf = time.time() + 60, b''
    while time.time() < fin and b'listo en' not in buf:
        buf += s.read(512)
    s.close()
    print(buf.decode(errors='replace')[-2000:] or '(sin salida)')

Qué hacer según lo que salga:
- esptool muestra la MAC y luego «Puente de Tmo-T AI listo»: estaba atorado y ya funciona. Ve al paso 5.
- esptool no logra conectar («Failed to connect»): no estaba en modo de descarga; el programa está corriendo. Pídeme
  que desconecte el cable, espere 5 s y lo vuelva a conectar, y en cuanto te diga que ya lo conecté, corre solo la
  parte de escuchar del script (desde la línea de serial.Serial) para ver su arranque.
- «Wi-Fi: conectando a …» repetido, sin llegar a «conectado»: ve al paso 4.
- write timeout, EPROTO, «device not configured» o que no encuentre el puerto: el USB se colgó. Pídeme que
  desconecte el cable, espere 5 s y lo vuelva a conectar. Luego repite el paso 3 (máximo 3 veces).
- «invalid header: 0xffffffff» o reinicios en bucle: el ESP no tiene programa. No lo arregles solo; avísame. Hay que
  volver a cargar MicroPython (ESP32_GENERIC_S3, SPIRAM_OCT) y los archivos de Tmo/IoT/micropython/ (boot.py,
  main.py, secrets.py y la carpeta tmo/).

PASO 4. Si no se conecta al Wi-Fi.
El ESP solo usa las redes guardadas en secrets.py (REDES y WIFI_SSID). Si ninguna está al alcance, dímelo y pregúntame
qué red usar. No la agregues por tu cuenta.

PASO 5. Cierra y resume.
Cierra cualquier script que esté leyendo el puerto (lsof /dev/ttyACM0 debe salir vacío en Linux) y no le mandes nada
más. Dime en dos líneas en qué estado lo encontraste, qué hiciste y a qué red se conectó según lo que imprimió. Pídeme
que confirme en la web que el Agente ya responde.
