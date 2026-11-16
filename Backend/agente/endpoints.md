# Catálogo de consultas de Tmo-T AI

## Mapa para el agente

- **Proyectos**: nombre, objetivos, descripción o propósito → `buscar_proyecto`. Si pregunta por su proyecto sin nombrarlo, usa el del sidebar cuando esté disponible. Para listar sus proyectos → `listar_mis_proyectos`. Para integrantes y roles → `listar_integrantes`.
- **Actividades**: tareas, pendientes, responsables y estado → `consultar_actividades`; fechas próximas o retrasos → `consultar_vencimientos`. Para preparar una creación o reasignación → `preparar_asignar_actividad`, con autorización y confirmación.
- **Calendario**: agenda, fechas y reuniones → `consultar_reuniones`; para agendar o proponer → `preparar_reunion`.
- **Reportes y minutas**: para listar y filtrar → `consultar_datos` con recurso `reportes` o `minutas`; formatos → `listar_plantillas`. Para preparar documentos → `preparar_reporte` o `preparar_minuta`.
- **Incidentes**: fallas, problemas registrados y prioridades → `consultar_datos` con recurso `incidentes`; registrar o cambiar estado requiere una preparación y confirmación.
- **Presupuesto**: importe previsto, utilizado o disponible → `consultar_presupuesto`; agrupar o sumar gastos → `consultar_datos` con recurso `gastos`. Solo proyectos que lidera la cuenta.
- **Avisos**: notificaciones propias → `leer_avisos`. Para integrantes concretos → `buscar_miembro`. Para indicadores y avance → `consultar_dashboard`.
- Para combinar filtros, contar o agrupar registros visibles usa `consultar_datos`. Para preguntas sobre cómo usar la interfaz, sigue `instructions.md`. Si el usuario pide datos que ninguna herramienta devuelve, explícalo y señala el módulo donde se pueden revisar.

## Alcance del catálogo

El inventario documenta las rutas de la API de Django para mantenimiento. Tmo-T AI usa el mapa anterior y el catálogo de herramientas de Django para elegir una operación. Las rutas de autenticación, operaciones administrativas y escrituras se documentan para entender el sistema. La ruta por sí sola no autoriza su ejecución. Django autentica la cuenta, limita los registros al proyecto autorizado y comprueba el rol antes de cada operación. Las herramientas de consulta no ejecutan SQL ni peticiones HTTP propuestas por el modelo.

## Inventario por módulo

177 operaciones de la API en esta copia. Se omiten los alias con formato y los métodos auxiliares HEAD y OPTIONS. Django también sirve archivos de medios bajo la ruta de desarrollo cuando está habilitada.

### Autenticación y cuenta

| Método | Ruta | Qué hace |
|---|---|---|
| `POST` | `/api/auth/cambiar-password/` | Cambia la contraseña del usuario actual. |
| `POST` | `/api/auth/login/` | Inicia sesión y emite credenciales web. |
| `POST` | `/api/auth/recuperar/` | Envía el correo para recuperar la contraseña. |
| `POST` | `/api/auth/reenviar-verificacion/` | Vuelve a enviar el enlace de verificación (responde igual exista o no la cuenta). |
| `POST` | `/api/auth/refresh/` | Renueva el token de acceso con un token de renovación. |
| `POST` | `/api/auth/registro/` | Registra una cuenta. |
| `POST` | `/api/auth/restablecer/` | Restablece la contraseña con el token del correo. |
| `POST` | `/api/auth/verificar/` | Marca el correo como verificado con el token del enlace. |
| `GET` | `/api/auth/yo/` | Consulta o modifica el perfil de la cuenta actual. |
| `PATCH` | `/api/auth/yo/` | Consulta o modifica el perfil de la cuenta actual. |

### Usuarios

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/api/usuarios/` | Lista usuarios. |
| `GET` | `/api/usuarios/{pk}/` | Consulta un registro de usuarios. |
| `POST` | `/api/usuarios/{pk}/estado/` | Cambia el estado de un usuario según los permisos de administración. |

### Proyectos

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/api/proyectos/` | Lista proyectos. |
| `POST` | `/api/proyectos/` | Crea un registro de proyectos. |
| `DELETE` | `/api/proyectos/{pk}/` | Elimina un registro de proyectos. |
| `GET` | `/api/proyectos/{pk}/` | Consulta la ficha, los objetivos y la descripción de un proyecto visible. |
| `PATCH` | `/api/proyectos/{pk}/` | Actualiza parte de un registro de proyectos. |
| `PUT` | `/api/proyectos/{pk}/` | Reemplaza un registro de proyectos. |
| `GET` | `/api/proyectos/{pk}/calendario/` | Consulta el calendario del proyecto y sus eventos. |
| `GET` | `/api/proyectos/{pk}/colaboradores/` | Lista los colaboradores del proyecto con sus roles y áreas. |
| `DELETE` | `/api/proyectos/{pk}/colaboradores/{usuario}/` | Retira a un colaborador del proyecto. |
| `PATCH` | `/api/proyectos/{pk}/colaboradores/{usuario}/` | Actualiza los datos de participación del colaborador. |
| `POST` | `/api/proyectos/{pk}/colaboradores/{usuario}/salida/` | El líder aprueba (quita a la persona) o rechaza la solicitud de salida de un miembro. |
| `GET` | `/api/proyectos/{pk}/dashboard/` | Devuelve indicadores del proyecto para el panel de avance. |
| `GET` | `/api/proyectos/{pk}/invitaciones/` | Lista las invitaciones del proyecto. |
| `POST` | `/api/proyectos/{pk}/invitaciones/` | Envía una invitación para incorporarse al proyecto. |
| `DELETE` | `/api/proyectos/{pk}/invitaciones/{invitacion}/` | Cancela una invitación del proyecto. |
| `POST` | `/api/proyectos/{pk}/invitaciones/{invitacion}/reenviar/` | Vuelve a mandar el correo de una invitación pendiente. |
| `GET` | `/api/proyectos/{pk}/miembros/` | Lista miembros del proyecto. |
| `GET` | `/api/proyectos/{pk}/presupuesto/` | Consulta presupuesto y gasto del proyecto para usuarios autorizados. |

### Áreas de trabajo

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/api/funciones/` | Lista áreas de trabajo. |
| `POST` | `/api/funciones/` | Crea un registro de áreas de trabajo. |
| `DELETE` | `/api/funciones/{pk}/` | Elimina un registro de áreas de trabajo. |
| `GET` | `/api/funciones/{pk}/` | Consulta un registro de áreas de trabajo. |
| `PATCH` | `/api/funciones/{pk}/` | Actualiza parte de un registro de áreas de trabajo. |
| `PUT` | `/api/funciones/{pk}/` | Reemplaza un registro de áreas de trabajo. |

### Equipos

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/api/equipos/` | Lista equipos. |
| `POST` | `/api/equipos/` | Crea un registro de equipos. |
| `DELETE` | `/api/equipos/{pk}/` | Elimina un registro de equipos. |
| `GET` | `/api/equipos/{pk}/` | Consulta un registro de equipos. |
| `PATCH` | `/api/equipos/{pk}/` | Actualiza parte de un registro de equipos. |
| `PUT` | `/api/equipos/{pk}/` | Reemplaza un registro de equipos. |
| `POST` | `/api/equipos/{pk}/integrantes/` | Incorpora un integrante al equipo. |
| `DELETE` | `/api/equipos/{pk}/integrantes/{usuario}/` | Retira a una persona del equipo. |

### Invitaciones

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/api/invitaciones/` | Lista invitaciones. |
| `POST` | `/api/invitaciones/{pk}/aceptar/` | Acepta la invitación dirigida a la cuenta actual. |
| `POST` | `/api/invitaciones/{pk}/rechazar/` | Rechaza la invitación dirigida a la cuenta actual. |

### Archivos y enlaces de proyectos

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/api/archivos-proyecto/` | Lista archivos y enlaces de proyectos. |
| `POST` | `/api/archivos-proyecto/` | Crea un registro de archivos y enlaces de proyectos. |
| `DELETE` | `/api/archivos-proyecto/{pk}/` | Elimina un registro de archivos y enlaces de proyectos. |
| `GET` | `/api/archivos-proyecto/{pk}/descargar/` | Descarga un archivo visible del proyecto. |

### Carga de archivos

| Método | Ruta | Qué hace |
|---|---|---|
| `POST` | `/api/archivos/` | Sube un archivo a Cloudinary o a media/ y devuelve su URL. |

### Actividades y entregables

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/api/actividades/` | Lista actividades y entregables. |
| `POST` | `/api/actividades/` | Crea un registro de actividades y entregables. |
| `DELETE` | `/api/actividades/{pk}/` | Elimina un registro de actividades y entregables. |
| `GET` | `/api/actividades/{pk}/` | Consulta un registro de actividades y entregables. |
| `PATCH` | `/api/actividades/{pk}/` | Actualiza parte de un registro de actividades y entregables. |
| `PUT` | `/api/actividades/{pk}/` | Reemplaza un registro de actividades y entregables. |
| `POST` | `/api/actividades/{pk}/entregables/` | Agrega un archivo o enlace como entregable de una actividad. |
| `DELETE` | `/api/actividades/{pk}/entregables/{entregable}/` | Retira un entregable de la actividad. |
| `POST` | `/api/actividades/{pk}/entregar/` | Registra la entrega y el cambio de estado de la actividad. |
| `POST` | `/api/actividades/{pk}/estado/` | Actualiza el estado de una actividad según su responsable y los permisos. |

### Calendario y reuniones

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/api/reuniones/` | Lista calendario y reuniones. |
| `POST` | `/api/reuniones/` | Crea un registro de calendario y reuniones. |
| `GET` | `/api/reuniones/{pk}/` | Consulta un registro de calendario y reuniones. |
| `PATCH` | `/api/reuniones/{pk}/` | Actualiza parte de un registro de calendario y reuniones. |
| `PUT` | `/api/reuniones/{pk}/` | Reemplaza un registro de calendario y reuniones. |
| `POST` | `/api/reuniones/{pk}/decision/` | Aprueba o rechaza una propuesta de reunión. |

### Plantillas

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/api/plantillas/` | Lista plantillas. |
| `POST` | `/api/plantillas/` | Crea un registro de plantillas. |
| `DELETE` | `/api/plantillas/{pk}/` | Elimina un registro de plantillas. |
| `GET` | `/api/plantillas/{pk}/` | Consulta un registro de plantillas. |
| `PATCH` | `/api/plantillas/{pk}/` | Actualiza parte de un registro de plantillas. |
| `PUT` | `/api/plantillas/{pk}/` | Reemplaza un registro de plantillas. |

### Reportes

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/api/reportes/` | Lista reportes. |
| `POST` | `/api/reportes/` | Crea un registro de reportes. |
| `DELETE` | `/api/reportes/{pk}/` | Elimina un registro de reportes. |
| `GET` | `/api/reportes/{pk}/` | Consulta un registro de reportes. |
| `PATCH` | `/api/reportes/{pk}/` | Actualiza parte de un registro de reportes. |
| `PUT` | `/api/reportes/{pk}/` | Reemplaza un registro de reportes. |

### Minutas

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/api/minutas/` | Lista minutas. |
| `POST` | `/api/minutas/` | Crea un registro de minutas. |
| `DELETE` | `/api/minutas/{pk}/` | Elimina un registro de minutas. |
| `GET` | `/api/minutas/{pk}/` | Consulta un registro de minutas. |
| `PATCH` | `/api/minutas/{pk}/` | Actualiza parte de un registro de minutas. |
| `PUT` | `/api/minutas/{pk}/` | Reemplaza un registro de minutas. |

### Comentarios

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/api/comentarios/` | Lista comentarios. |
| `POST` | `/api/comentarios/` | Crea un registro de comentarios. |
| `DELETE` | `/api/comentarios/{pk}/` | Elimina un registro de comentarios. |

### Incidentes

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/api/incidentes/` | Lista incidentes. |
| `POST` | `/api/incidentes/` | Crea un registro de incidentes. |
| `DELETE` | `/api/incidentes/{pk}/` | Elimina un registro de incidentes. |
| `GET` | `/api/incidentes/{pk}/` | Consulta un registro de incidentes. |
| `PATCH` | `/api/incidentes/{pk}/` | Actualiza parte de un registro de incidentes. |
| `PUT` | `/api/incidentes/{pk}/` | Reemplaza un registro de incidentes. |
| `POST` | `/api/incidentes/{pk}/archivar/` | Archiva o desarchiva el incidente (solo un líder del proyecto). |
| `POST` | `/api/incidentes/{pk}/estado/` | Actualiza el estado del incidente. |

### Presupuesto y gastos

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/api/gastos/` | Lista presupuesto y gastos. |
| `POST` | `/api/gastos/` | Crea un registro de presupuesto y gastos. |
| `GET` | `/api/gastos/{pk}/` | Consulta un registro de presupuesto y gastos. |
| `POST` | `/api/gastos/{pk}/archivar/` | Archiva o desarchiva el gasto (solo un líder del proyecto); archivado sigue contando en el presupuesto. |

### Notificaciones

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/api/notificaciones/` | Lista notificaciones. |
| `POST` | `/api/notificaciones/leer-todas/` | Marca como leídas todas las notificaciones de la cuenta actual. |
| `GET` | `/api/notificaciones/resumen/` | Devuelve el resumen de notificaciones visibles y pendientes. |
| `POST` | `/api/notificaciones/{pk}/leer/` | Marca una notificación propia como leída. |

### Extracción de conocimientos

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/api/analitica/algoritmos/` | Lista los algoritmos disponibles. |
| `GET` | `/api/analitica/conjuntos/` | Lista extracción de conocimientos. |
| `GET` | `/api/analitica/conjuntos/{pk}/` | Consulta un registro de extracción de conocimientos. |
| `GET` | `/api/analitica/dataset/` | Lista el dataset de actividades. |
| `GET` | `/api/analitica/extracciones/` | Lista extracción de conocimientos. |
| `POST` | `/api/analitica/extracciones/` | Crea un registro de extracción de conocimientos. |
| `GET` | `/api/analitica/extracciones/{pk}/` | Consulta un registro de extracción de conocimientos. |
| `GET` | `/api/analitica/modelos/` | Lista extracción de conocimientos. |
| `POST` | `/api/analitica/modelos/` | Crea un registro de extracción de conocimientos. |
| `GET` | `/api/analitica/modelos/{pk}/` | Consulta un registro de extracción de conocimientos. |
| `GET` | `/api/analitica/resumen/` | Devuelve el resumen del dashboard analítico. |

### Tmo-T AI

| Método | Ruta | Qué hace |
|---|---|---|
| `DELETE` | `/api/agente/` | Consulta y registra el agente del usuario actual. |
| `GET` | `/api/agente/` | Consulta y registra el agente del usuario actual. |
| `POST` | `/api/agente/` | Consulta y registra el agente del usuario actual. |
| `POST` | `/api/agente/acciones/{pk}/cancelar/` | Descarta la acción preparada (el usuario dijo «cancela» o «no»). |
| `POST` | `/api/agente/acciones/{pk}/confirmar/` | Ejecuta la acción preparada (el usuario dijo «sí»). |
| `GET` | `/api/agente/chat/` | Chat de texto de Tmo-T AI: un mensaje y el contexto que regresó el mensaje anterior. Con mensaje vacío responde el resumen de pendientes y avisos (al abrir el chat). Con «sugerencia» ejecuta esa sugerencia sin IA. |
| `POST` | `/api/agente/chat/` | Chat de texto de Tmo-T AI: un mensaje y el contexto que regresó el mensaje anterior. Con mensaje vacío responde el resumen de pendientes y avisos (al abrir el chat). Con «sugerencia» ejecuta esa sugerencia sin IA. |
| `POST` | `/api/agente/clave/` | Genera una clave nueva para el dispositivo; la anterior deja de servir. |
| `GET` | `/api/agente/conversaciones/` | Lista las conversaciones privadas de la cuenta. |
| `GET` | `/api/agente/conversaciones/{pk}/` | Abre una conversación privada y sus turnos. |
| `POST` | `/api/agente/probar/` | Prueba el agente desde la web escribiendo lo que se le diría por voz (mismo proceso que el dispositivo). |
| `GET` | `/api/agente/sugerencias/` | Todas las sugerencias del usuario para filtrarlas en la web mientras escribe (sin pedir nada por tecla): las que salen de sus datos y los atajos de su rol. «claves» viene sin acentos ni signos, en minúsculas. |
| `GET` | `/api/agente/tools/` | Catálogo de tools en formato de function calling (Ollama / OpenAI) para dárselo al modelo. |
| `POST` | `/api/agente/voz/transcribir/` | Transcribe el audio de una petición en Django. |

### Peticiones y aprobaciones del agente

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/api/peticiones/` | Lista peticiones y aprobaciones del agente. |
| `GET` | `/api/peticiones/{pk}/` | Consulta un registro de peticiones y aprobaciones del agente. |
| `POST` | `/api/peticiones/{pk}/resolver/` | Aprueba o rechaza una petición pendiente del agente según los permisos. |

### Dispositivos y puente ESP

| Método | Ruta | Qué hace |
|---|---|---|
| `POST` | `/api/dispositivo/conexion/` | Señal periódica del dispositivo (cada minuto): lo marca conectado y le entrega sus avisos por leer. |
| `POST` | `/api/dispositivo/entrada/` | Recibe lo que el usuario dijo (ya transcrito) y regresa la respuesta que el dispositivo leerá en voz alta. |
| `POST` | `/api/dispositivo/puente/entregar/` | El ESP puente devuelve el «message» de la respuesta de Ollama (con tool_calls) y los tokens, o el error. |
| `GET` | `/api/dispositivo/puente/tomar/` | El ESP puente pide trabajo (espera larga de hasta 15 s): regresa {id, ruta, cuerpo} para mandar tal cual a Ollama por /puente-ia/<ruta> o 204 si no hay. Cada llamada lo mantiene como puente vivo. |

### Documentación técnica

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/api/schema/` | Devuelve el esquema OpenAPI. |
| `GET` | `/api/docs/` | Muestra Swagger. |

### Consola administrativa del agente

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/api/agente/consola/banco/` | Lista tmo-t ai. |
| `POST` | `/api/agente/consola/banco/` | Crea un registro de tmo-t ai. |
| `GET` | `/api/agente/consola/banco/incluidas/` | Preguntas frecuentes que el agente ya trae en banco_memoria.yaml (solo lectura). |
| `DELETE` | `/api/agente/consola/banco/{pk}/` | Elimina un registro de tmo-t ai. |
| `GET` | `/api/agente/consola/banco/{pk}/` | Consulta un registro de tmo-t ai. |
| `PATCH` | `/api/agente/consola/banco/{pk}/` | Actualiza parte de un registro de tmo-t ai. |
| `PUT` | `/api/agente/consola/banco/{pk}/` | Reemplaza un registro de tmo-t ai. |
| `GET` | `/api/agente/consola/chat/` | El mismo chat del agente, con los permisos de quien prueba; queda en el registro con canal «consola». |
| `POST` | `/api/agente/consola/chat/` | El mismo chat del agente, con los permisos de quien prueba; queda en el registro con canal «consola». |
| `GET` | `/api/agente/consola/registro/` | Lista tmo-t ai. |
| `GET` | `/api/agente/consola/resumen/` | Cifras del dashboard de la consola. |

### Herramientas registradas por Tmo-T AI

| Método | Ruta | Qué hace |
|---|---|---|
| `POST` | `/api/agente/tools/buscar_actividad/` | Busca una actividad por título aproximado en los proyectos del usuario y regresa su id. |
| `POST` | `/api/agente/tools/buscar_miembro/` | Busca a una persona por nombre en los proyectos del usuario y regresa su id. |
| `POST` | `/api/agente/tools/buscar_proyecto/` | Busca un proyecto abierto del usuario por nombre; sin nombre regresa el único que tiene o pregunta cuál. |
| `POST` | `/api/agente/tools/cancelar_accion/` | Descarta la acción preparada cuando el usuario dice «cancela» o que no. |
| `POST` | `/api/agente/tools/confirmar_accion/` | Ejecuta la acción preparada después de que el usuario dijo que sí. |
| `POST` | `/api/agente/tools/consultar_actividades/` | Actividades del usuario o de un integrante (sin terminar, salvo que se pida un estado). Con «actividad» responde en qué va esa actividad. |
| `POST` | `/api/agente/tools/consultar_banco_memoria/` | Conocimiento fijo del agente, sin IA: campos y preguntas de cada intención, preguntas frecuentes con su respuesta, permisos por rol y textos de error. Busca por intención, por palabras o por sección. |
| `POST` | `/api/agente/tools/consultar_dashboard/` | Indicadores: el líder ve el avance del proyecto, actividades por estado, quién tiene más carga, lo que vence y las propuestas por aprobar; el miembro ve solo sus propias actividades. |
| `POST` | `/api/agente/tools/consultar_datos/` | Consulta flexible de solo lectura. Combina filtros, cuenta registros, lista resultados o suma gastos. Puede agrupar para comparar proyectos, estados, prioridades, fechas o categorías. Solo Django decide el acceso. El rango de fechas corresponde a inicio de proyecto, vencimiento de actividad, fecha de gasto o registro de los demás. |
| `POST` | `/api/agente/tools/consultar_presupuesto/` | Presupuesto total, utilizado y disponible del proyecto y las categorías con más gasto. Solo líder. |
| `POST` | `/api/agente/tools/consultar_reuniones/` | Reuniones aprobadas del usuario en un rango de fechas (de hoy a 7 días si no se indica). |
| `POST` | `/api/agente/tools/consultar_vencimientos/` | Actividades sin terminar que vencen pronto (días de aviso del proyecto, 5 por defecto) y las retrasadas. Para «esta semana» usa dias=7; para «¿hay algo retrasado?» usa alcance=proyecto. |
| `POST` | `/api/agente/tools/leer_avisos/` | Avisos sin leer del usuario. Después pregunta si los marca como leídos (marcar_avisos_leidos). |
| `POST` | `/api/agente/tools/listar_integrantes/` | Lista los nombres y roles de quienes participan en un proyecto visible para el usuario. |
| `POST` | `/api/agente/tools/listar_mis_proyectos/` | Lista los proyectos visibles para la cuenta que inició sesión. |
| `POST` | `/api/agente/tools/listar_plantillas/` | Plantillas de reporte o de minuta disponibles en el proyecto (las generales y las de sus equipos), indicando cuál es la de por defecto. |
| `POST` | `/api/agente/tools/marcar_avisos_leidos/` | Marca como leídos los avisos indicados (o todos). Úsala solo después de que el usuario diga que sí a «¿Los marco como leídos?». |
| `POST` | `/api/agente/tools/preparar_asignar_actividad/` | Prepara crear una actividad con un solo responsable, o reasignar una existente (actividad + responsable + reasignar=true). Si el usuario no es líder queda como propuesta. Requiere confirmar_accion. |
| `POST` | `/api/agente/tools/preparar_aviso/` | Prepara un aviso en la aplicación, un correo o ambos para un integrante de los proyectos del usuario, con el texto indicado. El miembro solo lo usa en emergencias: va como aviso urgente con copia al líder. Requiere confirmar_accion. |
| `POST` | `/api/agente/tools/preparar_estado_actividad/` | Prepara cambiar el estado de una actividad (las propias; el líder, cualquiera del proyecto). Terminarla requiere al menos un entregable. Requiere confirmar_accion. |
| `POST` | `/api/agente/tools/preparar_estado_incidente/` | Prepara cambiar el estado de un incidente (abierto, en_atencion, resuelto). Solo líder del proyecto. Requiere confirmar_accion. |
| `POST` | `/api/agente/tools/preparar_incidente/` | Prepara el registro de un incidente asociado a una actividad. Para prioridad alta o urgente pregunta si avisa al líder por correo (avisar_lider). La evidencia se sube después en la web. Requiere confirmar_accion. |
| `POST` | `/api/agente/tools/preparar_minuta/` | Prepara la minuta de una reunión aprobada (una por reunión) desde una plantilla de minuta y devuelve la vista previa. Sin plantilla, pregunta si usa la de por defecto u otra. Si no hay contenido por campo, pide los puntos clave de la reunión (puntos_clave) y redacta los campos con ellos. Requiere confirmar_accion. |
| `POST` | `/api/agente/tools/preparar_reporte/` | Prepara un reporte desde una plantilla con el contenido que dicte el usuario y devuelve la vista previa. Sin plantilla, pregunta si usa la de por defecto (usar_predeterminada) u otra. Requiere confirmar_accion. |
| `POST` | `/api/agente/tools/preparar_reunion/` | Prepara una reunión: el líder la agenda; el miembro la propone y queda pendiente hasta que el líder la apruebe. Revisa conflictos de horario. Requiere confirmar_accion. |
| `POST` | `/api/agente/tools/resumen_inicio/` | Resumen al abrir el chat: actividades pendientes, las que vencen pronto, reuniones de hoy y avisos sin leer. Llámala al iniciar la conversación. |
