CREATE OR REPLACE FUNCTION fn_hoy()
RETURNS DATE LANGUAGE sql STABLE AS $$
  SELECT (now() AT TIME ZONE 'America/Tijuana')::DATE;
$$;

CREATE OR REPLACE FUNCTION fn_es_lider(p_usuario BIGINT)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM "USUARIO"
     WHERE "id" = p_usuario AND "rol" = 'lider' AND "estado" = 'activo');
$$;

CREATE OR REPLACE FUNCTION fn_usuario_activo(p_usuario BIGINT)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM "USUARIO" WHERE "id" = p_usuario AND "estado" = 'activo');
$$;

CREATE OR REPLACE FUNCTION fn_pertenece_proyecto(p_usuario BIGINT, p_proyecto BIGINT)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1
      FROM "USUARIO_EQUIPO" ue
      JOIN "EQUIPO" e ON e."id" = ue."equipoId"
     WHERE ue."usuarioId" = p_usuario AND e."proyectoId" = p_proyecto);
$$;

CREATE OR REPLACE FUNCTION fn_tiene_acceso_proyecto(p_usuario BIGINT, p_proyecto BIGINT)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT fn_es_lider(p_usuario) OR fn_pertenece_proyecto(p_usuario, p_proyecto);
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

CREATE OR REPLACE FUNCTION fn_notificar_lideres(p_tipo TEXT, p_mensaje TEXT, p_excepto BIGINT DEFAULT NULL)
RETURNS VOID LANGUAGE sql AS $$
  INSERT INTO "NOTIFICACION" ("usuarioId", "tipo", "mensaje", "canal")
  SELECT "id", p_tipo, p_mensaje, 'app'
    FROM "USUARIO"
   WHERE "rol" = 'lider' AND "estado" = 'activo' AND "id" IS DISTINCT FROM p_excepto;
$$;
