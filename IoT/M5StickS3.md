# Agente portátil M5StickS3

El M5StickS3 graba preguntas en español, envía el audio a Django y devuelve la respuesta por altavoz y en pantalla. Django transcribe con faster-whisper, usa el agente del chat y aplica los permisos de la cuenta. Esta versión admite consultas. Cada dispositivo tiene su propio hilo, visible en el historial de la web.

## Instalar el firmware por primera vez

1. En Arduino IDE instala el paquete de placas de M5Stack y las bibliotecas M5Unified, M5GFX, ArduinoJson 7 y WiFiManager.
   Versiones compiladas: M5Stack ESP32 3.3.10, M5Unified y M5GFX 0.3.0, ArduinoJson 7.4.3 y WiFiManager 2.0.17.
2. Abre `arduino/TmoStickS3/TmoStickS3.ino`, elige la placa **M5StickS3**, el puerto USB y **PSRAM → QSPI PSRAM**. Pulsa **Subir**. La instalación USB se hace una vez por dispositivo.
3. En la primera ejecución el M5 muestra una red `TMO-…` y su contraseña temporal. Conéctate a ella y abre `http://192.168.4.1`. Selecciona el Wi-Fi que usará el M5 y escribe la URL de T-MO. Mantén **B** para reabrir esta configuración si cambias de red o servidor.

## Vincular y consultar

1. En la web de T-MO inicia sesión y abre **Agente inteligente → Mis dispositivos → Vincular M5StickS3**.
2. Pulsa **A** en el M5. Escribe en la web el código de ocho dígitos que aparece en la pantalla. Vence a los cinco minutos.
3. Una vez vinculado, selecciona un proyecto en **Proyectos**. El M5 usa ese proyecto aunque cierres el navegador.
4. Mantén **A** mientras dices «¿Qué vence esta semana?». Suelta para enviar. El altavoz lee la respuesta. Si es larga, lee el inicio y puedes seguir en pantalla con **B**. Pulsa **A** durante la lectura para detener el audio.
5. Para reasignar el equipo físico, el dueño actual pulsa **Desvincular** en la web. El M5 pierde acceso con la clave anterior. Cuando muestre el aviso de desvinculación, el nuevo dueño genera otro código con **A**.

## Voz de respuesta sin internet

En Debian instala `sudo apt install espeak-ng` antes de desconectarte de internet. En Windows, Django usa una voz local de Windows y conviene tener instalado Español (México). Reinicia el backend después de instalar la voz. Si la síntesis falla, el M5 conserva la respuesta en pantalla.

## Sitio público

El administrador aplica las migraciones, instala Whisper y configura Ollama como se indica en [la guía de despliegue](../deploy/README.md). En el M5 escribe la URL HTTPS pública de T-MO, sin `/api` y sin rutas adicionales. El firmware trae la raíz ISRG del sitio actual y requiere una fecha válida para verificar el certificado HTTPS. Vincula una vez en cada instancia. El firmware conserva una credencial por URL para poder volver a la instancia pública después de la exposición.

## Exposición sin internet

- Lleva un router o punto de acceso de 2.4 GHz que permita comunicación entre clientes. Conecta la PC que corre Django, PostgreSQL y Ollama y conecta el M5 a esa misma red. El router puede funcionar sin salida a internet.
- Antes de desconectar internet, instala las dependencias, compila el frontend o prepara Vite, y descarga Qwen3 Instruct y Whisper. En el backend local comprueba `python manage.py verificar_agente --preparar-voz`. Después activa `WHISPER_LOCAL_FILES_ONLY=1` y reinicia Django.
- Para el entorno de desarrollo, inicia Django con `python manage.py runserver 0.0.0.0:8000`. Agrega la IP privada real de la PC a `DJANGO_ALLOWED_HOSTS` sin puerto, conserva `IA_OLLAMA_URL=http://127.0.0.1:11434` si Ollama corre en la PC y configura `M5_PERMITIR_HTTP_LOCAL=1`. Si también mostrarás el frontend a otras personas en la LAN, puedes arrancar Vite con `npm run dev -- --host 0.0.0.0` y dejar `VITE_API_URL` vacío para usar el proxy de Vite.
- Configura en el M5 la dirección privada de Django, por ejemplo `http://192.168.50.10:8000`, y usa la web de esa misma instancia para vincular. El M5 solo admite HTTP con una IP privada. Usa una red de demostración de acceso restringido, ya que HTTP viaja sin cifrar. Deja `M5_PERMITIR_HTTP_LOCAL=0` en producción.
- Haz un ensayo con la salida a internet desconectada. Abre el chat, cambia de proyecto y realiza una consulta por voz desde el M5. Si vas a alternar entre producción y la exposición, prepara el registro en ambas instancias antes de presentarlo.

La grabación, vinculación y consulta en LAN no necesitan internet una vez que los modelos y el software están instalados. En HTTP, el navegador puede restringir el micrófono de la web en una IP de LAN. El micrófono del M5 funciona a través de su propio firmware.
