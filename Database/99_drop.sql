BEGIN;

DROP TABLE IF EXISTS
  "MODELO_ANALISIS", "CONJUNTO_DATOS", "EXTRACCION",
  "NOTIFICACION", "PETICION_AGENTE", "AGENTE",
  "USUARIO_REUNION", "REUNION",
  "INCIDENTE", "GASTO",
  "VISTA", "COMENTARIO", "MINUTA", "REPORTE", "PLANTILLA_DOCUMENTO",
  "ARCHIVO_PROYECTO", "ENTREGABLE", "ACTIVIDAD",
  "USUARIO_EQUIPO", "EQUIPO", "INVITACION", "PROYECTO_MIEMBRO", "PROYECTO", "FUNCION", "USUARIO"
  CASCADE;

DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT p.oid::regprocedure AS firma, p.prokind
             FROM pg_proc p
            WHERE p.pronamespace = 'public'::regnamespace
              AND (p.proname LIKE 'fn\_%' OR p.proname LIKE 'trg\_fn\_%' OR p.proname LIKE 'sp\_%') LOOP
    EXECUTE format('DROP %s IF EXISTS %s CASCADE',
                   CASE r.prokind WHEN 'p' THEN 'PROCEDURE' ELSE 'FUNCTION' END, r.firma);
  END LOOP;
END $$;

COMMIT;
