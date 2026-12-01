-- Solo los gastos aprobados consumen presupuesto. Los pendientes y rechazados se muestran aparte.
CREATE OR REPLACE FUNCTION fn_presupuesto_utilizado(p_proyecto BIGINT)
RETURNS NUMERIC(12,2) LANGUAGE sql STABLE AS $$
  SELECT COALESCE(SUM("monto"), 0)::NUMERIC(12,2)
    FROM "GASTO"
   WHERE "proyectoId" = p_proyecto AND "estado" = 'aprobado';
$$;

CREATE OR REPLACE FUNCTION fn_presupuesto_disponible(p_proyecto BIGINT)
RETURNS NUMERIC(12,2) LANGUAGE sql STABLE AS $$
  SELECT (p."presupuesto" - fn_presupuesto_utilizado(p."id"))::NUMERIC(12,2)
    FROM "PROYECTO" p WHERE p."id" = p_proyecto;
$$;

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
               FROM "GASTO"
              WHERE "estado" = 'aprobado'
              GROUP BY "proyectoId") g ON g."proyectoId" = p."id";

CREATE OR REPLACE VIEW vw_gastos_por_categoria AS
SELECT "proyectoId", "categoria", count(*) AS "gastos", SUM("monto")::NUMERIC(12,2) AS "total"
  FROM "GASTO"
 WHERE "estado" = 'aprobado'
 GROUP BY "proyectoId", "categoria";
