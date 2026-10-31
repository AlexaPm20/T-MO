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

CREATE OR REPLACE FUNCTION trg_fn_usuario_ultimo_lider() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."rol" = 'lider' AND OLD."estado" = 'activo'
     AND (NEW."rol" <> 'lider' OR NEW."estado" <> 'activo')
     AND NOT EXISTS (SELECT 1 FROM "USUARIO"
                      WHERE "rol" = 'lider' AND "estado" = 'activo' AND "id" <> OLD."id") THEN
    RAISE EXCEPTION 'No se puede desactivar ni cambiar el rol del último líder activo.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_usuario_ultimo_lider
  BEFORE UPDATE OF "rol", "estado" ON "USUARIO"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_usuario_ultimo_lider();

-- ===================== PROYECTO y EQUIPOS =====================

CREATE OR REPLACE FUNCTION trg_fn_proyecto_validar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT fn_es_lider(NEW."creadoPor") THEN
    RAISE EXCEPTION 'Solo un líder activo puede crear proyectos.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_proyecto_validar
  BEFORE INSERT ON "PROYECTO"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_proyecto_validar();

CREATE OR REPLACE FUNCTION trg_fn_usuario_equipo_validar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT fn_usuario_activo(NEW."usuarioId") THEN
    RAISE EXCEPTION 'El usuario % está inactivo y no puede agregarse a un equipo.', NEW."usuarioId"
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
  IF TG_OP = 'INSERT' AND NOT fn_es_lider(NEW."creadoPor") THEN
    RAISE EXCEPTION 'Solo un líder activo puede crear actividades.' USING ERRCODE = 'check_violation';
  END IF;

  IF NEW."responsableId" IS NOT NULL AND (TG_OP = 'INSERT'
     OR NEW."responsableId" IS DISTINCT FROM OLD."responsableId"
     OR NEW."proyectoId"    IS DISTINCT FROM OLD."proyectoId") THEN
    IF NOT fn_usuario_activo(NEW."responsableId") THEN
      RAISE EXCEPTION 'El responsable está inactivo.' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT fn_pertenece_proyecto(NEW."responsableId", NEW."proyectoId") THEN
      RAISE EXCEPTION 'El responsable debe pertenecer a un equipo del proyecto.' USING ERRCODE = 'check_violation';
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
  IF NOT fn_es_lider(NEW."usuarioId")
     AND NOT EXISTS (SELECT 1 FROM "ACTIVIDAD"
                      WHERE "id" = NEW."actividadId" AND "responsableId" = NEW."usuarioId") THEN
    RAISE EXCEPTION 'Solo el responsable de la actividad o un líder pueden adjuntar entregables.'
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

CREATE OR REPLACE FUNCTION trg_fn_plantilla_validar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."creadoPor" IS NOT NULL AND NOT fn_es_lider(NEW."creadoPor") THEN
    RAISE EXCEPTION 'Solo un líder puede crear plantillas.' USING ERRCODE = 'check_violation';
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
  ELSE
    SELECT fn_proyecto_de_equipo("equipoId") INTO v_proyecto FROM "MINUTA" WHERE "id" = NEW."minutaId";
  END IF;

  IF NOT fn_tiene_acceso_proyecto(NEW."usuarioId", v_proyecto) THEN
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
    PERFORM fn_notificar_lideres('incidente',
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
    NEW."estado" := CASE WHEN fn_es_lider(NEW."creadoPor") THEN 'aprobada' ELSE 'propuesta' END;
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
      PERFORM fn_notificar_lideres('reunion',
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
      PERFORM fn_notificar_lideres('cambio_estado',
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
