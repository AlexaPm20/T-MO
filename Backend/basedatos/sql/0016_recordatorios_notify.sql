-- El vigilante de recordatorios (manage.py enviar_recordatorios) duerme hasta el próximo aviso y escucha
-- el canal tmo_recordatorios: estos triggers lo despiertan cuando cambia algo que mueve sus horarios
-- (reunión nueva, borrada, reprogramada, aprobada o rechazada, o marcas de enviado borradas al editarla).
-- El mensaje es solo una pista ('reunion:<id>'); el vigilante siempre vuelve a leer y validar el estado actual.
-- NOTIFY se entrega al confirmar la transacción y se agrupa si se repite el mismo mensaje en ella.
CREATE OR REPLACE FUNCTION trg_fn_recordatorios_avisar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'REUNION' THEN
    PERFORM pg_notify('tmo_recordatorios',
                      'reunion:' || CASE WHEN TG_OP = 'DELETE' THEN OLD."id" ELSE NEW."id" END);
  ELSE
    PERFORM pg_notify('tmo_recordatorios', 'marcas');
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS trg_reunion_recordatorios_alta ON "REUNION";
CREATE TRIGGER trg_reunion_recordatorios_alta
  AFTER INSERT OR DELETE ON "REUNION"
  FOR EACH ROW EXECUTE FUNCTION trg_fn_recordatorios_avisar();

DROP TRIGGER IF EXISTS trg_reunion_recordatorios_cambio ON "REUNION";
CREATE TRIGGER trg_reunion_recordatorios_cambio
  AFTER UPDATE OF "fecha", "hora", "estado" ON "REUNION"
  FOR EACH ROW
  WHEN (OLD."fecha" IS DISTINCT FROM NEW."fecha" OR OLD."hora" IS DISTINCT FROM NEW."hora"
        OR OLD."estado" IS DISTINCT FROM NEW."estado")
  EXECUTE FUNCTION trg_fn_recordatorios_avisar();

-- Al editar una reunión se borran sus marcas para re-enviar los avisos; enviar (INSERT) no despierta a nadie
DROP TRIGGER IF EXISTS trg_recordatorio_reunion_borrado ON "RECORDATORIO_REUNION";
CREATE TRIGGER trg_recordatorio_reunion_borrado
  AFTER DELETE ON "RECORDATORIO_REUNION"
  FOR EACH STATEMENT EXECUTE FUNCTION trg_fn_recordatorios_avisar();
