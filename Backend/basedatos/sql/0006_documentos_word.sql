DROP TRIGGER IF EXISTS trg_reporte_validar ON "REPORTE";
DROP TRIGGER IF EXISTS trg_minuta_validar ON "MINUTA";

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
  IF v_plantilla."archivo" IS NOT NULL AND NEW."archivo" IS NULL THEN
    RAISE EXCEPTION 'La plantilla «%» es un documento Word: guarda el archivo .docx editado.', v_plantilla."nombre"
      USING ERRCODE = 'check_violation';
  END IF;
  IF v_plantilla."archivo" IS NULL AND NEW."archivo" IS NOT NULL THEN
    RAISE EXCEPTION 'La plantilla «%» es de campos: el documento no lleva archivo Word.', v_plantilla."nombre"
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
  BEFORE INSERT OR UPDATE OF "plantillaDocumentoId", "equipoId", "contenido", "archivo" ON "REPORTE"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_documento_validar('reporte');

CREATE TRIGGER trg_minuta_validar
  BEFORE INSERT OR UPDATE OF "plantillaDocumentoId", "equipoId", "contenido", "archivo" ON "MINUTA"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_documento_validar('minuta');
