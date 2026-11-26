-- Cada notificación guarda el proyecto del que trata (NOTIFICACION."proyectoId").
-- 1) Si llega sin proyecto pero con enlace (/actividades?actividad=N, /calendario?reunion=N, /incidentes?incidente=N),
--    un trigger lo deduce.
-- 2) Las reuniones e incidentes avisados por triggers ahora llevan enlace, así que también quedan con proyecto.

CREATE OR REPLACE FUNCTION fn_proyecto_de_enlace(p_enlace TEXT) RETURNS BIGINT LANGUAGE plpgsql STABLE AS $$
DECLARE
  v_id BIGINT;
BEGIN
  IF p_enlace IS NULL THEN
    RETURN NULL;
  END IF;
  v_id := substring(p_enlace FROM '[?&]actividad=(\d+)')::BIGINT;
  IF v_id IS NOT NULL THEN
    RETURN (SELECT "proyectoId" FROM "ACTIVIDAD" WHERE "id" = v_id);
  END IF;
  v_id := substring(p_enlace FROM '[?&]reunion=(\d+)')::BIGINT;
  IF v_id IS NOT NULL THEN
    RETURN (SELECT "proyectoId" FROM "REUNION" WHERE "id" = v_id);
  END IF;
  v_id := substring(p_enlace FROM '[?&]incidente=(\d+)')::BIGINT;
  IF v_id IS NOT NULL THEN
    RETURN (SELECT fn_proyecto_de_equipo("equipoId") FROM "INCIDENTE" WHERE "id" = v_id);
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION trg_fn_notificacion_proyecto() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."proyectoId" IS NULL THEN
    NEW."proyectoId" := fn_proyecto_de_enlace(NEW."enlace");
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_notificacion_proyecto ON "NOTIFICACION";
CREATE TRIGGER trg_notificacion_proyecto
  BEFORE INSERT ON "NOTIFICACION"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_notificacion_proyecto();

-- fn_notificar_lideres recibe el enlace como quinto parámetro opcional
DROP FUNCTION IF EXISTS fn_notificar_lideres(BIGINT, TEXT, TEXT, BIGINT);
CREATE OR REPLACE FUNCTION fn_notificar_lideres(p_proyecto BIGINT, p_tipo TEXT, p_mensaje TEXT,
                                                p_excepto BIGINT DEFAULT NULL, p_enlace TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE sql AS $$
  INSERT INTO "NOTIFICACION" ("usuarioId", "tipo", "mensaje", "canal", "enlace", "proyectoId")
  SELECT DISTINCT pm."usuarioId", p_tipo, p_mensaje, 'app', p_enlace, p_proyecto
    FROM "PROYECTO_MIEMBRO" pm JOIN "USUARIO" u ON u."id" = pm."usuarioId"
   WHERE pm."rol" = 'lider' AND u."estado" = 'activo' AND pm."usuarioId" IS DISTINCT FROM p_excepto
     AND (pm."proyectoId" = p_proyecto
          OR (p_proyecto IS NULL AND fn_pertenece_proyecto(p_excepto, pm."proyectoId")));
$$;

CREATE OR REPLACE FUNCTION fn_enlace_reunion(p_reunion BIGINT) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT '/calendario?reunion=' || p_reunion;
$$;

CREATE OR REPLACE FUNCTION fn_enlace_incidente(p_incidente BIGINT) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT '/incidentes?incidente=' || p_incidente;
$$;

-- ===================== INCIDENTES =====================

CREATE OR REPLACE FUNCTION trg_fn_incidente_notificar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM fn_notificar_lideres(fn_proyecto_de_equipo(NEW."equipoId"), 'incidente',
      format('%s reportó el incidente «%s» (prioridad %s).',
             fn_nombre_usuario(NEW."reportadoPor"), NEW."nombre", NEW."prioridad"),
      NEW."reportadoPor", fn_enlace_incidente(NEW."id"));
  ELSIF NEW."estado" IS DISTINCT FROM OLD."estado" THEN
    PERFORM fn_notificar(NEW."reportadoPor", 'incidente',
      format('El incidente «%s» cambió a %s.', NEW."nombre", NEW."estado"),
      'app', fn_enlace_incidente(NEW."id"));
  END IF;
  RETURN NULL;
END $$;

-- ===================== REUNIONES =====================

CREATE OR REPLACE FUNCTION trg_fn_reunion_notificar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."estado" = 'propuesta' THEN
      PERFORM fn_notificar_lideres(NEW."proyectoId", 'reunion',
        format('%s propuso la reunión «%s» para el %s a las %s.',
               fn_nombre_usuario(NEW."creadoPor"), NEW."titulo",
               to_char(NEW."fecha", 'DD/MM/YYYY'), to_char(NEW."hora", 'HH24:MI')),
        NEW."creadoPor", fn_enlace_reunion(NEW."id"));
    END IF;
  ELSIF NEW."estado" IS DISTINCT FROM OLD."estado" THEN
    PERFORM fn_notificar(NEW."creadoPor", 'reunion',
      format('Tu propuesta de reunión «%s» fue %s.', NEW."titulo", NEW."estado"),
      'app', fn_enlace_reunion(NEW."id"));
    IF NEW."estado" = 'aprobada' THEN
      INSERT INTO "NOTIFICACION" ("usuarioId", "tipo", "mensaje", "canal", "enlace")
      SELECT ur."usuarioId", 'reunion',
             format('Reunión «%s» el %s a las %s (%s).', NEW."titulo",
                    to_char(NEW."fecha", 'DD/MM/YYYY'), to_char(NEW."hora", 'HH24:MI'), NEW."modalidad"),
             'app', fn_enlace_reunion(NEW."id")
        FROM "USUARIO_REUNION" ur
       WHERE ur."reunionId" = NEW."id" AND ur."usuarioId" <> NEW."creadoPor";
    END IF;
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION trg_fn_usuario_reunion_notificar() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  r "REUNION"%ROWTYPE;
BEGIN
  SELECT * INTO r FROM "REUNION" WHERE "id" = NEW."reunionId";
  IF r."estado" = 'aprobada' AND NEW."usuarioId" <> r."creadoPor" THEN
    PERFORM fn_notificar(NEW."usuarioId", 'reunion',
      format('Reunión «%s» el %s a las %s (%s).', r."titulo",
             to_char(r."fecha", 'DD/MM/YYYY'), to_char(r."hora", 'HH24:MI'), r."modalidad"),
      'app', fn_enlace_reunion(r."id"));
  END IF;
  RETURN NULL;
END $$;

-- Notificaciones viejas: proyecto a partir del enlace
UPDATE "NOTIFICACION" SET "proyectoId" = fn_proyecto_de_enlace("enlace")
 WHERE "proyectoId" IS NULL AND "enlace" IS NOT NULL;

-- Avisos de reunión viejos sin enlace: por el título entre comillas, solo si es único entre las reuniones de esa persona
UPDATE "NOTIFICACION" n SET "enlace" = fn_enlace_reunion(r."id"), "proyectoId" = r."proyectoId"
  FROM "REUNION" r
 WHERE n."enlace" IS NULL AND n."tipo" = 'reunion'
   AND n."mensaje" LIKE '%«' || r."titulo" || '»%'
   AND fn_pertenece_proyecto(n."usuarioId", r."proyectoId")
   AND (SELECT count(*) FROM "REUNION" b WHERE b."titulo" = r."titulo"
          AND fn_pertenece_proyecto(n."usuarioId", b."proyectoId")) = 1;
