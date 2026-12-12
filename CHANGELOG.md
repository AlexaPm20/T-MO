# Changelog

Cambios por versión de T'MO. Sigue el [versionamiento semántico](https://semver.org/lang/es/) del plan de versionamiento: `MAJOR.MINOR.PATCH`, con `0.x.x` durante el desarrollo y `1.0.0` como primera versión estable.

## [0.20.20] - 2026-12-11

### Corregido
- Cerrar la sesión en otro dispositivo: «Reenviar» manda el mismo código mientras siga vigente, así que cualquier correo recibido sirve (antes cada reenvío anulaba los códigos anteriores).
- Los errores del código dicen la causa: no coincide, ya venció, demasiados intentos o la sesión ya estaba cerrada.

### Seguridad
- El código para cerrar la sesión se anula tras 5 intentos equivocados.

## [0.20.19] - 2026-12-11

### Seguridad
- Django 6.1.4 (antes 6.1.2): corrige 9 vulnerabilidades conocidas.

## [0.20.18] - 2026-12-11

### Seguridad
- DOMPurify 3.5.1 (antes 3.4.17): corrige una vulnerabilidad alta al limpiar el HTML de las descripciones de proyecto.

## [0.20.17] - 2026-12-10

### Web
- Aviso de mantenimiento: si el sitio se está actualizando mientras alguien lo usa (con sesión o en el acceso), aparece una alerta que bloquea la pantalla; al aceptarla se recarga la página. Las peticiones quedan en espera, sin errores sueltos ni cierre de sesión.

### Corregido
- El aviso de que un proyecto está por terminar ya no se repite cada día.

## [0.20.16] - 2026-12-03

### Diseño
- Calendario en teléfono: flechas, mes, año y «Hoy» en un solo renglón, con controles un poco más chicos; el año siempre completo y el mes completo desde 360 px.

## [0.20.15] - 2026-12-03

### Diseño
- Filtros de pastilla en teléfono (estados de Actividades e Incidentes, «Todas / Mis actividades», rol de Proyectos, «Todo el equipo / Mis reportes», Archivos / Enlaces, notificaciones, Chat / Oficina y los de la consola): una cuadrícula de columnas iguales en lugar de una pastilla partida en renglones disparejos. Los de solo ícono y los de formularios no cambian.

## [0.20.14] - 2026-12-03

### Diseño
- Tarjetas de reportes, minutas y archivos: la segunda fecha (actualización o subido) un poco más hacia el centro.

### Landing
- Versión en inglés en `/en/`, con un botón ES/EN en la barra (en teléfono, dentro del menú).
- Sin el ícono de estrella junto a «Gestión de proyectos y equipos».

## [0.20.13] - 2026-12-03

### Landing
- Sección de Tmo-T AI más ordenada: el diagrama de flujo ahora es una lista compacta de cinco pasos (con lo que viaja entre cada uno) en una columna junto a la captura, en lugar de un dibujo que crecía con el ancho y desbordaba el texto.

## [0.20.12] - 2026-12-03

### Diseño
- Tarjetas de reportes, minutas y archivos con más espacio entre renglones, la segunda fecha más a la derecha y más separación entre vistas y comentarios.

## [0.20.11] - 2026-12-03

### Diseño
- Tablas de reportes y minutas: «Vistas» y «Comentarios» centrados, el encabezado y el número.
- Tarjetas de reportes, minutas y archivos con la letra y los botones de la tarjeta de proyecto: título en azul, una sola línea antes de las fechas, fechas en dos columnas más separadas, «Ver» del tamaño de «Seleccionar» y botones de ícono de 34 px a la derecha. La segunda fecha (actualización o subido) va un poco más a la derecha.

## [0.20.10] - 2026-12-03

### Diseño
- Tarjetas de proyectos otra vez como antes: las fechas y el presupuesto, uno debajo de otro.

## [0.20.9] - 2026-12-03

### Diseño
- Tablas de Usuarios y equipos, Reportes y Minutas sin la línea vertical junto a la columna de acciones; la sombra que avisa que la tabla se desplaza se conserva.
- Reportes y minutas en lista: junto al ojo, un botón para descargar el PDF, igual que en Archivos.
- Tablas de reportes, minutas y archivos con el texto de cada fila centrado a la altura de sus botones.
- Tarjetas de proyectos: «Fecha de creación» y «Fin estimado» lado a lado en dos columnas, como las fechas de reportes y minutas; el presupuesto queda abajo.

## [0.20.8] - 2026-12-03

### Diseño
- Nuevas tarjetas de reportes y minutas: ícono y plantilla arriba (y «Word» a la derecha si tiene archivo), título y descripción, fechas en dos columnas (reunión o creación, y actualización), responsable con sus vistas y comentarios, y abajo «Ver minuta» o «Ver reporte» a lo ancho con PDF, Word y eliminar. 
- Tarjetas de Archivos con el mismo diseño: tipo de archivo arriba (y el dominio si es enlace), nombre, actividad y fecha de subida en dos columnas, quién lo subió y abajo «Ver archivo» a lo ancho con descargar (o «Abrir enlace» / «Descargar» si no tiene vista previa).

## [0.20.7] - 2026-12-03

### Diseño
- Selects compactos (filtros, encabezados de tarjetas y tablas): el campo mide su opción más larga contando su detalle (por ejemplo «14 actividades»), y la lista abre exactamente del mismo ancho, sin partir el texto.

## [0.20.6] - 2026-12-03

### Diseño
- Interruptores (Archivos / Enlaces, tarjetas / lista, Todas / Mis actividades y los demás) otra vez con su relleno y su borde, como antes de la 0.20.4; solo se quitan la sombra de la opción elegida y el aro oscuro que le aparecía al pasar el mouse.
- Tarjetas de reportes y minutas: avatar y nombre de quien lo publicó en un renglón y, debajo, alineadas a la izquierda, las vistas y los comentarios.

## [0.20.4] - 2026-12-03

### Diseño
- Interruptores (Todas / Mis actividades, vista de tarjetas o lista y demás): sin relleno gris en la pista; solo el borde y la opción elegida.
- Selects de los filtros: el campo mide lo que su opción más larga, así abarca lo mismo que la lista al abrirse.
- Reportes y minutas en lista: un solo botón de ojo para ver y comentar; las descargas y eliminar quedan dentro del documento. En tarjetas, más espacio entre vistas y comentarios.
- Archivos en lista: botones solo con ícono (ver, descargar o abrir enlace); las tarjetas conservan el texto.
- Etiquetas de rol, estado y prioridad en tablas, todas del mismo ancho.
- Tmo-T AI: las enumeraciones y respuestas largas se muestran como lista, y los énfasis llevan color según lo que nombran (ruta, botón, nombre o campo).
- Mis dispositivos sin Stick vinculado: el aviso ocupa todo el panel con más separación.
- Mi perfil sin desplazamiento en escritorio: la tarjeta de contraseña y la del perfil usan menos alto.

## [0.20.3] - 2026-12-03

### Diseño
- Listas de los selects: miden al menos lo que su campo y se ensanchan hasta su opción más larga sin partir palabras ni pasar los márgenes del contenido; muestran todas las opciones sin barra de desplazamiento mientras quepan en la pantalla.
- Archivos del proyecto: «Ver», «Descargar» y «Abrir enlace» ya no se enciman (la regla de botones de solo ícono no aplica a los que llevan texto).
- Archivos del proyecto (detalle y formulario) con los íconos de PDF, Word, hoja e imagen del resto de la app.

## [0.20.2] - 2026-12-03

### Diseño
- La lista que despliega cada select mide lo mismo que su campo y se alinea con él: ya no se ensancha ni se sale del margen del contenido. Las opciones largas pasan a otro renglón y, en listas muy angostas, la elegida se marca solo con su color.
- Barras de filtros con todos los controles del mismo alto y el mismo borde: las pestañas de estado y de vista, los selects, el buscador y los botones («Archivados», «Invitar»).

## [0.20.1] - 2026-12-03

### Diseño
- Plantillas: el nombre se muestra corto en el editor, la lista de documentos y Plantillas, sin cambiar el nombre guardado.
- Selects con una sola regla de tamaño: los filtros miden según su valor (140–260 px), muestran el texto completo al pasar el mouse si se corta y en el teléfono pasan a su propio renglón antes de cortar; en las tablas llenan su columna.
- Historial del agente y Registro de la consola: filtros en una fila en escritorio y, en el teléfono, buscador visible y el resto en un panel «Filtros» plegable con contador.
- Usuarios y equipos: la tabla de personas ya no recorta la columna de acciones (se desplaza dentro de su tarjeta con las acciones fijas en anchos medianos) y el ícono de invitaciones comparte fila con el título en el teléfono.
- Calendario: más aire entre la barra de filtros y el calendario; el ícono de reuniones se ve en el teléfono.
- Actividades sin desborde horizontal a 1200 px.
- Botones de solo ícono a 32 px; la barra de Oficina con controles de 40 px.
- Tarjetas con el mismo radio en toda la app; la cabecera del detalle de incidentes y gastos respeta las esquinas.
- Reportes y minutas: las acciones de cada documento miden lo mismo con o sin permiso de eliminar.
- Íconos de PDF y de Word distintos en toda la app (banda roja «PDF» y azul «W»).

### Corregido
- Oficina: una variable con el nombre equivocado rompía la pestaña al sincronizar la escena con el servidor.

## [0.20.0] - 2026-12-02

### Agregado
- Landing pública de T'MO en https://info-tmo.tailb3f7d8.ts.net: presenta el proyecto, cómo trabaja un equipo (flujo y roles líder/miembro), los módulos con capturas reales, Tmo-T AI y su dispositivo, la oficina virtual y la tecnología, con un solo botón «Entrar» a la aplicación.
- Página estática en `Landing/` (HTML, CSS y JS sin build ni recursos externos), con la paleta, tipografía y logotipo de la app, tema claro y oscuro que sigue al sistema y se recuerda, diseño adaptable de 360 a 1920 px, navegación por teclado y movimiento reducido.
- `scripts/capturas_landing.mjs` regenera las capturas de la landing (claro y oscuro, 1440 y 720 px en WebP) desde la demo local.
- Caddy sirve la landing en `127.0.0.1:8085` con política de seguridad de contenido estricta; la vigilancia de GitHub Actions también la revisa.

## [0.19.0] - 2026-12-02

### Agente
- El sistema gana siempre a lo aprendido: las guías, los comandos y las consultas se revisan antes que el banco y las frases aprendidas; las que chocan se marcan como conflicto y se pueden desactivar sin borrarlas.
- Nuevas guías por voz y texto: «paso a paso», «dame la guía», «guíame», «tutorial»; si no se dice el tema se ofrecen las guías comunes. La consola tiene una pestaña **Guías** para agregar frases sin contradecir el código.
- Confirmación estricta: «ok», «listo», «va», «sale», «perfecto» y «gracias» ya no ejecutan una acción; preguntan «¿Confirmas?». «Sí», «confirmo», «hazlo», «adelante» y «dale» sí ejecutan.
- El proyecto del menú manda para consultas nuevas; una acción pendiente conserva su proyecto. Se agrega «cambia al proyecto X» y «¿cuál es el proyecto activo?».
- El puente recibe hasta dos turnos de historial, se guarda el tema anterior y una consulta nueva que recibe la misma respuesta pide aclaración en vez de repetirla.
- «La segunda» o «esa» abre el detalle de la reunión de la lista anterior; las actividades conservan su referencia.
- Los atajos con «contiene» funcionan en el chat principal y las capas sin IA se revisan antes del modelo aunque se use OpenAI. «Ayuda» y los permisos no se guardan como título.
- El día libre es por proyecto: solo bloquea el proyecto que lo tiene; las consultas generales lo excluyen y avisan, y el Stick contesta el aviso en voz.
- **Consola → Voz**: correcciones «se oye → debe decir», prueba de frases y muestras de audio para calibrar el M5. Las muestras se guardan solo con `VOZ_GUARDAR_MUESTRAS=1`, en una carpeta privada fuera de git.
- El botón B del Stick, mantenido 1.5 s, pide una conversación nueva; la anterior queda en el historial. El firmware actualiza el descarte del micrófono a 350 ms, permite hasta 15 s de voz y avisa con un pitido cuando puede hablar.
- La transcripción se puede calibrar con `VOZ_WHISPER_MODELO` y `VOZ_WHISPER_BEAM` sin cambiar código.


### Agregado
- Agente: el chat detecta el hilo diario del Stick, lo abre cuando tiene un turno reciente y refresca la lista y el detalle para que el mensaje aparezca sin recargar.
- Agente: consultas de solo lectura para calendario y reuniones, detalle de actividad, entregables, archivos del proyecto, personas, áreas y equipos, ficha del proyecto, gastos, reportes recientes, avisos y aprobaciones.
- Oficina: conversaciones por pareja o grupo con turnos y un solo globo a la vez; quien está solo tararea, silba o canta en vez de “platicar” con la nada.
- Oficina: salidas escalonadas para que varios agentes no se levanten al mismo tiempo.
- Oficina: al caminar revisan el celular de vez en cuando y, al llegar, muestran «Revisando pendientes…» y cuántos quedan.
- Agente: guías paso a paso revisadas contra la interfaz real para reportes, minutas, actividades, reuniones, invitaciones, retiro de integrantes, incidentes, archivos, áreas, equipos, presupuesto, avisos, perfil, oficina y dispositivo.
- Agente: las invitaciones solo las puede hacer un líder; el miembro no genera peticiones de invitación y recibe la guía para pedírselo directamente a un líder.
- Agente: una propuesta de reunión de un miembro ahora crea una reunión en estado «propuesta» visible en Calendario → Reuniones por aprobar, igual que la web.
- Agente: los incidentes registrados desde el chat pueden quedar sin evidencia y el agente recuerda subirla; el formulario web sigue exigiendo evidencia.
- Oficina: los globos usan el nombre real de la acción (agendando reunión, registrando incidente, asignando actividad) y no textos genéricos.
- Oficina: personalización del monito a pantalla completa en teléfono, una columna, controles táctiles y guardado siempre accesible.
- Oficina: la recepción queda con un solo escritorio con computadora y silla; se conservan el teléfono, el letrero y los sillones, y se retira el mostrador.
- Oficina: tres familias de color para los estados, sin rojo: azul para trabajo, peticiones y problemas; verde para descanso y biblioteca; ámbar para reunión y día libre. Los estados llevan también su texto.
- Oficina: si una pregunta llega a más de 20 unidades del escritorio, el agente contesta por teléfono; si está en reunión, permanece en la sala y contesta desde ahí. Si está cerca, corre a su escritorio.
- Oficina: durante una búsqueda en la biblioteca el agente va a los libreros y consulta el banco de conocimiento real; el chat sigue funcionando aunque el agente esté lejos.
- Oficina: frases ambientales breves entre agentes (risas, plática, café, enojo) sin saturar; se combinan con las pausas normales.
- Chat y Stick: en día libre el agente no ejecuta consultas ni acciones; solo avisa que no atiende y deja el estado de la oficina en «listo».
- Oficina: máquinas de refrescos y de papitas en la biblioteca (tu monito compra y se va con la lata o la bolsa), futbolito y mesa de ping-pong interactivos (llega un rival libre o se juega solo), mesas redondas de la cafetería con clic, recepcionista que escribe y contesta el teléfono, y alguien disfrazado de tiburón en la fiesta del día libre; los sillones de la biblioteca quedan en L de cara a la cámara, la puerta del refri gira sobre su bisagra y, al acariciar a una mascota, el monito se agacha a su lado.
- Oficina: con un clic en un mueble, tu monito va a usarlo: la cafetera, el refri (lo abre), un librero, un sillón o una banca, una mascota (la acaricia) o tu escritorio (en uno ajeno solo aparece un aviso).
- Oficina: los monitos usan el refri (abren y cierran la puerta) y la cafetera, y después se sientan a comer o a tomarse el café; si descansan un buen rato en un sillón o una banca se pueden quedar dormidos, con «Zzz». Las mascotas también toman siestas.
- Oficina: libros en los estantes de la biblioteca y sillas alrededor de las mesas de la cafetería; los bancos altos quedan detrás de la barra, de cara a la cámara.
- Oficina: la respuesta de la oficina indica si cada integrante tiene el Stick encendido (`stick_encendido`).
- Oficina: el líder puede dar un día libre al proyecto; ese día los monitos dejan sus escritorios, bailan en el patio y aparecen globos, banderines y luces de colores. Se quita a la medianoche o cuando el líder lo indique.
- Oficina: cada persona personaliza su monito (peinado, color de pelo, piel, camisa, pantalón y lentes); la apariencia se guarda en su cuenta y la ven todos en los proyectos donde aparece.
- Recuperar contraseña desde el inicio de sesión: enlace «¿Olvidaste tu contraseña?», pantalla para pedir el enlace por correo y pantalla para crear una contraseña nueva con el token del mensaje.
- Menú de la cuenta en la barra superior: el botón del perfil abre un panel como el de notificaciones con la cuenta, «Mi perfil», «Notificaciones», el tema (Claro u Oscuro) y «Cerrar sesión». También aparece en la consola.
- Las reuniones se pueden dar por terminadas: el líder pulsa «Terminar» en el botón «Reuniones de hoy» de la oficina, los monitos salen de la sala de juntas y la reunión aparece como «Terminada» en la oficina y en el calendario. La API expone `POST api/reuniones/<id>/terminar/` (solo líder, reunión aprobada que ya empezó).
- Las notificaciones muestran el proyecto del que tratan (corto, con el nombre completo al pasar el cursor) y, al abrir una de otro proyecto, la web cambia a ese proyecto antes de llevarte a ella.
- Módulo «Archivos» en el menú: todos los archivos y enlaces entregados en las actividades del proyecto activo, con filtros por persona y actividad, búsqueda, vista previa y descarga. La API expone `GET api/entregables/?proyecto=<id>`.
- Oficina virtual en vivo: el globo de cada agente muestra «Escuchando…», «Pensando…», «Preparando…» o el resultado de una acción en menos de un segundo, también desde el Stick y el micrófono del navegador. Los eventos viajan por PostgreSQL y SSE en el servicio `tmo-eventos`, separado de gunicorn.
- Conocimiento: reportes simples de 7, 15 y 30 días con cuatro KPI comparados, preguntas por día, cómo se resolvieron, canales, horas pico, temas, preguntas sin respuesta y anexo técnico. Los modelos eligen solos sus parámetros y, con pocas preguntas, el reporte sale sin modelos. Se conserva el detalle imprimible y la descarga CSV.

### Documentos
- «Descargar PDF» y el nuevo «Word» bajan el archivo directo, sin ventana de impresión, en la lista, la vista y el editor. El PDF de los documentos con Word lo convierte el servidor con LibreOffice (contenedor `tmo_convertidor`, solo en 127.0.0.1) y queda en una caché privada; el Word de los documentos con campos se genera con el mismo formato que su PDF.
- El editor descarga en PDF el borrador que se está editando (sin guardarlo) o guarda y descarga en un paso.
- La vista de un Word abre rápido con el PDF del servidor (si falla, vuelve al documento original), con zoom de 50 a 300 % y «Ajustar al ancho»; SuperDoc solo se carga al editar.
- Acciones de cada documento en una fila (PDF, Word y Eliminar con ícono); en la lista, si no cabe, la tabla se desplaza de lado con las acciones fijas y una sombra que lo indica.
- Al crear un reporte o minuta, si hay plantillas Word, el editor de Word y sus archivos se cargan en reposo (o al pasar el mouse por «Nuevo…»), así elegir una plantilla Word ya no espera la descarga; el .docx sale de la caché de archivos si ya estaba guardado.
- Archivos: la vista previa de una imagen muestra un esqueleto mientras carga; si la copia guardada en el navegador no abre, pide la original y, si tampoco, avisa con «Abrir» en lugar de quedar vacía.

### Integración continua y seguridad
- GitHub Actions: «CI» prueba cada push y pull request a `dev` y `main` (pruebas del backend con PostgreSQL 17, migraciones pendientes, ruff, lint y build de la web, auditoría y arranque del servidor de la oficina, sintaxis del firmware y versión igual en web, API y CHANGELOG); si pasa en `dev`, adelanta `main`, que despliega el servidor de forma automática.
- «Seguridad»: CodeQL (Python y JavaScript), gitleaks sobre todo el historial, reglas de seguridad de ruff, pip-audit y npm audit; también cada lunes. «Vigía»: revisa la web y la API desde fuera cada 15 minutos.
- Pillow 13.0.0 (la 11.3.0 tenía vulnerabilidades conocidas y procesa las miniaturas), xlsx 0.20.3 desde el CDN oficial de SheetJS (la 0.18.5 de npm tenía contaminación de prototipos al leer hojas) y ws 8.23.1.
- `comun.archivos.leer` solo lee de `media/` o de Cloudinary por https.
- `deploy/instalar.sh` acepta `TMO_SIN_WEB=1` para usar una web ya compilada; `verificar.py --solo-versiones` para el CI.

### Documentación
- `docs/agent-tools.md` al día: voz, consola, confirmación estricta, proyecto activo, guías, aprendizaje, 16 tools nuevas y el retiro del panel «Por aprobar».
- `docs/arquitectura.md` reescrito con la sesión única, archivos y miniaturas, notificaciones y correos, oficina/SSE, Conocimiento, CI y el árbol actual del frontend.
- Nuevo `docs/stack.md` con todas las dependencias, versiones, ubicación y uso por capa.
- `docs/Agente - Guía breve.docx` regenerado desde el catálogo del agente; la sección de frases aprendidas conserva la última foto de producción.

### Cambios
- Agente: al retomar una conversación después de 10 minutos se empieza limpio; una acción dura lo mismo que en la base (15 minutos) y una consulta o acción nueva gana a la pregunta pendiente. Se agregan los comandos «nueva consulta», «olvida lo anterior» y «¿en qué quedamos?».
- Oficina: nombres más arriba de los personajes para no taparlos con gorros.
- Oficina: libros verticales a escala normal; bebidas, platos y comida más grandes.
- Oficina: cafetera en el módulo derecho de la barra trasera, con ajuste fino a la derecha y al fondo; retrato de personalización con más espacio para gorros.
- Oficina: personalización con 6 colores básicos por paleta, botones uniformes en lugar de interruptores, gorros nuevos y sin poncho.
- Oficina: luces nocturnas elevadas y suavizadas para no quemar la cara de los monitos.
- Oficina: el modal de personalización muestra el monito grande, girable y con todas las opciones en dos columnas sin scroll.
- Oficina: la recepcionista solo se pasea dentro de recepción, sin cruzar el patio ni la fuente.
- Oficina: una sola burbuja de «En reunión» por reunión, sin repetirla sobre todos los participantes.
- Oficina: accesorios combinables, con un solo elemento de cabeza y bufanda/mochila como extras.
- Oficina: más colores de pantalón y lente «solo armazón».
- Oficina: mascotas y personas comparten la misma reserva física de sillones, ventanas y bancas; nadie se sienta sobre una mascota.
- Oficina: cafetera centrada en el módulo derecho de la barra, con acceso directo desde el pasillo.
- Oficina: ojos cerrados al dormir, mascotas que duermen sobre sillones y bancas, objetos de mano más grandes y visibles, y nuevas opciones de apariencia (pelón, lentes, prendas y short).
- Oficina: barra con 3 módulos y 3 bancos, mesas redondas en y=24, escritorios más separados de la cafetería y más juntos entre filas; cafetera reubicada al hueco izquierdo de la barra.
- Oficina: accesos de ruta a cafetera, refri, bancos y asientos; la simplificación ya no deja tramos finales cruzando muebles.
- Oficina: las mesas redondas tienen dos sillas enfrentadas, los bancos de la barra quedan en el lado opuesto y las sillas de los escritorios ya no se atraviesan al caminar.
- Oficina: pasillos de 4 unidades entre todas las zonas, cafetería más amplia con los bancos al frente de la barra, atajo del área derecha a la biblioteca/soda y sin la planta de la entrada de juntas.
- Oficina: los monitos siguen la ruta exacta al caminar para no cortar esquinas de paredes y se esquivan en pasillos de dos carriles.
- Oficina: los agentes y NPC rodean el patio por el pasillo, respetan sillas, bancas, plantas y escritorios, y ya no comparten sillas de juntas ni bancas de la fiesta.
- Oficina: los monitos se esquivan con un desvío lateral persistente que se cierra suavemente al dejar de chocar.
- Oficina: la recepcionista toma pausas, el payaso y el tiburón cambian de lugar en la fiesta, los monitos se hacen a un lado al cruzarse y nadie atraviesa las macetas.
- Oficina: paleta cálida de día, sillones, sillas, mesa, lámpara, tapete, cactus y cuadros de KayKit (CC0) y calidad adaptable (si el equipo va lento, se apagan las sombras).
- Oficina: los monitos tienen estilo chibi (cabeza grande y redonda, orejas, ojos con brillo y mejillas) y orillas redondeadas.
- Documentos: los campos de texto plano de minutas y reportes ya generan el PDF correctamente; antes mostraban un error «is not iterable».
- Conocimiento: el PDF ya no deja la consola en blanco; el arreglo de pasos del análisis se protege de los cambios internos de pdfmake.
- Acceso: la confirmación de «Recupera tu contraseña» queda centrada y sin el subtítulo repetido.
- Incidentes: quien reportó el incidente o un líder del proyecto puede adjuntar la evidencia después de crearlo, sin cambiar el nombre ni la descripción.
- Estados vacíos con un solo diseño en toda la app: ícono centrado en su círculo, título azul y texto de ayuda, centrados en el espacio libre (también en las columnas del tablero, Incidentes, paneles y consola) y ajustados a pantallas chicas.
- Archivos: el aviso sin archivos ya no lleva comillas («Tu trabajo»).
- Incidentes: sin incidentes, el aviso es el mismo de Reportes, Minutas y Archivos (grande y sobre el fondo); con un filtro sin resultados, el aviso chico dentro de la tabla.
- Correos: todos salen con el diseño de T'MO en HTML y texto, firmados por Tmo-T AI y con los asuntos terminados en «· T'MO»; verificación, recuperación de contraseña, invitaciones, recordatorios de reunión, avisos del agente e incidentes usan el mismo formato.
- Oficina: el punto de conexión queda alineado a la derecha en todas las filas de integrantes, también en la del líder (con «Líder» a su izquierda), y las mascotas muestran solo su estado, sin especie.
- Documentos: solo se descargan en PDF; el Word se imprime en una ventana aparte, siempre en hoja carta vertical y sin cambiar el tema de la app.
- Documentos: en la vista de lista y en las tarjetas, el nombre y sus etiquetas tienen más espacio entre sí.
- Acceso: «Recupera tu contraseña» muestra un solo «Volver a iniciar sesión», los campos de correo dicen solo «Correo» y el panel de la marca se ve azul en modo oscuro.
- Acceso y Mi perfil: los campos de contraseña tienen un botón de ojo para mostrar u ocultar lo escrito, con teclado y lector de pantalla.
- PDF de reportes, minutas y del reporte de conocimiento: se descargan directo como archivo (pdfmake, sin cuadro de imprimir, sin ventanas emergentes y sin que la página parpadee al tema claro), todos con la misma hoja carta, márgenes de 2 cm, encabezado «T-MO · tipo», pie «Página X de Y» y la fuente Plus Jakarta Sans incluida (funciona sin internet); las tablas largas repiten su encabezado y no parten filas. El PDF de los Word sigue igual.
- Interfaz: la información general del detalle del proyecto ocupa todo el ancho; los editores de «Editar proyecto» siguen el modo oscuro; Reportes y Minutas tienen buscador; Archivos alterna entre tarjetas y lista y su tabla llena el alto; el botón «Descargar» de Conocimiento lleva texto y estilo lila; en Integrantes los selectores de área y equipo miden lo mismo en cada fila y el filtro de áreas muestra sus colores.
- Oficina: con la web abierta o el Stick encendido, el agente pasa casi todo el tiempo trabajando en su escritorio; fuera de línea pasea por la cafetería, el patio, la biblioteca y los sillones.
- Oficina: el patio mide el doble, con más área verde y más bancas. En el día libre aparecen poco a poco una pista con luces, bola disco, bocinas, un payaso, una máquina de soda y una mesa de bocadillos; los monitos caminan a la fiesta (o de regreso) sin saltos y unos bailan, cada quien a su ritmo, otros platican, se sientan, comen o toman soda. Los nombres y globos ya no se enciman y se quitó el distintivo «🎉 Día libre».
- Oficina: «Personalizar mi agente», «Dar día libre» y el selector de proyecto tienen la misma altura y no se parten en dos líneas.
- Documentos: el PDF de Word ya no intercala páginas en blanco; la hoja impresa usa el alto real del documento para que cada página ocupe una sola hoja.
- Oficina: las laptops quedan al derecho frente a cada monito, cada persona conserva su mismo escritorio al recargar y los agentes pasan más tiempo trabajando en él, con descansos cortos.
- Documentos, editores y vistas previas en modo oscuro: minutas, reportes, plantillas, editor de campos, Word y PDF se ven oscuros en pantalla; las descargas en PDF y Word siguen saliendo con la hoja blanca original.
- Conocimiento: el PDF se arma sin hojas en blanco; cada sección empieza en hoja nueva, las tablas largas continúan con el encabezado repetido y ningún título queda solo al pie.
- Conocimiento: la matriz de confusión del anexo técnico tiene más aire arriba y abajo y celdas más altas; «Volver a T'MO» desde la consola regresa a la página desde la que se entró, y las barras laterales ya no repiten «Cerrar sesión» (sigue en el menú de la cuenta).
- Conocimiento: la pantalla de la consola abre directamente el último reporte generado (se quitó la pantalla de resumen anterior); el PDF sale siempre en tema claro y con el diseño de escritorio aunque se exporte desde el modo oscuro; la matriz de confusión usa todo el ancho y la gráfica de K-means tiene escala, títulos en los ejes, el número de temas elegido señalado y una explicación, con los temas encontrados en barras.
- Reportes y minutas: el botón «Publicar para el equipo» / «Guardar cambios» queda fijo al fondo de la tarjeta, separado por una línea y con ícono; los campos se alinean arriba.
- Mi perfil ya no muestra el selector de tema en el encabezado: el tema se cambia desde el menú de la cuenta.
- Detalle de Conocimiento sin scroll de página: en pantalla el reporte llena todo el ancho (el PDF sigue en hojas carta), las gráficas usan el ancho completo con más separación entre secciones y «Recientes» se pagina con flechas mostrando los reportes que caben en el alto, en lugar de «Ver 10 más» con scroll.
- Los esqueletos de carga de la oficina y del detalle de actividad tienen la forma de la pantalla real (mapa con su lateral; resumen, entrega y comentarios) en lugar del mosaico genérico de tarjetas.
- Oficina: «Reuniones de hoy» es un botón que despliega la lista (los tableros ocupaban todo el alto por la regla global de `aside`); las mascotas tienen su propia tarjeta encima de «Integrantes», cuya lista es la única con scroll; la ficha del agente muestra el mismo monito 3D de la oficina y la lista usa avatares con su apariencia; de noche la oficina tiene más luz.
- Conocimiento: en el panel de descargas, los archivos del análisis tienen el mismo diseño que «Reporte en PDF» y «Datos en CSV».
- Al reprogramar una reunión y quitar participantes en la misma edición, el aviso de reprogramación ya no les llega a quienes salieron.
- Detalle de Conocimiento: el encabezado muestra el título del módulo, «Generar reporte» con su menú de periodo y un panel de descargas (PDF, CSV y archivos); «Recientes» carga de 10 en 10 en una columna más ancha y el reporte tiene espacios y cifras alineados.
- Conocimiento: el periodo se elige en el menú de «Generar reporte» y lo que antes decía «sin IA» ahora dice «automatizado»; lo mismo en las gráficas, los selectores de la consola y los mensajes del agente, donde la vía «Atajo sin IA» pasó a «Atajo automatizado».
- La oficina ocupa la pantalla sin scroll: la lista de integrantes llena el alto, las reuniones de hoy y las mascotas pasan a tableros dentro del mapa y se quitó la etiqueta «Sin consumo de IA».
- Las reuniones avisan solo a sus participantes al crearlas, reprogramarlas y en los recordatorios; hay pruebas que lo cuidan.
- Correcciones de diseño: el detalle de actividad ocupa todo el alto, el nombre vive en la tarjeta de datos y las dos tarjetas de la izquierda se reparten el alto a la par de comentarios; las pestañas Chat/Oficina viven en la barra blanca de Actividades y el selector de proyecto solo aparece en Oficina; la oficina es para todos y solo muestra sus proyectos; la escena 3D sigue el tema claro u oscuro; las notificaciones no leídas pierden la franja azul; Por responsable muestra cuatro tarjetas por fila; las cifras de todos los KPI quedan alineadas; el modal de proyecto tiene el encabezado blanco; y los tickets de incidentes y presupuesto tienen esquinas redondeadas y más separación entre título y etiquetas.

## [0.18.0] - 2026-11-26

### Cambios
- Todos los módulos comparten la misma anatomía de página: cabecera con título y acciones, barra de herramientas, contenido y estados de carga, vacío y error. Se aplicó en dashboard, actividades, proyectos, incidentes, documentos, minutas, reportes, calendario, presupuesto, usuarios y equipos, perfil y agente.
- La escala tipográfica, los tokens de color, los indicadores KPI y las gráficas compartidas se usan en todo el frontend; cada módulo conserva su carácter sin repetir estilos.
- El CSS quedó ordenado por módulo en hojas propias. `global.css` conserva solo tokens, reinicio, base, estructura y utilidades; se eliminaron `base-plana.css` y `sistema.css`, y los selectores repetidos bajaron a 16, todos de movimiento o de ajustes responsivos justificados.
- Sin cambios de comportamiento en las pantallas: la regresión visual se revisó en escritorio y teléfono, y la oficina 3D del agente quedó intacta.

## [0.17.1] - 2026-11-25

### Cambios
- Las secciones de la consola comparten la misma barra de filtros, el mismo contador y los mismos estados de carga, vacío y error. El CSS propio de la consola salió de las hojas globales a `src/consola/consola.css`, y la gráfica de columnas de Inicio ahora es compartida.

## [0.17.0] - 2026-11-25

### Agregado
- Oficina virtual en vista isométrica 3D dentro del módulo Agente, visible solo para la cuenta de Alexa: una oficina por proyecto (con selector de todos los proyectos del sistema) con un agente por integrante, su rol, si está en línea, sus actividades en curso y vencidas, sus incidentes abiertos y las reuniones de hoy; se actualiza cada 10 segundos. El plano se arrastra, se acerca con la rueda o pellizcando y se recentra con un botón. Quedan las mascotas Luna y Toby. Three.js se descarga solo al abrir la oficina y no consume tokens.
- Muebles en la oficina virtual con modelos de Kenney (CC0): un escritorio con computadora y silla por integrante, cafetería con barra y bancos, biblioteca, sala de juntas con mesa para 12, patio con árboles, flores, bancas y fuente, recepción con letrero T’MO y sala de juegos con futbolito.
- Agentes de la oficina articulados y con apariencia propia por persona (piel, peinado, cabello, ropa y lentes): caminan moviendo piernas y brazos a paso constante, se sientan en su escritorio a teclear, toman café en la barra, leen en la biblioteca, juegan futbolito, platican en recepción y descansan en las bancas; cada asiento lo ocupa una sola persona. Las mascotas mueven patas y cola.
- Los agentes de la oficina reaccionan a lo que pasa en el proyecto: a la hora de una reunión (presencial o virtual) sus participantes caminan a la sala de juntas y se sientan con el globo «En reunión»; al pedirle algo al asistente, el agente va a su computadora con un globo según la petición («Asignando nueva actividad…», «Esperando aprobación del líder»…); quien tiene actividades vencidas o incidentes abiertos muestra un «!». Sin pendientes, pasean por las áreas recreativas. Caminan por pasillos y puertas, rodeando muros y muebles.
- Registro de la última actividad web de cada cuenta (como máximo una escritura por minuto) para saber quién está en línea.

### Cambios
- Conocimiento quedó ordenado en cuatro pestañas: Datos, Calificación, Ajustes e Historial. Ya no hay detalles dentro de detalles, la nota del último análisis es discreta y las preguntas que fueron a la IA usan su color propio, distinto del de un error. Las gráficas de la matriz, la dona y las barras ahora viven en un solo lugar y se comparten con el resto de la app.
- Oficina más ligera sin cambiar su aspecto: los 34 modelos se unieron en un solo archivo (de 360 KB a 31 KB en Brotli), los muebles repetidos se dibujan como instancias, se quitó la biblioteca drei, los agentes se mueven sin redibujar React 20 veces por segundo y el lienzo se pausa fuera de la vista. La consulta de cada 10 segundos responde 304 cuando nada cambió.
- El build deja copias precomprimidas en Brotli y gzip, y Caddy las sirve directamente; lo de /assets (con hash en el nombre) se guarda en caché un año.
- Caminata de los agentes más natural: la rodilla se dobla al avanzar la pierna y el paso va al ritmo del desplazamiento.

## [0.16.2] - 2026-11-25

### Agregado
- Guía de diseño de T'MO con la anatomía de una página, la escala tipográfica, los colores con significado, las reglas del KPI y de escritura, y dónde vive cada hoja de estilos.

### Cambios
- Texto más legible en toda la app: el cuerpo pasa a 15 px con una escala única de tamaños, los títulos se definen una sola vez y la fuente carga también el peso 800 que antes se simulaba.
- Los indicadores del dashboard, el presupuesto y la consola comparten una sola forma: cifra más grande, dígitos de ancho fijo y la nota visible debajo. Los montos largos ya no se desbordan.

## [0.16.1] - 2026-11-25

### Cambios
- Limpieza de estilos sin uso que quedaron del rediseño de la consola; no cambia el comportamiento ni las pantallas.

## [0.16.0] - 2026-11-25

### Agregado
- La consola mide la voz del Stick por etapas: cuánto tarda el audio en volverse texto, cuánto el agente y cuánto la voz, con el tiempo hasta el primer sonido y los segundos de la respuesta. El registro separa el canal «Voz del Stick» del chat web y de la consola.
- Ajustes de las capas: al cerrar una ventana el foco vuelve al botón que la abrió; la salida de las ventanas ya no redibuja el desenfoque (sin tirones), y los avisos, ventanas, paneles y menús abiertos siguen visibles encima durante el cambio de página.
- Movimiento suave en dashboard, analítica, perfil, agente y consola: cifras del dashboard con relevo, pestañas de analítica y paneles del agente que entran al cambiar, burbujas del chat que entran desde su lado con sus botones en cascada, autocompletado y atajos que entran y salen, filas del historial, por aprobar, registro, banco y aprendizaje con entrada y salida, ajustes del Stick que se despliegan y cruce al cambiar la foto de perfil.
- Cambio de página suave: la página anterior sale mientras entra la nueva, cruzadas (View Transitions de React), y el título de la barra superior cambia con el mismo cruce; también en la consola. En navegadores sin esa función la página nueva entra con su desvanecido de siempre.
- Más movimiento suave en los módulos: el mes del calendario entra desde el lado al que se avanzó y los eventos cruzan al filtrar; filas, tarjetas, propuestas, plantillas, áreas, equipos, invitaciones y notificaciones entran y salen; «Invitar» y el aviso de enlace manual se despliegan; las pestañas Redactar/Vista previa cruzan; las cifras del presupuesto y los contadores cambian con relevo, y el punto de «sin leer» se desvanece.
- En teléfono, el menú lateral sale deslizándose y el fondo oscurecido se desvanece al cerrarlo (con la X, Escape, clic fuera o al navegar). La consola usa el mismo cajón, con el foco bien llevado.
- El menú lateral se colapsa y expande sin brincos: la píldora activa sigue al ancho en el mismo cuadro, el logo y las opciones largas no saltan, el pie del menú se desvanece y reaparece con su nuevo arreglo, y los globos se deslizan de una opción a otra.
- Ventanas, panel lateral, ticket, menús desplegables, calendario de fecha, paneles de la cabecera y avisos tienen entrada y salida suaves: la salida termina aunque la pantalla las cierre, sale desde donde iba si se interrumpe, el fondo oscurecido no parpadea al pasar de una ventana a otra y el foco vuelve a su origen.
- Entrada y salida suaves dentro de los módulos: tarjetas del tablero, filas de la lista y del cronograma, proyectos, entregables y enlaces entran y salen (la salida termina antes de quitarlos), cruce al reordenar y al cambiar de pestaña, contadores con relevo y mensajes de error en línea que aparecen y se van con suavidad.
- Las pantallas ya no cargan de golpe: mientras llegan los datos muestran un esqueleto con la forma de su contenido (dashboard, tablas, tarjetas, calendario, tablero, comentarios, adjuntos, vistas previas, agente y consola) que aparta su espacio, se ve a los 300 ms y deja entrar el contenido con un desvanecido; las listas entran escalonadas. Solo en la primera carga, no en recargas de fondo.
- El menú lateral se colapsa con un clic en el logo o el nombre del sistema y se anima al cambiar de ancho.
- Menú lateral flotante: tarjeta oscura separada del borde, opción activa como píldora azul que se desliza al navegar, tarjeta del usuario abajo con «Cerrar sesión» y modo colapsado a solo íconos (con el nombre al pasar el mouse) que se recuerda. En teléfono es un cajón flotante que se cierra con la X, Escape, clic fuera o al navegar, con el foco bien llevado.
- Estándar del frontend documentado en `docs/estandar-frontend.md` (componentes, íconos, colores, movimiento, confirmaciones, menú y paneles).
- Tmo-T AI entiende sin IA las peticiones dichas completas y los datos sueltos: «agenda una reunión de planeación el jueves a las 4 virtual con todo el equipo» llega directo al resumen; «marca X como terminada», «pon X en proceso», «reasigna X a Luis», «avísale a Ana por correo que…», «¿qué tiene Luis?» y «¿qué tengo el jueves?» se atienden sin modelo. Al preguntar un dato entiende «alta», «virtual», «la segunda», «el otro», «la de por defecto», «sí/no» a avisar al líder, «en 2 semanas», «fin de mes», «a las 5» y títulos que empiezan con «ayuda» o «cómo».
- Las listas largas terminan con «¿Quieres que siga con las demás?» y los avisos con «¿Los marco como leídos?»; un «sí» basta. «Márcala como terminada la segunda» actúa sobre la lista que se acaba de mostrar.
- La consola de Tmo-T AI muestra «Caen a la IA» junto a «No entiende»: las frases que gastaron tokens, qué dato se estaba preguntando y cuánto tardó la IA y la cola del puente. `manage.py candidatos_banco --dias 30` lista lo mismo desde la terminal.
- Detalles de movimiento: barra de progreso al leer reportes y minutas largos, tarjetas del dashboard y secciones del detalle de proyecto que aparecen al hacer scroll, brillo suave en el micrófono mientras escucha, en el «pensando» del agente y en el punto de conectado del Stick, y un paralaje leve con el mouse en las pantallas de acceso.
- Los formularios guían mientras se llenan: cada campo se revisa al salir de él y se corrige en vivo después del primer error, con mensajes concretos («Te falta el final del dominio, por ejemplo gmail.com»); al enviar con errores el cursor va al primero; los requisitos de la contraseña se ven desde el inicio y se palomean mientras se escribe, y los botones ya no se deshabilitan sin explicar qué falta.
- El StickS3 saluda al encender con el nombre de su dueño y según la hora («¡Buenas tardes, Alexa! Aquí Tmo-T AI.»). El audio se genera en el servidor con Piper y queda guardado en el Stick, así suena aunque el servidor o la voz tarden; se vuelve a descargar solo si cambia el nombre, la cuenta vinculada o las frases.
- «Mis dispositivos» personaliza la pantalla del Stick (carita nueva «Consola», fondos oscuros y profundos con caritas claras, animaciones, hora en reposo y zona horaria) y lo actualiza por Wi-Fi con «Actualizar Stick» cuando hay firmware nuevo. El panel lateral del agente es más ancho y sus accesos, más altos.
- El instalador USB puede dejarle una red Wi-Fi al Stick y anota su versión de firmware; ya no menciona la red propia del Stick.
- «Instalar en un Stick nuevo» en «Mis dispositivos» (Chrome o Edge): con el Stick conectado por USB, la web instala MicroPython y el firmware de T-MO y lo liga a la cuenta sin código; el Wi-Fi se configura después en el Stick. El firmware ignora los valores de ejemplo de `secrets.py`, arranca con volumen 70 como el servidor y su pantalla de vinculación indica «Agente > Dispositivos».
- Desde «Mis dispositivos» se puede elegir a qué red Wi-Fi se conecta el Stick: se cambia en segundos y la usa primero al reconectarse; si no puede, vuelve a la conexión automática y la web lo avisa. La sección «Red Wi-Fi» ahora es un menú desplegable con botones para conectar, quitar y agregar, y el panel lateral del agente es más ancho.
- En «Mis dispositivos» se ve a qué red Wi-Fi está conectado el Stick y con qué señal, sin mostrar la IP, se puede elegir una red en específico o dejarlo en automático y quitar redes guardadas; las redes nuevas llegan por USB desde la computadora. Los cambios de volumen, carita y redes llegan al Stick en segundos en lugar de esperar hasta un minuto.
- Tmo-T AI no pierde el hilo: si pregunta un dato («¿De cuál proyecto?») y la persona hace otra consulta en medio («¿cuáles proyectos tengo?»), la pregunta queda guardada dos turnos más y la siguiente respuesta con el nombre del proyecto completa la petición original, sin IA. Si la consulta intermedia fue la lista de proyectos, la respuesta termina repitiendo la pregunta. Funciona igual en el chat web y en la voz del StickS3.
- Tmo-T AI saluda con el nombre de pila de la cuenta («¡Hola, Alexa! ¿En qué puedo ayudarte?», o «Buenas tardes, Alexa.» si se saluda según la hora). Reconoce más saludos («qué onda», «hola T-MO», «oye, hola asistente») sin IA y conserva la pregunta pendiente.
- El StickS3 se vincula desde la web sin terminal: muestra un código de 6 dígitos, la persona lo escribe en «Vincular dispositivo» y el Stick recibe su clave solo (una vez, sin guardarla en claro). La clave manual queda en «Opciones avanzadas».
- Ajustes del StickS3 desde la web: volumen de la voz y carita en pantalla (clásica, robot, gatito o minimal), que el Stick toma en su siguiente señal de conexión.
- El dictado del chat funciona en Firefox y en cualquier navegador que pueda grabar audio: la grabación se transcribe en el servidor con Whisper, en un proceso aparte que comparte la instalación, el modelo y el turno con la voz del StickS3, y solo regresa el texto para revisarlo antes de enviar. Si la voz del servidor no está disponible, se usa el reconocimiento del navegador.
- Los recordatorios de reuniones son un vigilante: el servicio `tmo-recordatorios` arranca una vez, duerme hasta el próximo aviso y lo despiertan los triggers de PostgreSQL (LISTEN/NOTIFY) cuando una reunión se crea, borra, reprograma, aprueba o rechaza. Antes de enviar vuelve a validar la reunión y la marca de enviado, solo avisa a participantes activos y revisa como mucho cada 15 minutos por si se perdió un aviso. Sustituye al timer que arrancaba Django cada minuto; `manage.py enviar_recordatorios --una-vez` hace una sola pasada para pruebas.
- Tmo-T AI usa qwen3:4b-instruct con contexto de 2048 y 3 hilos, igual que el otro servicio del Ollama local compartido. A los modelos que razonan (qwen3 híbrido) se les pide responder sin pensar y se quita el bloque `<think>` de la respuesta; la espera de la conexión directa se configura con `IA_ESPERA_WEB`.
- Actividades tiene cuatro vistas: tablero, lista ordenable, por responsable (carga y avance de cada integrante) y cronograma con barras del inicio a la fecha límite, porcentaje estimado y línea de hoy
- El StickS3 guarda varias redes Wi-Fi y se conecta a la de mejor señal; la laptop le pasa sus redes guardadas sin las de 5 GHz, que el ESP32-S3 no puede usar, y la red propia del Stick agrega redes sin borrar las anteriores. El puente tiene más margen para abrir la conexión segura.
- La voz del StickS3 corrige lo transcrito con el vocabulario de cada cuenta (nombres de sus proyectos e integrantes y modismos como «lana» o «quién jala») y usa el proyecto por defecto cuando es claro.
- El agente reconoce proyectos por nombre aproximado o incompleto («de inventario», «app alimentario») entre los que la cuenta puede ver, también al responder «¿De cuál proyecto?», sin usar la IA.
- Tmo-T AI responde por palabras clave antes de usar la IA: tolera errores de transcripción de una letra, palabras pegadas y muletillas, y pregunta con opciones cuando hay dos lecturas posibles.
- La voz del StickS3 se transcribe con el modelo base, ignora el silencio y descarta transcripciones repetitivas o poco confiables; ya no inventa peticiones con el ruido.
- Las frases parecidas que genera Ollama quedan «Por revisar» hasta que un administrador las aprueba en la consola.
- Los atajos y las frases aprendidas coinciden aunque cambien los espacios, y la voz manda menos historial a la IA para responder más rápido.
- El banco de memoria suma modismos mexicanos y habla coloquial (banco_modismos.yaml): unas 600 frases nuevas para atajos, 22 consultas nuevas, ejemplos para acciones y formas de decir «sí», «no» y «cancela», para que la IA quede como último recurso.
- El StickS3 deja trabajar al puente mientras espera la respuesta de una petición por voz, para que sus preguntas libres lleguen a la IA a tiempo.
- Tmo-T AI guarda las conversaciones por cuenta: se pueden retomar, renombrar y eliminar desde el historial del agente.
- Dictado por voz en el chat con el reconocimiento del navegador (Chrome o Edge); al servidor solo llega el texto y las palabras clave de los atajos se atienden al momento, sin IA.
- La IA del agente se pausa mientras dura un despliegue y el chat sigue en modo limitado.
- El ESP32 puente puede recibir por USB la red Wi-Fi activa de la laptop con `IoT/sincronizar_wifi.py`.
- Tmo-T AI aprende de las calificaciones: cada like en el chat o en la consola guarda la frase como atajo para todos (en acciones solo la intención, que sigue pidiendo confirmación); cada dislike pregunta qué se quería decir y aprende de la aclaración. Ollama genera frases parecidas cuando el puente está libre y la consola tiene una sección «Aprendizaje» para revisar y borrar lo aprendido.
- En el registro de preguntas de la consola, «Enseñar» le indica a Tmo-T AI con qué función responder una pregunta: se elige la rama (actividades, proyectos, reuniones, documentos…), la función y sus opciones; las acciones solo aprenden la intención. La respuesta fija del banco pasa al botón «Respuesta fija».
- Lo hablado con cada StickS3 se agrupa en el historial del agente en una conversación por día, con la fecha en el título.
- El puente del StickS3 empieza a atender aunque no obtenga la hora de internet, y la vuelve a pedir más tarde.
- El StickS3 muestra su estado en pantalla, ofrece su propia red de configuración y atiende peticiones por voz: el audio se transcribe en el servidor con un proceso que solo existe mientras dura cada petición.
- Consultas nuevas del agente: filtros, recuentos y sumas sobre los datos del proyecto, integrantes, invitaciones, objetivos y guías de uso según el rol.
- Opciones apagadas por defecto para conectar el chat web directo a Ollama (`IA_OLLAMA_URL`) o a OpenAI (`IA_PROVEEDOR_WEB`).

### Cambios
- La consola quedó más ordenada: la voz del Stick vive en el dashboard como una barra con las etapas de un turno, Enseñar muestra todas las funciones en una lista con buscador y nombres claros, y Conocimiento se analiza con un solo botón que explica sus resultados en frases simples y guarda los detalles técnicos en un apartado plegado.
- La extracción de conocimientos ahora aprende de las preguntas al agente y vive en la consola de Tmo-T AI (sección Conocimiento): predice qué preguntas necesitarán la IA con un árbol de decisión y agrupa los temas de los que más se pregunta con K-means, en un flujo de extraer, entrenar y ver resultados. Se quitó del menú de proyectos, junto con la regresión logística y la ruta `/api/analitica/dataset/`.
- El Stick confirma con lenguaje natural («Confirma», «sí quedo listo», «claro, sí, hazlo») y sigue tratando «sí, pero mejor el viernes» como corrección. Corrige transcripciones truncadas como «EME una nueva reunión» o «gíndame una nueva reunión» y ya no las confunde con una consulta.
- Cuando falta el proyecto, la pregunta incluye la acción («¿En qué proyecto quieres agendar la nueva reunión?») y, si se piden los proyectos, lee todos los válidos sin archivados. «Para qué proyecto» o «no lo recuerdo» muestran las opciones en vez de repetir la pregunta.
- El Stick ya no habla de la interfaz web: no pide «menú lateral» ni manda a Documentos, Proyectos o Por aprobar. Si una acción necesita proyecto, pregunta si quieres oír los proyectos y después pide el nombre; para crear o asignar actividades solo ofrece los proyectos donde eres líder. Las respuestas del chat web no cambian.
- El agente no crea reportes ni minutas en ningún canal: la persona las hace. Las consultas de documentos siguen disponibles.
- Los incidentes registrados sin evidencia dejan una notificación a quien los reportó y a los líderes del proyecto; un vigilante diario insiste hasta que se suba la evidencia. La evidencia vacía o en blanco se rechaza y no se puede borrar al editar.
- Las actividades sin pendientes responden «Por el momento no tienes actividades pendientes» en vez de «no hay actividades que coincidan».
- El Stick ya no se reinicia por fallos temporales de red: reconecta el Wi-Fi, espera con un tope de un minuto y registra `red_sin_servidor` / `red_recuperada`; solo el watchdog de 180 s reinicia si el firmware se cuelga de verdad. Los avisos `red_fallo` incluyen la etapa (`dns`, `tcp`, `tls`, `leer`, `escribir` o `http`).
- La batería se lee tres veces y se descarta si queda fuera de 3000–4500 mV; con USB o una lectura inválida no se muestra nivel. El saludo y la interfaz anotan `bateria_valida` y `bateria_mv` para distinguir una caída real de un error del PM1.
- Tmo-T AI ya no crea reportes ni minutas desde el chat: las consultas siguen disponibles y se puede preguntar qué minutas faltan, qué reportes hay hoy, esta semana, este mes, el mes pasado o en todos los proyectos. Para crear o editar documentos se usa la web. Las consultas de documentos recorren todos los proyectos visibles, no solo el del menú lateral.
- Las acciones validan cada dato en cuanto llega: una fecha, hora, prioridad o persona mal escrita se corrige en ese momento, sin esperar a que estén los demás campos. La conversación recuerda el proyecto elegido para las siguientes acciones y avisa una sola vez que lo usará; «cambia de proyecto» lo olvida.
- El chat acepta fechas y horas largas dichas por voz («25 de noviembre», «4 de la tarde») y el Stick las pronuncia igual («25 de noviembre», «4 de la tarde») en vez de leer «16:00» o «25 nov». El banco de preguntas suma variantes de reportes, minutas, actas, informes y conteos.
- Sin línea bajo la cabecera. «Mi perfil» ya no tiene scroll de página en escritorio: solo la lista «Mis proyectos» se desplaza.
- Paneles y ventanas como tarjeta flotante: radio de 24 px, 12 px de separación del borde y borde suave; el panel del Calendario ya no va pegado a la derecha y el detalle tipo ticket en teléfono deja margen. Las sombras con color fijo pasaron a variables.
- Confirmar una acción: «sí», «ok», «listo», «adelante» u «ok gracias» la confirman si el mensaje es solo eso; «sí, pero el martes» la corrige y «no, mejor a las 5» pregunta «¿La cambio a las 17:00?» antes de tocarla («no» la deja igual, «cancela» la cancela). Una consulta a mitad de una acción la conserva («Sigue pendiente: …») y el siguiente «sí» la confirma.
- Las listas largas del chat, además de «¿Quieres que siga con las demás?», ofrecen el botón «Ver todas en Actividades / Calendario / Notificaciones». El chat de la consola guarda su conversación como el chat principal (sin aparecer en su lista), para probar lo mismo que vive la persona.
- Una acción por confirmar dura 15 minutos también en las conversaciones guardadas; si venció, el «sí» avisa y la vuelve a preparar con los mismos datos. Si cambia el proyecto activo a la mitad, sigue con el proyecto donde empezó y lo dice una vez.
- Los mensajes de error explican qué hacer: «Ya hay una reunión («Revisión») el jueves a las 16:00. ¿A qué otra hora?», «Entendí … y eso ya pasó», el permiso nombra el proyecto y dónde sí lidera, y sin IA dice qué sigue funcionando. Las sugerencias usan el rol del proyecto activo.
- En la cola del puente de la IA, el chat va antes que la generación de frases parecidas, y a la IA se le manda solo el esquema de lo que falta.
- Barra de filtros única en todas las pantallas (componentes compartidos BarraFiltros, Interruptor, Busqueda y Alternar): a la izquierda qué ver y a la derecha buscar y cómo verlo; «Archivados» es un botón con ícono, y Notificaciones lleva sus filtros arriba
- Botones del encabezado con el mismo diseño e íconos en todas las pantallas; Proyectos usa el filtro tipo switch
- Calendario: mes y año se eligen en menús, las áreas (con su color) y los equipos se filtran en menús, y las reuniones propuestas pasan a un ícono con contador junto a «Agendar reunión»
- El tablero de Actividades ya no repite los contadores en sus columnas
- Filtros tipo switch: en Actividades, «Todas / Mis actividades» va junto a «Nueva actividad», el estado queda en botones fijos con contador y la prioridad en un menú con el diseño de la app; Incidentes, Reportes y Minutas usan el mismo switch
- Actividades deja más espacio a la vista: los indicadores pasan a contadores dentro de los filtros, y el estado y la prioridad se eligen en menús desplegables
- El detalle de una actividad ocupa el espacio del contenido sin recuadro de ventana, con «Volver a actividades» arriba
- En Tmo-T AI solo un líder crea, asigna o reasigna actividades: al pedirlo, el agente ofrece únicamente los proyectos que la cuenta lidera; un miembro ya no puede proponerlas y se le dice en qué proyectos sí puede, o que no lidera ninguno
- Respuestas más rápidas: a la IA local solo se le manda el último turno recortado, y la voz del Stick se transcribe con búsqueda directa.
- El StickS3 descarga completa la respuesta hablada antes de reproducirla baja el volumen de la bocina, la potencia del Wi-Fi y el brillo mientras habla: la voz ya no se corta y el Stick ya no se reinicia por caída de voltaje en respuestas largas. El audio de cada pregunta y respuesta se libera de su memoria al terminar, y el Stick guarda el motivo de cada arranque en /arranques.txt.
- Una pregunta del agente que queda sin responder vence a los 5 minutos, y una petición nueva reconocible (frase aprendida, atajo o palabras clave) la descarta; antes todo lo siguiente se tomaba como su respuesta. El proyecto se encuentra también dentro de una frase larga, y lo enseñado con errores de transcripción coincide de forma aproximada.
- Sin el ESP32 puente conectado, el chat web sigue abierto y atiende sin IA las consultas conocidas, guías y atajos.
- La caja del chat admite varias líneas con Shift+Enter.
- Filtros iguales en la consola y en Modelos: el registro de la consola usa la barra de filtros compartida, el tipo de modelo se elige con el switch, «Por revisar» es un botón con ícono, y las etiquetas del editor de documentos y de «Enseñar» pasan a switch chico
- Una sola zona para subir archivos (arrastrar o elegir, con borde punteado) en evidencias, archivos del proyecto, plantillas y «Tu trabajo» del detalle de una actividad, que alterna entre archivo y enlace con un switch; el switch ya no muestra contorno al hacer clic
- Íconos uniformes en las acciones (editar, eliminar, descargar, volver y quitar), todos de 16 px, y archivar o eliminar pide confirmación antes de aplicarse
- En el teléfono la barra de filtros deja las opciones en una sola fila que se desliza con el dedo (con un desvanecido en la orilla que avisa que hay más), los menús a todo lo ancho y la búsqueda con el switch de vista al final; la opción elegida se queda siempre a la vista

### Quitado
- El módulo Extracción de conocimientos del menú de proyectos, la regresión logística y la ruta `/api/analitica/dataset/`. El conocimiento ahora vive en la consola del agente, sección Conocimiento.

### Corregido
- El servicio de eventos de la oficina (`tmo-eventos`) usa el puerto 8012; antes chocaba con el controlador de oficinas en 8011 y se reiniciaba sin arrancar.
- La voz del Stick ya mide el tiempo del agente (antes la etapa «Agente» salía en 0 s).
- El StickS3 se recupera en uno o dos minutos cuando el servidor se reinicia durante un despliegue: rehace el Wi-Fi tras 3 errores de red seguidos y se reinicia tras 6, en lugar de quedarse varios minutos en «Sin conexión con T-MO».

## [0.15.1] - 2026-11-18

### Cambios
- El detalle de una actividad se muestra dentro de la página, en lugar de los indicadores, filtros y tablero, sin ventana flotante ni animación; al cerrarlo vuelve el tablero con los mismos filtros.

## [0.15.0] - 2026-11-18

### Cambios
- La aplicación adopta la paleta de la pantalla de acceso: azul #244CA5, azul marino #161A4B en el menú, morado #5A2D7C solo como acento puntual y lienzo lavanda claro #f0f1f7; tarjetas, indicadores y hojas de documentos en blanco.
- Menú lateral agrupado en secciones (General, Trabajo, Documentos, Gestión), separado del logo, con el proyecto activo al pie como dato informativo junto a la cuenta; cabecera más limpia y títulos de página con mejor jerarquía. La consola de Tmo-T AI sigue la misma línea.
- Componentes más limpios y sin ruido visual: botones tipo píldora, chips y etiquetas en tonos suaves, campos con foco claro, avisos y estados vacíos más sobrios.
- Encabezados de tablas y de las columnas del tablero con el mismo estándar que los días del calendario: fondo blanco, texto azul en mayúsculas y línea azul.
- Ventanas y detalle de actividad con cabecera blanca, título azul y botón de cerrar discreto.
- Proyectos: la tarjeta seleccionada se marca con un borde azul suave y al pasar el mouse se eleva solo la tarjeta.
- Panel de notificaciones con borde y sombra suave para despegarse del fondo, las no leídas con franja azul y el contador en rojo.

## [0.14.0] - 2026-11-18

### Cambios
- Los indicadores quedan solo en Dashboard, Actividades, Presupuesto e Inicio de la consola de Tmo-T AI, todos con fondo blanco; se quitan de Proyectos, Usuarios y equipos, Documentos, Notificaciones, Historial del agente, Analítica, Banco de respuestas y Registro de preguntas.
- Inicio de sesión, registro y verificación vuelven al diseño original: panel de marca curvo con degradado, campos redondos y su paleta propia.
- Minutas y reportes en tarjetas iguales como Proyectos: tres por fila en escritorio, dos hasta 1200 px y una en celular.
- Detalle de actividad a pantalla completa con margen de 16 px: datos en mosaicos dentro de un bloque blanco, «Tu trabajo» y comentarios en sus propias cajas.
- Usuarios y equipos vuelve a dos columnas: personas a la izquierda a todo el alto; áreas de trabajo y equipos apilados a la derecha.
- Agente inteligente siempre con los tres accesos compactos y el panel abierto (Historial por defecto).
- Calendario: la rejilla de días ocupa el ancho de la tarjeta con un margen lateral para que luzcan menos alargados, sin scroll.
- Vuelve el desenfoque del fondo al abrir una ventana modal.

### Correcciones
- Las hojas de documentos (minutas, reportes, visor de Word y PDF y evidencias) se ven en blanco; cada hoja de Word con un borde fino.

## [0.13.3] - 2026-11-18

### Cambios
- Tablas con encabezado limpio: texto azul en mayúsculas y línea inferior, sin relleno.
- Calendario con bordes definidos en cada día y el día actual resaltado en azul.
- Dashboard: las tarjetas de abajo se alinean con las de arriba.
- Proyectos: al pasar el mouse solo se marca el contorno en azul.

## [0.13.2] - 2026-11-18

### Cambios
- Fondo gris claro con mosaicos blancos para resaltar la información.
- Azul del menú sólido en iconos de indicadores, encabezados de tablas, columnas del tablero y ventanas; gris oscuro solo en botones secundarios y contadores.
- Proyectos en filas de tres tarjetas iguales.

## [0.13.1] - 2026-11-18

### Cambios
- Mosaicos blancos con borde definido y textos secundarios más oscuros para leer mejor la información.
- Indicadores del mismo tamaño en todos los módulos y sin relleno de gris oscuro.

## [0.13.0] - 2026-11-18

### Cambios
- Nuevo diseño minimalista y plano en todo el sistema: fondo blanco, menú azul y mosaicos en gris casi blanco, sin sombras ni degradados.
- Bento grid en todos los módulos, con indicadores con icono en las pantallas principales.
- Formularios, ventanas, tickets, paneles de detalle, confirmaciones, listas desplegables y pantallas de acceso con el mismo estilo.

## [0.12.2] - 2026-11-18

### Cambios
- Colores: azul principal un poco más oscuro y sólido, blanco y gris claro como secundarios y gris oscuro como acento, sin degradados.
- Dashboard y Proyectos en bento grid, con mosaicos de distintos tamaños sobre el diseño claro.

### Correcciones (fix)
- Responsividad de celular a pantallas 4K: indicadores sin textos encimados, cabecera y botones sin desbordes, tickets, historial y detalle de actividad legibles en anchos intermedios.

## [0.12.0] - 2026-11-13

### Cambios
- Reuniones virtuales: al agendar (o aprobar) una reunión virtual se crea el evento en el calendario de Google de `tmo.avisos@gmail.com` con su link de Meet, que queda guardado y visible para todos los participantes (botón «Unirse a la videollamada» en el calendario). Si Google falla, se puede pegar un link a mano y se prefiere el automático.
- Editar reunión: el creador o un líder pueden cambiar fecha, hora, participantes, notas y enlace; al moverla se actualiza el evento de Google, se avisa a los participantes («se reprogramó») y los recordatorios se re-envían con la nueva fecha.
- Recordatorios: 1 día antes, 1 hora antes y 15 minutos antes (reuniones presenciales y virtuales aprobadas) como notificación con enlace a la reunión, y a los 15 minutos además un correo con los datos y el link. Cada aviso sale una sola vez; los corre el servicio `tmo-recordatorios.timer` (cada minuto, `manage.py enviar_recordatorios`).
- Notificaciones de reunión: al hacer clic se abre el calendario en el día de esa reunión (`/calendario?reunion=<id>`).
- Google Calendar se autoriza una sola vez con `manage.py autorizar_google` (credenciales `GOOGLE_*` del `.env`; ver `deploy/backend.env.ejemplo`).

## [0.11.0] - 2026-11-13

### Nuevo
- Tmo-T AI valida primero tu rol antes de cualquier acción: si perteneces a algún proyecto y si eres líder o miembro en él.
  - Sin proyectos, o en un proyecto al que no perteneces, te lo dice de inmediato sin pedirte datos.
  - Lo que solo hace el líder (cambiar el estado de un incidente, consultar el presupuesto) se niega desde el inicio si eres miembro.
  - Como miembro, al asignar actividades o agendar reuniones te avisa desde la primera respuesta que quedará como propuesta para el líder.
- «¿Qué puedo hacer?» responde lo que puedes hacer en cada proyecto según tu rol, y «¿Puedo …?» (por ejemplo «¿puedo asignar actividades?») responde proyecto por proyecto.

## [0.10.0] - 2026-11-13

### Nuevo
- Consola de Tmo-T AI en `/consola`, solo para quien administra el agente (`manage.py admin_agente <correo>`):
  - Inicio: dashboard con preguntas, no entendidas, respuestas del banco y tiempo promedio; preguntas por día y por hora, cómo se resolvieron y lo que más no entiende.
  - Chat: el mismo agente con tus permisos; cada respuesta dice cómo se resolvió.
  - Banco de respuestas: respuestas fijas que el agente devuelve tal cual, sin IA (se activan, editan y eliminan), y las incluidas en el agente, que se pueden personalizar.
  - Registro de preguntas: cada mensaje del chat con su respuesta, vía, tiempo y tokens, con filtros; «Enseñar» crea la respuesta correcta en el banco.
- El chat del agente registra cada mensaje y cómo se resolvió.

## [0.9.9] - 2026-11-13

### Correcciones (fix)
- Agente: al responder lo que pregunta (por ejemplo «¿De cuál proyecto?»), toma la respuesta y sigue con el siguiente dato; antes repetía la misma pregunta. Elegir una de las opciones sugeridas se usa directo.

## [0.9.8] - 2026-11-13

### Correcciones (fix)
- Agente: «asigna la actividad», «asígnale una tarea a…» o «reasigna…» van directo a asignar actividad y pregunta los datos que faltan; antes a veces mostraba las actividades o respondía «Eso no lo puedo hacer», aunque en la ayuda dice que sí puede.
- Agente: si una petición corresponde a una acción y el modelo no llama la herramienta, el agente pregunta lo que falta en lugar de decir que no puede.

## [0.9.7] - 2026-11-12

### Cambios
- Crear y editar proyecto: objetivos y descripción vuelven a ocupar todo el ancho, uno debajo del otro, con todas las herramientas del editor visibles arriba.

## [0.9.6] - 2026-11-12

### Cambios
- KPI más grandes (más altas, cifra y etiqueta más grandes) en Dashboard, Actividades, Presupuesto y Extracción de conocimientos; ahí también pierden el texto de apoyo (queda al pasar el cursor).

## [0.9.5] - 2026-11-12

### Cambios
- Agente: «Mis dispositivos» se abre en el mismo panel que el historial y «Por aprobar», con un diseño nuevo (estado, última conexión y clave).
- Usuarios y equipos: las invitaciones pendientes pasan a un ícono junto a las notificaciones con su panel flotante (sin desenfoque); los equipos ocupan su lugar y se crean ahí mismo.
- KPI de Dashboard, Actividades y Presupuesto con el mismo alto, sin texto de apoyo y con una franja de color según su estado; el tablero del Dashboard llena el resto del contenido.
- Nueva actividad: si el responsable ya tiene área de trabajo, el área se pone sola y queda bloqueada.
- Minutas: la reunión va en su propia sección y se elige con un select (si ese día hay una sola disponible, se elige sola); la «Próxima reunión» se puede agendar o proponer en el calendario desde la minuta.
- Plantillas de reportes y minutas: el .docx se sube en una zona punteada (clic o arrastrar), como la evidencia de incidentes.
- Editar proyecto: vuelve el editor con formato (como Word) para objetivos y descripción, lado a lado; la pestaña de archivos y enlaces es compacta y no se desplaza.
- Historial del agente: los filtros quedan fijos y solo la lista se desplaza dentro de su tarjeta.
- Tickets de incidentes y presupuesto: encabezado en azul sólido y sin desplazamiento; la evidencia toma el alto disponible.

## [0.9.4] - 2026-11-12

### Cambios
- Agente: «Por aprobar» se abre en el mismo panel que el historial (se turnan el espacio) en lugar de una ventana.

## [0.9.3] - 2026-11-12

### Cambios
- La evidencia en los tickets de presupuesto e incidentes es una previsualización de alto fijo (imagen, PDF o Word); la completa se abre con «Ver completa», sin alargar el ticket.

## [0.9.2] - 2026-11-12

### Correcciones (fix)
- La evidencia recién subida en los formularios (gasto, incidente) se puede ver antes de guardar: clic en su nombre o en «Ver» abre la vista previa (imagen, PDF o Word; los demás se abren en otra pestaña).

## [0.9.1] - 2026-11-12

### Correcciones (fix)
- El agente crea actividades cuando se le pide «crear nueva actividad», «quiero hacer una nueva actividad» o «crea una tarea…» (antes respondía que no podía).

### Cambios
- Los datos de la web se actualizan solos cada minuto y al volver a la pestaña, sin recargar la página.
- La evidencia PDF o Word del ticket se ve en vista previa dentro del ticket, con «Ver completo», igual que las imágenes.

## [0.9.0] - 2026-11-12

### Nuevas funciones (feat)
- Salir de un proyecto requiere la aprobación del líder: el miembro pide su salida (`DELETE` sobre sí mismo responde 202 y avisa a los líderes) y el líder la aprueba o la rechaza en Usuarios y equipos (`POST api/proyectos/<id>/colaboradores/<usuario>/salida/` con `{aprobar}`); columna `salidaSolicitada` en `PROYECTO_MIEMBRO` y `salida_pendiente` en los proyectos.
- El resumen y las consultas de actividades del agente indican el proyecto de cada actividad y ofrecen botones para abrirla (`datos.enlaces`).
- La evidencia es obligatoria al reportar un incidente desde la web.

### Cambios
- Incidentes: el formulario pone el equipo según la actividad (sin poder cambiarlo) y cabe sin desplazarse; el ticket muestra la prioridad en el encabezado y destaca la evidencia (sin repetir lo de la tabla); quien reportó se muestra con su nombre (`reportado_por_nombre`).
- Presupuesto: indicadores más compactos, sin columna de evidencia; el ticket destaca la evidencia, sin categoría ni renglones repetidos.
- Mi perfil ocupa todo el ancho y ya no tiene «Cerrar sesión» arriba.
- Agente: la conversación se desplaza por dentro con la caja de texto siempre abajo; el historial se abre dentro del contenido (sin desenfoque) y el historial completo es una lista.
- Actividades: el tablero llena el alto de la pantalla y cada estado se desplaza por dentro.
- Entrega de actividades: «Agregar archivo» y «Agregar enlace» siempre visibles.
- Proyectos: objetivos y descripción se escriben en campos de texto sencillos (sin editor de documento) y el formulario es más compacto.

## [0.8.0] - 2026-11-12

### Nuevas funciones (feat)
- Archivar incidentes y gastos (solo el líder): botón de ícono en el detalle, en lugar de editar y eliminar. Los archivados salen de la lista y se ven con el filtro «Archivados», desde donde se desarchivan. Un gasto archivado sigue contando en el presupuesto. Rutas `POST api/incidentes/<id>/archivar/` y `POST api/gastos/<id>/archivar/` (`{archivado}`), y `?archivados=1` en sus listas; columna `archivado` en `INCIDENTE` y `GASTO`.

### Cambios
- El detalle (ticket) de incidentes y gastos mide lo mismo que la tabla de al lado; con muchos registros la tabla se desplaza por dentro con su encabezado fijo.
- Incidentes: la prioridad tiene su columna junto al estado (ya no va debajo del nombre).
- Sin los botones redundantes de los estados vacíos («Crear el primero», «Registrar el primero», «Reportar el primero», «Crear mi primer proyecto»); la acción ya está arriba. Extracción de conocimientos conserva el suyo.
- Los nombres entre comillas angulares («…») de notificaciones, mensajes del agente, avisos, confirmaciones y textos de ayuda se muestran en negritas y en el color de la marca, sin las comillas.

## [0.7.2] - 2026-11-12

### Correcciones (fix)
- El líder ya puede cambiar el estado del incidente desde su detalle: la lista de opciones del selector se dibuja sobre la página y ya no la recorta el contenedor.

### Cambios
- El detalle de incidentes y gastos ya no es una ventana: se abre a la derecha de la tabla, dentro del contenido, y la tabla se hace a un lado (en teléfono ocupa la pantalla). Diseño de tarjeta con divisiones punteadas, sin folio, sin código de barras y sin muescas.
- Incidentes: la prioridad va junto al estado y la fecha de la tabla en números.
- Presupuesto: en lugar de la gráfica «Por categoría», un filtro de categoría junto a la tabla de gastos.

## [0.7.1] - 2026-11-12

### Cambios
- Presupuesto: la categoría es una columna propia, la fecha va en números (12-11-2026) y «Ver ticket» (o el renglón) despliega a la derecha el gasto como ticket de compra: folio `GAS-0000`, monto, renglones, evidencia con vista previa y total.
- El ticket es un componente común (`componentes/Ticket.jsx`) para incidentes y gastos; en incidentes la fecha también va en números.

## [0.7.0] - 2026-11-12

### Nuevas funciones (feat)
- El detalle de un incidente se muestra como ticket: folio `INC-0000`, estado y prioridad en el encabezado, corte perforado, renglones con línea punteada (actividad, equipo, quién lo reportó y fecha) y pie con las acciones del líder.
- La evidencia del incidente se ve en el ticket: las imágenes en miniatura (se amplían al tocarlas), PDF y Word con vista previa y descarga, y los enlaces con su sitio y botón para abrirlos.
- Al reportar o editar un incidente la evidencia puede ser un archivo (captura, foto o documento) o un enlace.

### Cambios
- La tabla de incidentes ya no muestra la columna «Equipo» (se ve en el detalle).

## [0.6.0] - 2026-11-12

### Nuevas funciones (feat)
- Entrega de actividades como en un aula virtual («Tu trabajo»): los archivos se suben al elegirlos o arrastrarlos y quedan en la lista como borradores (también enlaces), cada uno con su ✕ para quitarlo; «Marcar como terminada» guarda todo y termina la actividad en una sola operación (`POST api/actividades/<id>/entregar/`, procedimiento `sp_entregar_actividad`). «Anular entrega» la regresa a «en proceso», y quien subió un entregable (o un líder) lo quita con `DELETE api/actividades/<id>/entregables/<entregable>/` mientras la actividad no esté terminada.
- Vista previa de archivos sin salir de la página: imágenes, PDF y Word (solo lectura); los demás se abren o se descargan.
- El detalle de una actividad ocupa todo el área de contenido, con los datos en tarjetas (etiqueta resaltada con ícono y valor en negritas).
- Las notificaciones de asignación, cambio de estado y vencimiento llevan a su actividad (`NOTIFICACION.enlace`); si es de otro proyecto, ese proyecto pasa a ser el activo.
- Evidencia de gastos como archivo o foto (o enlace), con vista previa en el detalle del gasto.
- Incidentes: solo el líder del proyecto los edita o elimina. Al reportar se eligen solo mis actividades sin terminar, y el equipo se toma del responsable de la actividad.
- Módulo «Mi perfil»: foto, nombre y apellidos, contraseña y mis proyectos con mi rol y su avance.
- Listas desplegables propias de la app (con buscador, colores y teclado) en lugar de las del navegador, y calendario de la app para las fechas de las actividades.

### Correcciones (fix)
- Las actividades no se pueden asignar en fechas anteriores a hoy (en la web y en la API); al editar se conserva la fecha pasada que ya tenía.
- El nombre largo del proyecto activo se acomoda dentro del menú lateral.
- Dashboard: «aviso a N días» sin «(configurable)».

## [0.5.0] - 2026-11-11

### Nuevas funciones (feat)
- Tmo-T AI: capa de tools (function calling) con una tool por intención: resumen al abrir el chat, consultar actividades, vencimientos y reuniones, leer y marcar avisos, listar plantillas, buscar personas, actividades y proyectos por nombre, consultar presupuesto y dashboard, y preparar asignaciones, cambios de estado, avisos o correos, reuniones, reportes, minutas, incidentes y su estado. Rutas `api/agente/tools/`, documentadas en Swagger (`agente-tools`) y en `docs/agent-tools.md`.
- Las acciones que modifican datos se preparan (validan y regresan un resumen) y se ejecutan solo con `confirmar_accion` tras el «sí» del usuario (tabla `ACCION_AGENTE`, 15 minutos). Lo que pide un miembro y solo puede hacer el líder queda como propuesta en «Por aprobar»; la reunión de un miembro nace propuesta.
- Respuestas compactas con códigos estables (`datos_faltantes`, `ambiguo`, `sin_permiso`, `no_encontrado`, `conflicto_horario`, `fecha_pasada`, `ya_asignada`, `funcion_distinta`, `sin_entregables`, `accion_vencida`, `correo_fallido`, `invalido`). Ante datos faltantes o nombres parecidos la tool no adivina: devuelve la pregunta o las opciones.
- Banco de memoria versionado (`agente/banco_memoria.yaml`) y tool `consultar_banco_memoria`, sin IA: campos y preguntas por intención, frases de ejemplo, preguntas frecuentes con respuesta fija, permisos por rol y textos de error.
- Chat de texto (`api/agente/chat/`) con la IA local del servidor (Ollama, variables `IA_MODELO` e `IA_CONTEXTO`). Confirmar, cancelar, repetir y «¿qué puedes hacer?» se atienden sin modelo, y al modelo solo se le mandan las tools de la intención reconocida. La pantalla del agente usa el chat: abre con el resumen de pendientes y avisos, y tiene botones «Sí» / «Cancelar» y de opciones.
- El agente solo funciona con un ESP32 puente vivo: el chat deja la petición en la cola `PUENTE_TRABAJO` y el ESP la lleva a la IA por `/puente-ia/` (Caddy, clave `IA_PUENTE_CLAVE`), con las rutas `api/dispositivo/puente/tomar/` y `entregar/`. Sin consultas del ESP en 30 s el agente responde `agente_inactivo` y la pantalla lo muestra deshabilitado. Firmware MicroPython del puente en `IoT/micropython/`; gunicorn corre con hilos para las esperas largas.
- Los miembros pueden enviar avisos o correos en emergencias (van como urgentes, con copia en la aplicación a los líderes del proyecto) y su dashboard muestra solo sus actividades: avance propio, estados, retrasadas y por vencer.
- La minuta se arma con los puntos clave de la reunión: el agente los pregunta y la IA redacta cada campo de la plantilla.
- Banco de preguntas y respuestas predefinidas y sugerencias en tiempo real (`atajos`, `dinamicas` y `siguientes` en el banco de memoria; ruta `api/agente/sugerencias/`). La web filtra mientras se escribe, sin pedir nada por tecla, y muestra los siguientes pasos de cada respuesta. Lo que se elige o se escribe igual a un atajo se atiende sin IA (0 tokens), incluidas sugerencias con datos del usuario como «Marca «X» como terminada».
- Modelo de la IA local: `qwen2.5:1.5b`, el mismo que usa el otro agente del servidor, para que Ollama no recargue al alternar.
- Plantilla por defecto de reportes y minutas (`PLANTILLA_DOCUMENTO.predeterminada`, una por tipo en general y por equipo), tipo de notificación `aviso` y peticiones al agente desde la web sin dispositivo (`PETICION_AGENTE.canal`, `parametros` y tokens de la IA).

## [0.4.1] - 2026-11-10

### Correcciones (fix)
- Crear la cuenta desde el enlace de una invitación ya la acepta: la persona entra directo al proyecto como miembro en vez de quedar «sin proyectos» con la invitación pendiente.

## [0.4.0] - 2026-11-10

### Nuevas funciones (feat)
- Agente: peticiones por voz por aprobar (el líder las aprueba o rechaza), historial con el estado y la respuesta del agente, y «Mi dispositivo» para vincular o desvincular el M5Stack S3.
- La API de peticiones incluye el nombre de quien hizo cada petición.
- Agente conectado al backend sin IA externa: un intérprete por reglas en español entiende «asigna <actividad> a <persona>», «agenda reunión … el <día> a las <hora>» y consultas de actividades, vencimientos, reuniones y avance. Las consultas se responden al momento; asignar y agendar esperan la aprobación del líder.
- Al aprobar una petición se ejecuta la acción: se reasigna la actividad o se crea la reunión ya aprobada. Si la fecha ya pasó, no se puede aprobar.
- Rutas del ESP32 (`api/dispositivo/conexion/` y `api/dispositivo/entrada/`) con la clave que se genera al vincular el dispositivo (columna `AGENTE.claveHash`). El estado pasa a desconectado tras 2 minutos sin señal.
- «Probar el agente» en la web, para usar el agente escribiendo mientras el dispositivo no está listo.
- Agente con aprobación por riesgo (columna `PETICION_AGENTE.riesgo` y estado `ejecutada`): las consultas, agendar reunión y lo que pide un líder se ejecutan al momento con los permisos de quien pide (la reunión de un miembro nace como propuesta y se aprueba en el calendario). Solo reasignar una actividad cuando lo pide un miembro es de alto riesgo y espera a que un líder la acepte o la deniegue.
- Pantalla del agente rediseñada: área central limpia con la casilla de petición y las respuestas de la sesión; botones de Historial (panel izquierdo con lo más reciente), Mis dispositivos (modal) y Por aprobar (modal con Aceptar / Denegar). Sin emoji en las respuestas.
- Página «Historial del agente» (`/agente/historial`) con filtros por estado, tipo, riesgo, persona, fechas y texto; la API de peticiones acepta esos filtros y `limite`.
- Reportes y minutas se pueden eliminar (su autor o un líder del proyecto), desde la lista, las tarjetas y la vista del documento. Al eliminar una minuta, su reunión queda libre para hacerle otra.
- Usuarios y equipos: «Personas del proyecto» ocupa todo el alto y el botón «Invitar» abre ahí mismo el correo y el área de trabajo; a la derecha, áreas e invitaciones pendientes, que ahora se pueden reenviar.

### Correcciones (fix)
- Una actividad solo se puede marcar como terminada si tiene al menos un entregable (`sp_cambiar_estado_actividad`); el responsable o un líder siguen siendo los únicos que cambian el estado. En la pantalla, «Terminada» queda desactivada con el motivo.
- Detalle de actividad en dos columnas (actividad y entregables | comentarios) para no tener que desplazarse.
- Si el correo de invitación no se puede enviar (sin SMTP o por un error), la invitación queda creada, no hay error 500 y el líder recibe el enlace para compartirlo a mano.

## [0.3.0] - 2026-11-06

### Nuevas funciones (feat)
- Presupuesto: resumen del proyecto activo (total, utilizado y disponible), tabla de gastos, totales por categoría, registro y detalle de gastos.
- Incidentes: filtros por estado, registro con el equipo preseleccionado y detalle; solo el líder cambia el estado.
- Versión de la app visible en el menú lateral.

### Correcciones (fix)
- `dev` vuelve al estado integrado tras la mezcla de la rama de Luis, que traía sin adaptar el commit de Elias: migraciones duplicadas, `proyectos.css` y reversiones.

### Mantenimiento (chore / docs)
- `CHANGELOG.md`, diagrama de ramas y versiones en el README y plantilla de Pull Request.
- Hook `commit-msg` que exige los prefijos del plan; `iniciar_proyecto.py` lo activa.
- `verificar.py`: revisa versiones, pruebas del backend, lint y build del frontend antes de integrar.

## [0.2.0] - 2026-11-04

### Nuevas funciones (feat)
- Proyectos: archivado, adjuntos (archivos y enlaces) con descarga, detalle, editor de texto enriquecido y campo de moneda.
- Áreas de trabajo por proyecto: cada persona tiene una; el líder las administra y se eligen al invitar.
- Equipos como grupos de personas; filtros por equipo y por área en Usuarios y equipos.
- Invitaciones siempre como miembro; registro, verificación de correo e invitaciones por correo.
- Calendario filtrado por área de trabajo; selector de fecha propio en formularios.
- Reportes y minutas con vista de lista o tarjetas.
- Validación de contraseñas parecidas a los datos personales.

### Correcciones (fix)
- Alertas de vencimiento sin duplicados según la hora local.

### Estilos (style)
- Ajustes visuales en el menú lateral, analítica y tablas.

### Documentación (docs)
- README con módulos, tecnologías, requisitos, inicio rápido y comandos.

## [0.1.0] - 2026-10-31

### Nuevas funciones (feat)
- Versión inicial del sistema: backend Django REST, frontend React y base de datos PostgreSQL con triggers, vistas y procedimientos.
- Módulos de proyectos y equipos, actividades, calendario y reuniones, documentos, minutas y reportes, incidentes, notificaciones, dashboard y analítica, usuarios y agente.

### Estilos (style)
- Acceso al agente junto al botón de perfil en la barra superior.

### Mantenimiento (chore)
- `iniciar_proyecto.py` prepara e inicia el proyecto localmente.
- Se quitan logos sin uso.

[0.19.0]: https://github.com/AlexaPm20/T-MO/compare/v0.18.0...v0.19.0
[0.18.0]: https://github.com/AlexaPm20/T-MO/compare/v0.17.1...v0.18.0
[0.17.1]: https://github.com/AlexaPm20/T-MO/compare/v0.17.0...v0.17.1
[0.17.0]: https://github.com/AlexaPm20/T-MO/compare/v0.16.2...v0.17.0
[0.16.2]: https://github.com/AlexaPm20/T-MO/compare/v0.16.1...v0.16.2
[0.16.1]: https://github.com/AlexaPm20/T-MO/compare/v0.16.0...v0.16.1
[0.16.0]: https://github.com/AlexaPm20/T-MO/compare/v0.15.1...v0.16.0
[0.3.0]: https://github.com/AlexaPm20/T-MO/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/AlexaPm20/T-MO/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/AlexaPm20/T-MO/releases/tag/v0.1.0
