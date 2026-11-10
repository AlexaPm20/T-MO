-- Peticiones al agente por nivel de riesgo: las de riesgo bajo se ejecutan solas y nacen «ejecutada»;
-- las de riesgo alto nacen «pendiente» hasta que un líder las acepte o las deniegue
UPDATE "PETICION_AGENTE" SET "riesgo" = 'alto' WHERE "tipo" <> 'consultar';

CREATE OR REPLACE FUNCTION trg_fn_peticion_validar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM "AGENTE" WHERE "id" = NEW."agenteId" AND "usuarioId" = NEW."usuarioId") THEN
      RAISE EXCEPTION 'El dispositivo no pertenece al usuario de la petición.' USING ERRCODE = 'check_violation';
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
