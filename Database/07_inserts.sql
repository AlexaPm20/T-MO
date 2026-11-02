BEGIN;

-- ===================== Usuarios y catálogo =====================
INSERT INTO "USUARIO" ("id", "nombrePila", "priApe", "segApe", "correo", "password", "estado", "correoVerificado", "debeCambiarPassword") VALUES
  (1, 'Elías',    'Gómez',   NULL, 'elias@ut-tijuana.edu.mx',    'bcrypt_sha256$$2b$12$XZlcBi1wZad5mkl02sz7puuTHNwkTJRHXFEFCfMCLHBlGdGwU9.Ii', 'activo', TRUE, FALSE),
  (2, 'Luis',     'Morales', NULL, 'luis@ut-tijuana.edu.mx',     'bcrypt_sha256$$2b$12$XZlcBi1wZad5mkl02sz7puuTHNwkTJRHXFEFCfMCLHBlGdGwU9.Ii', 'activo', TRUE, FALSE),
  (3, 'Alexa',    'Pérez',   NULL, 'alexa@ut-tijuana.edu.mx',    'bcrypt_sha256$$2b$12$XZlcBi1wZad5mkl02sz7puuTHNwkTJRHXFEFCfMCLHBlGdGwU9.Ii', 'activo', TRUE, TRUE),
  (4, 'Mauricio', 'Romero',  NULL, 'mauricio@ut-tijuana.edu.mx', 'bcrypt_sha256$$2b$12$XZlcBi1wZad5mkl02sz7puuTHNwkTJRHXFEFCfMCLHBlGdGwU9.Ii', 'activo', TRUE, FALSE);

-- ===================== Proyectos y equipos =====================
INSERT INTO "PROYECTO" ("id", "nombre", "prioridad", "objetivos", "estado", "presupuesto", "fechaInicio", "fechaFin", "descripcion", "diasAlerta", "creadoPor") VALUES
  (1, 'App de inventario',     'alta',  'Controlar entradas y salidas del almacén en tiempo real.', 'en_proceso', 60000, '2026-09-01', '2026-12-15', 'Sistema web para el inventario del almacén.',      5, 1),
  (2, 'Sitio web del cliente', 'media', 'Publicar el sitio institucional del cliente.',             'pendiente',  25000, '2026-11-10', '2027-01-20', 'Sitio informativo con formulario de contacto.',    3, 1),
  (3, 'Manual de usuario',     'baja',  'Documentar la operación de la app de inventario.',         'en_pausa',    8000, '2026-09-15', '2026-10-30', 'Manual en PDF para el personal del almacén.',      5, 1),
  (4, 'Prototipo móvil',       'media', 'Validar el flujo de captura desde el celular.',            'completado', 15000, '2026-08-01', '2026-09-30', 'Prototipo navegable para pruebas con usuarios.',   5, 1),
  (5, 'Kiosco de consulta',    'baja',  'Consulta de existencias en tienda.',                       'cancelado',  12000, '2026-07-01', '2026-08-15', 'Cancelado por cambio de alcance del cliente.',     5, 1);

INSERT INTO "EQUIPO" ("id", "nombre", "proyectoId", "fechaRegistro") VALUES
  (1, 'Equipo de desarrollo',    1, '2026-09-01 09:00-07'),
  (2, 'Equipo de documentación', 3, '2026-09-15 09:00-07');

-- Áreas de trabajo de cada proyecto
INSERT INTO "FUNCION" ("id", "nombre", "color", "proyectoId") VALUES
  (1, 'Backend',      '#244CA5', 1),
  (2, 'Frontend',     '#5A2D7C', 1),
  (3, 'Contabilidad', '#21306D', 1),
  (4, 'Diseño',       '#B97612', 3),
  (5, 'Redacción',    '#2A8A68', 3);

-- Elías creó los proyectos y ya es su líder (trg_proyecto_lider); los demás entran como miembros de un área
INSERT INTO "PROYECTO_MIEMBRO" ("proyectoId", "usuarioId", "rol", "funcionId") VALUES
  (1, 2, 'miembro', 3), (1, 3, 'miembro', 2), (1, 4, 'miembro', 1),
  (3, 2, 'miembro', 5), (3, 3, 'miembro', 4);
UPDATE "PROYECTO_MIEMBRO" SET "funcionId" = 1 WHERE "proyectoId" = 1 AND "usuarioId" = 1;
UPDATE "PROYECTO_MIEMBRO" SET "funcionId" = 5 WHERE "proyectoId" = 3 AND "usuarioId" = 1;

INSERT INTO "USUARIO_EQUIPO" ("equipoId", "usuarioId") VALUES
  (1, 1), (1, 2), (1, 3), (1, 4),
  (2, 3), (2, 2);

-- ===================== Actividades =====================
INSERT INTO "ACTIVIDAD" ("id", "titulo", "descripcion", "fechaInicio", "fechaLimite", "fechaRegistro", "estado", "prioridad", "responsableId", "creadoPor", "proyectoId", "funcionId") VALUES
  (1, 'Diseñar modelo de datos',          'MR V4 y diccionario de datos.',             '2026-10-05', '2026-10-15', '2026-10-04 10:00-07', 'terminada',  'alta',    1, 1, 1, 1),
  (2, 'Endpoints de autenticación JWT',   'Login, refresh y cambio de contraseña.',    '2026-10-16', '2026-10-24', '2026-10-15 10:00-07', 'en_proceso', 'urgente', 1, 1, 1, 1),
  (3, 'Pantalla de inicio de sesión',     NULL,                                        '2026-10-18', '2026-10-26', '2026-10-17 10:00-07', 'en_proceso', 'alta',    3, 1, 1, 2),
  (4, 'Tablero de actividades',           'Kanban con vista de lista y filtros.',      '2026-10-17', '2026-10-29', '2026-10-16 10:00-07', 'en_proceso', 'media',   4, 1, 1, 2),
  (5, 'Registrar presupuesto inicial',    NULL,                                        '2026-10-22', '2026-10-28', '2026-10-21 10:00-07', 'pendiente',  'media',   2, 1, 1, 3),
  (6, 'Plantillas de minuta',             NULL,                                        '2026-10-23', '2026-10-30', '2026-10-21 10:00-07', 'pendiente',  'baja',    4, 1, 1, 2),
  (7, 'Conectar correo con el agente',    'Envío de notificaciones por SMTP.',         '2026-10-21', '2026-10-27', '2026-10-20 10:00-07', 'pendiente',  'alta',    1, 1, 1, 1),
  (8, 'Reporte de gastos de septiembre',  NULL,                                        '2026-10-01', '2026-10-12', '2026-09-30 10:00-07', 'terminada',  'baja',    2, 1, 1, 3),
  (9, 'Redactar capítulo de instalación', NULL,                                        '2026-10-10', '2026-10-25', '2026-10-09 10:00-07', 'en_proceso', 'media',   3, 1, 3, 4);

INSERT INTO "ENTREGABLE" ("nombre", "tipo", "url", "actividadId", "usuarioId", "fechaRegistro") VALUES
  ('MR PROYECTO V4',          'archivo', 'https://res.cloudinary.com/demo/raw/upload/mr-proyecto-v4.png',        1, 1, '2026-10-14 18:00-07'),
  ('Diccionario de datos',    'archivo', 'https://res.cloudinary.com/demo/raw/upload/diccionario-datos.pdf',     1, 1, '2026-10-15 12:00-07'),
  ('Colección de Postman',    'enlace',  'https://www.postman.com/',                                             2, 1, '2026-10-20 13:00-07'),
  ('Captura del tablero',     'archivo', 'https://res.cloudinary.com/demo/image/upload/tablero.png',             4, 4, '2026-10-21 16:00-07'),
  ('gastos-septiembre.pdf',   'archivo', 'https://res.cloudinary.com/demo/raw/upload/gastos-septiembre.pdf',     8, 2, '2026-10-12 11:00-07');

INSERT INTO "ARCHIVO_PROYECTO" ("nombre", "url", "proyectoId", "usuarioId") VALUES
  ('Contrato con el cliente.pdf', 'https://res.cloudinary.com/demo/raw/upload/contrato.pdf', 1, 1);

-- ===================== Plantillas, reportes y minutas =====================
INSERT INTO "PLANTILLA_DOCUMENTO" ("id", "nombre", "tipo", "creadoPor", "equipoId", "campos") VALUES
  (1, 'Minuta estándar', 'minuta',  NULL, NULL, '[{"clave":"asist","etiqueta":"Asistentes"},{"clave":"temas","etiqueta":"Temas tratados"},{"clave":"acu","etiqueta":"Acuerdos"},{"clave":"prox","etiqueta":"Próxima reunión"}]'),
  (2, 'Retrospectiva',   'minuta',  NULL, NULL, '[{"clave":"bien","etiqueta":"Qué salió bien"},{"clave":"mej","etiqueta":"Qué mejorar"},{"clave":"acc","etiqueta":"Acciones"}]'),
  (3, 'Avance semanal',  'reporte', NULL, NULL, '[{"clave":"res","etiqueta":"Resumen"},{"clave":"log","etiqueta":"Logros"},{"clave":"pend","etiqueta":"Pendientes"}]'),
  (4, 'Presupuesto',     'reporte', 1,    1,    '[{"clave":"res","etiqueta":"Resumen"},{"clave":"gas","etiqueta":"Gastos relevantes"},{"clave":"obs","etiqueta":"Observaciones"}]');

INSERT INTO "MINUTA" ("id", "nombre", "descripcion", "contenido", "fechaRegistro", "fechaInicio", "creadoPor", "equipoId", "plantillaDocumentoId") VALUES
  (1, 'Reunión de arranque', 'Alcance y reparto de módulos',
      '{"asist":"Elías, Luis, Alexa, Mauricio","temas":"<p>Alcance del proyecto y reparto de módulos.</p>","acu":"<ul><li>Cada responsable entrega su diseño el <b>20 de octubre</b>.</li><li>Luis registra el presupuesto inicial.</li></ul>","prox":"26 de octubre"}',
      '2026-10-12 12:00-07', '2026-10-12 10:00-07', 1, 1, 1),
  (2, 'Revisión de sprint 1', 'Balance del primer sprint',
      '{"bien":"<p>El tablero de actividades quedó listo.</p>","mej":"<p>Comunicar antes los bloqueos.</p>","acc":"<p>Mauricio documenta la API.</p>"}',
      '2026-10-19 13:00-07', '2026-10-19 11:00-07', 3, 1, 2);

INSERT INTO "REPORTE" ("id", "nombre", "descripcion", "contenido", "fechaRegistro", "creadoPor", "plantillaDocumentoId", "equipoId") VALUES
  (1, 'Avance semanal · semana 6', 'Estado del proyecto al 16 de octubre',
      '{"res":"<p>Avance general del <b>62%</b>.</p>","log":"<p>Modelo de datos y login terminados.</p>","pend":"<p>Conexión con correo.</p>"}',
      '2026-10-16 17:00-07', 4, 3, 1),
  (2, 'Gastos de septiembre', 'Resumen de gastos del mes',
      '{"res":"<p>Se usó el 36% del presupuesto.</p>","gas":"<p>Kit M5Stack y licencias.</p>","obs":"<p>Sin desviaciones.</p>"}',
      '2026-10-05 10:00-07', 2, 4, 1);

INSERT INTO "COMENTARIO" ("contenido", "usuarioId", "actividadId", "reporteId", "minutaId", "fechaRegistro") VALUES
  ('Queda aprobado el MR V4.',               1, 1,    NULL, NULL, '2026-10-15 13:00-07'),
  ('Revisa el avance antes del viernes.',    1, 2,    NULL, NULL, '2026-10-21 09:00-07'),
  ('Ya quedó el refresh token.',             4, 2,    NULL, NULL, '2026-10-22 16:00-07'),
  ('¿Agregamos la vista de lista?',          3, 4,    NULL, NULL, '2026-10-20 12:00-07'),
  ('Anoto los acuerdos en el calendario.',   2, NULL, NULL, 1,    '2026-10-12 13:00-07'),
  ('Buen avance, sigan así.',                1, NULL, 1,    NULL, '2026-10-17 09:00-07');

INSERT INTO "VISTA" ("usuarioId", "minutaId", "actividadId", "reporteId") VALUES
  (1, 1, NULL, NULL), (2, 1, NULL, NULL),
  (3, 2, NULL, NULL), (4, 2, NULL, NULL),
  (4, NULL, NULL, 1), (1, NULL, NULL, 1),
  (2, NULL, NULL, 2), (3, NULL, NULL, 2),
  (1, NULL, 2, NULL), (4, NULL, 2, NULL);

-- ===================== Presupuesto e incidentes =====================
INSERT INTO "GASTO" ("concepto", "categoria", "monto", "fechaGasto", "detalles", "evidencia", "proyectoId", "usuarioId") VALUES
  ('Hosting en Render',   'Hosting',   1200.00, '2026-10-12', NULL,                         'https://res.cloudinary.com/demo/image/upload/ticket-render.jpg',   1, 2),
  ('Dominio web',         'Servicios',  350.00, '2026-10-08', 'Registro por un año.',       'https://res.cloudinary.com/demo/image/upload/ticket-dominio.jpg',  1, 2),
  ('Kit M5Stack S3',      'Equipo',    4500.00, '2026-10-05', 'Dos dispositivos.',          'https://res.cloudinary.com/demo/image/upload/ticket-m5stack.jpg',  1, 1),
  ('Licencias de diseño', 'Software', 15550.00, '2026-10-02', NULL,                         'https://res.cloudinary.com/demo/image/upload/factura-licencias.jpg', 1, 2);

INSERT INTO "INCIDENTE" ("id", "nombre", "descripcion", "estado", "prioridad", "reportadoPor", "equipoId", "actividadId", "fechaRegistro") VALUES
  (1, 'Error al subir archivos grandes', 'Falla al adjuntar archivos de más de 10 MB.', 'abierto',     'alta',    3, 1, 4, '2026-10-20 11:00-07'),
  (2, 'No llega el correo de aviso',     'Las notificaciones no salen por SMTP.',       'en_atencion', 'urgente', 1, 1, 7, '2026-10-21 09:30-07'),
  (3, 'Texto cortado en minutas',        'La vista previa corta párrafos largos.',      'resuelto',    'baja',    4, 1, 6, '2026-10-18 15:00-07');

-- Los documentos de prueba no se han editado: su última actualización es su registro
UPDATE "REPORTE" SET "fechaActualizacion" = "fechaRegistro";
UPDATE "MINUTA"  SET "fechaActualizacion" = "fechaRegistro";

-- ===================== Reuniones =====================
INSERT INTO "REUNION" ("id", "titulo", "fecha", "hora", "modalidad", "notas", "proyectoId", "creadoPor") VALUES
  (1, 'Reunión de seguimiento',          '2026-10-23', '10:00', 'presencial', NULL,                          1, 1),
  (2, 'Entrega parcial al cliente',      '2026-10-30', '12:00', 'virtual',    'Demo del tablero y login.',   1, 1),
  (3, 'Revisión de sprint',              '2026-11-05', '09:00', 'presencial', NULL,                          1, 1),
  (4, 'Revisión de diseño de pantallas', '2026-10-28', '16:00', 'virtual',    'Revisar el prototipo.',       1, 3),
  (5, 'Reunión de arranque',             '2026-10-12', '10:00', 'presencial', 'Alcance y reparto de módulos.', 1, 1),
  (6, 'Revisión de sprint 1',            '2026-10-19', '11:00', 'presencial', NULL,                          1, 1);

INSERT INTO "USUARIO_REUNION" ("reunionId", "usuarioId") VALUES
  (1, 1), (1, 2), (1, 3), (1, 4),
  (2, 1), (2, 3),
  (3, 1), (3, 2), (3, 3), (3, 4),
  (4, 1), (4, 3), (4, 4),
  (5, 1), (5, 2), (5, 3), (5, 4),
  (6, 1), (6, 2), (6, 3), (6, 4);

-- ===================== Agente =====================
INSERT INTO "AGENTE" ("id", "nombre", "identificadorDispositivo", "estadoConexion", "ultimaConexion", "usuarioId") VALUES
  (1, 'M5Stack de Elías',    'M5S3-A4CF129B', 'conectado',    '2026-10-23 09:12-07', 1),
  (2, 'M5Stack de Mauricio', 'M5S3-7E01D2C4', 'desconectado', '2026-10-22 11:05-07', 4),
  (3, 'M5Stack de Luis',     'M5S3-55B0E91A', 'desconectado', '2026-10-21 13:20-07', 2);

INSERT INTO "PETICION_AGENTE" ("id", "tipo", "comando", "accion", "estado", "respuesta", "usuarioId", "agenteId", "actividadId", "reunionId", "fechaRegistro") VALUES
  (1, 'asignar_actividad', 'Asigna conectar correo con el agente a Mauricio',     'reasignar_actividad', 'pendiente',  NULL, 1, 1, 7,    NULL, '2026-10-23 09:12-07'),
  (2, 'agendar_reunion',   'Agenda reunión de seguimiento el viernes a las diez', 'crear_reunion',       'pendiente',  NULL, 4, 2, NULL, NULL, '2026-10-22 17:40-07'),
  (3, 'consultar',         '¿Qué actividades tengo para esta semana?',             'listar_actividades',  'respondida',
      'Tienes dos: Tablero de actividades (29 oct) y Plantillas de minuta (30 oct).',      4, 2, NULL, NULL, '2026-10-22 11:05-07'),
  (4, 'asignar_actividad', 'Asigna el reporte de gastos a Alexa',                  'reasignar_actividad', 'pendiente',  NULL, 2, 3, 8,    NULL, '2026-10-21 13:20-07');

CALL sp_resolver_peticion(4, 1, FALSE, 'No tienes permiso para asignar actividades.');

-- ===================== Módulo analítico =====================
INSERT INTO "EXTRACCION" ("id", "fuente", "fechaExtraccion", "tiposDatos", "estructura", "periodoInicio", "periodoFin", "cantidadRegistros", "usuarioId") VALUES
  (1, 'vw_dataset_actividades', '2026-10-22 20:00-07',
      '{"prioridad":"categórico","estado":"categórico","funcion":"categórico","duracionPlaneadaDias":"entero","comentarios":"entero","entregables":"entero","incidentes":"entero","cargaResponsable":"entero","vencida":"booleano"}',
      '{"formato":"csv","filas":"una por actividad","objetivo":"vencida"}',
      '2026-09-01', '2026-10-22', 9, 1);

INSERT INTO "CONJUNTO_DATOS" ("nombre", "tipo", "url", "cantidadRegistros", "extraccionId") VALUES
  ('actividades_entrenamiento', 'entrenamiento', 'https://res.cloudinary.com/demo/raw/upload/actividades_entrenamiento.csv', 7, 1),
  ('actividades_prueba',        'prueba',        'https://res.cloudinary.com/demo/raw/upload/actividades_prueba.csv',        2, 1);

UPDATE "NOTIFICACION" SET "leida" = TRUE WHERE "tipo" = 'asignacion' AND "usuarioId" IN (1, 2);

-- ===================== Secuencias =====================
DO $$
DECLARE t TEXT;
BEGIN
  FOR t IN SELECT c.relname FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid
            WHERE c.relkind = 'r' AND a.attname = 'id' AND a.attidentity <> ''
              AND c.relnamespace = 'public'::regnamespace LOOP
    EXECUTE format('SELECT setval(pg_get_serial_sequence(%L, ''id''), COALESCE((SELECT max("id") FROM %I), 0) + 1, false)',
                   format('%I', t), t);
  END LOOP;
END $$;

COMMIT;
