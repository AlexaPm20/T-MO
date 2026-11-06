-- Roles por proyecto: una misma cuenta puede liderar unos proyectos y ser miembro de otros.
-- El acceso a un proyecto se da en PROYECTO_MIEMBRO; quien crea el proyecto queda como su líder
-- y los demás entran por invitación (INVITACION).

-- ===================== FUNCIONES =====================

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

-- Avisa a los líderes del proyecto; sin proyecto, a los líderes de los proyectos de p_excepto
DROP FUNCTION IF EXISTS fn_notificar_lideres(TEXT, TEXT, BIGINT);
CREATE OR REPLACE FUNCTION fn_notificar_lideres(p_proyecto BIGINT, p_tipo TEXT, p_mensaje TEXT, p_excepto BIGINT DEFAULT NULL)
RETURNS VOID LANGUAGE sql AS $$
  INSERT INTO "NOTIFICACION" ("usuarioId", "tipo", "mensaje", "canal")
  SELECT DISTINCT pm."usuarioId", p_tipo, p_mensaje, 'app'
    FROM "PROYECTO_MIEMBRO" pm JOIN "USUARIO" u ON u."id" = pm."usuarioId"
   WHERE pm."rol" = 'lider' AND u."estado" = 'activo' AND pm."usuarioId" IS DISTINCT FROM p_excepto
     AND (pm."proyectoId" = p_proyecto
          OR (p_proyecto IS NULL AND fn_pertenece_proyecto(p_excepto, pm."proyectoId")));
$$;

-- ===================== USUARIO =====================

DROP TRIGGER IF EXISTS trg_usuario_ultimo_lider ON "USUARIO";
DROP FUNCTION IF EXISTS trg_fn_usuario_ultimo_lider();

-- ===================== PROYECTO y sus miembros =====================

CREATE OR REPLACE FUNCTION trg_fn_proyecto_validar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT fn_usuario_activo(NEW."creadoPor") THEN
    RAISE EXCEPTION 'Solo una cuenta activa puede crear proyectos.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION trg_fn_proyecto_lider() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "PROYECTO_MIEMBRO" ("proyectoId", "usuarioId", "rol") VALUES (NEW."id", NEW."creadoPor", 'lider')
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END $$;

CREATE OR REPLACE TRIGGER trg_proyecto_lider
  AFTER INSERT ON "PROYECTO"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_proyecto_lider();

CREATE OR REPLACE FUNCTION trg_fn_proyecto_miembro_validar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT fn_usuario_activo(NEW."usuarioId") THEN
    RAISE EXCEPTION 'El usuario % está inactivo y no puede unirse al proyecto.', NEW."usuarioId"
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER trg_proyecto_miembro_validar
  BEFORE INSERT ON "PROYECTO_MIEMBRO"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_proyecto_miembro_validar();

-- Todo proyecto conserva al menos un líder (salvo que se esté borrando el proyecto)
CREATE OR REPLACE FUNCTION trg_fn_proyecto_miembro_ultimo_lider() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."rol" = 'lider' AND (TG_OP = 'DELETE' OR NEW."rol" <> 'lider')
     AND EXISTS (SELECT 1 FROM "PROYECTO" WHERE "id" = OLD."proyectoId")
     AND NOT EXISTS (SELECT 1 FROM "PROYECTO_MIEMBRO"
                      WHERE "proyectoId" = OLD."proyectoId" AND "rol" = 'lider' AND "usuarioId" <> OLD."usuarioId") THEN
    RAISE EXCEPTION 'El proyecto debe conservar al menos un líder.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

CREATE OR REPLACE TRIGGER trg_proyecto_miembro_ultimo_lider
  BEFORE UPDATE OF "rol" OR DELETE ON "PROYECTO_MIEMBRO"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_proyecto_miembro_ultimo_lider();

-- Al salir del proyecto, sale también de sus equipos
CREATE OR REPLACE FUNCTION trg_fn_proyecto_miembro_salir() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "USUARIO_EQUIPO" ue USING "EQUIPO" e
   WHERE e."id" = ue."equipoId" AND e."proyectoId" = OLD."proyectoId" AND ue."usuarioId" = OLD."usuarioId";
  RETURN NULL;
END $$;

CREATE OR REPLACE TRIGGER trg_proyecto_miembro_salir
  AFTER DELETE ON "PROYECTO_MIEMBRO"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_proyecto_miembro_salir();

CREATE OR REPLACE FUNCTION trg_fn_usuario_equipo_validar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT fn_usuario_activo(NEW."usuarioId") THEN
    RAISE EXCEPTION 'El usuario % está inactivo y no puede agregarse a un equipo.', NEW."usuarioId"
      USING ERRCODE = 'check_violation';
  END IF;
  IF NOT fn_pertenece_proyecto(NEW."usuarioId", fn_proyecto_de_equipo(NEW."equipoId")) THEN
    RAISE EXCEPTION 'El usuario % debe ser miembro del proyecto antes de unirse a uno de sus equipos.', NEW."usuarioId"
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

-- ===================== INVITACIONES =====================

CREATE OR REPLACE FUNCTION trg_fn_invitacion_validar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW."correo" := lower(btrim(NEW."correo"));
  IF NOT fn_es_lider_proyecto(NEW."invitadoPor", NEW."proyectoId") THEN
    RAISE EXCEPTION 'Solo un líder del proyecto puede invitar.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF EXISTS (SELECT 1 FROM "PROYECTO_MIEMBRO" pm JOIN "USUARIO" u ON u."id" = pm."usuarioId"
              WHERE pm."proyectoId" = NEW."proyectoId" AND u."correo" = NEW."correo") THEN
    RAISE EXCEPTION '% ya es parte del proyecto.', NEW."correo" USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER trg_invitacion_validar
  BEFORE INSERT ON "INVITACION"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_invitacion_validar();

-- Si la cuenta ya existe, la invitación también le llega como notificación
CREATE OR REPLACE FUNCTION trg_fn_invitacion_notificar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "NOTIFICACION" ("usuarioId", "tipo", "mensaje", "canal")
  SELECT u."id", 'invitacion',
         format('%s te invitó al proyecto «%s» como %s.', fn_nombre_usuario(NEW."invitadoPor"),
                (SELECT "nombre" FROM "PROYECTO" WHERE "id" = NEW."proyectoId"),
                CASE NEW."rol" WHEN 'lider' THEN 'líder' ELSE 'miembro' END),
         'app'
    FROM "USUARIO" u WHERE u."correo" = NEW."correo" AND u."estado" = 'activo';
  RETURN NULL;
END $$;

CREATE OR REPLACE TRIGGER trg_invitacion_notificar
  AFTER INSERT ON "INVITACION"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_invitacion_notificar();

-- ===================== ACTIVIDAD y ENTREGABLES =====================

CREATE OR REPLACE FUNCTION trg_fn_actividad_validar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NOT fn_es_lider_proyecto(NEW."creadoPor", NEW."proyectoId") THEN
    RAISE EXCEPTION 'Solo un líder del proyecto puede crear actividades.' USING ERRCODE = 'check_violation';
  END IF;

  IF NEW."responsableId" IS NOT NULL AND (TG_OP = 'INSERT'
     OR NEW."responsableId" IS DISTINCT FROM OLD."responsableId"
     OR NEW."proyectoId"    IS DISTINCT FROM OLD."proyectoId") THEN
    IF NOT fn_usuario_activo(NEW."responsableId") THEN
      RAISE EXCEPTION 'El responsable está inactivo.' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT fn_pertenece_proyecto(NEW."responsableId", NEW."proyectoId") THEN
      RAISE EXCEPTION 'El responsable debe ser miembro del proyecto.' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION trg_fn_entregable_validar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT fn_es_lider_proyecto(NEW."usuarioId", (SELECT "proyectoId" FROM "ACTIVIDAD" WHERE "id" = NEW."actividadId"))
     AND NOT EXISTS (SELECT 1 FROM "ACTIVIDAD"
                      WHERE "id" = NEW."actividadId" AND "responsableId" = NEW."usuarioId") THEN
    RAISE EXCEPTION 'Solo el responsable de la actividad o un líder del proyecto pueden adjuntar entregables.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

-- ===================== COMENTARIOS =====================

CREATE OR REPLACE FUNCTION trg_fn_comentario_validar() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_proyecto BIGINT;
BEGIN
  IF NEW."actividadId" IS NOT NULL THEN
    SELECT "proyectoId" INTO v_proyecto FROM "ACTIVIDAD" WHERE "id" = NEW."actividadId";
  ELSIF NEW."reporteId" IS NOT NULL THEN
    SELECT fn_proyecto_de_equipo("equipoId") INTO v_proyecto FROM "REPORTE" WHERE "id" = NEW."reporteId";
  ELSIF NEW."minutaId" IS NOT NULL THEN
    SELECT fn_proyecto_de_equipo("equipoId") INTO v_proyecto FROM "MINUTA" WHERE "id" = NEW."minutaId";
  END IF;

  IF v_proyecto IS NOT NULL AND NOT fn_tiene_acceso_proyecto(NEW."usuarioId", v_proyecto) THEN
    RAISE EXCEPTION 'El usuario no pertenece al proyecto y no puede comentar.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

-- ===================== PLANTILLAS =====================

-- Plantilla de un equipo: la crea un líder de ese proyecto; general (sin equipo): cualquier líder
CREATE OR REPLACE FUNCTION trg_fn_plantilla_validar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."creadoPor" IS NOT NULL
     AND NOT ((NEW."equipoId" IS NULL AND fn_es_lider(NEW."creadoPor"))
              OR fn_es_lider_proyecto(NEW."creadoPor", fn_proyecto_de_equipo(NEW."equipoId"))) THEN
    RAISE EXCEPTION 'Solo un líder del proyecto puede crear plantillas.' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(NEW."campos") c
              WHERE jsonb_typeof(c) <> 'object'
                 OR coalesce(btrim(c->>'clave'), '') = ''
                 OR coalesce(btrim(c->>'etiqueta'), '') = '') THEN
    RAISE EXCEPTION 'Cada campo de la plantilla requiere "clave" y "etiqueta".' USING ERRCODE = 'check_violation';
  END IF;
  IF (SELECT count(DISTINCT c->>'clave') FROM jsonb_array_elements(NEW."campos") c)
     <> jsonb_array_length(NEW."campos") THEN
    RAISE EXCEPTION 'Las claves de los campos de la plantilla no pueden repetirse.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

-- ===================== INCIDENTES =====================

CREATE OR REPLACE FUNCTION trg_fn_incidente_notificar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM fn_notificar_lideres(fn_proyecto_de_equipo(NEW."equipoId"), 'incidente',
      format('%s reportó el incidente «%s» (prioridad %s).',
             fn_nombre_usuario(NEW."reportadoPor"), NEW."nombre", NEW."prioridad"),
      NEW."reportadoPor");
  ELSIF NEW."estado" IS DISTINCT FROM OLD."estado" THEN
    PERFORM fn_notificar(NEW."reportadoPor", 'incidente',
      format('El incidente «%s» cambió a %s.', NEW."nombre", NEW."estado"));
  END IF;
  RETURN NULL;
END $$;

-- ===================== REUNIONES =====================

CREATE OR REPLACE FUNCTION trg_fn_reunion_validar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT fn_tiene_acceso_proyecto(NEW."creadoPor", NEW."proyectoId") THEN
      RAISE EXCEPTION 'El usuario no pertenece al proyecto.' USING ERRCODE = 'check_violation';
    END IF;
    NEW."estado" := CASE WHEN fn_es_lider_proyecto(NEW."creadoPor", NEW."proyectoId") THEN 'aprobada' ELSE 'propuesta' END;
  ELSIF NEW."estado" IS DISTINCT FROM OLD."estado" AND OLD."estado" <> 'propuesta' THEN
    RAISE EXCEPTION 'La reunión ya fue %; su estado no puede cambiar.', OLD."estado" USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION trg_fn_reunion_notificar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."estado" = 'propuesta' THEN
      PERFORM fn_notificar_lideres(NEW."proyectoId", 'reunion',
        format('%s propuso la reunión «%s» para el %s a las %s.',
               fn_nombre_usuario(NEW."creadoPor"), NEW."titulo",
               to_char(NEW."fecha", 'DD/MM/YYYY'), to_char(NEW."hora", 'HH24:MI')),
        NEW."creadoPor");
    END IF;
  ELSIF NEW."estado" IS DISTINCT FROM OLD."estado" THEN
    PERFORM fn_notificar(NEW."creadoPor", 'reunion',
      format('Tu propuesta de reunión «%s» fue %s.', NEW."titulo", NEW."estado"));
    IF NEW."estado" = 'aprobada' THEN
      INSERT INTO "NOTIFICACION" ("usuarioId", "tipo", "mensaje", "canal")
      SELECT ur."usuarioId", 'reunion',
             format('Reunión «%s» el %s a las %s (%s).', NEW."titulo",
                    to_char(NEW."fecha", 'DD/MM/YYYY'), to_char(NEW."hora", 'HH24:MI'), NEW."modalidad"),
             'app'
        FROM "USUARIO_REUNION" ur
       WHERE ur."reunionId" = NEW."id" AND ur."usuarioId" <> NEW."creadoPor";
    END IF;
  END IF;
  RETURN NULL;
END $$;

-- ===================== AGENTE =====================

CREATE OR REPLACE FUNCTION trg_fn_peticion_notificar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."estado" = 'pendiente' THEN
      PERFORM fn_notificar_lideres(NULL, 'cambio_estado',
        format('%s pidió al agente: %s', fn_nombre_usuario(NEW."usuarioId"), NEW."comando"),
        NEW."usuarioId");
    END IF;
  ELSIF NEW."estado" IN ('aprobada', 'rechazada') AND NEW."estado" IS DISTINCT FROM OLD."estado" THEN
    PERFORM fn_notificar(NEW."usuarioId", 'cambio_estado',
      format('Tu petición al agente fue %s: %s', NEW."estado", NEW."comando"), 'app');
    PERFORM fn_notificar(NEW."usuarioId", 'cambio_estado',
      coalesce(NEW."respuesta", format('Tu petición fue %s.', NEW."estado")), 'dispositivo');
  END IF;
  RETURN NULL;
END $$;

-- ===================== VISTAS =====================

CREATE OR REPLACE VIEW vw_miembros_proyecto AS
SELECT e."proyectoId",
       e."id"        AS "equipoId",
       e."nombre"    AS "equipo",
       u."id"        AS "usuarioId",
       fn_nombre_usuario(u."id") AS "usuario",
       u."correo",
       COALESCE(pm."rol", 'miembro')::VARCHAR(20) AS "rol",
       u."estado",
       f."id"        AS "funcionId",
       f."nombre"    AS "funcion",
       f."color"     AS "funcionColor"
  FROM "USUARIO_EQUIPO" ue
  JOIN "EQUIPO"  e ON e."id" = ue."equipoId"
  JOIN "USUARIO" u ON u."id" = ue."usuarioId"
  JOIN "FUNCION" f ON f."id" = ue."funcionId"
  LEFT JOIN "PROYECTO_MIEMBRO" pm ON pm."proyectoId" = e."proyectoId" AND pm."usuarioId" = u."id";

-- ===================== PROCEDIMIENTOS =====================

CREATE OR REPLACE PROCEDURE sp_exigir_lider_proyecto(p_usuario BIGINT, p_proyecto BIGINT)
LANGUAGE plpgsql AS $$
BEGIN
  IF p_proyecto IS NOT NULL AND NOT fn_es_lider_proyecto(p_usuario, p_proyecto) THEN
    RAISE EXCEPTION 'Acción reservada para un líder del proyecto.' USING ERRCODE = 'insufficient_privilege';
  END IF;
END $$;

CREATE OR REPLACE PROCEDURE sp_aprobar_reunion(p_reunion BIGINT, p_lider BIGINT, p_aprobar BOOLEAN)
LANGUAGE plpgsql AS $$
DECLARE
  v_proyecto BIGINT := (SELECT "proyectoId" FROM "REUNION" WHERE "id" = p_reunion);
BEGIN
  CALL sp_exigir_lider_proyecto(p_lider, v_proyecto);
  UPDATE "REUNION"
     SET "estado" = CASE WHEN p_aprobar THEN 'aprobada' ELSE 'rechazada' END
   WHERE "id" = p_reunion AND "estado" = 'propuesta';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La reunión % no existe o ya fue resuelta.', p_reunion USING ERRCODE = 'no_data_found';
  END IF;
END $$;

CREATE OR REPLACE PROCEDURE sp_resolver_peticion(p_peticion BIGINT, p_lider BIGINT, p_aprobar BOOLEAN, p_respuesta TEXT DEFAULT NULL)
LANGUAGE plpgsql AS $$
DECLARE
  v_usuario BIGINT := (SELECT "usuarioId" FROM "PETICION_AGENTE" WHERE "id" = p_peticion);
BEGIN
  IF v_usuario IS NOT NULL AND NOT fn_lidera_a(p_lider, v_usuario) THEN
    RAISE EXCEPTION 'Solo un líder de un proyecto de quien hizo la petición puede resolverla.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE "PETICION_AGENTE"
     SET "estado"    = CASE WHEN p_aprobar THEN 'aprobada' ELSE 'rechazada' END,
         "respuesta" = COALESCE(p_respuesta,
                                CASE WHEN p_aprobar THEN 'Acción ejecutada tras la aprobación del líder.'
                                     ELSE 'El líder rechazó la petición.' END)
   WHERE "id" = p_peticion AND "estado" = 'pendiente';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La petición % no existe o ya fue resuelta.', p_peticion USING ERRCODE = 'no_data_found';
  END IF;
END $$;

CREATE OR REPLACE PROCEDURE sp_cambiar_estado_actividad(p_actividad BIGINT, p_usuario BIGINT, p_estado TEXT)
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT fn_es_lider_proyecto(p_usuario, (SELECT "proyectoId" FROM "ACTIVIDAD" WHERE "id" = p_actividad))
     AND NOT EXISTS (SELECT 1 FROM "ACTIVIDAD" WHERE "id" = p_actividad AND "responsableId" = p_usuario)
     AND EXISTS (SELECT 1 FROM "ACTIVIDAD" WHERE "id" = p_actividad) THEN
    RAISE EXCEPTION 'Solo el responsable o un líder del proyecto pueden cambiar el estado.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE "ACTIVIDAD" SET "estado" = p_estado WHERE "id" = p_actividad;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La actividad % no existe.', p_actividad USING ERRCODE = 'no_data_found';
  END IF;
END $$;

CREATE OR REPLACE PROCEDURE sp_reasignar_actividad(p_actividad BIGINT, p_responsable BIGINT, p_lider BIGINT)
LANGUAGE plpgsql AS $$
DECLARE
  v_proyecto BIGINT := (SELECT "proyectoId" FROM "ACTIVIDAD" WHERE "id" = p_actividad);
BEGIN
  CALL sp_exigir_lider_proyecto(p_lider, v_proyecto);
  UPDATE "ACTIVIDAD" SET "responsableId" = p_responsable WHERE "id" = p_actividad;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La actividad % no existe.', p_actividad USING ERRCODE = 'no_data_found';
  END IF;
END $$;

CREATE OR REPLACE PROCEDURE sp_cambiar_estado_incidente(p_incidente BIGINT, p_lider BIGINT, p_estado TEXT)
LANGUAGE plpgsql AS $$
DECLARE
  v_proyecto BIGINT := (SELECT fn_proyecto_de_equipo("equipoId") FROM "INCIDENTE" WHERE "id" = p_incidente);
BEGIN
  CALL sp_exigir_lider_proyecto(p_lider, v_proyecto);
  UPDATE "INCIDENTE" SET "estado" = p_estado WHERE "id" = p_incidente;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El incidente % no existe.', p_incidente USING ERRCODE = 'no_data_found';
  END IF;
END $$;

CREATE OR REPLACE PROCEDURE sp_eliminar_comentario(p_comentario BIGINT, p_usuario BIGINT)
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "COMENTARIO" c
   WHERE c."id" = p_comentario
     AND (c."usuarioId" = p_usuario OR fn_es_lider_proyecto(p_usuario, COALESCE(
           (SELECT "proyectoId" FROM "ACTIVIDAD" WHERE "id" = c."actividadId"),
           (SELECT fn_proyecto_de_equipo("equipoId") FROM "REPORTE" WHERE "id" = c."reporteId"),
           (SELECT fn_proyecto_de_equipo("equipoId") FROM "MINUTA" WHERE "id" = c."minutaId"))));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El comentario no existe o no tienes permiso para eliminarlo.' USING ERRCODE = 'insufficient_privilege';
  END IF;
END $$;

CREATE OR REPLACE PROCEDURE sp_cambiar_estado_usuario(p_usuario BIGINT, p_lider BIGINT, p_activo BOOLEAN)
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT fn_lidera_a(p_lider, p_usuario) THEN
    RAISE EXCEPTION 'Solo un líder de un proyecto de esa persona puede cambiar su cuenta.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_usuario = p_lider AND NOT p_activo THEN
    RAISE EXCEPTION 'Un líder no puede desactivar su propia cuenta.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE "USUARIO" SET "estado" = CASE WHEN p_activo THEN 'activo' ELSE 'inactivo' END WHERE "id" = p_usuario;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El usuario % no existe.', p_usuario USING ERRCODE = 'no_data_found';
  END IF;
END $$;

-- Acepta o rechaza una invitación; solo la persona invitada (por su correo) puede responderla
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
    INSERT INTO "PROYECTO_MIEMBRO" ("proyectoId", "usuarioId", "rol") VALUES (i."proyectoId", p_usuario, i."rol")
    ON CONFLICT ("proyectoId", "usuarioId") DO UPDATE SET "rol" = CASE
      WHEN EXCLUDED."rol" = 'lider' THEN 'lider' ELSE "PROYECTO_MIEMBRO"."rol" END;
  END IF;
  PERFORM fn_notificar(i."invitadoPor", 'invitacion',
    format('%s %s tu invitación al proyecto «%s».', fn_nombre_usuario(p_usuario),
           CASE WHEN p_aceptar THEN 'aceptó' ELSE 'rechazó' END,
           (SELECT "nombre" FROM "PROYECTO" WHERE "id" = i."proyectoId")));
END $$;
