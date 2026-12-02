# Plan único: mejora y pulido de Tmo-T AI

> **Estado:** aprobado. En implementación por fases.
> **Reemplaza a:** `docs/plan-aprendizaje-agente.md` y `docs/plan-aprendizaje-agente/PLAN-PENDIENTE.md`.
> **Anexo:** los parches `0-medir-revisar.patch`, `1-orden-y-limpieza.patch` y `2-correcciones-de-voz.patch` ya probados.
> **Prioridad decidida:** primero hilo, estado y comandos; después el aprendizaje avanzado.

---

## 0. Decisiones tomadas con la persona usuaria

1. **Orden del plan:** hilo y comandos primero; clasificador, embeddings, autoaprendizaje y sincronización después.
2. **Síntomas que más le afectan:** no entiende la consulta nueva, repite la respuesta anterior y sigue con la pregunta anterior.
3. **Comandos que fallan:** empezar de nuevo, acciones completas y comandos de la Guía breve.
4. **Planes viejos:** un solo plan nuevo y un anexo con los parches probados; se eliminan el plan de ideas y el `PLAN-PENDIENTE.md`.
5. **Al abrir el chat:** si la conversación anterior tiene más de 10 minutos, empezar limpio; el historial queda accesible.
6. **Datos de producción:** se pueden revisar en modo solo lectura para detectar comandos y frases mal aprendidas.
7. **Confirmación:** solo «sí», «confirmo», «hazlo» y equivalentes fuertes confirman una acción. «ok», «listo», «va», «sale» o «gracias» ya no ejecutan nada por sí solos.

---

## 0.1 Estado de avance (2026-12-02)

Implementado y mergeado a `dev` en la rama `feat/mejora-agente`, con `python verificar.py` en verde y **586 pruebas del agente**:

- Contexto que caduca a los 10 minutos, acción de 15 minutos, «nueva consulta», «olvida lo anterior» y «¿en qué quedamos?».
- Jerarquía **sistema > banco > aprendido**: las guías, atajos y consultas ganan; el banco y lo aprendido son el último apoyo antes de la IA.
- Guías: «paso a paso», «dame la guía», «guíame», «tutorial»; opciones cuando no hay tema; título vs. guía.
- Pestaña **Guías** en la consola para agregar frases a una guía sin contradecir las del código.
- Detector de conflictos, pestaña de conflictos en Aprendizaje y comandos `revisar_conflictos` / `desactivar_conflictos` (desactivan, no borran).
- Confirmación estricta: «ok», «listo», «va», «sale» y «gracias» preguntan; solo las fuertes ejecutan.
- Proyecto del menú para consultas nuevas; una acción pendiente conserva su proyecto; «cambia al proyecto X» y «¿cuál es el proyecto activo?».
- Dos turnos de historial para el puente, tema anterior y red de seguridad contra respuestas repetidas.
- Referencias «la segunda» / «esa» para actividades y reuniones.
- Atajos con `contiene` en el chat principal y capas deterministas siempre, también con OpenAI.
- «Ayuda» y permisos no se guardan como título.
- Día libre por proyecto: solo bloquea el proyecto que lo tiene; las consultas generales lo excluyen y avisan; el Stick recibe el aviso.
- **Consola → Voz**: correcciones «se oye → debe decir», probar frase y muestras de audio para calibrar el M5.
- Botón B mantenido 1.5 s en el Stick: nueva conversación; sesión por día y la anterior queda en el historial. Firmware actualizado por USB.
- Transcripción configurable con `VOZ_WHISPER_MODELO` / `VOZ_WHISPER_BEAM`; descarte del micrófono 350 ms, grabación de hasta 15 s y pitido de «listo» después del descarte.

Pendiente (fase 4, opcional): similitud/clasificador sin IA, embeddings, sincronización PC ↔ servidor, autoaprendizaje de la IA «por revisar», datos fijos y pasos encadenados. No se empieza hasta que la limpieza de producción esté revisada.

---

## 1. Qué hay hoy y qué se conserva

### 1.1 Estado de partida

- Rama de trabajo: `dev`.
- `origin/dev` está **4 commits adelante** (CI, seguridad, lint y ajustes menores). El primer paso es `git pull --ff-only`.
- Los parches 0, 1 y 2 se probaron en una copia temporal y **aplican en orden sobre el `HEAD` actual**, antes del pull. Hay que volver a comprobarlos después del pull.
- El código ya incorpora mejoras que el plan viejo no refleja:
  - `agente/campos.py`: lectura sin IA de fechas, horas, prioridades, modalidades, canales y opciones.
  - `agente/extraer.py`: peticiones completas de reunión, estado, reasignación, aviso y consultas con persona/día.
  - `test_flujos.py`, `test_hilo.py`, `test_pendientes.py`: pruebas del hilo y de los flujos sin IA.
  - `catalogo.py` y `exportar_catalogo_agente`: inventario real de tools, atajos, guías y aprendidas.
  - `scripts/generar_catalogo_docx.py`: genera y comprueba el documento «Agente - Guía breve».

**No se debe rehacer lo que ya funciona.** Este plan corrige lo que queda y evita duplicar trabajo.

### 1.2 Qué no se toca

- `IA_CONTEXTO`, `IA_HILOS` y el modelo compartido de Ollama no se cambian sin coordinar.
- El servidor sigue hablando con Ollama por el puente (`agente/puente.py`); no se cambia el protocolo del ESP32.
- No se borran datos de producción sin exportar antes y sin aprobación.
- No se hace `push` ni despliegue sin pedirlo.
- El modo sin internet (`IA_DESACTIVADA`) sigue siendo un requisito: las capas deterministas y las tools deben funcionar sin IA.
- Los planes de la oficina 3D (`~/.opencode/plan/plan-agente-oficina.md`, etc.) son de otro tema y no se tocan.

### 1.3 Diagnóstico concreto

El orden real del chat está en `agente/chat.py`, `_atender` (línea ~920). Los problemas que explican los síntomas son:

1. **Acción “zombi”.** `conversaciones.responder` conserva `accion` hasta **1 hora** (`VENCE_ACCION`, `conversaciones.py` línea 21), pero `AccionAgente.VIGENCIA_MINUTOS` es **15** (`models.py` línea 214). Entre los 15 y los 60 minutos la acción ya no se puede confirmar, pero el chat la sigue tratando como pendiente y atrapa mensajes nuevos.
2. **Proyecto anterior.** `proyecto_actual` se conserva entre turnos y no se actualiza al cambiar el proyecto del menú. `_pregunta_integrantes` (línea ~1158) no usa `sidebar`; otras ramas sí. El resultado puede ser del proyecto viejo.
3. **Frases aprendidas malas.** En la foto de producción del 28/11 hay 188 frases, 114 activas. Ejemplos que secuestran consultas nuevas:
   - «¿Qué actividades tengo?» → `consultar_vencimientos` (debería ser actividades o no existir; el atajo ya cubre la frase).
   - «cambia de proyecto», «Cambiar de proyecto», «Pasamos de proyecto», «Vamos a cambiar de proyecto» → `preparar_asignar_actividad` (crea una actividad en vez de cambiar de proyecto).
   - «gíndame una nueva reunión» → `consultar_reuniones` (error de voz y tool equivocada).
   - «Amanda un aviso», «en via 1 abizo», «en Biale un aviso a Alexa» → errores de transcripción guardados como frases.
   - «y esta semana?» → `consultar_reuniones` (consulta ambigua y probablemente con fecha fija).
4. **Atajos que no se reconocen en el chat principal.** `conversaciones.responder` pasa `historial` siempre; `_atender` llama `sugerencias.atajo_de_texto(..., exacto=historial is not None ...)`, así que en el chat principal `exacto=True` y los atajos con `contiene: true` no funcionan dentro de una frase. Además, con OpenAI (`catalogo_amplio`) se saltan los atajos y las palabras clave; el mismo comando funciona en un modo y no en otro.
5. **Tools sin intención.** `buscar_actividad`, `buscar_miembro`, `listar_mis_proyectos`, `listar_mis_invitaciones` y `consultar_banco_memoria` no tienen intención en `banco_memoria.yaml`. `_tools_para` solo ofrece intenciones, así que el modelo del puente nunca las recibe.
6. **Faltan comandos de control.** No hay forma clara de decir «nueva consulta», «olvida lo anterior», «¿en qué quedamos?», «retoma lo pendiente», «cambia al proyecto X» o «¿cuál es el proyecto activo?». El atajo `que_proyecto_usas` responde una frase genérica, no el proyecto real.
7. **Referencias limitadas.** `contexto['entidades']` solo guarda actividades. «La segunda» después de una lista de reuniones, minutas o reportes no funciona.
8. **Historial corto para el puente.** `_historial_corto` manda solo los últimos 2 mensajes y recorta la respuesta del asistente a 200 caracteres. En conversaciones con el puente, el modelo no ve el hilo y puede repetir la respuesta anterior.
9. **Sin prueba de comportamiento del catálogo.** `test_catalogo.py` comprueba la forma del JSON, pero no que cada comando documentado responda como dice la Guía breve.
10. **Confirmación demasiado permisiva.** `campos.CONFIRMA` y `DEBILES` aceptan «ok», «listo», «va», «sale» y «ok gracias» como confirmación. La persona usuaria decidió que solo las confirmaciones fuertes ejecuten.

---

## 2. Principios de la solución

1. **Lo determinista va antes que la IA.** Banco, aprendidas, atajos, guías, consultas breves y palabras clave se evalúan siempre, sin importar si el proveedor es el puente o OpenAI.
2. **Una petición nueva gana a una pregunta pendiente.** Si el mensaje es una consulta o acción reconocible, se atiende; la pregunta anterior se aparta y se puede retomar, o se descarta si la persona lo pide.
3. **El contexto caduca.** Al retomar después de 10 minutos se empieza limpio; una acción dura 15 minutos como máximo.
4. **Confirmar es explícito.** «Sí», «confirmo», «hazlo» y equivalentes fuertes. Las palabras débiles preguntan «¿Confirmas?» y no ejecutan.
5. **Nada se aprende de una sola vez sin revisión.** Las variantes quedan apagadas hasta que se aprueban; lo dudoso se marca, no se activa.
6. **El catálogo es la fuente única.** Toda tool, atajo, guía o control debe tener una prueba de comportamiento. La Guía breve se regenera y se comprueba.
7. **No romper.** Cada fase termina con pruebas, `python verificar.py`, lint, build y una comprobación manual. Si algo falla, se revierte el commit de la fase.
8. **Todo funciona sin internet.** Las capas deterministas y las tools no dependen de la IA; los embeddings y el clasificador son opcionales y se apagan solos.

---

## 3. Fases

### Fase 0 — Preparación, pull y línea base

**Objetivo:** partir del `dev` actual, medir y congelar los casos de prueba antes de cambiar comportamiento.

1. **Bajar `dev`:**
   ```bash
   git fetch origin dev
   git status --short
   git pull --ff-only origin dev
   ```
   Si el pull falla por los documentos borrados/localizados, detenerse y preguntar; no forzar.
2. **Comprobar los parches** en una copia temporal o con `git apply --check` en orden:
   ```bash
   git apply --check docs/plan-aprendizaje-agente/0-medir-revisar.patch
   ```
   Los parches 1 y 2 dependen del anterior; comprobarlos en secuencia, no aislados.
3. **Línea base técnica:**
   ```bash
   cd Backend && .venv/bin/python manage.py test agente
   cd .. && python verificar.py
   ```
   Anotar el número de pruebas y cualquier fallo previo.
4. **Diagnóstico de producción (solo lectura).** Exportar o consultar:
   - Preguntas de los últimos 30 días por `via`, `tool`, `tokensSalida`, `pendienteTool`, `pendienteCampo`.
   - Top de mensajes `fuera`, `ia` o con `tokensSalida > 0`, agrupados por mensaje normalizado.
   - Todas las frases de `APRENDIZAJE_AGENTE` con `tool`, `origen`, `activa`, `usos`, `argumentos`.
   - Todas las respuestas de `RESPUESTA_BANCO` con `usos` y datos que caducan.
   - `ACCION_AGENTE` por tool y por antigüedad.
   - Conversaciones cuyo último turno tiene `contexto.accion` o `contexto.pendiente`.
   Guardar el resultado en `/tmp/opencode/` o en un anexo local; no pegar datos personales en el repo.
5. **Congelar la matriz de comandos.** Crear `docs/plan-mejora-agente/COMANDOS-PRUEBA.md` (o `.yaml`) con 50–80 casos:
   - Consultas: actividades, vencimientos, reuniones, avisos, minutas, reportes, incidentes, presupuesto, integrantes, proyectos, invitaciones.
   - Acciones completas: agendar, avisar, reasignar, cambiar estado, crear actividad, reportar incidente.
   - Control: nueva consulta, olvida lo anterior, ¿en qué quedamos?, retoma, cambia al proyecto X, proyecto activo.
   - Guías: los temas de `instructions.md`.
   - Voz: «sí», «no», «cancela», «agenda…», «avísale…», «qué actividades tengo».
   - Límites: reportes/minutas/invitaciones/archivos que el agente no hace.
   Cada caso lleva: frase, capa esperada, tool o respuesta, si debe usar IA (`no` por defecto) y el resultado esperado.
6. **Criterio de terminado:** `dev` actualizado, pruebas base en verde, diagnóstico exportado y matriz congelada.

---

### Fase 1 — Hilo, estado y confirmación (la que duele)

**Objetivo:** que una consulta nueva se entienda, no se repita la respuesta anterior y no se quede atrapada en la pregunta o acción anterior.

#### 1.1 Vigencias y contexto al abrir

Archivos: `Backend/agente/conversaciones.py`, `Backend/agente/models.py` (solo lectura), pruebas.

- Mantener `VENCE_PENDIENTE = 5 minutos`.
- Cambiar `VENCE_ACCION` a `AccionAgente.VIGENCIA_MINUTOS` (15 minutos), no 1 hora.
- Agregar `VENCE_AL_ABRIR = 10 minutos`. En `responder`, si el último turno tiene más de 10 minutos:
  - Quitar `pendiente`, `accion`, `pendiente_previo`, `opciones_clave`, `seguimiento`, `entidades`, `duda_correccion`.
  - Conservar `proyecto_actual` y `ultima` (el proyecto y el tema no hacen daño).
  - Si se descartó una acción o pregunta, la respuesta puede empezar con «Empezamos de nuevo; lo anterior ya había vencido.» Solo si había algo pendiente.
- Actualizar el texto del atajo `cuanto_dura_accion` si hace falta: la acción dura 15 minutos dentro de un hilo activo; al retomar después de 10 minutos se empieza limpio.
- Pruebas:
  - Acción de 8 minutos → «sí» confirma.
  - Acción de 12 minutos en una conversación guardada → el siguiente mensaje no se toma como confirmación; se limpia.
  - Pregunta pendiente de 6 minutos → se limpia (ya existe; conservar).
  - Acción vencida en la base → «sí» responde `accion_vencida` y ofrece prepararla de nuevo; el segundo «sí» la prepara (ya existe; conservar).

#### 1.2 Una petición nueva gana

Archivos: `Backend/agente/chat.py` (`_es_peticion_nueva`, `_atender`), `extraer.py`, `guia.py`, `sugerencias.py`, pruebas.

- Ampliar `_es_peticion_nueva` para reconocer, además de lo actual:
  - `respuesta_del_banco(mensaje)`.
  - `guia.buscar(normal)` cuando el campo pendiente no sea de texto libre.
  - Atajos con `contiene` para respuestas fijas (`exacto=False`), y atajos exactos para acciones (`exacto=True`).
  - Peticiones completas de acción con `extraer.peticion(...)` (no solo `extraer.consulta`).
  - `CREAR_ACTIVIDAD` y los controles nuevos de la fase 1.3.
  - `palabras_clave.interpretar` para consultas claras.
- Mantener la protección de texto libre (`TEXTO_LIBRE`) para no romper títulos como «Ayuda con el login» o «Cómo mejorar el reporte». Añadir una excepción solo para comandos inequívocos:
  - `agenda…`, `avísale…`, `reasigna…`, `marca…`, `pon…`, `reporta…`, `nueva consulta`, `olvida lo anterior`, `cambia al proyecto…`.
- En `_atender`, antes de cada respuesta que no consume el dato pendiente, llamar `_apartar(contexto, interrupcion)`:
  - Banco, aprendidas, guías, consultas breves, objetivos, permisos, integrantes, proyectos, atajos, palabras clave e IA.
  - El banco y las aprendidas deben devolver el `contexto` actual (no `{}`) para conservar proyecto y `ultima`; `_apartar` guarda la pregunta/acción en `pendiente_previo`.
- Si la petición nueva es una acción completa y había otra acción por confirmar:
  - Descartar la anterior con un aviso breve («Dejé lo anterior sin hacer») o guardarla en `pendiente_previo` una sola vez. Decidir en la implementación con una prueba; la opción recomendada es descartar la acción anterior y avisar, para no acumular acciones.
- Pruebas nuevas:
  - Pendiente de proyecto → pregunta del banco → responde el banco y conserva el pendiente; luego «de inventario» lo retoma.
  - Pendiente de proyecto → guía («cómo creo un reporte») → responde la guía y conserva el pendiente.
  - Acción por confirmar → atajo fijo («¿qué es una propuesta?») → responde el atajo y recuerda la acción una vez; «sí» confirma.
  - Pendiente de proyecto → acción completa («agenda una reunión…») → atiende la acción nueva y no la toma como proyecto.
  - Título pendiente → «nueva consulta» → limpia y responde; no guarda «nueva consulta» como título.
  - Título pendiente → «ayuda» → da capacidades y conserva el título (fase 1.9).

#### 1.3 Comandos de control

Archivos: `chat.py`, `banco_memoria.yaml`, `catalogo.py`, pruebas.

Agregar estos comandos, sin IA, antes de las capas que puedan confundirlos:

- **Nueva consulta / empezar de nuevo**
  - Frases: «nueva consulta», «nuevo tema», «empezar de nuevo», «empecemos de nuevo», «olvida lo anterior», «olvida el contexto», «borra el contexto», «cambia de tema», «otra cosa», «déjalo así», «nada que ver».
  - Acción: limpiar `pendiente`, `accion`, `pendiente_previo`, `opciones_clave`, `seguimiento`, `entidades`, `duda_correccion`; conservar `proyecto_actual`.
  - Respuesta: «Listo, empezamos de nuevo. ¿Qué necesitas?» y sugerencias.
  - Si había una acción o pregunta, decir «Dejé lo anterior sin hacer.»
- **¿En qué quedamos? / retomar**
  - Frases: «¿en qué quedamos?», «¿qué te pregunté?», «¿qué me preguntaste?», «¿qué estaba pendiente?», «¿qué me falta?», «¿qué quedó pendiente?», «resumen de la conversación», «¿dónde nos quedamos?», «retoma lo pendiente».
  - Acción:
    - Si hay `accion`: repetir el resumen y «¿Confirmas?».
    - Si hay `pendiente`: repetir la última pregunta (`contexto['ultima']`).
    - Si hay `pendiente_previo`: mencionarlo y ofrecer retomarlo.
    - Si no hay nada: «No hay nada pendiente. Lo último fue: …».
- **Cambia al proyecto X**
  - Frases: «cambia al proyecto X», «cambia de proyecto a X», «trabaja en el proyecto X», «usa el proyecto X», «en el proyecto X».
  - Acción: resolver el proyecto por nombre exacto y aproximado (`proyectos_aproximados`); si hay uno, fijar `proyecto_actual` y confirmar «Ahora trabajo en «X».»; si hay varios, ofrecer opciones; si hay una acción/pregunta pendiente, preguntar si se cambia y se cancela lo pendiente.
  - Mantener el comando actual «cambia de proyecto» (sin nombre) que limpia y pregunta cuál.
- **Proyecto activo**
  - Frases: «¿cuál es el proyecto activo?», «¿qué proyecto estás usando?», «¿en qué proyecto estamos?», «¿qué proyecto tienes?».
  - Acción: responder con el nombre real de `proyecto_sidebar` o `proyecto_actual`; si no hay, «No hay proyecto activo; selecciona uno en el menú lateral.»
  - Reemplazar la respuesta fija actual de `que_proyecto_usas` por esta respuesta dinámica. El atajo puede quedar como respaldo, pero la respuesta debe ser real.
- **Catálogo:** agregar estos controles a `catalogo.py` (sección `controles` o equivalente) para que la Guía breve los muestre y las pruebas los cubran.
- Pruebas:
  - Cada comando se resuelve sin IA.
  - «Nueva consulta» limpia una pregunta y una acción; «¿en qué quedamos?» las recuerda.
  - «Cambia al proyecto Manual de usuario» fija el proyecto 3; «cambia al proyecto inexistente» ofrece opciones.
  - «¿Cuál es el proyecto activo?» devuelve el nombre real.

#### 1.4 Confirmación estricta

Archivos: `Backend/agente/campos.py`, `chat.py`, `banco_modismos.yaml`, pruebas.

- Separar:
  - **Fuertes:** `si`, `sip`, `sipi`, `claro`, `confirmo`, `confirma`, `confirmas`, `confirmado`, `confirmalo`, `confirmala`, `hazlo`, `hazla`, `adelante`, `dale`, `procede`, `correcto`, `de acuerdo`, `por supuesto`, `si claro`, `si por favor`, `si hazlo`.
  - **Débiles:** `ok`, `okay`, `okey`, `oki`, `va`, `sale`, `listo`, `hecho`, `perfecto`, `esta bien`, `vale`, `exacto`, `eso es`, `asi es`.
  - **Cortesías:** `gracias`, `por favor`, `porfa`, `oye`; solas no confirman.
- `es_confirmacion` solo con fuertes (más cortesías que acompañan, no solas).
- Agregar `es_confirmacion_debil` para las débiles.
- En una acción preparada:
  - Fuerte → confirmar.
  - Débil → «¿Confirmas? Di «sí» o «no».» con el resumen y los botones; no ejecutar.
  - «Gracias» o cortesía sola → «De nada. Sigue pendiente: … ¿Confirmas?» o mantener la acción sin ejecutar.
  - Negación → cancelar.
  - «Ok, pero mejor el martes» → corregir, no confirmar.
- `_modismos('confirmar')` de `banco_modismos.yaml`: mover las palabras débiles a una lista `confirmar_debil` o filtrarlas; no deben confirmar por sí solas.
- Usar la misma regla en:
  - `_seguimiento` («¿Los marco como leídos?»).
  - `_llenar` para `BOOLEANOS` («¿Aviso también al líder?»): solo «sí»/«no»; una débil vuelve a preguntar.
  - `pendiente.continuar` («¿Deseas reasignarla?»).
  - La reanudación de una acción en `_conversar`.
- Pruebas:
  - «ok gracias» no ejecuta; responde «¿Confirmas?».
  - «sí» ejecuta.
  - «listo», «va», «sale», «perfecto» no ejecutan.
  - «ok, mejor el martes» corrige.
  - «sí, pero mejor el martes» corrige.
  - Voz: «sí» confirma; «va» no.
  - Actualizar `test_07_ok_gracias_confirma...` al nuevo comportamiento (renombrar y cambiar la expectativa).
- Riesgo: cambiar el flujo de voz y de usuarios que dicen «ok». Mitigación: la respuesta «¿Confirmas?» y el botón «Sí» de la web; documentarlo en el CHANGELOG y en la Guía breve.

#### 1.5 Proyecto activo y cambio de proyecto

Archivos: `conversaciones.py`, `chat.py`, `sugerencias.py`, `views.py`, frontend `Conversacion.jsx`/`AgentePage.jsx`.

- En `conversaciones.responder`:
  - Si llega `proyecto_activo` y no hay `pendiente`/`accion` con proyecto, actualizar `contexto['proyecto_actual']` al proyecto del menú.
  - Si hay una acción/pendiente con otro proyecto, conservarlo y avisar una vez (comportamiento actual de `_aviso_de_proyecto`).
  - Al final, no conservar un `proyecto_actual` viejo si el resultado no usó proyecto y el menú cambió.
- `_pregunta_integrantes`: agregar `sidebar` como respaldo, igual que las otras ramas.
- `CAMBIA_PROYECTO_A` de la fase 1.3 fija el proyecto y limpia el aviso de memoria.
- `SugerenciasView` y `sugerencias.para_usuario(usuario, proyecto=None)`:
  - Aceptar `?proyecto=<id>`.
  - Calcular el rol en ese proyecto, no el rol global.
  - El frontend manda `proyecto?.id` en `AGENTE_SUGERENCIAS` y refresca al cambiar de proyecto.
  - Esto evita que un líder de A vea sugerencias de líder en B donde es miembro.
- Pruebas:
  - Cambiar el proyecto del menú y preguntar «¿quiénes están en el proyecto?» usa el nuevo.
  - Cambiar el proyecto con una acción pendiente avisa y conserva la acción original.
  - Las sugerencias de un miembro en B no incluyen presupuesto.
  - «Cambia al proyecto X» fija el proyecto y la siguiente consulta lo usa.

#### 1.6 No repetir la respuesta anterior

Archivos: `chat.py`, `conversaciones.py`, `instructions.md`/`SISTEMA`, pruebas.

- `_historial_corto`:
  - Pasar de 2 mensajes (1 turno) a 4 mensajes (2 turnos) con un presupuesto total de ~600 caracteres.
  - Del asistente, conservar el final (donde está la pregunta); del usuario, el principio.
  - Si el presupuesto no alcanza, priorizar el último turno y la última pregunta del asistente.
- Agregar `contexto['tema']`:
  - Después de cada respuesta con tool, guardar `{tool, texto: respuesta[:160]}`.
  - Pasarlo al sistema como «Lo último que se habló fue… Si el usuario pide algo distinto, no repitas esa respuesta.»
- Instrucción explícita en `SISTEMA`: «No repitas la respuesta anterior si la petición es nueva; si no entiendes, haz una pregunta concreta.»
- Red de seguridad:
  - Antes de `_conversar`, guardar `anterior = contexto.get('ultima')` y `mensaje_anterior`.
  - Si la nueva respuesta es idéntica a `anterior`, el mensaje es distinto, no es «repite»/confirmación y no hay tool, reemplazar por: «No entendí esa consulta nueva. ¿Quieres que la trate como una consulta aparte o retomamos lo pendiente?».
  - No aplicar si el usuario repite la misma pregunta a propósito.
- Pruebas:
  - Dos consultas distintas seguidas devuelven tools/respuestas distintas (`actividades` → `reuniones`).
  - Un mock de la IA que devuelve la respuesta anterior para una petición nueva activa la red de seguridad.
  - «Repite» sigue devolviendo la última respuesta.
  - El puente recibe 4 mensajes como máximo y no se pasa del presupuesto.

#### 1.7 Entidades y referencias

Archivos: `chat.py` (`_de_tool`), `extraer.py`, pruebas.

- Generalizar `contexto['entidades']` a listas con `id`:
  - Actividades, retrasadas, por vencer → `actividad`.
  - Reuniones → `reunion`.
  - Minutas, reportes, incidentes, gastos, proyectos, personas → su tipo.
  - Guardar `tipo`, `ids` (máx. 10) y `titulos` para mostrar.
- `extraer._por_referencia`:
  - «la segunda», «la última», «esa/este» sobre la lista del turno anterior.
  - Para actividades, mantener el flujo actual.
  - Para reuniones, permitir «la segunda» → `consultar_reunion` con el id.
  - Si el tipo no tiene una tool de detalle, pedir aclaración; no adivinar.
- Pruebas:
  - Lista de reuniones → «la segunda» → detalle de la segunda.
  - Lista de actividades → «márcala como terminada la segunda» (ya existe).
  - Lista de minutas/reportes → «la segunda» no rompe; pide aclaración o abre el detalle si existe.

#### 1.8 Atajos con `contiene` y capas deterministas siempre

Archivos: `chat.py`, `sugerencias.py`, pruebas.

- `atajo_de_texto`:
  - Para respuestas fijas (`respuesta`), permitir `contiene` aunque haya historial.
  - Para acciones/tools, exigir coincidencia exacta (evitar falsos positivos).
  - Mantener la comparación sin espacios y sin cortesías.
- En `_atender`:
  - Quitar la condición `(canal_voz.get() or not catalogo_amplio)` del bloque de atajos.
  - Quitar `not catalogo_amplio` del bloque de palabras clave.
  - `catalogo_amplio` solo decide si la IA recibe todas las tools; no decide si se usan las capas deterministas.
- Pruebas:
  - Con `_proveedor` simulado como OpenAI, un atajo y una palabra clave responden sin llamar a la IA.
  - «¿Puedo deshacer el cambio?» (contiene) responde la respuesta fija en el chat principal.
  - «No me deja terminar la actividad» responde la respuesta fija con una acción pendiente, no la cancela.

#### 1.9 Ayuda y permisos no se comen un texto libre

Archivos: `chat.py` (`_llenar`), pruebas.

- En `_llenar`, si el campo es de texto libre y el mensaje es exactamente:
  - `AYUDA.fullmatch` («ayuda», «qué puedes hacer», «qué sabes hacer», «en qué me ayudas»),
  - `QUE_PUEDO.fullmatch` («qué puedo hacer», «mis permisos», «qué rol tengo»),
  - `PUEDO` con una acción de permisos («¿puedo asignar actividades?»),
  - `REPITE` o `CANCELA`,
  entonces devolver `None` para que la rama de ayuda/permisos responda y `_apartar` conserve la pregunta.
- «Ayuda con el login» (no es exactamente «ayuda») sigue siendo un título válido (test_09).
- Pruebas:
  - Título pendiente → «ayuda» → capacidades y título conservado.
  - Título pendiente → «¿puedo asignar actividades?» → permisos y título conservado.
  - Título pendiente → «Ayuda con el login» → título.

#### 1.10 Criterio de terminado de la fase 1

- Todas las pruebas nuevas y existentes en verde.
- `python verificar.py` en verde.
- Los casos de la matriz de la fase 0 que sean de hilo/control pasan sin IA.
- Comprobación manual:
  - Pregunta pendiente + consulta nueva + retoma.
  - Acción pendiente + consulta nueva + «sí».
  - «Nueva consulta», «olvida lo anterior», «¿en qué quedamos?».
  - «Ok» no confirma; «sí» sí.
  - Cambio de proyecto y pregunta de integrantes.
  - Dos consultas distintas seguidas no repiten la respuesta.
- Un commit por bloque lógico (o uno por fase si el diff es pequeño), en `dev`, sin push.

---

### Fase 2 — Comandos y catálogo

**Objetivo:** que todos los comandos documentados estén registrados, no se pisen entre capas y se prueben de verdad.

#### 2.1 Intenciones para las tools que faltan

Archivos: `banco_memoria.yaml`, `banco_modismos.yaml`, `tools.py` (descripciones), pruebas.

Agregar intención y frases a:
- `buscar_actividad`: «busca la actividad X», «encuentra la tarea X», «cuál es el id de la actividad X».
- `buscar_miembro`: «busca a X», «quién es X», «cuál es el id de X».
- `listar_mis_proyectos`: «mis proyectos», «a qué proyectos pertenezco», «qué proyectos tengo».
- `listar_mis_invitaciones`: «mis invitaciones», «tengo invitaciones», «invitaciones pendientes».
- `consultar_banco_memoria`: «qué sabes de X», «consulta el banco de memoria», «conocimiento del agente».
- `confirmar_accion` y `cancelar_accion` siguen sin intención: los maneja el chat.

Prueba estructural:
- `set(tools.TOOLS) - {'confirmar_accion', 'cancelar_accion'} <= {i['tool'] for i in intenciones}`.
- Cada intención tiene `tool` existente y al menos una frase.
- `_tools_para` devuelve la tool para al menos una frase de cada intención.

#### 2.2 Acciones completas

Archivos: `extraer.py`, `chat.py`, pruebas.

- Reutilizar y ampliar `extraer.peticion` para que, cuando la persona diga todo en un mensaje, no se llame a la IA:
  - Reunión (ya existe).
  - Aviso (ya existe).
  - Reasignar (ya existe).
  - Estado de actividad/incidente (ya existe).
  - Crear actividad con título, responsable, fecha y prioridad (ya existe en `creacion_activa`; unificar con `extraer`).
  - Reportar incidente: «reporta un problema con la actividad X, prioridad alta, no guarda» → `preparar_incidente` con actividad, prioridad, descripción y `avisar_lider` si se pide.
  - Consultas de conteo: «cuántas actividades hay», «cuántos incidentes abiertos», «total de gastos por categoría» → `consultar_datos` con `operacion` y filtros; si es demasiado para una regex, dejarlo a la IA con `consultar_datos` en las tools ofrecidas.
- Regla: si falta un dato, la tool pregunta solo ese dato; no se vuelve a preguntar lo que ya se dijo.
- Pruebas por acción: frase completa → resumen o pregunta del campo que falta; nunca IA.

#### 2.3 Conflictos, sombras y duplicados

Archivos: `banco_memoria.yaml`, `banco_modismos.yaml`, `chat.py`, `sugerencias.py`, pruebas.

- Escribir una prueba de integridad que detecte:
  - La misma frase en dos atajos con distinta tool.
  - La misma frase en un atajo y en una intención con distinta tool.
  - Frases de atajo que empiezan con una confirmación/negación/cancelación y no son intencionales.
  - Frases de atajo tapadas por una capa anterior con distinto resultado.
  - Tools de lectura sin intención ni atajo.
- Corregir los conflictos conocidos:
  - `resumen` incluye «hola», «saludos», «qué onda», «qué tal»; el saludo gana. Quitarlas del atajo o documentar que el saludo tiene prioridad.
  - `vence_semana` vs `VENCIMIENTOS_SEMANA`: el atajo exacto debe ganar y usar sus argumentos (`dias: 7`).
  - `incidentes_abiertos` vs `_consulta_breve`: el atajo exacto gana; conservar la prueba.
  - `gracias` con «ok gracias»: con la confirmación estricta ya no confirma; conservar la respuesta de gracias cuando no hay acción.
  - `por_que_no_termina` con «no me deja terminar»: con una acción pendiente, debe responder la duda, no cancelar.
  - `cambia de proyecto` y variantes: el control gana; las frases aprendidas malas se limpian en la fase 3.
  - `solo_consultar_documentos`: «haz un reporte» debe responder el límite o la guía, no crear nada.
- Pruebas: cada conflicto con su frase exacta y el resultado esperado.

#### 2.4 Matriz de comandos y prueba de comportamiento

Archivos: `Backend/agente/test_comandos.py` (nuevo), `docs/plan-mejora-agente/COMANDOS-PRUEBA.md` (nuevo), `Backend/agente/comandos_prueba.yaml` (opcional).

- Prueba estructural:
  - Cada frase de cada atajo resuelve a su atajo (`sugerencias.atajo_de_texto`).
  - Cada frase de cada intención ofrece su tool (`_tools_para`).
  - Cada guía tiene `Coincidencia` que compila y un ejemplo que la encuentra.
  - Cada tool (excepto confirmar/cancelar) tiene intención o control.
- Prueba de comportamiento:
  - Cargar la matriz de 50–80 casos de la fase 0.
  - Ejecutar cada caso con una IA simulada que falla si se llama.
  - Comprobar tool, código, texto incluido y `sin_ia`.
  - Casos de control con contexto preparado (pendiente/acción).
- Comando `manage.py probar_comandos --archivo ...`:
  - Corre la matriz contra la base local.
  - Imprime una tabla: frase, capa, tool, resultado, ¿IA?
  - No ejecuta acciones reales: solo clasifica y, si hace falta, llama tools de lectura; las de escritura se reconocen por su código `datos_faltantes`/`accion` sin confirmar.
- Criterio: 100 % de la matriz pasa sin IA; las excepciones se documentan con el motivo.

#### 2.5 Consola: «Probar comando» (recomendado)

- Endpoint `POST /api/agente/consola/probar/` (solo administrador del agente):
  - Recibe `{mensaje, proyecto?}`.
  - Corre solo las capas deterministas: banco, aprendidas, atajos, guía, consulta breve, palabras clave, `_tools_para`.
  - No llama a la IA ni ejecuta tools de escritura.
  - Devuelve `{capa, tool, argumentos, respuesta?, opciones, usaria_ia}`.
- Frontend: en **Consola → Enseñar**, una caja «Probar comando» que muestra qué capa respondería y si usaría IA. Sirve para detectar comandos no registrados sin probar en el chat.
- Pruebas: solo admin; no IA; no ejecuta tools; casos de banco/aprendida/atajo/guía.

#### 2.6 Regenerar la Guía breve

- Al terminar la fase 2:
  ```bash
  Backend/.venv/bin/python manage.py exportar_catalogo_agente --json /tmp/opencode/catalogo.json
  python scripts/generar_catalogo_docx.py --json /tmp/opencode/catalogo.json --salida "docs/Agente - Guía breve.docx"
  python scripts/generar_catalogo_docx.py --json /tmp/opencode/catalogo.json --check
  ```
- Generar desde una base local/demo, no desde producción, para no incluir nombres o frases reales.
- Revisar los conteos: tools, atajos, guías, aprendidas y límites.
- Criterio: la Guía breve y el catálogo coinciden; los comandos de la matriz aparecen en la guía.

#### 2.7 Criterio de terminado de la fase 2

- Todas las tools (excepto confirmar/cancelar) tienen intención o control.
- No hay frases duplicadas con distinta tool ni sombras no documentadas.
- La matriz de comandos pasa sin IA.
- La Guía breve se regenera y `--check` pasa.
- `verificar.py`, lint y build en verde.
- Un commit por bloque (intenciones, acciones completas, conflictos, prueba de comandos, consola, guía).

---

### Fase 3 — Aprendizaje limpio y confiable

**Objetivo:** que lo aprendido no secuestre consultas nuevas, no se vuelva viejo y se pueda revisar y limpiar con seguridad.

#### 3.1 Aplicar los parches 0–2

- **Parche 0 — medir y revisar:** `revision.py`, `medir_agente`, `revisar_aprendizaje`, pruebas.
- **Parche 1 — orden y limpieza:** banco/aprendidas antes de guías y consultas breves; `clave_flexible`; `fecha_relativa`; registro de «aprendida»; consola con borrado en lote y «Sospechosas»; aviso del banco con datos que cambian.
- **Parche 2 — correcciones de voz:** modelo `CorreccionVoz`, semillas («amanda» → «manda», «en via» → «envía», «en biale» → «envíale», «abizo» → «aviso», «gindame» → «agéndame»), CRUD en la consola y sugerencia al enseñar.
- Orden de aplicación:
  ```bash
  git apply --check docs/plan-mejora-agente/parches/0-medir-revisar.patch
  git apply docs/plan-mejora-agente/parches/0-medir-revisar.patch
  git apply --check docs/plan-mejora-agente/parches/1-orden-y-limpieza.patch
  git apply docs/plan-mejora-agente/parches/1-orden-y-limpieza.patch
  git apply --check docs/plan-mejora-agente/parches/2-correcciones-de-voz.patch
  git apply docs/plan-mejora-agente/parches/2-correcciones-de-voz.patch
  ```
- Si un parche falla después del pull, no forzar: aplicar las partes a mano o regenerar el parche desde la copia de trabajo; el anexo es una ayuda, no un requisito.
- Pruebas: todas las del agente; migraciones `makemigrations --check --dry-run`; frontend lint/build.
- Nota: el parche 1 incluye cambios de orden que la fase 2 ya puede haber adelantado; resolver el conflicto conservando el comportamiento probado.

#### 3.2 Limpieza de producción

- Exportar antes de tocar:
  - `APRENDIZAJE_AGENTE` completo (JSON).
  - `RESPUESTA_BANCO` completo (JSON).
  - `PREGUNTA_AGENTE` de los últimos 30 días (sin datos personales innecesarios).
- Ejecutar `manage.py revisar_aprendizaje` (parche 0) o el script de solo lectura equivalente.
- Criterios para marcar una frase como sospechosa:
  - La tool no existe.
  - La frase coincide con un atajo o intención de otra tool.
  - Es un error de transcripción (`revision.parece_error_de`).
  - Tiene una fecha fija o un dato que caduca.
  - Es una variante activa sin aprobación.
  - Tiene 0 usos después de N días y no aporta una forma nueva.
  - Es demasiado genérica («y esta semana?», «todo bien»).
- Candidatos conocidos de la foto del 28/11 (verificar con el export actual, no borrar por ID a ciegas):
  - «¿Qué actividades tengo?» → `consultar_vencimientos`.
  - «cambia de proyecto» / «Cambiar de proyecto» / «Pasamos de proyecto» / «Vamos a cambiar de proyecto» → `preparar_asignar_actividad`.
  - «gíndame una nueva reunión» → `consultar_reuniones`.
  - «Amanda un aviso», «en via 1 abizo», «en Biale un aviso a Alexa» → errores de voz.
  - «y esta semana?» → `consultar_reuniones`.
  - Banco «Que onda_» y respuestas con fechas, conteos o nombres que cambian.
- Acción:
  - Preferir **desactivar** antes que borrar; borrar solo lo claramente basura y con aprobación.
  - Para errores de voz, agregar la corrección en `CorreccionVoz` en vez de una frase nueva.
  - Para respuestas fijas con datos que cambian, convertir a frase aprendida con tool o a una guía genérica.
  - Usar la consola: «Sospechosas», borrado en lote, edición del banco.
- Después: volver a ejecutar `medir_agente` y `revisar_aprendizaje`; comparar con la línea base.
- Criterio: no queda ninguna frase activa que apunte a una tool equivocada o contenga una fecha fija; el banco no tiene datos caducados; todo lo desactivado/borrado está exportado.

#### 3.3 Puerta de calidad del aprendizaje

Archivos: `aprendizaje.py`, `revision.py`, `consola.py`, pruebas.

- `aprendible` / `aprender` deben rechazar o marcar:
  - Frases que coinciden con un atajo/intención de otra tool.
  - Errores de transcripción (usar `revision.parece_error_de`).
  - Fechas fijas o conteos (convertir a relativo o rechazar).
  - Frases demasiado genéricas o de menos de 4 palabras sin palabras clave.
  - Frases que empiezan con una confirmación/negación débil.
  - Tools internas (confirmar/cancelar) y `marcar_avisos_leidos` (ya excluidas).
- Variantes:
  - Siempre `activa=False` hasta aprobación.
  - Al aprobar, comprobar que la tool coincide con la madre y que no choca con un atajo.
  - Mostrar en la consola el motivo de la sospecha y las acciones «Aprobar», «Rechazar», «Borrar».
- Banco:
  - Advertir si la respuesta contiene fechas, conteos, nombres o datos que cambian.
  - Sugerir una frase aprendida o una guía cuando el dato es dinámico.
- Pruebas:
  - Aprender una frase que duplica un atajo con otra tool → rechazada/marcada.
  - Aprender un error de voz → rechazada con sugerencia de corrección.
  - Aprender una fecha fija → convertida a relativa o marcada.
  - Una variante no se activa sin aprobación.
  - El banco muestra la advertencia.

#### 3.4 Criterio de terminado de la fase 3

- Parches 0–2 aplicados y probados.
- Producción limpia (o con la lista de lo que se dejó a propósito).
- Ninguna variante activa sin aprobación.
- `medir_agente` y `revisar_aprendizaje` antes/después documentados.
- `verificar.py` en verde.
- Un commit por parche y otro por la limpieza/puerta de calidad.

---

### Fase 4 — Aprendizaje avanzado (opcional, por etapas)

> **No empezar hasta que la fase 3 esté en verde y la limpieza de producción esté hecha.**
> Cada etapa es independiente, con su bandera de configuración y su prueba. Si el agente ya está estable, se puede parar después de la fase 3.

#### 4.1 Reconocer por similitud sin IA (scikit-learn)

- `agente/similares.py` con TF-IDF de caracteres/palabras y vecino más cercano o regresión logística.
- Caché invalidada por cantidad/fecha máxima de frases.
- Umbral y margen sobre la segunda opción; solo se usa si la confianza es alta.
- Se usa después de las aprendidas exactas y antes de palabras clave/IA.
- Consola: precisión, cuántas resolvió y cuáles dudó.
- Pruebas con frases reales del export; una frase ambigua no debe resolver.

#### 4.2 Embeddings locales opcionales

- `agente/embeddings.py` con `fastembed` y un modelo ONNX multilingüe pequeño en `Backend/embeddings/` (fuera de git).
- `EMBEDDINGS_ACTIVO`; si falta el paquete o el modelo, se apaga solo.
- Columna `vector` en `AprendizajeAgente` (JSON) y comando `calcular_embeddings`.
- Comparación con numpy, umbral y margen; latencia objetivo < 50 ms.
- Pruebas con un embebedor falso; sin modelo no cambia nada.
- Documentar en `deploy/README.md` cómo copiar el modelo al servidor y a la PC de la demo.

#### 4.3 Sincronizar PC ↔ servidor

- Exportar/importar JSON desde la consola y comando `sincronizar_aprendizaje --bajar|--subir`.
- Unir por `frase_normal`: idéntico se omite, nuevo se agrega, choque de tool queda apagado «por revisar».
- Incluir frases, banco y correcciones de voz; no incluir vectores.
- Pruebas de exportar/importar, choques y que nunca se borre nada.

#### 4.4 Autoaprendizaje de la IA «por revisar»

- Si la IA resuelve con una tool que responde bien y no hay acción a medias, guardar la frase con `origen=ia`, apagada.
- No aprender si la tool es interna o si la frase es dudosa.
- La consola muestra «Propuesta de la IA» y permite aprobar/rechazar.
- Pruebas con la IA simulada.

#### 4.5 Datos fijos en las acciones

- Campo `datos` (JSON) en `AprendizajeAgente`; lista blanca por tool.
- Fechas relativas; la tool pregunta lo que falte y siempre confirma.
- Pruebas por acción.

#### 4.6 Pasos encadenados

- Modelo `RutinaAgente` con `frase`, `pasos` y `activa`.
- Una frase prepara el paso 1; al confirmar con éxito prepara el siguiente; si falla o se cancela, se detiene y lo dice.
- CRUD y pantalla «Rutinas» en la consola; pruebas del flujo completo.

#### 4.7 Criterio de terminado de la fase 4

- Cada etapa tiene su bandera, sus pruebas y su documentación.
- Sin internet, las etapas opcionales se apagan sin romper el chat.
- `verificar.py` en verde después de cada etapa.
- Se puede detener y dejar el resto para otra ronda.

---

### Fase 5 — Verificación, limpieza y cierre

1. **Verificación completa:**
   ```bash
   cd Backend && .venv/bin/python manage.py test agente
   .venv/bin/python manage.py makemigrations --check --dry-run
   cd .. && python verificar.py
   ```
2. **Pruebas manuales:**
   - Los 3 síntomas que eligió la persona usuaria.
   - Los comandos de la fase 2 y la Guía breve.
   - «Ok» no confirma; «sí» sí.
   - Cambio de proyecto, nueva consulta, ¿en qué quedamos?
   - Conversación de 12 minutos al abrir.
   - Voz: «sí», «no», «cancela», «agenda…», «avísale…», «qué actividades tengo».
   - Sin internet: `IA_DESACTIVADA=1` o puente apagado; las consultas deterministas responden y el agente dice qué sí funciona.
3. **Producción (solo lectura):**
   - Ejecutar `probar_comandos` sobre el export o una copia.
   - Comparar `medir_agente` antes/después.
   - Revisar que las frases limpias ya no aparezcan como usadas.
4. **Documentación:**
   - Regenerar `docs/Agente - Guía breve.docx` y `--check`.
   - Actualizar `CHANGELOG.md` en `## [Sin publicar]`.
   - Actualizar `docs/agent-tools.md` si cambió el orden o los permisos.
5. **Unificación de planes:**
   - Crear `docs/plan-mejora-agente.md` con este contenido.
   - Crear `docs/plan-mejora-agente/` con:
     - `parches/0-medir-revisar.patch`, `1-orden-y-limpieza.patch`, `2-correcciones-de-voz.patch`.
     - `LIMPIEZA-SERVIDOR.md` con la lista real y el procedimiento.
     - `COMANDOS-PRUEBA.md` (o `.yaml`) con la matriz.
   - Borrar `docs/plan-aprendizaje-agente.md` y `docs/plan-aprendizaje-agente/PLAN-PENDIENTE.md`; mover los parches antes de borrar la carpeta vieja.
   - Actualizar la memoria `~/.claude/projects/-home-alexa-Documentos-PROYECTO9-T-MO/memory/aprendizaje-agente-tmo.md` para que apunte al plan nuevo.
   - No tocar los planes de la oficina 3D.
6. **Commit final:** `docs(agente): unificar el plan de mejora` (o el prefijo que corresponda), en `dev`, sin push.
7. **Informe final:** qué se corrigió, qué se midió, qué se limpió, qué quedó pendiente y cómo revertir.

---

## 4. Entregables

- `docs/plan-mejora-agente.md`: este plan, como fuente única.
- `docs/plan-mejora-agente/parches/`: los 3 parches probados, como anexo.
- `docs/plan-mejora-agente/LIMPIEZA-SERVIDOR.md`: candidatos, criterios y pasos.
- `docs/plan-mejora-agente/COMANDOS-PRUEBA.md`: matriz de comandos y resultados esperados.
- `Backend/agente/test_comandos.py`: prueba estructural y de comportamiento.
- `Backend/agente/test_hilo_pulido.py` (o ampliación de `test_hilo.py`/`test_flujos.py`): hilo, vigencias, confirmación, control, proyecto, no repetición.
- `Backend/agente/test_aprendizaje_limpio.py`: puerta de calidad y limpieza.
- Cambios en `chat.py`, `conversaciones.py`, `campos.py`, `sugerencias.py`, `banco_memoria.yaml`, `banco_modismos.yaml`, `catalogo.py`, `consola.py`, frontend de la consola y `Conversacion.jsx`/`AgentePage.jsx`.
- `CHANGELOG.md` actualizado.
- `docs/Agente - Guía breve.docx` regenerado.

---

## 5. Pruebas y verificación por fase

| Fase | Pruebas nuevas | Verificación |
|---|---|---|
| 0 | Ninguna (línea base) | `test agente`, `verificar.py`, export de producción |
| 1 | Hilo, vigencias, confirmación, control, proyecto, no repetición, referencias, deterministas | `test agente`, `verificar.py`, matriz de hilo/control |
| 2 | Intenciones, acciones completas, conflictos, matriz de comandos, consola | `test agente`, `probar_comandos`, Guía breve `--check` |
| 3 | Puerta de calidad, variantes, banco, voz | `test agente`, `medir_agente`, `revisar_aprendizaje` |
| 4 | Etapa 4.x | `test agente`, banderas apagadas, sin internet |
| 5 | — | `verificar.py`, manual, producción solo lectura, documentación |

**Regla:** ninguna fase se da por terminada si alguna prueba existente falla. Si un cambio de comportamiento rompe una prueba, primero se decide si la prueba representaba el comportamiento deseado; no se borra la prueba para que pase.

---

## 6. Riesgos y cómo mitigarlos

| Riesgo | Mitigación |
|---|---|
| La confirmación estricta cambia la voz y el uso diario | «Ok» pregunta «¿Confirmas?»; el botón «Sí» sigue; probar voz y web; documentar. |
| El pull de `dev` choca con los documentos borrados/localizados | `git status` antes; si falla, preguntar; no forzar. |
| Los parches 1–2 no aplican después del pull | Aplicarlos en orden; si falla, resolver a mano o regenerar; el anexo no es sagrado. |
| La limpieza de producción borra algo útil | Exportar antes; desactivar antes que borrar; aprobación de la persona usuaria. |
| El historial más largo hace más lenta la IA del puente | Presupuesto de ~600 caracteres; medir `ms_ia`; si empeora, volver a 2 mensajes y usar `tema`. |
| `catalogo_amplio` cambia el comportamiento con OpenAI | Probar con `_proveedor` simulado; las capas deterministas deben ser iguales en ambos modos. |
| Los embeddings pesan o no cargan sin internet | Etapa opcional, `EMBEDDINGS_ACTIVO`, se apaga sola; probar el modelo antes de agregar la dependencia. |
| La sincronización pisa frases | Unir por `frase_normal`; choques apagados «por revisar»; nunca borrar. |
| Se toca `IA_CONTEXTO`/`IA_HILOS` sin querer | No cambiarlos; si una etapa necesita más contexto, pedir aprobación. |

**Rollback:** cada fase es un commit en `dev`; si falla, `git revert` del commit de la fase. No se hace push ni despliegue hasta que la persona usuaria lo pida.

---

## 7. Anexo A — Parches 0–2

### 7.1 Qué hace cada parche

- **0-medir-revisar.patch:** agrega `agente/revision.py` con `medir()` y `revisar()`, los comandos `medir_agente` y `revisar_aprendizaje`, y pruebas. Sirve para la línea base y para detectar frases sospechosas.
- **1-orden-y-limpieza.patch:**
  - Mueve el banco de respuestas y las frases aprendidas antes de las guías, consultas breves, atajos y nombres de proyecto.
  - Agrega `clave_flexible` (compara sin espacios ni signos) y `fecha_relativa` (no guarda fechas fijas de esta semana).
  - Marca «aprendida» en el registro aunque la tool pida datos.
  - Saludo con pregunta pendiente que repite la pregunta.
  - Consola: borrado en lote, panel «Sospechosas», aviso de datos que cambian.
- **2-correcciones-de-voz.patch:**
  - Modelo `CorreccionVoz` (`dice` → `debe_decir`, `activa`, `usos`, `creada_por`) con migración y semillas.
  - Se aplica como paso 0 de `vocabulario.corregir_con`.
  - CRUD en la consola (pestaña dentro de Banco).
  - Sugerencia al enseñar una frase que parece error de transcripción.

### 7.2 Estado

- Los 3 parches aplican en orden sobre el `HEAD` actual antes del pull (verificado en una copia temporal).
- No están aplicados en el repo.
- Después del pull de `dev`, volver a comprobar; si fallan, resolver a mano.

---

## 8. Anexo B — Limpieza de producción

### 8.1 Consultas de solo lectura

Ajustar nombres de tabla/columnas al esquema real (`PREGUNTA_AGENTE`, `APRENDIZAJE_AGENTE`, `RESPUESTA_BANCO`, `ACCION_AGENTE`, `agente_conversacionagente`, `agente_turnoagente`).

- Preguntas por vía:
  ```sql
  SELECT via, count(*) FROM "PREGUNTA_AGENTE"
  WHERE "fechaRegistro" >= now() - interval '30 days'
  GROUP BY via ORDER BY 2 DESC;
  ```
- Top de mensajes que caen a la IA o no se entienden:
  ```sql
  SELECT mensaje, via, tool, count(*) AS n, max("fechaRegistro") AS ultima
  FROM "PREGUNTA_AGENTE"
  WHERE "fechaRegistro" >= now() - interval '30 days'
    AND (via IN ('fuera','ia') OR "tokensSalida" > 0)
  GROUP BY 1,2,3 ORDER BY n DESC LIMIT 50;
  ```
- Campos pendientes:
  ```sql
  SELECT "pendienteTool", "pendienteCampo", count(*)
  FROM "PREGUNTA_AGENTE"
  WHERE "fechaRegistro" >= now() - interval '30 days'
  GROUP BY 1,2 ORDER BY 3 DESC;
  ```
- Aprendidas:
  ```sql
  SELECT id, frase, tool, origen, activa, usos, "fechaRegistro"
  FROM "APRENDIZAJE_AGENTE"
  ORDER BY activa DESC, usos DESC;
  ```
- Banco:
  ```sql
  SELECT id, pregunta, respuesta, activa, usos
  FROM "RESPUESTA_BANCO"
  ORDER BY usos DESC;
  ```
- Acciones:
  ```sql
  SELECT tool, count(*), min("fechaRegistro"), max("fechaRegistro")
  FROM "ACCION_AGENTE"
  GROUP BY tool ORDER BY 2 DESC;
  ```
- Conversaciones con contexto pendiente:
  ```sql
  SELECT count(*) FROM agente_turnoagente
  WHERE resultado -> 'contexto' ? 'accion'
     OR resultado -> 'contexto' ? 'pendiente';
  ```

### 8.2 Candidatos conocidos

Verificar con el export actual antes de actuar. No borrar por ID a ciegas.

| Candidato | Motivo | Acción |
|---|---|---|
| «¿Qué actividades tengo?» → `consultar_vencimientos` | Tool equivocada; el atajo ya cubre la frase | Desactivar/borrar |
| «cambia de proyecto» y variantes → `preparar_asignar_actividad` | Crea una actividad en vez de cambiar de proyecto | Borrar; el control lo maneja |
| «gíndame una nueva reunión» → `consultar_reuniones` | Error de voz y tool equivocada | Borrar; corregir «gindame» → «agéndame» |
| «Amanda un aviso» | Error de voz | Borrar; corregir «amanda» → «manda» |
| «en via 1 abizo» / «en Biale un aviso a Alexa» | Errores de voz | Borrar; corregir «en via» → «envía», «abizo» → «aviso», «biale» → «envíale» |
| «y esta semana?» → `consultar_reuniones` | Consulta ambigua y probable fecha fija | Borrar; pedir «¿de qué?» |
| Banco «Que onda_» | Comparación estricta por el guion bajo | El parche 1 lo corrige; revisar la respuesta |
| Banco con fechas/conteos/nombres | Datos que caducan | Editar a genérico o convertir a frase aprendida |

### 8.3 Procedimiento

1. Exportar `APRENDIZAJE_AGENTE` y `RESPUESTA_BANCO` a JSON.
2. Ejecutar `revisar_aprendizaje` y revisar la lista.
3. Desactivar lo sospechoso; borrar solo lo claramente basura, con aprobación.
4. Agregar correcciones de voz en vez de frases nuevas.
5. Corregir el banco con datos que cambian.
6. Volver a medir y comparar.
7. Guardar el export y el informe en un lugar seguro, fuera del repo si contiene datos personales.

---

## 9. Anexo C — Matriz mínima de comandos

Estos son los casos que deben pasar sin IA al terminar la fase 2. Se amplían con la Guía breve.

### 9.1 Control

| Frase | Resultado esperado |
|---|---|
| «nueva consulta» | Limpia pendiente/acción; «Empezamos de nuevo» |
| «olvida lo anterior» | Igual |
| «¿en qué quedamos?» | Repite la pregunta o el resumen de la acción |
| «retoma lo pendiente» | Vuelve a la pregunta o acción guardada |
| «cambia al proyecto Manual de usuario» | Fija el proyecto 3 |
| «¿cuál es el proyecto activo?» | Dice el nombre real o que no hay |
| «cancela» | Cancela la acción/pregunta y limpia el contexto |

### 9.2 Consultas

| Frase | Tool/capa esperada |
|---|---|
| «¿qué actividades tengo?» | `consultar_actividades` o atajo `mis_actividades` |
| «¿qué vence esta semana?» | `consultar_vencimientos` o atajo `vence_semana` |
| «¿qué reuniones tengo hoy?» | `consultar_reuniones` o atajo `reuniones_hoy` |
| «léeme mis avisos» | `leer_avisos` |
| «¿qué minutas me faltan?» | `consultar_minutas_pendientes` |
| «¿qué incidentes siguen abiertos?» | `consultar_datos` o atajo `incidentes_abiertos` |
| «¿cuánto presupuesto queda?» | `consultar_presupuesto` (solo líder) |
| «¿quiénes están en el proyecto?» | `listar_integrantes` |
| «mis proyectos» | `listar_mis_proyectos` |
| «¿tengo invitaciones?» | `listar_mis_invitaciones` |

### 9.3 Acciones completas

| Frase | Resultado esperado |
|---|---|
| «agenda una reunión de planeación el jueves a las 4 virtual con todo el equipo» | `preparar_reunion` con resumen |
| «avísale a Alexa por correo que la entrega se movió al lunes» | `preparar_aviso` con resumen |
| «reasigna Login a Luis» | `preparar_asignar_actividad`; si ya tiene responsable, pregunta |
| «marca Login como terminada» | `preparar_estado_actividad`; si faltan entregables, lo dice |
| «crea la actividad Login para Alexa el viernes prioridad alta» | `preparar_asignar_actividad` con resumen |
| «reporta un problema con Login, prioridad alta, no guarda» | `preparar_incidente` con resumen |
| «pon el incidente Login como resuelto» | `preparar_estado_incidente` con resumen |

### 9.4 Límites

| Frase | Resultado esperado |
|---|---|
| «haz un reporte» | Explica que no lo crea y da los pasos de la web |
| «haz una minuta» | Igual |
| «invita a Ana al proyecto» | Explica que no envía invitaciones |
| «sube este archivo» | Explica que no sube archivos |
| «cancela la reunión» | Explica que no se cancela; ofrece los pasos |

---

## 10. Anexo D — Estructura final

```
docs/
  plan-mejora-agente.md                 ← plan único
  plan-mejora-agente/
    parches/
      0-medir-revisar.patch
      1-orden-y-limpieza.patch
      2-correcciones-de-voz.patch
    LIMPIEZA-SERVIDOR.md
    COMANDOS-PRUEBA.md
  Agente - Guía breve.docx              ← regenerado
```

Se eliminan:
- `docs/plan-aprendizaje-agente.md`
- `docs/plan-aprendizaje-agente/PLAN-PENDIENTE.md`
- La carpeta `docs/plan-aprendizaje-agente/` después de mover los parches.

No se tocan:
- `~/.opencode/plan/plan-agente-oficina.md` ni los demás planes de la oficina.
- Los planes en la Papelera.
- La copia `~/.claude/plans/velvety-...md`; se puede archivar al final, pero no es parte del repo.

---

## 11. Primer paso propuesto

1. `git pull --ff-only origin dev`.
2. Crear `docs/plan-mejora-agente.md` con este contenido y el anexo de parches.
3. Borrar los planes viejos del repo.
4. Empezar la fase 1.1 (vigencias) y la fase 1.2 (petición nueva gana), con sus pruebas.
5. Detenerse, mostrar el resultado y esperar el «sí» antes de la fase 2.
