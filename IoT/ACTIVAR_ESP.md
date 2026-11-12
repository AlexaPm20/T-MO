# Prompt: activar el ESP de Tmo-T AI

Copia todo lo que está debajo de la línea y pégalo en cualquier sesión de agente (Claude Code, OpenCode u otro) que
corra en la computadora donde está conectado el ESP.

---

Necesito que el ESP32-S3 del puente de Tmo-T AI quede funcionando. Está conectado por USB a esta computadora. Hazlo
en este orden, sin saltarte pasos y sin hacer más de lo necesario.

**Qué es:** un ESP32-S3 (USB de Espressif, fabricante `303a`) con MicroPython. Al arrancar se conecta a una red
Wi-Fi conocida y consulta por HTTPS a `tmo.tailb3f7d8.ts.net`. Cuando funciona, por el puerto serie imprime
`Wi-Fi: conectado a <red> <ip>` y luego `Puente de Tmo-T AI listo en tmo.tailb3f7d8.ts.net`. Después ya casi no
imprime nada, y eso es normal.

**Reglas:**
- No mandes Ctrl-C ni Ctrl-D, no uses `mpremote` y no reinicies el ESP si ya imprime «listo». Esas acciones detienen
  el puente.
- No muestres en pantalla las contraseñas de `secrets.py`.
- No cambies la configuración de la computadora (servicios, reglas udev) sin preguntarme.
- Si un paso falla 3 veces, detente y dime qué viste.

**1. Encuentra el puerto**
- Linux: `ls /dev/serial/by-id/ | grep -i espressif`; normalmente es `/dev/ttyACM0`.
- macOS: `ls /dev/cu.usbmodem*`.
- Windows: `mode`, o el Administrador de dispositivos, puerto COM.

Si no aparece, pídeme que revise el cable (debe ser de datos, no solo de carga) y que lo vuelva a conectar.

**2. Escucha sin tocarlo (30 s)**

Lee el puerto sin mandar nada y con DTR/RTS apagados. Con Python y pyserial (`pip install pyserial` si falta):

```python
import serial, time
s = serial.Serial(); s.port = 'PUERTO'; s.baudrate = 115200; s.timeout = 1; s.dtr = False; s.rts = False
s.open(); fin = time.time() + 30; buf = b''
while time.time() < fin: buf += s.read(512)
print(buf.decode(errors='replace')[-2000:] or '(sin salida)')
```

- Si ves «listo en tmo.tailb3f7d8.ts.net», ya funciona: termina y avísame.
- Si ves `waiting for download` o no sale nada, sigue al paso 3.
- Si ves `Wi-Fi: conectando a …` repetido sin llegar a «conectado», ve al paso 5.

**3. Sácalo del modo de descarga**

Lo reinicia sin borrar nada:

```
uvx --from esptool esptool --chip esp32s3 --port PUERTO --before no-reset --after watchdog-reset read-mac
```

Sin `uv` puedes usar `pip install esptool` y `python -m esptool` con los mismos argumentos. Si falla porque el puerto
está ocupado, espera 3 s y reintenta, hasta 3 veces. Si `read-mac` muestra la MAC, el ESP estaba atorado y ya se
reinició.

**4. Confirma**

Repite el paso 2. Debe aparecer `Wi-Fi: conectado a …` y «Puente de Tmo-T AI listo».

**4.1 Linux: que ModemManager no lo vuelva a atorar**

En Linux, ModemManager abre el puerto de cada aparato USB nuevo por si es un módem. Al hacerlo mueve DTR/RTS y deja
el ESP en modo de descarga. Revisa si esta computadora ya tiene la regla que lo evita:

```
grep -s ID_MM_DEVICE_IGNORE /etc/udev/rules.d/99-espressif.rules
```

Si no sale nada, crea el archivo de la regla en una carpeta temporal:

```
cat > /tmp/99-espressif.rules <<'EOF'
# ESP32 (Espressif, USB 303a): acceso sin root y que ModemManager no abra el puerto.
SUBSYSTEM=="tty", ATTRS{idVendor}=="303a", MODE="0666", GROUP="dialout", ENV{ID_MM_DEVICE_IGNORE}="1"
SUBSYSTEM=="usb", ATTRS{idVendor}=="303a", ENV{ID_MM_DEVICE_IGNORE}="1"
EOF
```

La instalación pide sudo. Si no tienes la contraseña, pídeme que corra yo este comando:

```
sudo install -m 644 /tmp/99-espressif.rules /etc/udev/rules.d/99-espressif.rules && sudo udevadm control --reload-rules && sudo udevadm trigger
```

Qué hace: copia la regla a la carpeta de configuración del sistema, hace que el sistema la vuelva a leer y la aplica a
lo que ya está conectado. No instala programas ni toca la red. Para quitarla basta con borrar ese archivo.

Para comprobarla: `udevadm info -q property -n PUERTO | grep ID_MM_DEVICE_IGNORE` debe mostrar `=1`. En Windows y
macOS no hace falta.

**5. Si no se conecta al Wi-Fi**

El ESP solo usa las redes que tiene guardadas en `secrets.py` (`REDES` y `WIFI_SSID`). Si ninguna está al alcance,
dímelo y pregúntame qué red usar. No la agregues por tu cuenta.

**6. Si no tiene programa**

Señales: `invalid header: 0xffffffff`, reinicios en bucle o un prompt `>>>` sin «listo». No lo arregles solo:
avísame. Hace falta volver a cargar MicroPython (ESP32_GENERIC_S3, SPIRAM_OCT) y los archivos de
`Tmo/IoT/micropython/` (`boot.py`, `main.py`, `secrets.py` y la carpeta `tmo/`) con `mpremote`.

**Al terminar**, dime en una o dos líneas en qué estado quedó: «listo» y la red a la que se conectó, o el paso donde se
detuvo y qué imprimió.
