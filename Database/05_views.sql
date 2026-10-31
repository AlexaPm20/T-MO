BEGIN;

CREATE OR REPLACE VIEW vw_miembros_proyecto AS
SELECT e."proyectoId",
       e."id"        AS "equipoId",
       e."nombre"    AS "equipo",
       u."id"        AS "usuarioId",
       fn_nombre_usuario(u."id") AS "usuario",
       u."correo",
       u."rol",
       u."estado",
       f."id"        AS "funcionId",
       f."nombre"    AS "funcion",
       f."color"     AS "funcionColor"
  FROM "USUARIO_EQUIPO" ue
  JOIN "EQUIPO"  e ON e."id" = ue."equipoId"
  JOIN "USUARIO" u ON u."id" = ue."usuarioId"
  JOIN "FUNCION" f ON f."id" = ue."funcionId";

CREATE OR REPLACE VIEW vw_actividades AS
SELECT a."id",
       a."proyectoId",
       p."nombre"     AS "proyecto",
       a."titulo",
       a."descripcion",
       a."estado",
       a."prioridad",
       a."fechaInicio",
       a."fechaLimite",
       a."fechaLimite" - CURRENT_DATE AS "diasRestantes",
       a."responsableId",
       fn_nombre_usuario(a."responsableId") AS "responsable",
       a."funcionId",
       f."nombre"     AS "funcion",
       f."color"      AS "funcionColor",
       a."creadoPor",
       (SELECT count(*) FROM "COMENTARIO" c WHERE c."actividadId" = a."id") AS "comentarios",
       (SELECT count(*) FROM "ENTREGABLE" en WHERE en."actividadId" = a."id") AS "entregables"
  FROM "ACTIVIDAD" a
  JOIN "PROYECTO" p ON p."id" = a."proyectoId"
  JOIN "FUNCION"  f ON f."id" = a."funcionId";

CREATE OR REPLACE VIEW vw_actividades_por_vencer AS
SELECT v.*,
       p."diasAlerta",
       (v."diasRestantes" < 0) AS "vencida"
  FROM vw_actividades v
  JOIN "PROYECTO" p ON p."id" = v."proyectoId"
 WHERE v."estado" <> 'terminada'
   AND v."diasRestantes" <= p."diasAlerta";

CREATE OR REPLACE VIEW vw_presupuesto_proyecto AS
SELECT p."id"          AS "proyectoId",
       p."nombre"      AS "proyecto",
       p."presupuesto",
       COALESCE(g."utilizado", 0)::NUMERIC(12,2)                   AS "utilizado",
       (p."presupuesto" - COALESCE(g."utilizado", 0))::NUMERIC(12,2) AS "disponible",
       CASE WHEN p."presupuesto" > 0
            THEN ROUND(100.0 * COALESCE(g."utilizado", 0) / p."presupuesto", 2)
            ELSE 0 END AS "porcentajeUtilizado",
       COALESCE(g."gastos", 0) AS "gastos"
  FROM "PROYECTO" p
  LEFT JOIN (SELECT "proyectoId", SUM("monto") AS "utilizado", count(*) AS "gastos"
               FROM "GASTO" GROUP BY "proyectoId") g ON g."proyectoId" = p."id";

CREATE OR REPLACE VIEW vw_gastos_por_categoria AS
SELECT "proyectoId", "categoria", count(*) AS "gastos", SUM("monto")::NUMERIC(12,2) AS "total"
  FROM "GASTO"
 GROUP BY "proyectoId", "categoria";

CREATE OR REPLACE VIEW vw_dashboard_proyecto AS
SELECT p."id" AS "proyectoId",
       p."nombre",
       p."estado",
       p."prioridad",
       p."diasAlerta",
       count(a."id")                                         AS "actividades",
       count(a."id") FILTER (WHERE a."estado" = 'pendiente')  AS "pendientes",
       count(a."id") FILTER (WHERE a."estado" = 'en_proceso') AS "enProceso",
       count(a."id") FILTER (WHERE a."estado" = 'terminada')  AS "terminadas",
       fn_avance_proyecto(p."id")                            AS "avance",
       (SELECT count(*) FROM vw_actividades_por_vencer pv WHERE pv."proyectoId" = p."id") AS "porVencer",
       (SELECT count(*) FROM "REUNION" r WHERE r."proyectoId" = p."id" AND r."estado" = 'propuesta') AS "reunionesPorAprobar",
       (SELECT count(*) FROM "INCIDENTE" i JOIN "EQUIPO" e ON e."id" = i."equipoId"
         WHERE e."proyectoId" = p."id" AND i."estado" <> 'resuelto') AS "incidentesAbiertos",
       fn_presupuesto_disponible(p."id") AS "presupuestoDisponible"
  FROM "PROYECTO" p
  LEFT JOIN "ACTIVIDAD" a ON a."proyectoId" = p."id"
 GROUP BY p."id";

CREATE OR REPLACE VIEW vw_carga_trabajo AS
SELECT m."proyectoId",
       m."usuarioId",
       m."usuario",
       count(a."id") FILTER (WHERE a."estado" = 'pendiente')  AS "pendientes",
       count(a."id") FILTER (WHERE a."estado" = 'en_proceso') AS "enProceso",
       count(a."id") FILTER (WHERE a."estado" <> 'terminada') AS "activas"
  FROM (SELECT DISTINCT "proyectoId", "usuarioId", "usuario" FROM vw_miembros_proyecto) m
  LEFT JOIN "ACTIVIDAD" a ON a."proyectoId" = m."proyectoId" AND a."responsableId" = m."usuarioId"
 GROUP BY m."proyectoId", m."usuarioId", m."usuario";

CREATE OR REPLACE VIEW vw_calendario AS
SELECT 'actividad'         AS "tipo",
       a."id",
       a."proyectoId",
       a."titulo",
       a."fechaLimite"     AS "fecha",
       NULL::TIME          AS "hora",
       a."fechaInicio",
       f."nombre"          AS "etiqueta",
       f."color",
       a."estado"
  FROM "ACTIVIDAD" a
  JOIN "FUNCION" f ON f."id" = a."funcionId"
UNION ALL
SELECT 'reunion',
       r."id",
       r."proyectoId",
       r."titulo",
       r."fecha",
       r."hora",
       NULL::DATE,
       'Reunión',
       '#2a8a68',
       r."estado"
  FROM "REUNION" r
 WHERE r."estado" <> 'rechazada';

CREATE OR REPLACE VIEW vw_reuniones AS
SELECT r.*,
       fn_nombre_usuario(r."creadoPor") AS "autor",
       COALESCE(array_agg(ur."usuarioId" ORDER BY ur."usuarioId") FILTER (WHERE ur."usuarioId" IS NOT NULL), '{}') AS "participantes"
  FROM "REUNION" r
  LEFT JOIN "USUARIO_REUNION" ur ON ur."reunionId" = r."id"
 GROUP BY r."id";

CREATE OR REPLACE VIEW vw_incidentes AS
SELECT i."id",
       e."proyectoId",
       i."equipoId",
       i."nombre",
       i."descripcion",
       i."estado",
       i."prioridad",
       i."fechaRegistro",
       i."evidencia",
       i."actividadId",
       a."titulo" AS "actividad",
       i."reportadoPor",
       fn_nombre_usuario(i."reportadoPor") AS "reporta"
  FROM "INCIDENTE" i
  JOIN "EQUIPO"    e ON e."id" = i."equipoId"
  JOIN "ACTIVIDAD" a ON a."id" = i."actividadId";

CREATE OR REPLACE VIEW vw_documentos AS
SELECT 'reporte' AS "tipo", d."id", e."proyectoId", d."equipoId", d."nombre", d."descripcion",
       d."fechaRegistro", d."creadoPor", fn_nombre_usuario(d."creadoPor") AS "autor",
       pd."nombre" AS "plantilla",
       (SELECT count(*) FROM "COMENTARIO" c WHERE c."reporteId" = d."id") AS "comentarios",
       (SELECT count(*) FROM "VISTA" v WHERE v."reporteId" = d."id")      AS "vistas"
  FROM "REPORTE" d
  JOIN "EQUIPO" e ON e."id" = d."equipoId"
  JOIN "PLANTILLA_DOCUMENTO" pd ON pd."id" = d."plantillaDocumentoId"
UNION ALL
SELECT 'minuta', d."id", e."proyectoId", d."equipoId", d."nombre", d."descripcion",
       d."fechaRegistro", d."creadoPor", fn_nombre_usuario(d."creadoPor"),
       pd."nombre",
       (SELECT count(*) FROM "COMENTARIO" c WHERE c."minutaId" = d."id"),
       (SELECT count(*) FROM "VISTA" v WHERE v."minutaId" = d."id")
  FROM "MINUTA" d
  JOIN "EQUIPO" e ON e."id" = d."equipoId"
  JOIN "PLANTILLA_DOCUMENTO" pd ON pd."id" = d."plantillaDocumentoId";

CREATE OR REPLACE VIEW vw_peticiones_pendientes AS
SELECT pa."id", pa."fechaRegistro", pa."tipo", pa."comando", pa."accion",
       pa."usuarioId", fn_nombre_usuario(pa."usuarioId") AS "usuario",
       pa."actividadId", pa."reunionId", ag."nombre" AS "dispositivo"
  FROM "PETICION_AGENTE" pa
  JOIN "AGENTE" ag ON ag."id" = pa."agenteId"
 WHERE pa."estado" = 'pendiente';

CREATE OR REPLACE VIEW vw_notificaciones_pendientes AS
SELECT "usuarioId", count(*) AS "noLeidas", max("fechaRegistro") AS "ultima"
  FROM "NOTIFICACION"
 WHERE NOT "leida" AND "canal" = 'app'
 GROUP BY "usuarioId";

CREATE OR REPLACE VIEW vw_dataset_actividades AS
SELECT a."id"                                   AS "actividadId",
       a."proyectoId",
       p."prioridad"                            AS "prioridadProyecto",
       p."estado"                               AS "estadoProyecto",
       f."nombre"                               AS "funcion",
       a."prioridad",
       a."estado",
       a."responsableId",
       a."fechaLimite" - a."fechaInicio"        AS "duracionPlaneadaDias",
       (a."fechaRegistro"::DATE - p."fechaInicio") AS "diaDelProyecto",
       (SELECT count(*) FROM "COMENTARIO" c WHERE c."actividadId" = a."id") AS "comentarios",
       (SELECT count(*) FROM "ENTREGABLE" e WHERE e."actividadId" = a."id") AS "entregables",
       (SELECT count(*) FROM "INCIDENTE"  i WHERE i."actividadId" = a."id") AS "incidentes",
       (SELECT count(*) FROM "ACTIVIDAD" o
         WHERE o."responsableId" = a."responsableId" AND o."estado" <> 'terminada') AS "cargaResponsable",
       (a."estado" <> 'terminada' AND a."fechaLimite" < CURRENT_DATE) AS "vencida"
  FROM "ACTIVIDAD" a
  JOIN "PROYECTO" p ON p."id" = a."proyectoId"
  JOIN "FUNCION"  f ON f."id" = a."funcionId";

COMMIT;
