-- Una actividad solo se marca como terminada si ya tiene al menos un entregable (archivo o enlace),
-- y solo la cambian su responsable o un líder del proyecto
CREATE OR REPLACE PROCEDURE sp_cambiar_estado_actividad(p_actividad BIGINT, p_usuario BIGINT, p_estado TEXT)
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "ACTIVIDAD" WHERE "id" = p_actividad) THEN
    RAISE EXCEPTION 'La actividad % no existe.', p_actividad USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT fn_es_lider_proyecto(p_usuario, (SELECT "proyectoId" FROM "ACTIVIDAD" WHERE "id" = p_actividad))
     AND NOT EXISTS (SELECT 1 FROM "ACTIVIDAD" WHERE "id" = p_actividad AND "responsableId" = p_usuario) THEN
    RAISE EXCEPTION 'Solo el responsable o un líder del proyecto pueden cambiar el estado.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_estado = 'terminada' AND NOT EXISTS (SELECT 1 FROM "ENTREGABLE" WHERE "actividadId" = p_actividad) THEN
    RAISE EXCEPTION 'Sube al menos un entregable antes de marcar la actividad como terminada.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE "ACTIVIDAD" SET "estado" = p_estado WHERE "id" = p_actividad;
END $$;
