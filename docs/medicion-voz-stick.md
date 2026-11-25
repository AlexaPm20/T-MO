# Medición de la voz del StickS3

Fecha: 2026-11-25. Rama `dev` con `origin/dev` al día.
Archivos relativos a `Backend/agente/` salvo que se indique otra ruta.

Instrumentación para saber **dónde se va el tiempo** en un turno de voz y para separar la voz del chat web en el
registro. No cambia lo que responde el agente ni lo que hace el Stick: su firmware sigue igual.

---

## 1. Qué se mide

Un turno de voz son tres esperas en serie, más la red del ESP32:

| Etapa | Dónde se mide | Qué incluye |
|---|---|---|
| Audio a texto | `DispositivoVozView.post` | Whisper en proceso aparte, carga del modelo incluida; si otro audio estaba transcribiendo, también su espera |
| Respuesta (IA) | `chat.conversar` | Ya se medía en `PreguntaAgente.milisegundos`: IA, tools y armado de la respuesta |
| Texto a voz | `DispositivoHablarView.post` | Piper en proceso aparte; se guarda el tiempo al **primer** trozo (lo que espera la persona) y el total |

Lo que no se mide desde el servidor es el Wi-Fi del Stick (subir los 8 s de audio, dos handshakes TLS y bajar el PCM).
Eso se ve por diferencia: `hasta_sonar` del servidor contra lo que tarde en sonar en la mano.

---

## 2. Cambios por archivo

### `models.py`
- `CanalPregunta.VOZ = 'voz', 'Voz del Stick'`.
- `PreguntaAgente` gana cuatro campos, todos nulos (los turnos de texto no los llenan):

| Campo | Contenido |
|---|---|
| `ms_transcripcion` | Milisegundos de audio a texto |
| `ms_habla` | Milisegundos hasta el primer trozo de voz |
| `ms_habla_total` | Milisegundos hasta el último trozo (o el corte del Stick) |
| `bytes_habla` | Tamaño del PCM de la respuesta; `bytes_habla / 44100` son los segundos de voz |

### `migrations/0017_voz_medicion.py`
- Agrega los cuatro campos, amplía `ck_pregunta_agente_canal` con `'voz'` y ajusta las opciones del campo `canal`.
- Depende de `0016_conversacion_consola`, que ya estaba en `origin/dev`; no hay ramas de migraciones que mezclar.

### `conversaciones.py`
- `responder(..., canal=None)`: si no se indica, sigue eligiendo «web» o «consola» como antes; la voz del Stick pasa
  `canal=PreguntaAgente.Canal.VOZ`. El canal viaja hasta `chat.conversar_web`, que ya lo aceptaba.
- Sin cambios en el resto del flujo.

### `voz.py`
- `DispositivoVozView`: toma el tiempo alrededor de `transcribir()`, manda `canal=VOZ` y deja
  `ms_transcripcion` en la pregunta del turno (la que regresa `responder` en `pregunta`).
- `DispositivoHablarView`: entrega el audio con `audio_medido()`, que cuenta el primer trozo, los bytes y el total, y
  al cerrar el flujo los guarda en la última pregunta de voz del dueño del Stick que aún no tenga `ms_habla`
  (ventana de 5 minutos). Así se unen las dos peticiones del mismo turno sin tocar el firmware.
- Medir nunca corta la respuesta: todas las escrituras van en `try/except` con `registro.exception`.
- Constantes nuevas: `VENCE_MEDICION` y el logger del módulo.

### `consola.py`
- `ResumenView` agrega el bloque `voz`:

```json
"voz": {
  "turnos": 12,
  "transcripcion": 2.1,
  "agente": 3.4,
  "habla": 0.9,
  "habla_total": 2.2,
  "audio": 11.4,
  "tiempo_real": 0.19,
  "hasta_responder": 5.5,
  "hasta_sonar": 6.4
}
```

- `PreguntaSerializer` expone `ms_transcripcion`, `ms_habla` y `bytes_habla` en el registro.

### `test_voz_medicion_local.py` (solo local, excluido de git)
- `test_registra_la_voz_con_su_canal_y_sus_tiempos`: el turno queda con `canal='voz'` y con `ms_transcripcion`;
  `ms_habla` sigue vacío hasta que se pide la voz.
- `test_guarda_los_tiempos_de_la_voz_en_la_pregunta`: la petición de voz llena `ms_habla`, `ms_habla_total` y
  `bytes_habla` de la pregunta del turno.
- `test_el_resumen_trae_los_tiempos_de_la_voz`: el resumen siempre trae el bloque `voz`.

### `Frontend/src/consola/InicioConsola.jsx`
- Tarjeta «Voz del Stick» debajo de los indicadores, con tres barras (Audio a texto, Respuesta (IA), Texto a voz),
  el tiempo hasta que empieza a sonar, los segundos de la respuesta y el factor de tiempo real. Solo aparece cuando ya
  hay turnos de voz.

### `Frontend/src/consola/RegistroConsola.jsx`
- El filtro de canal agrega «Voz del Stick» y la opción vacía pasa a «Todos los canales».
- En cada fila de voz se ve `voz 2.1 s audio + 0.9 s` junto al tiempo del agente.

### `CHANGELOG.md`
- Una entrada en «Sin publicar → Agregado».

---

## 3. Cómo verlo

1. Habla con el Stick dos o tres veces (preguntas cortas y una larga).
2. Abre **Consola → Inicio**: tarjeta «Voz del Stick».
3. Abre **Consola → Registro** y filtra por canal «Voz del Stick» para ver turno por turno.
4. Para un turno suelto, el detalle está en `PreguntaAgente` (`ms_transcripcion`, `milisegundos`, `ms_habla`,
   `ms_habla_total`, `bytes_habla`).

---

## 4. Verificación

- `manage.py check`: sin problemas.
- `manage.py makemigrations --check --dry-run`: sin cambios pendientes.
- Suite completa de `agente`: 400 pruebas en verde (incluye las 3 pruebas locales de `test_voz_medicion_local.py`).
- `Frontend`: `oxlint` sin errores (solo avisos que ya existían) y `vite build` correcto.

---

## 5. Qué decidir con los números

- **`transcripcion` alto (≥ 2 s con audios de 5-8 s):** cargar Whisper en cada petición pesa; conviene un worker
  residente o un modelo más chico.
- **`agente` alto:** es la IA (o la cola del puente). Revisar `IA_OLLAMA_URL`, el modelo y `num_ctx` en el servidor.
- **`habla` alto:** carga de Piper y primer trozo; también mejora con worker residente.
- **`habla_total` lejos de `habla` (respuestas largas):** el Stick espera a bajar todo el audio antes de sonar; ahí
  entra el streaming con prebúfer.
- **`transcripcion + agente + habla` mucho menor que lo que se siente:** el tiempo se va en la red del Stick
  (subida del PCM, TLS, descarga); ahí entran keep-alive y menos peticiones por turno.

---

## 6. Lo que no se tocó

- Firmware del Stick (`IoT/micropython/*`).
- `PeticionAgente.canal` de las consultas por voz: la base exige el dispositivo (`agenteId`) para `canal='dispositivo'`
  y ese dato no llega hasta el registro; se dejó como estaba para no cambiar el flujo. El canal de la voz se ve en
  `PreguntaAgente`.
- El parámetro `?conversacion=` que manda el Stick sigue sin leerse en `DispositivoVozView` (siempre se usa la
  conversación del día).
