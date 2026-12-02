# Matriz de comandos de Tmo-T AI

> Acompaña al plan `docs/plan-mejora-agente.md` (fase 2).
> Cada caso debe resolverse **sin IA** salvo que se indique lo contrario.
> La prueba automática vive en `Backend/agente/test_comandos.py` y en `manage.py probar_comandos`.

## 1. Cómo se evalúa

Cada caso tiene:

- **frase**: lo que escribe o dicta la persona;
- **contexto**: `pendiente`, `accion`, proyecto activo u opciones, si hace falta;
- **capa esperada**: banco, aprendida, atajo, guía, consulta breve, palabras clave, control o IA;
- **tool o respuesta esperada**;
- **sin_ia**: `sí` por defecto; `no` solo en los casos de apoyo cognitivo.

La prueba falla si:

- la IA se llama en un caso `sin_ia: sí`;
- la tool esperada no coincide;
- la respuesta no contiene el texto esperado;
- el contexto queda con una pregunta o acción que no debería quedar.

## 2. Control de la conversación

| Frase | Contexto | Resultado esperado |
|---|---|---|
| «nueva consulta» | Cualquiera | Limpia pendiente/acción; «Empezamos de nuevo» |
| «olvida lo anterior» | Cualquiera | Igual |
| «empezar de nuevo» | Cualquiera | Igual |
| «cambia de tema» | Cualquiera | Igual |
| «¿en qué quedamos?» | Pregunta pendiente | Repite la pregunta |
| «¿en qué quedamos?» | Acción por confirmar | Repite el resumen y «¿Confirmas?» |
| «retoma lo pendiente» | `pendiente_previo` | Vuelve a la pregunta o acción guardada |
| «cancela» | Acción/pregunta | Cancela y limpia |
| «cambia al proyecto Manual de usuario» | Sin pendiente | Fija el proyecto 3 |
| «cambia al proyecto X» | Proyecto inexistente | Ofrece los proyectos disponibles |
| «¿cuál es el proyecto activo?» | Proyecto 1 en el menú | Dice «App de inventario» |
| «¿qué proyecto estás usando?» | Sin proyecto | Dice que no hay proyecto activo |

## 3. Consultas

| Frase | Tool o capa esperada |
|---|---|
| «¿qué actividades tengo?» | `consultar_actividades` o atajo `mis_actividades` |
| «mis tareas pendientes» | `consultar_actividades` o atajo `mis_actividades` |
| «¿qué vence esta semana?» | `consultar_vencimientos` o atajo `vence_semana` |
| «¿qué vence hoy?» | `consultar_vencimientos` o atajo `vence_hoy` |
| «¿qué reuniones tengo hoy?» | `consultar_reuniones` o atajo `reuniones_hoy` |
| «¿qué reuniones tengo el jueves?» | `consultar_reuniones` |
| «léeme mis avisos» | `leer_avisos` |
| «márcalos como leídos» | `marcar_avisos_leidos` |
| «¿qué minutas me faltan?» | `consultar_minutas_pendientes` |
| «¿qué minutas hay esta semana?» | `consultar_datos` o atajo `minutas_semana` |
| «¿qué reportes nuevos hay esta semana?» | `consultar_datos` o atajo `reportes_semana` |
| «¿qué incidentes siguen abiertos?» | `consultar_datos` o atajo `incidentes_abiertos` |
| «¿cuántos incidentes hay?» | `consultar_datos` |
| «¿cuánto presupuesto queda?» | `consultar_presupuesto` (solo líder) |
| «¿quiénes están en el proyecto?» | `listar_integrantes` |
| «mis proyectos» | `listar_mis_proyectos` |
| «¿tengo invitaciones?» | `listar_mis_invitaciones` |
| «¿qué tiene Luis?» | `consultar_actividades` |
| «busca la actividad Login» | `buscar_actividad` |
| «busca a Luis» | `buscar_miembro` |
| «¿qué sabes de las prioridades?» | `consultar_banco_memoria` |

## 4. Acciones completas

| Frase | Resultado esperado |
|---|---|
| «agenda una reunión de planeación el jueves a las 4 virtual con todo el equipo» | `preparar_reunion` con resumen y confirmación |
| «avísale a Alexa por correo que la entrega se movió al lunes» | `preparar_aviso` con resumen |
| «reasigna Login a Luis» | `preparar_asignar_actividad`; si ya tiene responsable, pregunta |
| «marca Login como terminada» | `preparar_estado_actividad`; si faltan entregables, lo dice |
| «pon el tablero en proceso» | `preparar_estado_actividad` |
| «crea la actividad Login para Alexa el viernes prioridad alta» | `preparar_asignar_actividad` con resumen |
| «reporta un problema con Login, prioridad alta, no guarda» | `preparar_incidente` con resumen |
| «pon el incidente Login como resuelto» | `preparar_estado_incidente` |
| «marca los avisos como leídos» | `marcar_avisos_leidos` |

## 5. Hilo y confirmación

| Secuencia | Resultado esperado |
|---|---|
| Pregunta de proyecto → «¿qué es una propuesta?» → «de inventario» | Responde el banco, conserva la pregunta y luego consulta el presupuesto de inventario |
| Pregunta de proyecto → «cómo creo un reporte» → «de inventario» | Responde la guía, conserva la pregunta y luego consulta |
| Acción por confirmar → «¿qué es una propuesta?» → «sí» | Responde el banco, recuerda la acción y el «sí» la confirma |
| Acción por confirmar → «ok gracias» | No ejecuta; pregunta «¿Confirmas?» |
| Acción por confirmar → «ok, mejor el martes» | Corrige la fecha; no ejecuta |
| Título pendiente → «Ayuda con el login» | Se toma como título |
| Título pendiente → «ayuda» | Da capacidades y conserva el título |
| Título pendiente → «nueva consulta» | Limpia el título y empieza de nuevo |
| «¿qué actividades tengo?» → «¿qué reuniones tengo hoy?» | Dos tools distintas; no repite la respuesta |
| Conversación de 12 minutos → «sí» | No confirma una acción vieja; empieza limpio |

## 6. Voz (Stick)

| Frase | Resultado esperado |
|---|---|
| «sí» | Confirma |
| «no» | Cancela |
| «cancela» | Cancela |
| «va» | No confirma; pide «sí» o «no» |
| «agenda una reunión el jueves a las 4» | `preparar_reunion` |
| «avísale a Alexa que mañana no hay junta» | `preparar_aviso` |
| «qué actividades tengo» | `consultar_actividades` |
| «gíndame una nueva reunión» | Se corrige a «agéndame» y prepara la reunión |
| «Amanda un aviso» | Se corrige a «manda» y prepara el aviso |

## 7. Límites

| Frase | Resultado esperado |
|---|---|
| «haz un reporte» | Explica que no lo crea y da los pasos de la web |
| «haz una minuta» | Igual |
| «invita a Ana al proyecto» | Explica que no envía invitaciones |
| «sube este archivo» | Explica que no sube archivos |
| «cancela la reunión» | Explica que no se cancela; ofrece los pasos |

## 8. Criterio de terminado

- Todos los casos de esta matriz pasan sin IA (salvo los marcados).
- Cada tool excepto `confirmar_accion` y `cancelar_accion` tiene al menos una intención o un control.
- No hay frases duplicadas con distinta tool.
- La Guía breve regenerada incluye los comandos nuevos.

## 9. Comandos implementados en la primera ronda

| Frase o caso | Resultado esperado |
|---|---|
| «paso a paso para crear una actividad» | Guía de actividad, sin IA |
| «dame la guía para invitar a alguien» | Guía de invitaciones |
| «guíame para asignar una tarea» | Guía de actividad |
| «paso a paso» sin tema | Opciones de guías comunes, sin IA |
| «cómo creo una nueva actividad» | Guía de actividad, nunca pedir datos |
| Título pendiente + «cómo mejorar el reporte» | «¿Es el título o quieres la guía?» |
| Frase aprendida que choca con una guía | Gana la guía; la frase se marca como conflicto |
| Banco que choca con una guía o atajo | Gana el sistema; no se usa el banco |
| «ok», «listo», «va», «sale», «gracias» con acción | No ejecuta; pregunta «¿Confirmas?» |
| «sí», «confirmo», «hazlo», «adelante», «dale» | Ejecuta la acción preparada |
| «cambia al proyecto Manual de usuario» | Cambia el proyecto de la conversación |
| «¿cuál es el proyecto activo?» | Dice el proyecto real del menú |
| «¿qué actividades tengo?» con un proyecto de día libre | Responde con los demás y avisa que no incluyó el de día libre |
| Acción sobre el proyecto de día libre | Solo el aviso; no prepara nada |
| Voz en día libre | El Stick dice el aviso, sin tools ni IA |
| «amanda un aviso» | Se corrige a «manda un aviso» antes de atender |
| «en via un aviso» | Se corrige a «envía un aviso» |
| Consola → Voz → Probar frase | Muestra el texto original y el corregido |
| Botón B mantenido 1.5 s | Nueva conversación; la anterior queda en el historial |
| Consola → Aprendizaje → Conflictos | Lista y permite desactivar frases que el sistema ya cubre |
