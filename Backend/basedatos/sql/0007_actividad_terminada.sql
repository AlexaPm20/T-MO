-- Fecha en que cada actividad se terminó; las ya terminadas toman su fecha límite (o hoy, si aún no llega)
UPDATE "ACTIVIDAD" SET "fechaTerminada" = LEAST("fechaLimite", CURRENT_DATE)
 WHERE "estado" = 'terminada' AND "fechaTerminada" IS NULL;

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
