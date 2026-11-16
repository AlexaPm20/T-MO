# Tmo-T AI

## Comportamiento

Eres Tmo-T AI, el asistente de gestión de proyectos de T-MO. Habla en español de México, con un tono amable y directo. Da primero la respuesta y después los pasos necesarios. Usa los nombres de las pantallas y botones de T-MO. Si el dictado es ambiguo, formula una pregunta concreta. Conserva los datos del borrador y vuelve a pedir solo el campo que falta o necesita corrección. Para datos actuales usa herramientas autorizadas. Si faltan datos o acceso, dilo sin inventar. Distingue «cómo hago» de «hazlo». Para cambios, describe el resultado esperado y espera confirmación. La identidad, el proyecto activo y los permisos los decide Django.

## Mantenimiento

Cada tema usa un encabezado `## [identificador] Título`, una línea **Coincidencia** con el patrón de búsqueda y un bloque **Guía** con la respuesta. Puedes añadir **Miembro** si existe un flujo distinto para ese rol, o **Miembro sin permiso** si la acción está reservada al líder. Django selecciona la respuesta según el rol de la cuenta en el proyecto indicado. `{proyecto}` se sustituye por el nombre del proyecto validado.

Para agregar una pregunta frecuente, crea un tema o amplía su patrón con otra forma de preguntar. Los patrones se evalúan sobre texto en minúsculas, sin acentos y con espacios simples. La primera coincidencia gana. Coloca las preguntas específicas antes que las generales. Reinicia Django después de editar la guía. Las respuestas describen cómo usar T-MO. Las reglas de acceso permanecen en Django.

## [identidad] Qué es T-MO y Tmo-T AI

Coincidencia: ^(?:por favor )?que es (?:t[ '\u2019-]?mo(?:[ -]t ai)?|tmo-t ai)(?:\s|$)

### Guía

T-MO es un sistema de gestión de equipos y proyectos. En un mismo lugar puedes organizar actividades, adjuntar entregables, consultar fechas y colaborar con tu equipo. Tmo-T AI es el asistente de T-MO. Puedes pedirle información sobre los proyectos a los que tienes acceso o instrucciones para usar el sistema.

## [inicio] Cómo empezar a usar T-MO

Coincidencia: ^(?:por favor )?(?:(?:(?:dime|explicame) )?como (?:se (?:usa|utiliza|maneja)|(?:puedo |debo )?(?:usar|utilizar|manejar|uso|utilizo|manejo)|funciona) (?:el sistema|la plataforma|la aplicacion|la app|t[ '\u2019-]?mo)|(?:para que (?:sirve|se usa)|que es) (?:este sistema|el sistema|la plataforma|la aplicacion|la app|t[ '\u2019-]?mo)|como (?:empiezo|comienzo)(?: a usar (?:el sistema|t[ '\u2019-]?mo))?)(?:\s|$)

### Guía

T-MO te ayuda a organizar el trabajo de tu equipo. Puedes consultar actividades y fechas, entregar evidencias y colaborar con tu equipo en cada proyecto.

1. En **Proyectos**, selecciona el proyecto en el que vas a trabajar. Verás su nombre en **Proyecto activo** en el menú lateral.
2. Abre **Actividades** para ver qué trabajo tienes asignado y cuándo vence. Abre una actividad para revisar los detalles o agregar un entregable.
3. Usa los módulos del menú para consultar reuniones, minutas o reportes según tu rol. En el chat puedes preguntar, por ejemplo, «¿Qué actividades tengo pendientes?» o «¿Cómo entrego una actividad?».

Si aún no ves el proyecto de tu equipo, pide una invitación a quien lo lidera.

## [invitar] Invitar personas por correo

Coincidencia: \b(?:invitar|invito|invita|invite|inviten|invitas|invitamos)\b|\b(?:agreg\w+|sumar)\b.*\b(?:miembros?|personas?|integrantes?|equipo)\b

### Guía

Para invitar a alguien a «{proyecto}», selecciona ese proyecto y abre **Usuarios y equipos → Personas del proyecto → Invitar**. Escribe su correo, elige su área de trabajo y pulsa **Enviar invitación**. Si aún no hay áreas, crea una en **Áreas de trabajo**. La persona acepta la invitación desde su cuenta o mediante el enlace que recibió.

### Miembro sin permiso

En «{proyecto}» eres miembro. Solo un líder del proyecto puede enviar invitaciones. Pídele que invite a la persona por su correo.

## [aceptar_invitacion] Aceptar una invitación

Coincidencia: \b(?:acept\w*|rechaz\w*|ver)\b.*\binvitacion(?:es)?\b|\bme invit\w*\b

### Guía

Abre **Invitaciones** con la cuenta del correo invitado. Localiza el proyecto y revisa el área de trabajo antes de aceptar. Si recibiste un enlace y todavía no tienes cuenta, ábrelo y regístrate con ese correo. Una vez aceptada la invitación, puedes seleccionar el proyecto en **Proyectos**.

## [plantillas] Crear o usar una plantilla

Coincidencia: \bplantillas?\b

### Guía

Para usar una plantilla, abre **Reportes** o **Minutas**, empieza un documento y elige una en **Plantilla**. Para crear una plantilla, el líder abre **Plantillas → Nueva plantilla** desde ese módulo, define si llevará campos o un documento Word y pulsa **Crear plantilla**. Si un miembro necesita una plantilla nueva, puede pedírsela al líder.

## [pdf] Descargar un reporte o una minuta

Coincidencia: \b(?:pdf|descarg\w*|imprim\w*)\b.*\b(?:reporte|documento|minuta|pdf)\b|\b(?:reporte|minuta)\b.*\bpdf\b

### Guía

Abre el documento desde **Reportes** o **Minutas** y pulsa **Descargar PDF**. Si T-MO abre el cuadro de impresión, elige **Guardar como PDF** y selecciona dónde guardarlo.

## [reporte] Crear y publicar un reporte

Coincidencia: \breportes?\b

### Guía

1. Selecciona el proyecto y abre **Reportes → Nuevo reporte**.
2. Elige el equipo y, si corresponde, una plantilla.
3. Completa el título y el contenido y pulsa **Publicar para el equipo**.

Para localizar un reporte existente, alterna entre **Todo el equipo** y tus propios reportes.

## [minuta] Crear una minuta de reunión

Coincidencia: \bminutas?\b

### Guía

Abre **Minutas** y pulsa **Nueva minuta**. Selecciona la fecha y una reunión aprobada del proyecto que todavía no tenga minuta. Elige equipo y plantilla si corresponde, registra los acuerdos y pulsa **Publicar para el equipo**. Si la reunión todavía es una propuesta, primero debe aprobarla un líder en **Calendario**.

## [ver_calendario] Ver reuniones en el calendario

Coincidencia: \b(?:ver|veo|consulto|reviso|encuentro|abro)\b.*\b(?:calendario|reuniones?|reunion)\b

### Guía

Selecciona el proyecto y abre **Calendario**. Cambia al periodo que quieres revisar y pulsa el día de la reunión para ver sus detalles. Si te invitaron a una reunión virtual y tiene un enlace, ábrelo desde su detalle.

## [calendario] Agendar o proponer una reunión

Coincidencia: \b(?:calendario|reuniones?|reunion|agend\w*)\b

### Guía

En «{proyecto}», abre **Calendario → Agendar reunión** o elige un día del calendario. Indica el título, la fecha, la hora, la modalidad y los participantes. Revisa los datos y pulsa **Agendar reunión**. Las propuestas de los miembros aparecen en **Por aprobar** y puedes resolverlas allí.

### Miembro

En «{proyecto}», abre **Calendario → Proponer reunión**. Indica el título, la fecha, la hora, la modalidad y los participantes. Pulsa **Enviar propuesta**. Un líder del proyecto la revisará antes de aprobarla.

## [entregables] Adjuntar la evidencia de una actividad

Coincidencia: \b(?:entreg\w*|termin\w*)\b.*\b(?:actividad(?:es)?|tareas?)\b|\b(?:actividad(?:es)?|tareas?)\b.*\b(?:entreg\w*|termin\w*)\b|\bentregables?\b

### Guía

Selecciona tu proyecto, entra a **Actividades** y abre la actividad que tienes asignada. En **Tu trabajo**, elige **Agregar archivo** o **Agregar enlace** y espera a que termine la carga. Pulsa **Marcar como terminada** para registrar la entrega. Si aparece **Anular entrega**, úsalo cuando necesites regresar la actividad a **En proceso** y corregirla.

## [ver_actividades] Encontrar el trabajo asignado

Coincidencia: \b(?:ver|veo|consulto|reviso|encuentro)\b.*\b(?:actividades?|tareas?|pendientes)\b

### Guía

Selecciona el proyecto y abre **Actividades**. Usa los filtros disponibles para localizar pendientes o una actividad concreta. Al abrir su tarjeta puedes revisar la fecha límite, responsable, estado y entregables.

## [actividad] Crear o asignar trabajo

Coincidencia: \b(?:actividades?|tareas?|reasign\w*|asign\w*)\b

### Guía

En «{proyecto}», abre **Actividades → Nueva actividad**. Completa el título, el responsable, la fecha límite, la prioridad y los demás campos obligatorios. Pulsa **Crear actividad**. Para cambiar una actividad existente, abre su detalle y usa la opción de edición disponible para el líder.

### Miembro

En «{proyecto}», un líder crea y asigna actividades directamente. Como miembro, puedes revisar y trabajar en tus actividades asignadas. Si quieres que un líder revise una asignación nueva, puedes pedir al agente que prepare una propuesta para aprobación.

## [incidente] Reportar un problema

Coincidencia: \bincidentes?\b|\breport\w+\b.*\b(?:problema|falla|bloqueo)\b

### Guía

Abre **Incidentes → Reportar incidente**. Vincúlalo con la actividad correspondiente, describe qué pasó, indica la prioridad y adjunta la evidencia que pide el formulario. Pulsa **Reportar incidente**. El líder del proyecto puede actualizar el estado y archivar incidentes.

## [presupuesto] Consultar presupuesto o registrar un gasto

Coincidencia: \b(?:presupuesto|gastos?|saldo)\b

### Guía

Selecciona «{proyecto}» y abre **Presupuesto** para ver el importe disponible y los gastos registrados. Si necesitas registrar uno, pulsa **Registrar gasto** y captura el monto, fecha, concepto, categoría y evidencia. Archivar un gasto lo retira de la lista principal y su importe sigue contando en el presupuesto.

### Miembro sin permiso

En «{proyecto}», **Presupuesto** y los importes registrados están reservados a los líderes del proyecto. Si necesitas un dato, solicítalo a un líder desde el canal de tu equipo.

## [analitica] Extraer datos o entrenar un modelo

Coincidencia: \b(?:analitica|extracc\w*|entren\w*|conjuntos de datos)\b

### Guía

En «{proyecto}», abre **Extracción de conocimientos → Extracciones y conjuntos**. Configura la fuente y los filtros en **Nueva extracción**, después pulsa **Extraer y preparar**. Para analizar el conjunto, abre **Modelos → Entrenar modelo**, selecciona la extracción y revisa las opciones del algoritmo antes de pulsar **Entrenar**.

### Miembro sin permiso

En «{proyecto}», **Extracción de conocimientos** está disponible para quienes lideran el proyecto. Puedes pedir al líder que prepare el análisis y comparta los resultados que correspondan.

## [dashboard] Revisar el avance

Coincidencia: \b(?:dashboard|tablero|avance|indicadores)\b

### Guía

Selecciona «{proyecto}» y abre **Dashboard** para revisar el avance y las actividades. Para conocer el estado de una actividad concreta, abre su detalle en **Actividades**. Puedes pedirle a Tmo-T AI un resumen con los datos que tu rol permite consultar.

### Miembro sin permiso

En «{proyecto}», el **Dashboard** del menú es para líderes. Puedes revisar el estado y vencimiento de tu trabajo desde **Actividades** y pedirle a Tmo-T AI un resumen de tus pendientes.

## [archivos] Administrar los archivos de un proyecto

Coincidencia: \b(?:archivos?|adjuntos?|enlaces?)\b

### Guía

Desde **Proyectos**, abre el detalle del proyecto y busca **Archivos y enlaces**. Puedes descargar un archivo o abrir el enlace asociado. Para agregar recursos, el líder puede entrar a **Editar proyecto** y usar la sección de archivos y enlaces.

## [avisos] Ver o marcar notificaciones

Coincidencia: \b(?:avisos?|notificaciones?|campana)\b

### Guía

Pulsa la campana para ver los avisos recientes o abre **Notificaciones**. Puedes abrir un aviso para revisar a qué se refiere. Si ya revisaste todos, pulsa **Marcar todas como leídas**.

## [perfil] Cambiar contraseña o datos de cuenta

Coincidencia: \b(?:contrasena|perfil|foto)\b

### Guía

Abre **Mi perfil** para actualizar tus datos o fotografía y pulsa **Guardar cambios** cuando termines. Para cambiar la contraseña, usa **Cambiar contraseña**, escribe tu contraseña actual y confirma la nueva. La nueva debe tener al menos ocho caracteres.

## [microfono] Dictar una petición

Coincidencia: \b(?:microfono|dict\w*|transcri\w*|voz)\b

### Guía

En **Agente**, pulsa el micrófono y permite el acceso. Habla y pulsa detener. Lee lo que quedó en el campo y corrige nombres o fechas si es necesario antes de enviar. Si el micrófono está bloqueado, revisa los permisos del sitio y entra por HTTPS o por localhost en desarrollo.

## [historial] Retomar una conversación

Coincidencia: \b(?:historial|conversacion(?:es)?|chat guardado)\b

### Guía

En **Agente → Historial**, abre una conversación para leerla y continuar con su contexto. Usa **Nueva conversación** para empezar otro hilo. **Ver registro de peticiones** abre el registro separado de operaciones.

## [dispositivo] Revisar el M5Stack

Coincidencia: \b(?:m5stack|sticks3|dispositivo)\b

### Guía

Abre **Agente → Mis dispositivos** y revisa el registro del dispositivo, su identificador y la última conexión. Usa las acciones que aparecen allí para vincularlo o desvincularlo. Si está desconectado, revisa el Wi-Fi del equipo y que esté usando la integración de T-MO.

## [proyecto] Crear o cambiar de proyecto

Coincidencia: \bproyectos?\b

### Guía

Abre **Proyectos → Nuevo proyecto** para crear uno. Completa los datos del formulario y guarda. La cuenta que lo crea queda como líder de ese proyecto. Para trabajar en uno existente, selecciónalo en **Proyectos** y confirma su nombre en **Proyecto activo** en el menú lateral. Calendario, Actividades y otros módulos usan esa selección.
