# Tools de Tmo-T AI

Tmo-T AI es el agente inteligente del sistema. En esta etapa atiende por **texto**, en el chat de la pantalla del
agente; la voz llegará después con el mismo catálogo. Las tools no dependen del canal: reciben argumentos simples y
regresan un `mensaje` listo para leer o mostrar.

El agente **no explora el proyecto ni razona sobre la estructura de datos**. Identifica la intención y llama la tool
correspondiente, que ya conoce los formatos, las validaciones y los permisos. Siempre actúa con los permisos del
usuario que inició sesión.

Código: `Backend/agente/` (`tools.py`, `chat.py`, `puente.py`, `banco.py`, `banco_memoria.yaml`); firmware del
puente en `IoT/micropython/`. Swagger: `/api/docs/`
(etiqueta `agente-tools`).

## Rutas

Todas usan el JWT de la sesión (`Authorization: Bearer <access>`).

| Ruta | Uso |
|---|---|
| `GET /api/agente/tools/` | Catálogo en formato de function calling (`{type: "function", function: {name, description, parameters}}`), listo para Ollama. |
| `POST /api/agente/tools/<nombre>/` | Ejecuta una tool; el cuerpo son sus argumentos. |
| `POST /api/agente/acciones/<id>/confirmar/` | Ejecuta una acción preparada (equivale a la tool `confirmar_accion`). |
| `POST /api/agente/acciones/<id>/cancelar/` | Descarta una acción preparada (equivale a `cancelar_accion`). |
| `GET /api/agente/chat/` | `{activo}`: el chat web siempre está disponible; sin puente atiende en modo limitado. |
| `GET /api/agente/sugerencias/` | Todas las sugerencias del usuario para filtrarlas en la web mientras escribe (ver «Atajos y sugerencias»). |
| `POST /api/agente/chat/` | Chat de texto con la IA local (ver «Chat»). Con `conversacion` (UUID o `null`) guarda el turno en el historial. |
| `GET /api/agente/conversaciones/` | Conversaciones guardadas de la cuenta. |
| `GET`, `PATCH`, `DELETE /api/agente/conversaciones/<id>/` | Lee los turnos, cambia el título o elimina una conversación propia. |

Sin un ESP puente vivo, las tools, confirmar y cancelar responden `agente_inactivo` (503). El catálogo sí se puede
leer y el chat web sigue atendiendo sin IA las consultas conocidas, guías y atajos.

## Formato de respuesta

```json
{
  "ok": true,
  "codigo": "solo si ok es false",
  "mensaje": "texto listo para el usuario",
  "datos": {},
  "faltantes": [{"campo": "prioridad", "pregunta": "¿Qué prioridad tendrá la actividad: baja, media, alta o urgente?"}],
  "opciones": [{"id": 2, "texto": "Luis Morales"}],
  "accion": {"id": "uuid", "propuesta": false, "expira_minutos": 15}
}
```

Solo viajan los campos con valor. `faltantes` va en el orden en que hay que preguntar: el agente hace **una pregunta a
la vez**, la primera. Las preguntas salen tal cual del banco de memoria.

## Códigos de error

| Código | HTTP | Qué hace el agente |
|---|---|---|
| `datos_faltantes` | 400 | Hace la pregunta de `faltantes[0]`. «¿De cuál proyecto?» trae `opciones`. |
| `ambiguo` | 400 | «¿Te refieres a … o …?» con `opciones`; no adivina. |
| `invalido` | 400 | Lee el `mensaje` (p. ej. fecha no entendida, la reunión ya tiene minuta). |
| `fecha_pasada` | 400 | «Entendí el jueves 12 a las 9:00 y eso ya pasó. ¿A qué otra hora?» (o «¿Qué otro día?»); el dato queda a medias (`faltantes`) y la siguiente respuesta lo corrige. |
| `ya_asignada` | 400 | «Esa actividad ya tiene responsable. ¿Deseas reasignarla?» Con «sí», repite con `reasignar: true`. |
| `funcion_distinta` | 400 | Menciona la función del responsable y pregunta si continúa; con «sí», `ignorar_funcion: true`. |
| `sin_entregables` | 400 | Una actividad solo se termina con al menos un entregable. |
| `sin_permiso` | 403 | Nombra el proyecto y el rol: «En «App de inventario» eres miembro…», y dónde sí puede hacerlo. |
| `no_encontrado` | 404 | No existe o el usuario no tiene acceso. |
| `accion_vencida` | 404 | La acción ya se confirmó o canceló, venció (15 min) o es de otro usuario. En el chat, un «sí» la prepara de nuevo con los mismos datos. |
| `conflicto_horario` | 409 | «Ya hay una reunión («Revisión») el jueves a las 16:00. ¿A qué otra hora?»; la hora queda a medias y «a las 5» la completa. |
| `correo_fallido` | 502 | «No pude enviar el correo. ¿Lo intento de nuevo o lo envío como aviso en la aplicación?» |
| `agente_inactivo` | 503 | El ESP puente no está conectado: el agente no atiende (ver «Puente»). |
| `ia_no_disponible` | 503 | La IA no respondió a tiempo, la cola está llena o el ESP reportó un error. El texto dice qué sigue funcionando sin IA. |
| `fuera_de_alcance` | 404 | Tool desconocida; texto fijo del banco. |

`datos.campo_para_continuar` indica qué argumento poner en `true` cuando el usuario acepta continuar.

## Preparar y confirmar

Las tools que modifican datos o envían comunicaciones (`preparar_*`) **no ejecutan nada**. Validan con los mismos
serializers, procedimientos y triggers que usa la web, guardan una acción pendiente (`ACCION_AGENTE`, 15 minutos) y
regresan su resumen. El agente lee el resumen y espera el «sí».

1. `preparar_*` → `{mensaje: "Voy a crear la actividad … ¿La asigno?", accion: {id}}`
2. Usuario: «sí» → `confirmar_accion {accion_id}`. Se valida otra vez con el estado actual, se ejecuta y queda en el
   historial (`PETICION_AGENTE`, canal `web`, estado `ejecutada`).
3. Usuario: «no» o «cancela» → `cancelar_accion {accion_id}`.

Propuestas: si quien confirma no puede hacer la acción, `accion.propuesta` es `true`:

- **Asignar o reasignar siendo miembro**: queda `pendiente` (riesgo alto) con sus parámetros. El líder la acepta en
  «Por aprobar» y se ejecuta con sus permisos.
- **Reunión de un miembro**: se crea al confirmar y nace `propuesta`; el líder la aprueba en el calendario.

Si confirma el propio líder, su confirmación cuenta como aprobación.

## Nombres en vez de ids

Los argumentos de personas, actividades, proyectos, equipos, plantillas, reuniones e incidentes aceptan **id o nombre**.
El servidor resuelve el nombre sin entregar listas al modelo:

- Sin proyecto, se usa el único proyecto abierto del usuario. Si tiene varios, `datos_faltantes` con las opciones.
- Con dos coincidencias («Luis» → Luis Morales y Luis Alberto Vega) responde `ambiguo` con las opciones.

Las fechas aceptan `AAAA-MM-DD` o español («hoy», «mañana», «el viernes», «15/11», «15 de noviembre»). Las horas
aceptan `HH:MM` o «a las 4», «4:30 de la tarde», «mediodía»; sin indicar, de 1 a 7 se entiende por la tarde.

## Banco de memoria

`Backend/agente/banco_memoria.yaml` (versionado) es conocimiento fijo que se consulta **sin modelo** con la tool
`consultar_banco_memoria` (por `intencion`, por `palabras` o por `seccion`). Contiene:

- Reglas generales.
- Valores permitidos.
- Por intención: tool, campos obligatorios y opcionales con su pregunta exacta y valores, y frases de ejemplo.
- Preguntas frecuentes con su respuesta (fija cuando aplica, por rol en «¿Qué puedes hacer?»).
- La matriz de permisos.
- Los textos de error y de fuera de alcance.

Las tools toman de ahí sus preguntas y mensajes de error, así que cambiar una pregunta en el YAML la cambia en todo el
agente.

## Chat

`POST /api/agente/chat/` con `{mensaje, contexto}` regresa
`{respuesta, contexto, tokens, tool?, codigo?, opciones?, accion?, datos?}`. El servidor no guarda la conversación: el
cliente devuelve el `contexto` que recibió (tool a medias, acción por confirmar y última respuesta).

Para gastar pocos tokens:

1. **Sin modelo**:
   - Mensaje vacío (al abrir el chat): `resumen_inicio`.
   - Una sugerencia elegida, o un mensaje igual a un atajo del banco (ver «Atajos y sugerencias»).
   - «sí» o «no» con una acción preparada: confirmar o cancelar.
   - «sí» a «¿Deseas reasignarla?» o «¿Quieres continuar?»: repite la tool.
   - «cancela», «repite» y «¿qué puedes hacer?»: respuesta fija del banco.
2. **Selección de tools sin modelo**: el banco reconoce la intención por palabras clave, y al modelo solo se le mandan
   esas tools (máximo 2), o la tool que quedó a medias junto con los argumentos que ya tenía.
3. **Una llamada al modelo por mensaje**: el modelo solo elige la tool y sus argumentos. La respuesta al usuario es el
   `mensaje` de la tool; no hay una segunda llamada para redactar.
4. **Sin tool**: solo se acepta texto libre como apoyo cognitivo («estoy atorado con…»). Lo demás recibe el texto fijo
   de fuera de alcance.

Las consultas quedan en el historial (`tipo: consultar`, `canal: web`) con `tokensEntrada` y `tokensSalida`.

**Saludo.** Un saludo solo («hola», «buenos días, T-MO», «qué onda», «oye, hola asistente») se responde sin modelo con
el nombre de pila de la cuenta: «¡Hola, Alexa! ¿En qué puedo ayudarte?» o, si saludó según la hora, «Buenas tardes,
Alexa. ¿En qué puedo ayudarte?». Si había una pregunta pendiente, el saludo la repite en lugar de «¿En qué puedo
ayudarte?» y no la descarta. Un saludo con otra petición («hola, ¿qué tengo hoy?») sigue el camino normal.

**El hilo de la conversación.** Si el agente preguntó un dato (`pendiente` con `falta`) y la persona hace otra consulta
en medio («¿De cuál proyecto?» → «¿cuáles proyectos tengo?»), la consulta se atiende y la pregunta no se pierde: queda
en `contexto.pendiente_previo` (`{pendiente, pregunta, turnos}`) durante dos turnos más. El siguiente mensaje que la
conteste (una de sus opciones o un nombre de proyecto, también aproximado como «de inventario») la retoma y completa la
petición original sin modelo. Si la consulta intermedia fue justo la lista de proyectos que hacía falta, la respuesta
termina repitiendo la pregunta («Tus proyectos son … ¿De cuál proyecto?»). «Cancela» la descarta, igual que una acción
nueva que deje su propia pregunta o los turnos agotados. En las conversaciones guardadas (web y StickS3) también vence
a los 5 minutos, como el `pendiente` (la acción por confirmar, a los 15). Código: `_conversar` y `_retomar` en `agente/chat.py`.

**Orden de lectura de un mensaje** (`_atender` en `agente/chat.py`). Cada paso que responde termina ahí; la IA es el
último recurso:

1. Acción por confirmar (`contexto.accion`): «sí», «ok», «listo», «adelante», también con cortesías («ok gracias»),
   confirman si el mensaje entero es eso; «no» cancela. «sí, pero el martes» corrige el dato y vuelve a preparar el
   resumen; «no, mejor a las 5» pregunta antes «¿La cambio a las 17:00? Si prefieres cancelarla, dime «cancela».»
   (`contexto.duda_correccion`): «sí» la cambia, «no» la deja como estaba y «cancela» la cancela. Una acción vencida
   responde `accion_vencida` y el siguiente «sí» la rehace.
2. Seguimiento de la respuesta anterior (`contexto.seguimiento`): «¿Quieres que siga con las demás?», «¿Los marco como
   leídos?» se contestan con «sí». Una lista que no cupo trae además en `datos.enlaces` el botón «Ver todas en
   Actividades / Calendario / Notificaciones».
3. «Cancela» descarta todo (acción, pregunta y lo apartado).
4. Una petición nueva en medio aparta la pregunta o la acción (`pendiente_previo`) y, al responder, añade «Sigue
   pendiente: …». El siguiente «sí» confirma la acción apartada.
5. Dato que contesta la pregunta pendiente (`_llenar`, sin IA): opciones por texto, ordinal («la segunda», «el otro»),
   plantilla por defecto, sí/no en campos booleanos (`avisar_lider`), sinónimos de prioridad, modalidad, canal y estado,
   fechas y horas («el viernes», «a las 4», «en 2 semanas», «fin de mes»), nombres de personas y textos libres (título,
   descripción, puntos clave) aunque empiecen con «ayuda», «cómo» o mencionen «objetivos». Si el dato no es válido, la
   tool lo explica y la pregunta sigue a medias con lo demás que ya tenía.
6. Atajos, consultas breves, objetivos, permisos e integrantes del banco.
7. Peticiones completas en un solo mensaje (`agente/extraer.py`): reunión con día, hora, modalidad y participantes;
   «marca X como terminada», «pon X en proceso», «ya terminé X», «márcala como terminada la segunda» (sobre la lista que
   se acaba de mostrar); «reasigna X a Y»; «avísale a Ana por correo que …»; «¿qué tiene Luis?», «¿qué reuniones tengo el
   jueves?». Las que modifican datos llegan al resumen de confirmación.
8. IA (una llamada) con solo las tools que reconoció el banco y, si había una tool a medias, su esquema reducido.

Una acción preparada vive 15 minutos también en las conversaciones guardadas; la pregunta a medias, 5. Si el proyecto
activo cambia a la mitad, se sigue con el proyecto donde empezó y se avisa una vez. Cada pregunta registra en
`PreguntaAgente` qué tool y campo contestaba (`pendienteTool`, `pendienteCampo`) y cuánto tardó la IA y la cola del
puente (`msIa`, `msCola`); la consola los muestra en «Caen a la IA» y `manage.py candidatos_banco --dias 30` lista lo que
más cae a la IA. En la cola del puente, el chat va antes que la generación de variantes del aprendizaje.

### Atajos y sugerencias

El banco de memoria trae un banco de preguntas y respuestas predefinidas (`atajos`), plantillas con los datos del
usuario (`dinamicas`) y los pasos que suelen seguir a cada tool (`siguientes`). Código: `agente/sugerencias.py`. Todo
se atiende **sin modelo** (0 tokens, sin pasar por el ESP), así que responde al momento y no ocupa la IA.

- **Atajos**: cada uno tiene `texto`, `frases` y una tool con argumentos fijos (p. ej. «¿Qué vence esta semana?» →
  `consultar_vencimientos {dias: 7}`) o una `respuesta` fija (p. ej. «¿Qué es una propuesta?»). El chat lo reconoce si
  el mensaje es igual al texto o a una frase, sin acentos, signos ni cortesías («por favor», «oye»). Con `contiene:
  true`, la frase también cuenta dentro de un mensaje más largo; solo se usa para preguntas inconfundibles. Con una tool
  a medias, el texto escrito no se toma como atajo, para no robarle la respuesta a la pregunta pendiente.
- **Dinámicas**: a partir de las actividades en proceso o pendientes del usuario, sus reuniones sin minuta, los
  integrantes de sus proyectos y los incidentes abiertos (líder), arman sugerencias como «Marca «Login» como
  terminada». Su id es `<plantilla>:<id>`. La tool vuelve a validar los permisos, así que un id manipulado no da más
  acceso.
- **Modo**: `enviar` se manda al elegirla. `completar` llena la caja para que el usuario termine la frase (p. ej.
  «Avísale a Luis Morales que …»).
- **Siguientes**: cada respuesta del chat trae `sugerencias` (máximo 3, `{id, texto, modo}`) con los pasos más comunes
  después de esa tool. No vienen cuando se espera un «sí», una opción o un dato.

`GET /api/agente/sugerencias/` regresa `{version, sugerencias: [{id, texto, modo, tipo, claves}]}`. La web la pide una
vez por conversación y la filtra en cada tecla en el navegador: las `claves` ya vienen normalizadas, así que escribir
no hace ninguna petición. Al elegir una sugerencia, la web manda `POST /api/agente/chat/` con `{mensaje, sugerencia:
id}`.

### Puente (ESP32) e IA local (Ollama)

La IA del agente llega por un **ESP32 puente vivo**. Mientras `IA_OLLAMA_URL` esté vacía, el servidor no llama a Ollama
directamente:

1. El chat (o la minuta) deja la petición en la cola `PUENTE_TRABAJO` y espera hasta `IA_ESPERA_SEGUNDOS`.
2. El ESP consulta `GET /api/dispositivo/puente/tomar/` (espera larga de hasta 15 s). Recibe `{id, ruta, cuerpo}`
   o 204 si no hay trabajo. Cada consulta actualiza `AGENTE.ultimaConsultaPuente`; si pasan 30 s sin consultas, el
   agente queda inactivo.
3. El ESP manda `cuerpo` tal cual a `/puente-ia/api/chat`. Caddy lo pasa a Ollama (127.0.0.1:11434) solo si trae
   `X-Puente-Clave`.
4. El ESP devuelve el `message` de Ollama, con sus `tool_calls`, y los tokens con
   `POST /api/dispositivo/puente/entregar/` (`{id, mensaje | error, tokens_entrada, tokens_salida}`).

Las rutas del puente usan la autenticación del dispositivo (`Authorization: Dispositivo <identificador>:<clave>`,
la clave que se genera en «Mi agente»). La cola vive en PostgreSQL para que la compartan los procesos de gunicorn
(hilos: `--threads 8`, porque las esperas largas ocupan un hilo cada una).

Variables en `Backend/.env`:

| Variable | Por defecto | Uso |
|---|---|---|
| `IA_PUENTE_CLAVE` | vacía | Clave de `/puente-ia/`; la misma va en `secrets.py` del ESP. `deploy/instalar.sh` la pone en Caddy. |
| `IA_PUENTE_DISPOSITIVOS` | vacía | Identificadores que pueden ser puente, separados por comas. Vacía: cualquier dispositivo vinculado. |
| `IA_MODELO` | `qwen3:4b-instruct` | Modelo con soporte de tools; el mismo que usa el otro agente del Ollama local compartido. Si el modelo razona antes de responder (qwen3 híbrido, deepseek-r1), se pide con `think: false` y cualquier bloque `<think>` se quita de la respuesta. |
| `IA_CONTEXTO` | `2048` | `num_ctx`. Con la instancia compartida conviene el mismo modelo, contexto e hilos que el otro agente: si cambian entre peticiones, Ollama recarga el modelo y pierde la caché del prompt. |
| `IA_HILOS` | `3` | `num_thread`, para que el servidor siga atendiendo mientras la IA trabaja. |
| `IA_ESPERA_SEGUNDOS` | `40` | Tiempo máximo de respuesta (el firmware del ESP espera a Ollama 35 s); si se pasa, «No puedo procesar tu petición en este momento…». |
| `IA_OLLAMA_URL` | vacía | Opcional. Conecta el chat web directo a Ollama, sin el puente. Con la instancia compartida obliga a recargar el modelo si difiere del otro agente. |
| `IA_MODELO_WEB`, `IA_CONTEXTO_WEB`, `IA_OLLAMA_KEEP_ALIVE`, `IA_ESPERA_WEB` | `IA_MODELO`, `8192`, `10m`, `55` | Modelo, contexto, retención y espera en segundos de la conexión directa. Manda el catálogo completo de tools (unos 5 000 tokens): en un servidor sin GPU tarda más que la espera y con otro `num_ctx` obliga a recargar el modelo compartido. |
| `IA_PROVEEDOR_WEB`, `OPENAI_API_KEY`, `OPENAI_AGENTE_MODELO` | vacías | Opcional. Con `IA_PROVEEDOR_WEB=openai` y sin `IA_OLLAMA_URL`, el chat web envía los mensajes y datos consultados a OpenAI. |

Si la IA no responde o no hay puente, el chat web atiende sin IA las consultas conocidas, guías y atajos, y avisa en
lo demás. Esto incluye cuando el vigilante del host detiene Ollama durante un build. `deploy/instalar.sh` crea
`Backend/.ia_pausada` mientras dura el despliegue para no mandar trabajo a la IA; la marca se ignora pasados 30 minutos.

El dictado por voz del chat graba el audio en el navegador (webm, ogg o mp4, hasta 20 s) y lo envía a
`POST /api/agente/voz/transcribir/`. `agente/voz_navegador.py` lo transcribe con `agente/transcriptor_navegador.py`,
un proceso aparte en `.venv-voz` que decodifica la grabación con PyAV y usa el mismo modelo y limpieza que el Stick;
comparte su candado (un audio a la vez) y su pausa durante los despliegues. Solo regresa el texto, corregido con el
vocabulario de la cuenta. Si el navegador no puede grabar, o la voz del servidor no está instalada o está en pausa, se
usa el reconocimiento de voz del navegador cuando existe. Si lo dictado contiene la
frase de un atajo, con hasta tres palabras más, se atiende de inmediato y sin IA; las acciones siguen pidiendo
confirmación. Lo demás queda en la caja para revisarlo antes de enviar.

### Vincular el StickS3 y sus ajustes (`agente/vinculacion.py`)

Un Stick sin clave se vincula desde la web, sin terminal:

1. El Stick pide un código con `POST /api/dispositivo/vincular/iniciar/` (`{identificador}` → `{codigo, expira_en: 600}`),
   sin autenticación y con límite de 10 por minuto. Pedir otro código invalida el anterior.
2. La persona escribe los 6 dígitos en «Mis dispositivos» → «Vincular dispositivo» (`POST /api/agente/vincular/`,
   `{codigo}`). Si no tenía dispositivo se crea su agente; si es el mismo Stick (reinstalado) se conserva y recibirá otra
   clave. Se rechaza si el código no existe o venció, si ya se usó, si el Stick es de otra cuenta o si la persona ya tiene
   otro vinculado (uno por cuenta: debe desvincular primero).
3. El Stick consulta `POST /api/dispositivo/vincular/estado/` (`{identificador, codigo}`, límite 40 por minuto) y recibe
   `pendiente`, `expirado` o, una sola vez, `{estado: "vinculado", clave, ajustes}`. La clave se genera en ese momento y
   el código se borra: la clave nunca se guarda en claro (tabla `VINCULACION_DISPOSITIVO`).

El volumen (0-100, por defecto 70) y la carita (`clasica`, `robot`, `gatito` o `minimal`) se guardan en `AGENTE`, se
cambian en `GET/PATCH /api/agente/ajustes/` y el Stick los recibe en `ajustes` de cada `POST /api/dispositivo/conexion/`.
Al cambiarlos se marca `AGENTE.ajustesPendientes`: la espera larga de `GET /api/dispositivo/puente/tomar/` responde
`205` en cuanto lo ve (también al Stick que no es puente, que espera ahí hasta 15 s antes del `403`) y el Stick manda
su señal de inmediato.

La red Wi-Fi se ve y se gestiona en `GET/POST /api/agente/redes/`: `actual`, `senal` (dBm) y `guardadas` vienen de la
última señal del Stick (`{red: {ssid, senal}, redes: [ssid]}`, sin IP). `POST {accion: agregar, ssid, clave}` o
`{accion: quitar, ssid}` guarda el cambio en `AGENTE.redesPendientes`; la señal siguiente lo entrega en `redes` y lo
borra del servidor, así la contraseña no se queda guardada. Máximo 10 redes.
`POST {accion: conectar, ssid}` elige una red guardada (`AGENTE.redPreferida`) y `{accion: automatica}` vuelve a la
conexión automática; la señal entrega `red_preferida` y el Stick se cambia en segundos. Si no puede usarla, lo reporta
en `red_error` (`AGENTE.redError`) y la web lo muestra. Quitar la red elegida regresa a la automática.

Saludo de encendido (`agente/saludo.py`): las frases están en `FRASES` (mañana, tarde, noche y general, con
`{nombre}` = nombre de pila del dueño). `GET /api/dispositivo/saludo/` genera los cuatro audios con Piper (`locutor.py`,
mismo candado y pausa de despliegue que la voz) la primera vez, los guarda en `Backend/voces/saludos/<versión>/` y
responde `{version, saludos: [{franja, texto, tamano, sha256}]}`; `GET /api/dispositivo/saludo/audio/?franja=` entrega
el PCM (16 bits, mono, 22050 Hz). La versión es una huella de la voz y los textos, y la señal la entrega en
`saludo_version`. Sin voz disponible responde 503 y el Stick reintenta más tarde.

Instalar un Stick nuevo desde la web (Web Serial, Chrome o Edge): `GET /api/agente/firmware/` entrega los archivos de
`IoT/micropython` (sin `secrets.py`) en base64 con una versión, y `POST /api/agente/instalar/ {identificador}` liga el
Stick a la cuenta con las mismas reglas que el código (uno por cuenta, no si es de otra) y regresa su clave una sola vez.
Con más de un Stick, `IA_PUENTE_DISPOSITIVOS` en `Backend/.env` debe listar solo el identificador del puente.

### Apariencia y actualización por Wi-Fi

- **Apariencia:** los ajustes (`GET/PATCH /api/agente/ajustes/` y `ajustes` de la señal) son `volumen`, `carita`
  (`consola`, `clasica`, `robot`, `gatito`, `minimal`; `consola` es la de los Stick nuevos), `fondo` y `color`
  (`#RRGGBB`, restricción `ck_agente_colores`; la web ofrece fondos oscuros, `#0B1220` por defecto, y caritas claras), `animaciones` y `hora` (booleanos) y `zona_minutos` (opcional,
  minutos respecto a UTC entre -720 y 840; vacío: hora del Pacífico con su horario de verano).
- **Firmware por Wi-Fi (`agente/firmware.py`):** la versión es la huella sha256 (12 hex) de `IoT/micropython` (boot.py,
  main.py y `tmo/`), la misma que usa el instalador. El Stick la reporta en su señal (`version`); la web compara con
  `firmware_disponible` del agente y `POST /api/agente/actualizar/` (solo con el Stick en línea y desactualizado) marca
  `AGENTE.actualizarPendiente`. La espera larga responde `205` y la señal entrega `actualizar: {version}`; el Stick
  descarga la lista (`GET /api/dispositivo/firmware/`, con `ruta`, `tamano` y `sha256`) y cada archivo
  (`GET /api/dispositivo/firmware/archivo/?ruta=`, solo rutas de la lista). Al reportar la versión vigente se limpia;
  si reporta `error_actualizacion`, se guarda, se muestra en la web y no se reintenta solo.
La clave manual («Generar clave») queda en «Opciones avanzadas».

## Permisos por rol (`agente/permisos.py`)

Antes de preparar una acción, o una consulta solo de líder, `tools.llamar` revisa si la persona pertenece a algún
proyecto abierto y qué rol tiene en él, y responde de inmediato, sin pedir datos de más:

| Acción | Líder | Miembro |
|---|---|---|
| Crear, asignar o reasignar actividades | Sí | No: se niega antes de pedir datos, nombrando el proyecto y dónde sí lidera |
| Agendar reuniones | Sí | Como propuesta: se le avisa desde la primera respuesta |
| Cambiar el estado de una actividad | Sí | Solo las suyas (el aviso sale si intenta otra) |
| Cambiar el estado de un incidente, consultar el presupuesto | Sí | No: se niega antes de pedir datos (`sin_permiso`) |
| Enviar avisos, crear reportes y minutas, registrar incidentes | Sí | Sí (avisos solo urgentes; reportes y minutas de sus equipos) |

Sin proyectos abiertos responde `sin_proyecto` (403); si nombra un proyecto al que no pertenece, `no_encontrado` con
la lista de sus proyectos. Cuando el proyecto no se indica y tiene varios, el aviso se basa en todos: si lidera alguno
sigue sin aviso. El aviso va una sola vez: el chat marca la tool a medias con `_avisado`. Las tools y la base de datos
siguen validando todo al ejecutar.

En el chat, «¿Qué puedo hacer?» (o «¿qué puedes hacer?», «mi rol», «mis permisos») responde lo que puede hacer en
cada proyecto según su rol, y «¿Puedo …?» («¿puedo asignar actividades?», «¿puedo ver el presupuesto?») responde
proyecto por proyecto. Ninguna de las dos usa IA.

## Consola de Tmo-T AI (`/consola`)

El chat de la consola usa conversaciones guardadas igual que el chat principal (mismo historial a la IA y mismos
vencimientos), marcadas con `consola` para que no aparezcan en la lista de conversaciones del agente; sus preguntas
quedan con canal «consola».

Página de la misma web para quien administra el agente (`Usuario.admin_agente`; se da con
`manage.py admin_agente <correo>` y se quita con `--quitar`). La API vive en `agente/consola.py`
(`/api/agente/consola/…`) y responde 403 a cualquier otra persona. Desde la pantalla del agente, el botón
«Consola» aparece solo a quien tiene acceso.

- **Inicio**: dashboard de los últimos 30 días (preguntas, no entendidas, respuestas del banco, tiempo promedio),
  preguntas por día (14 días) y por hora, cómo se resolvieron y lo que más no entiende.
- **Chat**: el mismo agente con los permisos de quien prueba; cada respuesta dice cómo se resolvió y queda en el
  registro con canal «consola».
- **Banco de respuestas**: «Personalizadas» (`RespuestaBanco`) se devuelven tal cual, sin IA, cuando el mensaje es
  igual a la pregunta (sin acentos, mayúsculas ni signos); ganan a las respuestas incluidas y a la IA, pero no a una
  pregunta a medias. No se aceptan para acciones (crear o asignar actividades) ni para «sí», «no», «cancela» o
  «repite». «Incluidas en Tmo-T AI» lista las preguntas frecuentes de `banco_memoria.yaml` (solo lectura); las
  fijas se pueden personalizar.
- **Registro de preguntas**: cada mensaje del chat (`PreguntaAgente`) con su respuesta, la vía, la tool, los tokens
  y el tiempo; se filtra por vía, persona, canal, texto y fechas (máximo 300). «Enseñar» crea la respuesta en el banco.

Vías (`PreguntaAgente.via`): `banco`, `fija` (respuesta incluida), `atajo`, `herramienta` (consulta con datos),
`accion` (por confirmar), `pregunta` (pidió un dato), `ia`, `fuera` (no entendida), `sin_ia` e `inactivo`. El
resumen que da el chat al abrirse no se registra.

## Huecos y decisiones

- **Plantilla por defecto**: nueva columna `PLANTILLA_DOCUMENTO.predeterminada` (una por tipo en general y una por tipo
  por equipo). Aún no se marca desde la web; mientras no haya una, la tool lista las disponibles.
- **Avisos y correos**: tipo de notificación `aviso`; el correo usa el SMTP configurado. El líder los envía a
  integrantes de sus proyectos. El miembro los envía solo en emergencias: van marcados «Urgente» y cada líder del
  proyecto recibe una copia en la aplicación.
- **Incidentes**: los registran el líder y los miembros.
- **Dashboard**: el líder ve el proyecto completo (avance, estados, carga de trabajo, lo que vence y propuestas); el
  miembro solo sus actividades (avance propio, estados, retrasadas y por vencer).
- **Minutas**: el agente pregunta de qué trató la reunión y redacta los campos de la plantilla con esos puntos clave.
- **Conflicto de horario**: se revisa solo en el agente (misma fecha y hora, reuniones aprobadas o propuestas del
  proyecto o de los participantes); la web no cambió.
- **Las consultas** no piden confirmación.
- **Pendiente para después**: voz.

## Tools

### `resumen_inicio`

Resumen al abrir el chat: actividades pendientes, las que vencen pronto, reuniones de hoy y avisos sin leer. Llámala al iniciar la conversación.

- Rol: lider, miembro
- Modifica datos: no
- Ruta: `POST /api/agente/tools/resumen_inicio/`

Parámetros:

```json
{
  "type": "object",
  "properties": {
    "proyecto": {
      "type": [
        "integer",
        "string"
      ],
      "description": "Id o nombre; sin indicar, todos los proyectos abiertos"
    }
  },
  "required": []
}
```

Ejemplo:

```json
// petición
{}
// respuesta
{
  "ok": true,
  "mensaje": "Buen día. Tienes 3 actividades pendientes. Una vence pronto: «Pantalla de login» (mañana). También tienes 2 avisos nuevos. ¿Quieres que te los lea?",
  "datos": {
    "pendientes": 3,
    "retrasadas": 0,
    "vencen_pronto": 1,
    "reuniones_hoy": 0,
    "avisos_sin_leer": 2,
    "por_aprobar": 0
  }
}
```

### `consultar_actividades`

Actividades del usuario o de un integrante (sin terminar, salvo que se pida un estado). Con «actividad» responde en qué va esa actividad.

- Rol: lider, miembro
- Modifica datos: no
- Ruta: `POST /api/agente/tools/consultar_actividades/`

Parámetros:

```json
{
  "type": "object",
  "properties": {
    "proyecto": {
      "type": [
        "integer",
        "string"
      ]
    },
    "miembro": {
      "type": [
        "integer",
        "string"
      ],
      "description": "Id o nombre del integrante; sin indicar, el usuario"
    },
    "actividad": {
      "type": [
        "integer",
        "string"
      ],
      "description": "Id o título aproximado de una actividad"
    },
    "estado": {
      "type": "string",
      "enum": [
        "pendiente",
        "en_proceso",
        "terminada"
      ]
    },
    "limite": {
      "type": "integer",
      "description": "Máximo 10 (5 por defecto)"
    }
  },
  "required": []
}
```

Ejemplo:

```json
// petición
{"miembro": "Mauricio"}
// respuesta
{
  "ok": true,
  "mensaje": "Mauricio Romero tiene 2 sin terminar: «Tablero de actividades» (en proceso, vence el 29 oct); «Plantillas de minuta» (pendiente, vence el 30 oct).",
  "datos": {
    "total": 2,
    "actividades": [
      {
        "id": 4,
        "titulo": "Tablero de actividades",
        "estado": "en_proceso",
        "fecha_limite": "2026-10-29",
        "prioridad": "media"
      }
    ]
  }
}
```

### `consultar_vencimientos`

Actividades sin terminar que vencen pronto (días de aviso del proyecto, 5 por defecto) y las retrasadas. Para «esta semana» usa dias=7; para «¿hay algo retrasado?» usa alcance=proyecto.

- Rol: lider, miembro
- Modifica datos: no
- Ruta: `POST /api/agente/tools/consultar_vencimientos/`

Parámetros:

```json
{
  "type": "object",
  "properties": {
    "proyecto": {
      "type": [
        "integer",
        "string"
      ]
    },
    "dias": {
      "type": "integer"
    },
    "alcance": {
      "type": "string",
      "enum": [
        "mias",
        "proyecto"
      ],
      "description": "mias (por defecto) o todo el proyecto"
    },
    "miembro": {
      "type": [
        "integer",
        "string"
      ]
    }
  },
  "required": []
}
```

Ejemplo:

```json
// petición
{"dias": 7}
// respuesta
{
  "ok": true,
  "mensaje": "Retrasadas: «Tablero de actividades» (el 29 oct).",
  "datos": {
    "retrasadas": [
      {
        "id": 4,
        "titulo": "Tablero de actividades",
        "fecha_limite": "2026-10-29",
        "responsable": "Mauricio Romero"
      }
    ]
  }
}
```

### `consultar_reuniones`

Reuniones aprobadas del usuario en un rango de fechas (de hoy a 7 días si no se indica).

- Rol: lider, miembro
- Modifica datos: no
- Ruta: `POST /api/agente/tools/consultar_reuniones/`

Parámetros:

```json
{
  "type": "object",
  "properties": {
    "desde": {
      "type": "string",
      "description": "AAAA-MM-DD o «hoy», «el jueves»…"
    },
    "hasta": {
      "type": "string"
    },
    "proyecto": {
      "type": [
        "integer",
        "string"
      ]
    }
  },
  "required": []
}
```

Ejemplo:

```json
// petición
{"desde": "hoy"}
// respuesta
{
  "ok": true,
  "mensaje": "Reuniones hoy: «Seguimiento» hoy a las 16:00, virtual.",
  "datos": {
    "reuniones": [
      {
        "id": 7,
        "titulo": "Seguimiento",
        "fecha": "2026-11-11",
        "hora": "16:00",
        "modalidad": "virtual"
      }
    ]
  }
}
```

### `leer_avisos`

Avisos sin leer del usuario. Después pregunta si los marca como leídos (marcar_avisos_leidos).

- Rol: lider, miembro
- Modifica datos: no
- Ruta: `POST /api/agente/tools/leer_avisos/`

Parámetros:

```json
{
  "type": "object",
  "properties": {
    "limite": {
      "type": "integer",
      "description": "Máximo 10 (5 por defecto)"
    }
  },
  "required": []
}
```

Ejemplo:

```json
// petición
{}
// respuesta
{
  "ok": true,
  "mensaje": "Tienes un aviso nuevo: 1) Elías Gómez: La entrega venció ¿Los marco como leídos?",
  "datos": {
    "total": 1,
    "avisos": [
      {
        "id": 31,
        "mensaje": "Elías Gómez: La entrega venció"
      }
    ]
  }
}
```

### `marcar_avisos_leidos`

Marca como leídos los avisos indicados (o todos). Úsala solo después de que el usuario diga que sí a «¿Los marco como leídos?».

- Rol: lider, miembro
- Modifica datos: sí
- Ruta: `POST /api/agente/tools/marcar_avisos_leidos/`

Parámetros:

```json
{
  "type": "object",
  "properties": {
    "ids": {
      "type": "array",
      "items": {
        "type": "integer"
      }
    }
  },
  "required": []
}
```

Ejemplo:

```json
// petición
{"ids": [31]}
// respuesta
{
  "ok": true,
  "mensaje": "Listo, los marqué como leídos.",
  "datos": {
    "marcados": 1
  }
}
```

### `listar_plantillas`

Plantillas de reporte o de minuta disponibles en el proyecto (las generales y las de sus equipos), indicando cuál es la de por defecto.

- Rol: lider, miembro
- Modifica datos: no
- Ruta: `POST /api/agente/tools/listar_plantillas/`

Parámetros:

```json
{
  "type": "object",
  "properties": {
    "tipo": {
      "type": "string",
      "enum": [
        "reporte",
        "minuta"
      ]
    },
    "proyecto": {
      "type": [
        "integer",
        "string"
      ]
    }
  },
  "required": [
    "tipo"
  ]
}
```

Ejemplo:

```json
// petición
{"tipo": "reporte"}
// respuesta
{
  "ok": true,
  "mensaje": "Las plantillas disponibles son: Avance semanal (por defecto) y Presupuesto. ¿Cuál usamos?",
  "datos": {
    "plantillas": [
      {
        "id": 3,
        "nombre": "Avance semanal",
        "predeterminada": true,
        "word": false,
        "campos": [
          "Resumen",
          "Logros",
          "Pendientes"
        ]
      }
    ]
  }
}
```

### `buscar_miembro`

Busca a una persona por nombre en los proyectos del usuario y regresa su id.

- Rol: lider, miembro
- Modifica datos: no
- Ruta: `POST /api/agente/tools/buscar_miembro/`

Parámetros:

```json
{
  "type": "object",
  "properties": {
    "nombre": {
      "type": "string"
    },
    "proyecto": {
      "type": [
        "integer",
        "string"
      ]
    }
  },
  "required": [
    "nombre"
  ]
}
```

Ejemplo:

```json
// petición
{"nombre": "Luis"}
// respuesta
{
  "ok": false,
  "codigo": "ambiguo",
  "mensaje": "¿Te refieres a Luis Morales o Luis Alberto Vega?",
  "opciones": [
    {
      "id": 2,
      "texto": "Luis Morales"
    },
    {
      "id": 9,
      "texto": "Luis Alberto Vega"
    }
  ],
  "datos": {
    "que": "persona"
  }
}
```

### `buscar_actividad`

Busca una actividad por título aproximado en los proyectos del usuario y regresa su id.

- Rol: lider, miembro
- Modifica datos: no
- Ruta: `POST /api/agente/tools/buscar_actividad/`

Parámetros:

```json
{
  "type": "object",
  "properties": {
    "texto": {
      "type": "string"
    },
    "proyecto": {
      "type": [
        "integer",
        "string"
      ]
    },
    "incluir_terminadas": {
      "type": "boolean"
    }
  },
  "required": [
    "texto"
  ]
}
```

Ejemplo:

```json
// petición
{"texto": "tablero"}
// respuesta
{
  "ok": true,
  "mensaje": "«Tablero de actividades»",
  "datos": {
    "id": 4,
    "titulo": "Tablero de actividades",
    "estado": "en_proceso",
    "proyecto": "App de inventario",
    "responsable": "Mauricio Romero"
  }
}
```

### `buscar_proyecto`

Busca un proyecto abierto del usuario por nombre; sin nombre regresa el único que tiene o pregunta cuál.

- Rol: lider, miembro
- Modifica datos: no
- Ruta: `POST /api/agente/tools/buscar_proyecto/`

Parámetros:

```json
{
  "type": "object",
  "properties": {
    "nombre": {
      "type": "string"
    }
  },
  "required": []
}
```

Ejemplo:

```json
// petición
{}
// respuesta
{
  "ok": false,
  "codigo": "datos_faltantes",
  "mensaje": "¿De cuál proyecto?",
  "faltantes": [
    {
      "campo": "proyecto",
      "pregunta": "¿De cuál proyecto?"
    }
  ],
  "opciones": [
    {
      "id": 1,
      "texto": "App de inventario"
    },
    {
      "id": 3,
      "texto": "Manual de usuario"
    }
  ]
}
```

### `consultar_presupuesto`

Presupuesto total, utilizado y disponible del proyecto y las categorías con más gasto. Solo líder.

- Rol: lider
- Modifica datos: no
- Ruta: `POST /api/agente/tools/consultar_presupuesto/`

Parámetros:

```json
{
  "type": "object",
  "properties": {
    "proyecto": {
      "type": [
        "integer",
        "string"
      ]
    }
  },
  "required": []
}
```

Ejemplo:

```json
// petición
{"proyecto": "inventario"}
// respuesta
{
  "ok": true,
  "mensaje": "«App de inventario» tiene $60,000.00 de presupuesto: se han usado $21,600.00 (36 %) y quedan $38,400.00.",
  "datos": {
    "presupuesto": "60000.00",
    "utilizado": "21600.00",
    "disponible": "38400.00",
    "porcentaje_utilizado": "36.00"
  }
}
```

### `consultar_dashboard`

Indicadores: el líder ve el avance del proyecto, actividades por estado, quién tiene más carga, lo que vence y las propuestas por aprobar; el miembro ve solo sus propias actividades.

- Rol: lider (proyecto completo), miembro (sus actividades)
- Modifica datos: no
- Ruta: `POST /api/agente/tools/consultar_dashboard/`

Parámetros:

```json
{
  "type": "object",
  "properties": {
    "proyecto": {
      "type": [
        "integer",
        "string"
      ]
    }
  },
  "required": []
}
```

Ejemplo:

```json
// petición
{"proyecto": 1}
// respuesta
{
  "ok": true,
  "mensaje": "«App de inventario» va al 25 %: 2 terminadas, 4 en proceso y 2 pendientes de 8. Más carga: Mauricio Romero (2).",
  "datos": {
    "avance": "25.00",
    "actividades": 8,
    "pendientes": 2,
    "en_proceso": 4,
    "terminadas": 2,
    "carga": [
      {
        "usuario": "Mauricio Romero",
        "activas": 2
      }
    ],
    "por_vencer": 3,
    "propuestas_por_aprobar": 0
  }
}
```

### `consultar_banco_memoria`

Conocimiento fijo del agente, sin IA: campos y preguntas de cada intención, preguntas frecuentes con su respuesta, permisos por rol y textos de error. Busca por intención, por palabras o por sección.

- Rol: lider, miembro
- Modifica datos: no
- Ruta: `POST /api/agente/tools/consultar_banco_memoria/`

Parámetros:

```json
{
  "type": "object",
  "properties": {
    "intencion": {
      "type": "string"
    },
    "palabras": {
      "type": "string"
    },
    "seccion": {
      "type": "string",
      "enum": [
        "reglas",
        "valores",
        "intenciones",
        "preguntas_frecuentes",
        "permisos",
        "errores"
      ]
    }
  },
  "required": []
}
```

Ejemplo:

```json
// petición
{"palabras": "¿qué puedes hacer?"}
// respuesta
{
  "ok": true,
  "mensaje": "Banco de memoria",
  "datos": {
    "coincidencias": [
      {
        "tipo": "faq",
        "puntaje": 2,
        "pregunta": "¿Qué puedes hacer?",
        "intencion": "ayuda",
        "respuesta_fija": "Puedo darte tu resumen de pendientes, …"
      }
    ]
  }
}
```

### `preparar_asignar_actividad`

Prepara crear una actividad con un solo responsable, o reasignar una existente (actividad + responsable + reasignar=true). Si el usuario no es líder queda como propuesta. Requiere confirmar_accion.

- Rol: lider; miembro solo propone
- Modifica datos: sí (preparar → confirmar)
- Ruta: `POST /api/agente/tools/preparar_asignar_actividad/`

Parámetros:

```json
{
  "type": "object",
  "properties": {
    "proyecto": {
      "type": [
        "integer",
        "string"
      ]
    },
    "actividad": {
      "type": [
        "integer",
        "string"
      ],
      "description": "Solo para reasignar una existente"
    },
    "titulo": {
      "type": "string"
    },
    "descripcion": {
      "type": "string"
    },
    "responsable": {
      "type": [
        "integer",
        "string"
      ],
      "description": "Id o nombre"
    },
    "fecha_inicio": {
      "type": "string",
      "description": "AAAA-MM-DD o «hoy», «el lunes»… (hoy por defecto)"
    },
    "fecha_limite": {
      "type": "string"
    },
    "prioridad": {
      "type": "string",
      "enum": [
        "baja",
        "media",
        "alta",
        "urgente"
      ]
    },
    "funcion": {
      "type": [
        "integer",
        "string"
      ],
      "description": "Por defecto, la del responsable"
    },
    "reasignar": {
      "type": "boolean"
    },
    "ignorar_funcion": {
      "type": "boolean"
    }
  },
  "required": []
}
```

Ejemplo:

```json
// petición
{"proyecto": 1, "titulo": "Login", "responsable": "Mauricio", "fecha_limite": "viernes", "prioridad": "alta"}
// respuesta
{
  "ok": true,
  "mensaje": "Voy a crear la actividad «Login» en «App de inventario», asignada a Mauricio Romero, del 11/11 al 13/11, prioridad alta, función Backend. ¿La asigno?",
  "accion": {
    "id": "c8fac898-0ef6-462b-b29c-e650c825f81f",
    "propuesta": false,
    "expira_minutos": 15
  }
}
```

### `preparar_estado_actividad`

Prepara cambiar el estado de una actividad (las propias; el líder, cualquiera del proyecto). Terminarla requiere al menos un entregable. Requiere confirmar_accion.

- Rol: lider, miembro
- Modifica datos: sí (preparar → confirmar)
- Ruta: `POST /api/agente/tools/preparar_estado_actividad/`

Parámetros:

```json
{
  "type": "object",
  "properties": {
    "actividad": {
      "type": [
        "integer",
        "string"
      ]
    },
    "estado": {
      "type": "string",
      "enum": [
        "pendiente",
        "en_proceso",
        "terminada"
      ]
    }
  },
  "required": [
    "actividad",
    "estado"
  ]
}
```

Ejemplo:

```json
// petición
{"actividad": "plantillas de minuta", "estado": "terminada"}
// respuesta
{
  "ok": false,
  "codigo": "sin_entregables",
  "mensaje": "Sube al menos un entregable antes de marcar la actividad como terminada. Puedes hacerlo desde la web."
}
```

### `preparar_aviso`

Prepara un aviso en la aplicación, un correo o ambos para un integrante de los proyectos del usuario, con el texto indicado. El miembro solo lo usa en emergencias: va como aviso urgente con copia al líder. Requiere confirmar_accion.

- Rol: lider; miembro solo urgentes (con copia al líder)
- Modifica datos: sí (preparar → confirmar)
- Ruta: `POST /api/agente/tools/preparar_aviso/`

Parámetros:

```json
{
  "type": "object",
  "properties": {
    "destinatario": {
      "type": [
        "integer",
        "string"
      ]
    },
    "mensaje": {
      "type": "string"
    },
    "canal": {
      "type": "string",
      "enum": [
        "aviso",
        "correo",
        "ambos"
      ]
    },
    "proyecto": {
      "type": [
        "integer",
        "string"
      ]
    }
  },
  "required": []
}
```

Ejemplo:

```json
// petición
{"destinatario": "Elias", "mensaje": "La entrega de la actividad venció, por favor actualiza su estado.", "canal": "correo"}
// respuesta
{
  "ok": true,
  "mensaje": "El correo para Elías Gómez dirá: «La entrega de la actividad venció, por favor actualiza su estado.». ¿Lo envío?",
  "accion": {
    "id": "…",
    "propuesta": false,
    "expira_minutos": 15
  }
}
```

### `preparar_reunion`

Prepara una reunión: el líder la agenda; el miembro la propone y queda pendiente hasta que el líder la apruebe. Revisa conflictos de horario. Requiere confirmar_accion.

- Rol: lider agenda; miembro propone
- Modifica datos: sí (preparar → confirmar)
- Ruta: `POST /api/agente/tools/preparar_reunion/`

Parámetros:

```json
{
  "type": "object",
  "properties": {
    "proyecto": {
      "type": [
        "integer",
        "string"
      ]
    },
    "titulo": {
      "type": "string"
    },
    "fecha": {
      "type": "string",
      "description": "AAAA-MM-DD o «el jueves», «mañana»…"
    },
    "hora": {
      "type": "string",
      "description": "HH:MM o «a las 4 de la tarde»"
    },
    "modalidad": {
      "type": "string",
      "enum": [
        "presencial",
        "virtual"
      ]
    },
    "participantes": {
      "type": [
        "array",
        "string"
      ],
      "items": {
        "type": [
          "integer",
          "string"
        ]
      },
      "description": "Ids o nombres, o «todos» para todo el equipo"
    },
    "notas": {
      "type": "string"
    }
  },
  "required": []
}
```

Ejemplo:

```json
// petición
{"fecha": "jueves", "hora": "a las 4", "modalidad": "virtual", "participantes": "todos"}
// respuesta
{
  "ok": true,
  "mensaje": "Agendo «Reunión de equipo» mañana a las 16:00, virtual, con los 4 integrantes. ¿Confirmas?",
  "accion": {
    "id": "…",
    "propuesta": false,
    "expira_minutos": 15
  }
}
```

### `preparar_reporte`

Prepara un reporte desde una plantilla con el contenido que dicte el usuario y devuelve la vista previa. Sin plantilla, pregunta si usa la de por defecto (usar_predeterminada) u otra. Requiere confirmar_accion.

- Rol: lider, miembro
- Modifica datos: sí (preparar → confirmar)
- Ruta: `POST /api/agente/tools/preparar_reporte/`

Parámetros:

```json
{
  "type": "object",
  "properties": {
    "proyecto": {
      "type": [
        "integer",
        "string"
      ]
    },
    "descripcion": {
      "type": "string"
    },
    "campos": {
      "type": "object",
      "additionalProperties": {
        "type": "string"
      },
      "description": "Contenido por campo de la plantilla: {etiqueta o clave: texto}"
    },
    "plantilla": {
      "type": [
        "integer",
        "string"
      ],
      "description": "Id o nombre"
    },
    "usar_predeterminada": {
      "type": "boolean",
      "description": "true si el usuario quiere la plantilla por defecto"
    },
    "nombre": {
      "type": "string"
    },
    "equipo": {
      "type": [
        "integer",
        "string"
      ]
    }
  },
  "required": []
}
```

Ejemplo:

```json
// petición
{"campos": {"Resumen": "Vamos bien"}}
// respuesta
{
  "ok": false,
  "codigo": "datos_faltantes",
  "mensaje": "¿Quieres usar la plantilla por defecto o prefieres otra?",
  "faltantes": [
    {
      "campo": "plantilla",
      "pregunta": "¿Quieres usar la plantilla por defecto o prefieres otra?"
    }
  ],
  "opciones": [
    {
      "id": 3,
      "texto": "Avance semanal"
    },
    {
      "id": 4,
      "texto": "Presupuesto"
    }
  ]
}
```

### `preparar_minuta`

Prepara la minuta de una reunión aprobada (una por reunión) desde una plantilla de minuta y devuelve la vista previa. Sin plantilla, pregunta si usa la de por defecto u otra. Si no hay contenido por campo, pide los puntos clave de la reunión (puntos_clave) y redacta los campos con ellos. Requiere confirmar_accion.

- Rol: lider, miembro
- Modifica datos: sí (preparar → confirmar)
- Ruta: `POST /api/agente/tools/preparar_minuta/`

Parámetros:

```json
{
  "type": "object",
  "properties": {
    "reunion": {
      "type": [
        "integer",
        "string"
      ],
      "description": "Id o título de la reunión"
    },
    "fecha": {
      "type": "string",
      "description": "Fecha de la reunión, p. ej. «hoy»"
    },
    "puntos_clave": {
      "type": "string",
      "description": "De qué trató la reunión, tal como lo dijo el usuario"
    },
    "campos": {
      "type": "object",
      "additionalProperties": {
        "type": "string"
      },
      "description": "Contenido por campo de la plantilla: {etiqueta o clave: texto}"
    },
    "plantilla": {
      "type": [
        "integer",
        "string"
      ],
      "description": "Id o nombre"
    },
    "usar_predeterminada": {
      "type": "boolean",
      "description": "true si el usuario quiere la plantilla por defecto"
    },
    "nombre": {
      "type": "string"
    },
    "equipo": {
      "type": [
        "integer",
        "string"
      ]
    }
  },
  "required": []
}
```

Ejemplo:

```json
// petición sin contenido: pide los puntos clave
{"fecha": "hoy", "plantilla": "Minuta estándar"}
// respuesta
{
  "ok": false,
  "codigo": "datos_faltantes",
  "mensaje": "¿De qué trató la reunión? Dime los puntos clave: temas, acuerdos y pendientes.",
  "faltantes": [{"campo": "puntos_clave", "pregunta": "¿De qué trató la reunión? Dime los puntos clave: temas, acuerdos y pendientes."}]
}
// petición con los puntos clave: la IA redacta cada campo de la plantilla (salida JSON con las claves de la
// plantilla) y regresa la vista previa para confirmar
{"fecha": "hoy", "plantilla": "Minuta estándar", "puntos_clave": "revisamos el login, se acordó terminarlo el lunes"}
```

Lo que el usuario dicte por campo (`campos`) tiene prioridad sobre lo redactado. Sin puente o si la IA no responde,
regresa `agente_inactivo` o `ia_no_disponible`; con `campos` completos no se usa la IA.

### `preparar_incidente`

Prepara el registro de un incidente asociado a una actividad. Para prioridad alta o urgente pregunta si avisa al líder por correo (avisar_lider). La evidencia se sube después en la web. Requiere confirmar_accion.

- Rol: lider, miembro
- Modifica datos: sí (preparar → confirmar)
- Ruta: `POST /api/agente/tools/preparar_incidente/`

Parámetros:

```json
{
  "type": "object",
  "properties": {
    "actividad": {
      "type": [
        "integer",
        "string"
      ]
    },
    "descripcion": {
      "type": "string",
      "description": "El problema"
    },
    "prioridad": {
      "type": "string",
      "enum": [
        "baja",
        "media",
        "alta",
        "urgente"
      ]
    },
    "nombre": {
      "type": "string",
      "description": "Título corto; por defecto, el inicio de la descripción"
    },
    "detalle": {
      "type": "string"
    },
    "avisar_lider": {
      "type": "boolean"
    },
    "equipo": {
      "type": [
        "integer",
        "string"
      ]
    }
  },
  "required": []
}
```

Ejemplo:

```json
// petición
{"actividad": "login", "descripcion": "El servidor no responde al iniciar sesión", "prioridad": "alta"}
// respuesta
{
  "ok": false,
  "codigo": "datos_faltantes",
  "mensaje": "¿Aviso también al líder por correo?",
  "faltantes": [
    {
      "campo": "avisar_lider",
      "pregunta": "¿Aviso también al líder por correo?"
    }
  ]
}
```

### `preparar_estado_incidente`

Prepara cambiar el estado de un incidente (abierto, en_atencion, resuelto). Solo líder del proyecto. Requiere confirmar_accion.

- Rol: lider
- Modifica datos: sí (preparar → confirmar)
- Ruta: `POST /api/agente/tools/preparar_estado_incidente/`

Parámetros:

```json
{
  "type": "object",
  "properties": {
    "incidente": {
      "type": [
        "integer",
        "string"
      ]
    },
    "estado": {
      "type": "string",
      "enum": [
        "abierto",
        "en_atencion",
        "resuelto"
      ]
    }
  },
  "required": [
    "incidente",
    "estado"
  ]
}
```

Ejemplo:

```json
// petición
{"incidente": "servidor", "estado": "resuelto"}
// respuesta
{
  "ok": false,
  "codigo": "sin_permiso",
  "mensaje": "Esa acción solo la puede realizar el líder."
}
```

### `confirmar_accion`

Ejecuta la acción preparada después de que el usuario dijo que sí.

- Rol: lider, miembro
- Modifica datos: sí
- Ruta: `POST /api/agente/tools/confirmar_accion/`

Parámetros:

```json
{
  "type": "object",
  "properties": {
    "accion_id": {
      "type": "string"
    }
  },
  "required": [
    "accion_id"
  ]
}
```

Ejemplo:

```json
// petición
{"accion_id": "c8fac898-0ef6-462b-b29c-e650c825f81f"}
// respuesta
{
  "ok": true,
  "mensaje": "Listo. La actividad fue asignada y Mauricio Romero será notificado.",
  "datos": {
    "actividad": 41,
    "peticion": 120
  }
}
```

### `cancelar_accion`

Descarta la acción preparada cuando el usuario dice «cancela» o que no.

- Rol: lider, miembro
- Modifica datos: no
- Ruta: `POST /api/agente/tools/cancelar_accion/`

Parámetros:

```json
{
  "type": "object",
  "properties": {
    "accion_id": {
      "type": "string"
    }
  },
  "required": [
    "accion_id"
  ]
}
```

Ejemplo:

```json
// petición
{"accion_id": "c8fac898-0ef6-462b-b29c-e650c825f81f"}
// respuesta
{
  "ok": true,
  "mensaje": "Listo, cancelé la acción."
}
```

