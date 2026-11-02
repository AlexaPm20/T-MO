-- Áreas de trabajo por proyecto: cada proyecto define las suyas (FUNCION."proyectoId") y cada persona
-- tiene una en el proyecto (PROYECTO_MIEMBRO."funcionId"); los equipos solo agrupan personas.

-- ===================== FUNCIONES =====================

-- El área asignada a una persona, invitación o actividad debe ser del mismo proyecto
CREATE OR REPLACE FUNCTION trg_fn_funcion_del_proyecto() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."funcionId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "FUNCION" WHERE "id" = NEW."funcionId" AND "proyectoId" = NEW."proyectoId") THEN
    RAISE EXCEPTION 'El área de trabajo no pertenece a este proyecto.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

-- ===================== TRIGGERS =====================

CREATE TRIGGER trg_proyecto_miembro_funcion
  BEFORE INSERT OR UPDATE OF "funcionId", "proyectoId" ON "PROYECTO_MIEMBRO"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_funcion_del_proyecto();

CREATE TRIGGER trg_invitacion_funcion
  BEFORE INSERT OR UPDATE OF "funcionId", "proyectoId" ON "INVITACION"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_funcion_del_proyecto();

CREATE TRIGGER trg_actividad_funcion
  BEFORE INSERT OR UPDATE OF "funcionId", "proyectoId" ON "ACTIVIDAD"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_funcion_del_proyecto();

-- ===================== VISTAS =====================

-- Una fila por persona del proyecto (tenga o no equipo) con su área de trabajo
DROP VIEW IF EXISTS vw_carga_trabajo;
DROP VIEW IF EXISTS vw_miembros_proyecto;

CREATE VIEW vw_miembros_proyecto AS
SELECT pm."proyectoId",
       u."id"        AS "usuarioId",
       fn_nombre_usuario(u."id") AS "usuario",
       u."correo",
       pm."rol",
       u."estado",
       f."id"        AS "funcionId",
       f."nombre"    AS "funcion",
       f."color"     AS "funcionColor"
  FROM "PROYECTO_MIEMBRO" pm
  JOIN "USUARIO" u ON u."id" = pm."usuarioId"
  LEFT JOIN "FUNCION" f ON f."id" = pm."funcionId";

CREATE VIEW vw_carga_trabajo AS
SELECT m."proyectoId",
       m."usuarioId",
       m."usuario",
       count(a."id") FILTER (WHERE a."estado" = 'pendiente')  AS "pendientes",
       count(a."id") FILTER (WHERE a."estado" = 'en_proceso') AS "enProceso",
       count(a."id") FILTER (WHERE a."estado" <> 'terminada') AS "activas"
  FROM vw_miembros_proyecto m
  LEFT JOIN "ACTIVIDAD" a ON a."proyectoId" = m."proyectoId" AND a."responsableId" = m."usuarioId"
 GROUP BY m."proyectoId", m."usuarioId", m."usuario";

-- ===================== PROCEDIMIENTOS =====================

-- Al aceptar, la persona entra como miembro con el área elegida por el líder
CREATE OR REPLACE PROCEDURE sp_responder_invitacion(p_invitacion BIGINT, p_usuario BIGINT, p_aceptar BOOLEAN)
LANGUAGE plpgsql AS $$
DECLARE
  i "INVITACION"%ROWTYPE;
BEGIN
  SELECT * INTO i FROM "INVITACION" WHERE "id" = p_invitacion AND "estado" = 'pendiente' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La invitación no existe o ya fue respondida.' USING ERRCODE = 'no_data_found';
  END IF;
  IF i."correo" <> (SELECT "correo" FROM "USUARIO" WHERE "id" = p_usuario) THEN
    RAISE EXCEPTION 'Esta invitación es para otro correo.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE "INVITACION" SET "estado" = CASE WHEN p_aceptar THEN 'aceptada' ELSE 'rechazada' END, "fechaRespuesta" = now()
   WHERE "id" = p_invitacion;
  IF p_aceptar THEN
    INSERT INTO "PROYECTO_MIEMBRO" ("proyectoId", "usuarioId", "rol", "funcionId")
    VALUES (i."proyectoId", p_usuario, i."rol", i."funcionId")
    ON CONFLICT ("proyectoId", "usuarioId") DO UPDATE SET
      "rol" = CASE WHEN EXCLUDED."rol" = 'lider' THEN 'lider' ELSE "PROYECTO_MIEMBRO"."rol" END,
      "funcionId" = COALESCE(EXCLUDED."funcionId", "PROYECTO_MIEMBRO"."funcionId");
  END IF;
  PERFORM fn_notificar(i."invitadoPor", 'invitacion',
    format('%s %s tu invitación al proyecto «%s».', fn_nombre_usuario(p_usuario),
           CASE WHEN p_aceptar THEN 'aceptó' ELSE 'rechazó' END,
           (SELECT "nombre" FROM "PROYECTO" WHERE "id" = i."proyectoId")));
END $$;
