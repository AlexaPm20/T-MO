-- Peticiones al agente desde el chat de la web: no tienen dispositivo («agenteId» vacío).
-- Se valida el dispositivo solo cuando lo hay, y el aviso por dispositivo solo va a quien pidió desde uno.
CREATE OR REPLACE FUNCTION trg_fn_peticion_validar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."agenteId" IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM "AGENTE" WHERE "id" = NEW."agenteId" AND "usuarioId" = NEW."usuarioId") THEN
      RAISE EXCEPTION 'El dispositivo no pertenece al usuario de la petición.' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW."agenteId" IS NULL AND NEW."canal" = 'dispositivo' THEN
      RAISE EXCEPTION 'Una petición del dispositivo necesita su dispositivo.' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT fn_usuario_activo(NEW."usuarioId") THEN
      RAISE EXCEPTION 'El usuario está inactivo.' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW."tipo" = 'consultar' THEN
      IF NEW."estado" NOT IN ('respondida', 'pendiente') THEN
        RAISE EXCEPTION 'Una consulta no se aprueba, rechaza ni ejecuta.' USING ERRCODE = 'check_violation';
      END IF;
    ELSIF NEW."riesgo" = 'alto' AND NEW."estado" <> 'pendiente' THEN
      RAISE EXCEPTION 'Las peticiones de alto riesgo requieren aprobación del líder y nacen pendientes.'
        USING ERRCODE = 'check_violation';
    ELSIF NEW."riesgo" = 'bajo' AND NEW."estado" <> 'ejecutada' THEN
      RAISE EXCEPTION 'Las peticiones de riesgo bajo se ejecutan al momento.' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF NEW."estado" IS DISTINCT FROM OLD."estado" AND OLD."estado" <> 'pendiente' THEN
    RAISE EXCEPTION 'La petición ya fue %; su estado no puede cambiar.', OLD."estado" USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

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
    IF NEW."agenteId" IS NOT NULL THEN
      PERFORM fn_notificar(NEW."usuarioId", 'cambio_estado',
        coalesce(NEW."respuesta", format('Tu petición fue %s.', NEW."estado")), 'dispositivo');
    END IF;
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE VIEW vw_peticiones_pendientes AS
SELECT pa."id", pa."fechaRegistro", pa."tipo", pa."comando", pa."accion",
       pa."usuarioId", fn_nombre_usuario(pa."usuarioId") AS "usuario",
       pa."actividadId", pa."reunionId", coalesce(ag."nombre", 'Chat web')::varchar(80) AS "dispositivo"
  FROM "PETICION_AGENTE" pa
  LEFT JOIN "AGENTE" ag ON ag."id" = pa."agenteId"
 WHERE pa."estado" = 'pendiente';
