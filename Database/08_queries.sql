\echo '===== Parte 1: consultas ====='

\echo '--- Dashboard del proyecto 1'
SELECT "nombre", "actividades", "pendientes", "enProceso", "terminadas", "avance",
       "porVencer", "reunionesPorAprobar", "incidentesAbiertos", "presupuestoDisponible"
  FROM vw_dashboard_proyecto WHERE "proyectoId" = 1;

\echo '--- Carga de trabajo'
SELECT "usuario", "pendientes", "enProceso", "activas" FROM vw_carga_trabajo WHERE "proyectoId" = 1 ORDER BY "activas" DESC;

\echo '--- Presupuesto'
SELECT "proyecto", "presupuesto", "utilizado", "disponible", "porcentajeUtilizado" FROM vw_presupuesto_proyecto ORDER BY "proyectoId";

\echo '--- Próximas a vencer o vencidas'
SELECT "titulo", "responsable", "fechaLimite", "diasRestantes", "vencida" FROM vw_actividades_por_vencer ORDER BY "fechaLimite";

\echo '--- Tablero del proyecto 1 visto por Alexa (id 3): proyectos a los que tiene acceso'
SELECT p."id", p."nombre" FROM "PROYECTO" p WHERE fn_tiene_acceso_proyecto(3, p."id") ORDER BY p."id";

\echo '--- Calendario de octubre 2026'
SELECT "tipo", "fecha", "hora", "titulo", "etiqueta", "estado"
  FROM vw_calendario WHERE "proyectoId" = 1 AND "fecha" BETWEEN '2026-10-01' AND '2026-10-31' ORDER BY "fecha", "hora";

\echo '--- Documentos con comentarios y vistas'
SELECT "tipo", "nombre", "autor", "plantilla", "comentarios", "vistas" FROM vw_documentos ORDER BY "fechaRegistro";

\echo '--- Peticiones del agente pendientes'
SELECT "id", "tipo", "usuario", "comando" FROM vw_peticiones_pendientes;

\echo '--- Notificaciones sin leer por usuario'
SELECT fn_nombre_usuario("usuarioId") AS "usuario", "noLeidas" FROM vw_notificaciones_pendientes ORDER BY "usuarioId";

\echo '--- Dataset analítico'
SELECT * FROM vw_dataset_actividades ORDER BY "actividadId";

\echo '===== Parte 2: reglas que deben rechazarse ====='

\set QUIET on
CREATE OR REPLACE PROCEDURE pg_temp.debe_fallar(p_nombre TEXT, p_sql TEXT) LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE p_sql;
    RAISE NOTICE 'FALLA  %', p_nombre;
  EXCEPTION
    WHEN OTHERS THEN RAISE NOTICE 'OK     % → %', p_nombre, SQLERRM;
  END;
END $$;

BEGIN;
INSERT INTO "USUARIO" ("id","nombrePila","priApe","correo","password") VALUES (50,'Externo','Prueba','externo@ut.mx','x');
CALL pg_temp.debe_fallar('Actividad sin responsable',
  $q$UPDATE "ACTIVIDAD" SET "responsableId" = NULL WHERE "id" = 3$q$);
CALL pg_temp.debe_fallar('Responsable fuera del proyecto',
  $q$UPDATE "ACTIVIDAD" SET "responsableId" = 4 WHERE "id" = 9$q$);
CALL pg_temp.debe_fallar('Miembro crea actividad',
  $q$INSERT INTO "ACTIVIDAD" ("titulo","fechaInicio","fechaLimite","responsableId","creadoPor","proyectoId","funcionId") VALUES ('x','2026-10-01','2026-10-02',3,3,1,2)$q$);
CALL pg_temp.debe_fallar('Fecha límite antes del inicio',
  $q$UPDATE "ACTIVIDAD" SET "fechaLimite" = '2026-01-01' WHERE "id" = 3$q$);
CALL pg_temp.debe_fallar('Estado de actividad inválido',
  $q$UPDATE "ACTIVIDAD" SET "estado" = 'en revision' WHERE "id" = 3$q$);
CALL pg_temp.debe_fallar('Miembro crea proyecto',
  $q$INSERT INTO "PROYECTO" ("nombre","objetivos","fechaInicio","creadoPor") VALUES ('x','y','2026-10-01',2)$q$);
CALL pg_temp.debe_fallar('Correo duplicado con mayúsculas',
  $q$INSERT INTO "USUARIO" ("nombrePila","priApe","correo","password") VALUES ('a','b','ELIAS@ut-tijuana.edu.mx','x')$q$);
CALL pg_temp.debe_fallar('Desactivar al último líder',
  $q$UPDATE "USUARIO" SET "estado" = 'inactivo' WHERE "id" = 1$q$);
CALL pg_temp.debe_fallar('Comentario sin destino',
  $q$INSERT INTO "COMENTARIO" ("contenido","usuarioId") VALUES ('hola',1)$q$);
CALL pg_temp.debe_fallar('Comentario en dos documentos',
  $q$INSERT INTO "COMENTARIO" ("contenido","usuarioId","actividadId","minutaId") VALUES ('hola',1,1,1)$q$);
CALL pg_temp.debe_fallar('Vista repetida',
  $q$INSERT INTO "VISTA" ("usuarioId","minutaId") VALUES (1,1)$q$);
CALL pg_temp.debe_fallar('Entregable de quien no es responsable',
  $q$INSERT INTO "ENTREGABLE" ("nombre","tipo","url","actividadId","usuarioId") VALUES ('x','enlace','https://a.b',3,4)$q$);
CALL pg_temp.debe_fallar('Gasto sin evidencia',
  $q$INSERT INTO "GASTO" ("concepto","categoria","monto","fechaGasto","evidencia","proyectoId","usuarioId") VALUES ('x','Otros',10,'2026-10-01',NULL,1,1)$q$);
CALL pg_temp.debe_fallar('Gasto con monto cero',
  $q$INSERT INTO "GASTO" ("concepto","categoria","monto","fechaGasto","evidencia","proyectoId","usuarioId") VALUES ('x','Otros',0,'2026-10-01','https://a.b',1,1)$q$);
CALL pg_temp.debe_fallar('Minuta con plantilla de reporte',
  $q$INSERT INTO "MINUTA" ("nombre","contenido","creadoPor","equipoId","plantillaDocumentoId") VALUES ('x','{}',1,1,3)$q$);
CALL pg_temp.debe_fallar('Contenido con campo inexistente',
  $q$UPDATE "MINUTA" SET "contenido" = '{"inventado":"x"}' WHERE "id" = 1$q$);
CALL pg_temp.debe_fallar('Miembro crea plantilla',
  $q$INSERT INTO "PLANTILLA_DOCUMENTO" ("nombre","tipo","creadoPor","campos") VALUES ('x','minuta',3,'[{"clave":"a","etiqueta":"A"}]')$q$);
CALL pg_temp.debe_fallar('Incidente con actividad de otro proyecto',
  $q$INSERT INTO "INCIDENTE" ("nombre","descripcion","reportadoPor","equipoId","actividadId") VALUES ('x','y',3,1,9)$q$);
CALL pg_temp.debe_fallar('Cambiar una reunión ya aprobada',
  $q$UPDATE "REUNION" SET "estado" = 'rechazada' WHERE "id" = 1$q$);
CALL pg_temp.debe_fallar('Participante ajeno al proyecto',
  $q$INSERT INTO "USUARIO_REUNION" ("reunionId","usuarioId") VALUES (1, 50)$q$);
CALL pg_temp.debe_fallar('Usuario sin equipo comenta',
  $q$INSERT INTO "COMENTARIO" ("contenido","usuarioId","actividadId") VALUES ('hola',50,1)$q$);
CALL pg_temp.debe_fallar('Miembro aprueba reunión',
  $q$CALL sp_aprobar_reunion(4, 3, TRUE)$q$);
CALL pg_temp.debe_fallar('Miembro cambia estado de incidente',
  $q$CALL sp_cambiar_estado_incidente(1, 3, 'resuelto')$q$);
CALL pg_temp.debe_fallar('Miembro cambia estado de actividad ajena',
  $q$CALL sp_cambiar_estado_actividad(2, 3, 'terminada')$q$);
CALL pg_temp.debe_fallar('Miembro borra comentario ajeno',
  $q$CALL sp_eliminar_comentario(1, 3)$q$);
CALL pg_temp.debe_fallar('Segundo dispositivo para el mismo usuario',
  $q$INSERT INTO "AGENTE" ("nombre","identificadorDispositivo","usuarioId") VALUES ('x','M5S3-NUEVO',1)$q$);
CALL pg_temp.debe_fallar('Petición con dispositivo ajeno',
  $q$INSERT INTO "PETICION_AGENTE" ("tipo","comando","usuarioId","agenteId") VALUES ('consultar','hola',3,1)$q$);
CALL pg_temp.debe_fallar('Asignación por agente sin aprobación',
  $q$INSERT INTO "PETICION_AGENTE" ("tipo","comando","estado","usuarioId","agenteId") VALUES ('asignar_actividad','x','aprobada',1,1)$q$);
CALL pg_temp.debe_fallar('Resolver dos veces una petición',
  $q$CALL sp_resolver_peticion(4, 1, TRUE)$q$);
CALL pg_temp.debe_fallar('Color de función inválido',
  $q$INSERT INTO "FUNCION" ("nombre","color","proyectoId") VALUES ('QA','azul',1)$q$);
ROLLBACK;
\set QUIET off

\echo '===== Parte 3: flujos que deben funcionar (se revierten) ====='
BEGIN;
\echo '--- El líder aprueba la reunión propuesta: se notifica al autor y a los participantes'
CALL sp_aprobar_reunion(4, 1, TRUE);
SELECT fn_nombre_usuario("usuarioId") AS "usuario", "mensaje" FROM "NOTIFICACION"
 WHERE "tipo" = 'reunion' AND "mensaje" LIKE '%diseño de pantallas%' ORDER BY "id";

\echo '--- Alexa (responsable) termina su actividad: se notifica al líder'
CALL sp_cambiar_estado_actividad(3, 3, 'terminada');
SELECT "mensaje" FROM "NOTIFICACION" WHERE "tipo" = 'cambio_estado' AND "usuarioId" = 1 ORDER BY "id" DESC LIMIT 1;

\echo '--- Alertas de vencimiento (dos llamadas no duplican avisos)'
CALL sp_generar_alertas_vencimiento();
CALL sp_generar_alertas_vencimiento();
SELECT fn_nombre_usuario("usuarioId") AS "usuario", "mensaje" FROM "NOTIFICACION" WHERE "tipo" = 'vencimiento' ORDER BY "id";

\echo '--- Registrar la misma vista dos veces no duplica'
CALL sp_registrar_vista(2, p_reporte => 1);
CALL sp_registrar_vista(2, p_reporte => 1);
SELECT count(*) AS "vistasReporte1" FROM "VISTA" WHERE "reporteId" = 1;
ROLLBACK;
