-- Entrega de una actividad como en un aula virtual: el responsable (o un líder) junta sus archivos y enlaces y al
-- «Marcar como terminada» se guardan todos y la actividad termina, en una sola transacción (todo o nada).
-- p_entregables es un arreglo JSON de {nombre, tipo, url}; puede ir vacío si la actividad ya tenía entregables.
CREATE OR REPLACE PROCEDURE sp_entregar_actividad(p_actividad BIGINT, p_usuario BIGINT, p_entregables JSONB)
LANGUAGE plpgsql AS $$
DECLARE
  e JSONB;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "ACTIVIDAD" WHERE "id" = p_actividad) THEN
    RAISE EXCEPTION 'La actividad % no existe.', p_actividad USING ERRCODE = 'no_data_found';
  END IF;
  IF (SELECT "estado" FROM "ACTIVIDAD" WHERE "id" = p_actividad) = 'terminada' THEN
    RAISE EXCEPTION 'La actividad ya está terminada.' USING ERRCODE = 'check_violation';
  END IF;
  IF jsonb_typeof(coalesce(p_entregables, '[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'Los entregables deben ser una lista.' USING ERRCODE = 'check_violation';
  END IF;
  FOR e IN SELECT * FROM jsonb_array_elements(coalesce(p_entregables, '[]'::jsonb)) LOOP
    -- El trigger de ENTREGABLE valida que lo suba el responsable o un líder; los CHECK, el tipo y la URL
    INSERT INTO "ENTREGABLE" ("nombre", "tipo", "url", "actividadId", "usuarioId")
    VALUES (left(coalesce(nullif(btrim(e->>'nombre'), ''), 'Entregable'), 200), e->>'tipo', e->>'url', p_actividad, p_usuario);
  END LOOP;
  -- Valida permisos y que haya al menos un entregable
  CALL sp_cambiar_estado_actividad(p_actividad, p_usuario, 'terminada');
END $$;

-- Quita un entregable subido por error: quien lo subió o un líder del proyecto, y solo mientras la actividad no esté
-- terminada (para cambiar lo entregado, primero se regresa a «en proceso»).
CREATE OR REPLACE PROCEDURE sp_quitar_entregable(p_entregable BIGINT, p_usuario BIGINT)
LANGUAGE plpgsql AS $$
DECLARE
  v_actividad BIGINT;
  v_autor BIGINT;
BEGIN
  SELECT "actividadId", "usuarioId" INTO v_actividad, v_autor FROM "ENTREGABLE" WHERE "id" = p_entregable;
  IF v_actividad IS NULL THEN
    RAISE EXCEPTION 'El entregable % no existe.', p_entregable USING ERRCODE = 'no_data_found';
  END IF;
  IF v_autor <> p_usuario
     AND NOT fn_es_lider_proyecto(p_usuario, (SELECT "proyectoId" FROM "ACTIVIDAD" WHERE "id" = v_actividad)) THEN
    RAISE EXCEPTION 'Solo quien subió el entregable o un líder del proyecto pueden quitarlo.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF (SELECT "estado" FROM "ACTIVIDAD" WHERE "id" = v_actividad) = 'terminada' THEN
    RAISE EXCEPTION 'La actividad ya está terminada: regrésala a «en proceso» para cambiar sus entregables.'
      USING ERRCODE = 'check_violation';
  END IF;
  DELETE FROM "ENTREGABLE" WHERE "id" = p_entregable;
END $$;
