BEGIN;

-- ===================== USUARIO =====================

CREATE OR REPLACE FUNCTION trg_fn_usuario_normalizar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW."correo" := lower(btrim(NEW."correo"));
  RETURN NEW;
END $$;

CREATE TRIGGER trg_usuario_normalizar
  BEFORE INSERT OR UPDATE OF "correo" ON "USUARIO"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_usuario_normalizar();

-- ===================== PROYECTO y EQUIPOS =====================

CREATE OR REPLACE FUNCTION trg_fn_proyecto_validar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT fn_usuario_activo(NEW."creadoPor") THEN
    RAISE EXCEPTION 'Solo una cuenta activa puede crear proyectos.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_proyecto_validar
  BEFORE INSERT ON "PROYECTO"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_proyecto_validar();

CREATE OR REPLACE FUNCTION trg_fn_proyecto_lider() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "PROYECTO_MIEMBRO" ("proyectoId", "usuarioId", "rol") VALUES (NEW."id", NEW."creadoPor", 'lider')
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END $$;

CREATE TRIGGER trg_proyecto_lider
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

CREATE TRIGGER trg_proyecto_miembro_validar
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

CREATE TRIGGER trg_proyecto_miembro_ultimo_lider
  BEFORE UPDATE OF "rol" OR DELETE ON "PROYECTO_MIEMBRO"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_proyecto_miembro_ultimo_lider();

-- Al salir del proyecto, sale también de sus equipos
CREATE OR REPLACE FUNCTION trg_fn_proyecto_miembro_salir() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "USUARIO_EQUIPO" ue USING "EQUIPO" e
   WHERE e."id" = ue."equipoId" AND e."proyectoId" = OLD."proyectoId" AND ue."usuarioId" = OLD."usuarioId";
  RETURN NULL;
END $$;

CREATE TRIGGER trg_proyecto_miembro_salir
  AFTER DELETE ON "PROYECTO_MIEMBRO"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_proyecto_miembro_salir();

-- ===================== ÁREAS DE TRABAJO =====================

-- El área asignada a una persona, invitación o actividad debe ser del mismo proyecto
CREATE OR REPLACE FUNCTION trg_fn_funcion_del_proyecto() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."funcionId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "FUNCION" WHERE "id" = NEW."funcionId" AND "proyectoId" = NEW."proyectoId") THEN
    RAISE EXCEPTION 'El área de trabajo no pertenece a este proyecto.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_proyecto_miembro_funcion
  BEFORE INSERT OR UPDATE OF "funcionId", "proyectoId" ON "PROYECTO_MIEMBRO"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_funcion_del_proyecto();

CREATE TRIGGER trg_invitacion_funcion
  BEFORE INSERT OR UPDATE OF "funcionId", "proyectoId" ON "INVITACION"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_funcion_del_proyecto();

CREATE TRIGGER trg_actividad_funcion
  BEFORE INSERT OR UPDATE OF "funcionId", "proyectoId" ON "ACTIVIDAD"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_funcion_del_proyecto();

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

CREATE TRIGGER trg_invitacion_validar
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

CREATE TRIGGER trg_invitacion_notificar
  AFTER INSERT ON "INVITACION"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_invitacion_notificar();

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

CREATE TRIGGER trg_usuario_equipo_validar
  BEFORE INSERT OR UPDATE OF "usuarioId" ON "USUARIO_EQUIPO"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_usuario_equipo_validar();

-- ===================== ACTIVIDAD =====================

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

CREATE TRIGGER trg_actividad_validar
  BEFORE INSERT OR UPDATE OF "responsableId", "proyectoId" ON "ACTIVIDAD"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_actividad_validar();

CREATE OR REPLACE FUNCTION trg_fn_actividad_notificar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (TG_OP = 'INSERT' OR NEW."responsableId" IS DISTINCT FROM OLD."responsableId")
     AND NEW."responsableId" <> NEW."creadoPor" THEN
    PERFORM fn_notificar(NEW."responsableId", 'asignacion',
      format('%s te asignó la actividad «%s» (vence el %s).',
             fn_nombre_usuario(NEW."creadoPor"), NEW."titulo", to_char(NEW."fechaLimite", 'DD/MM/YYYY')));
  END IF;

  IF TG_OP = 'UPDATE' AND NEW."estado" IS DISTINCT FROM OLD."estado"
     AND NEW."creadoPor" <> NEW."responsableId" THEN
    PERFORM fn_notificar(NEW."creadoPor", 'cambio_estado',
      format('«%s» cambió de %s a %s.', NEW."titulo", OLD."estado", NEW."estado"));
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER trg_actividad_notificar
  AFTER INSERT OR UPDATE OF "responsableId", "estado" ON "ACTIVIDAD"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_actividad_notificar();

-- Guarda el día en que la actividad se terminó (para el burndown)
CREATE OR REPLACE FUNCTION trg_fn_actividad_terminada() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."estado" <> 'terminada' THEN
    NEW."fechaTerminada" := NULL;
  ELSIF TG_OP = 'INSERT' THEN
    NEW."fechaTerminada" := COALESCE(NEW."fechaTerminada", LEAST(NEW."fechaLimite", CURRENT_DATE));
  ELSIF OLD."estado" <> 'terminada' THEN
    NEW."fechaTerminada" := CURRENT_DATE;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_actividad_terminada
  BEFORE INSERT OR UPDATE OF "estado" ON "ACTIVIDAD"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_actividad_terminada();

-- ===================== ENTREGABLES y ARCHIVOS =====================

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

CREATE TRIGGER trg_entregable_validar
  BEFORE INSERT ON "ENTREGABLE"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_entregable_validar();

CREATE OR REPLACE FUNCTION trg_fn_archivo_proyecto_validar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT fn_tiene_acceso_proyecto(NEW."usuarioId", NEW."proyectoId") THEN
    RAISE EXCEPTION 'El usuario no tiene acceso al proyecto.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_archivo_proyecto_validar
  BEFORE INSERT ON "ARCHIVO_PROYECTO"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_archivo_proyecto_validar();

-- ===================== PLANTILLAS, REPORTES y MINUTAS =====================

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

CREATE TRIGGER trg_plantilla_validar
  BEFORE INSERT OR UPDATE OF "creadoPor", "campos" ON "PLANTILLA_DOCUMENTO"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_plantilla_validar();

CREATE OR REPLACE FUNCTION trg_fn_documento_validar() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_plantilla "PLANTILLA_DOCUMENTO"%ROWTYPE;
BEGIN
  SELECT * INTO v_plantilla FROM "PLANTILLA_DOCUMENTO" WHERE "id" = NEW."plantillaDocumentoId";

  IF v_plantilla."tipo" <> TG_ARGV[0] THEN
    RAISE EXCEPTION 'La plantilla «%» no es de tipo %.', v_plantilla."nombre", TG_ARGV[0]
      USING ERRCODE = 'check_violation';
  END IF;
  IF v_plantilla."equipoId" IS NOT NULL AND v_plantilla."equipoId" <> NEW."equipoId" THEN
    RAISE EXCEPTION 'La plantilla «%» pertenece a otro equipo.', v_plantilla."nombre"
      USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(NEW."contenido") k
              WHERE k NOT IN (SELECT c->>'clave' FROM jsonb_array_elements(v_plantilla."campos") c)) THEN
    RAISE EXCEPTION 'El contenido tiene campos que no existen en la plantilla.' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'INSERT'
     AND NOT fn_tiene_acceso_proyecto(NEW."creadoPor", fn_proyecto_de_equipo(NEW."equipoId")) THEN
    RAISE EXCEPTION 'El autor no pertenece al proyecto del equipo.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_reporte_validar
  BEFORE INSERT OR UPDATE OF "plantillaDocumentoId", "equipoId", "contenido" ON "REPORTE"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_documento_validar('reporte');

CREATE TRIGGER trg_minuta_validar
  BEFORE INSERT OR UPDATE OF "plantillaDocumentoId", "equipoId", "contenido" ON "MINUTA"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_documento_validar('minuta');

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

CREATE TRIGGER trg_comentario_validar
  BEFORE INSERT ON "COMENTARIO"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_comentario_validar();

-- ===================== GASTOS =====================

CREATE OR REPLACE FUNCTION trg_fn_gasto_validar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT fn_tiene_acceso_proyecto(NEW."usuarioId", NEW."proyectoId") THEN
    RAISE EXCEPTION 'El usuario no tiene acceso al proyecto.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_gasto_validar
  BEFORE INSERT ON "GASTO"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_gasto_validar();

-- ===================== INCIDENTES =====================

CREATE OR REPLACE FUNCTION trg_fn_incidente_validar() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_proyecto BIGINT := fn_proyecto_de_equipo(NEW."equipoId");
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "ACTIVIDAD" WHERE "id" = NEW."actividadId" AND "proyectoId" = v_proyecto) THEN
    RAISE EXCEPTION 'La actividad del incidente no pertenece al proyecto del equipo.' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'INSERT' AND NOT fn_tiene_acceso_proyecto(NEW."reportadoPor", v_proyecto) THEN
    RAISE EXCEPTION 'Quien reporta no pertenece al proyecto.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_incidente_validar
  BEFORE INSERT OR UPDATE OF "actividadId", "equipoId" ON "INCIDENTE"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_incidente_validar();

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

CREATE TRIGGER trg_incidente_notificar
  AFTER INSERT OR UPDATE OF "estado" ON "INCIDENTE"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_incidente_notificar();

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

CREATE TRIGGER trg_reunion_validar
  BEFORE INSERT OR UPDATE OF "estado" ON "REUNION"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_reunion_validar();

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

CREATE TRIGGER trg_reunion_notificar
  AFTER INSERT OR UPDATE OF "estado" ON "REUNION"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_reunion_notificar();

CREATE OR REPLACE FUNCTION trg_fn_usuario_reunion_validar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT fn_usuario_activo(NEW."usuarioId")
     OR NOT fn_tiene_acceso_proyecto(NEW."usuarioId",
                                     (SELECT "proyectoId" FROM "REUNION" WHERE "id" = NEW."reunionId")) THEN
    RAISE EXCEPTION 'El participante % debe estar activo y pertenecer al proyecto.', NEW."usuarioId"
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_usuario_reunion_validar
  BEFORE INSERT ON "USUARIO_REUNION"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_usuario_reunion_validar();

CREATE OR REPLACE FUNCTION trg_fn_usuario_reunion_notificar() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  r "REUNION"%ROWTYPE;
BEGIN
  SELECT * INTO r FROM "REUNION" WHERE "id" = NEW."reunionId";
  IF r."estado" = 'aprobada' AND NEW."usuarioId" <> r."creadoPor" THEN
    PERFORM fn_notificar(NEW."usuarioId", 'reunion',
      format('Reunión «%s» el %s a las %s (%s).', r."titulo",
             to_char(r."fecha", 'DD/MM/YYYY'), to_char(r."hora", 'HH24:MI'), r."modalidad"));
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER trg_usuario_reunion_notificar
  AFTER INSERT ON "USUARIO_REUNION"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_usuario_reunion_notificar();

-- ===================== AGENTE =====================

CREATE OR REPLACE FUNCTION trg_fn_agente_normalizar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW."identificadorDispositivo" := upper(btrim(NEW."identificadorDispositivo"));
  RETURN NEW;
END $$;

CREATE TRIGGER trg_agente_normalizar
  BEFORE INSERT OR UPDATE OF "identificadorDispositivo" ON "AGENTE"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_agente_normalizar();

CREATE OR REPLACE FUNCTION trg_fn_peticion_validar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM "AGENTE" WHERE "id" = NEW."agenteId" AND "usuarioId" = NEW."usuarioId") THEN
      RAISE EXCEPTION 'El dispositivo no pertenece al usuario de la petición.' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT fn_usuario_activo(NEW."usuarioId") THEN
      RAISE EXCEPTION 'El usuario está inactivo.' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW."tipo" <> 'consultar' AND NEW."estado" <> 'pendiente' THEN
      RAISE EXCEPTION 'Las peticiones de tipo % requieren aprobación del líder y nacen pendientes.', NEW."tipo"
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW."tipo" = 'consultar' AND NEW."estado" IN ('aprobada', 'rechazada') THEN
      RAISE EXCEPTION 'Una consulta no se aprueba ni se rechaza.' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF NEW."estado" IS DISTINCT FROM OLD."estado" AND OLD."estado" <> 'pendiente' THEN
    RAISE EXCEPTION 'La petición ya fue %; su estado no puede cambiar.', OLD."estado" USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_peticion_validar
  BEFORE INSERT OR UPDATE OF "estado" ON "PETICION_AGENTE"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_peticion_validar();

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

CREATE TRIGGER trg_peticion_notificar
  AFTER INSERT OR UPDATE OF "estado" ON "PETICION_AGENTE"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_peticion_notificar();

COMMIT;
