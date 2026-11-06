BEGIN;

CREATE OR REPLACE FUNCTION fn_es_lider_proyecto(p_usuario BIGINT, p_proyecto BIGINT)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM "PROYECTO_MIEMBRO" pm JOIN "USUARIO" u ON u."id" = pm."usuarioId"
     WHERE pm."usuarioId" = p_usuario AND pm."proyectoId" = p_proyecto
       AND pm."rol" = 'lider' AND u."estado" = 'activo');
$$;

-- Lidera al menos un proyecto (plantillas generales, analítica y agente)
CREATE OR REPLACE FUNCTION fn_es_lider(p_usuario BIGINT)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM "PROYECTO_MIEMBRO" pm JOIN "USUARIO" u ON u."id" = pm."usuarioId"
     WHERE pm."usuarioId" = p_usuario AND pm."rol" = 'lider' AND u."estado" = 'activo');
$$;

CREATE OR REPLACE FUNCTION fn_usuario_activo(p_usuario BIGINT)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM "USUARIO" WHERE "id" = p_usuario AND "estado" = 'activo');
$$;

CREATE OR REPLACE FUNCTION fn_pertenece_proyecto(p_usuario BIGINT, p_proyecto BIGINT)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM "PROYECTO_MIEMBRO" WHERE "usuarioId" = p_usuario AND "proyectoId" = p_proyecto);
$$;

CREATE OR REPLACE FUNCTION fn_tiene_acceso_proyecto(p_usuario BIGINT, p_proyecto BIGINT)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT fn_usuario_activo(p_usuario) AND fn_pertenece_proyecto(p_usuario, p_proyecto);
$$;

-- El líder comparte con el usuario algún proyecto que él lidera
CREATE OR REPLACE FUNCTION fn_lidera_a(p_lider BIGINT, p_usuario BIGINT)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM "PROYECTO_MIEMBRO" l JOIN "PROYECTO_MIEMBRO" m ON m."proyectoId" = l."proyectoId"
     WHERE l."usuarioId" = p_lider AND l."rol" = 'lider' AND m."usuarioId" = p_usuario)
    AND fn_usuario_activo(p_lider);
$$;

CREATE OR REPLACE FUNCTION fn_proyecto_de_equipo(p_equipo BIGINT)
RETURNS BIGINT LANGUAGE sql STABLE AS $$
  SELECT "proyectoId" FROM "EQUIPO" WHERE "id" = p_equipo;
$$;

CREATE OR REPLACE FUNCTION fn_nombre_usuario(p_usuario BIGINT)
RETURNS TEXT LANGUAGE sql STABLE AS $$
  SELECT "nombrePila" || ' ' || "priApe" FROM "USUARIO" WHERE "id" = p_usuario;
$$;

CREATE OR REPLACE FUNCTION fn_presupuesto_utilizado(p_proyecto BIGINT)
RETURNS NUMERIC(12,2) LANGUAGE sql STABLE AS $$
  SELECT COALESCE(SUM("monto"), 0)::NUMERIC(12,2) FROM "GASTO" WHERE "proyectoId" = p_proyecto;
$$;

CREATE OR REPLACE FUNCTION fn_presupuesto_disponible(p_proyecto BIGINT)
RETURNS NUMERIC(12,2) LANGUAGE sql STABLE AS $$
  SELECT (p."presupuesto" - fn_presupuesto_utilizado(p."id"))::NUMERIC(12,2)
    FROM "PROYECTO" p WHERE p."id" = p_proyecto;
$$;

CREATE OR REPLACE FUNCTION fn_avance_proyecto(p_proyecto BIGINT)
RETURNS NUMERIC(5,2) LANGUAGE sql STABLE AS $$
  SELECT COALESCE(ROUND(100.0 * COUNT(*) FILTER (WHERE "estado" = 'terminada') / NULLIF(COUNT(*), 0), 2), 0)::NUMERIC(5,2)
    FROM "ACTIVIDAD" WHERE "proyectoId" = p_proyecto;
$$;

CREATE OR REPLACE FUNCTION fn_notificar(p_usuario BIGINT, p_tipo TEXT, p_mensaje TEXT, p_canal TEXT DEFAULT 'app')
RETURNS VOID LANGUAGE sql AS $$
  INSERT INTO "NOTIFICACION" ("usuarioId", "tipo", "mensaje", "canal")
  VALUES (p_usuario, p_tipo, p_mensaje, p_canal);
$$;

CREATE OR REPLACE FUNCTION fn_notificar_lideres(p_proyecto BIGINT, p_tipo TEXT, p_mensaje TEXT, p_excepto BIGINT DEFAULT NULL)
RETURNS VOID LANGUAGE sql AS $$
  INSERT INTO "NOTIFICACION" ("usuarioId", "tipo", "mensaje", "canal")
  SELECT DISTINCT pm."usuarioId", p_tipo, p_mensaje, 'app'
    FROM "PROYECTO_MIEMBRO" pm JOIN "USUARIO" u ON u."id" = pm."usuarioId"
   WHERE pm."rol" = 'lider' AND u."estado" = 'activo' AND pm."usuarioId" IS DISTINCT FROM p_excepto
     AND (pm."proyectoId" = p_proyecto
          OR (p_proyecto IS NULL AND fn_pertenece_proyecto(p_excepto, pm."proyectoId")));
$$;

COMMIT;
