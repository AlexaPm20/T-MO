from pathlib import Path

from django.db import migrations

CARPETA_SQL = Path(__file__).resolve().parent / 'sql'


def soltar_rutinas(patron):
    # patron viene fijo de cada migración (fn\_%, sp\_%…), nunca de una persona
    return f"""
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT p.oid::regprocedure AS firma, p.prokind FROM pg_proc p
            WHERE p.pronamespace = current_schema()::regnamespace AND p.proname LIKE '{patron}' LOOP
    EXECUTE format('DROP %s IF EXISTS %s CASCADE',
                   CASE r.prokind WHEN 'p' THEN 'PROCEDURE' ELSE 'FUNCTION' END, r.firma);
  END LOOP;
END $$;
"""  # noqa: S608


def ejecutar_archivo(nombre, reverso):
    return migrations.RunSQL([(CARPETA_SQL / nombre).read_text(encoding='utf-8')], [reverso])
