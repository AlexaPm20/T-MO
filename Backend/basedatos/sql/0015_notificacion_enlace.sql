-- Las notificaciones de una actividad llevan a esa actividad: NOTIFICACION.enlace guarda la ruta de la web
-- (/actividades?actividad=<id>). fn_notificar recibe el enlace como quinto parámetro opcional.
DROP FUNCTION IF EXISTS fn_notificar(BIGINT, TEXT, TEXT, TEXT);
CREATE OR REPLACE FUNCTION fn_notificar(p_usuario BIGINT, p_tipo TEXT, p_mensaje TEXT, p_canal TEXT DEFAULT 'app',
                                        p_enlace TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE sql AS $$
  INSERT INTO "NOTIFICACION" ("usuarioId", "tipo", "mensaje", "canal", "enlace")
  VALUES (p_usuario, p_tipo, p_mensaje, p_canal, p_enlace);
$$;

CREATE OR REPLACE FUNCTION fn_enlace_actividad(p_actividad BIGINT) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT '/actividades?actividad=' || p_actividad;
$$;

CREATE OR REPLACE FUNCTION trg_fn_actividad_notificar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (TG_OP = 'INSERT' OR NEW."responsableId" IS DISTINCT FROM OLD."responsableId")
     AND NEW."responsableId" <> NEW."creadoPor" THEN
    PERFORM fn_notificar(NEW."responsableId", 'asignacion',
      format('%s te asignó la actividad «%s» (vence el %s).',
             fn_nombre_usuario(NEW."creadoPor"), NEW."titulo", to_char(NEW."fechaLimite", 'DD/MM/YYYY')),
      'app', fn_enlace_actividad(NEW."id"));
  END IF;

  IF TG_OP = 'UPDATE' AND NEW."estado" IS DISTINCT FROM OLD."estado"
     AND NEW."creadoPor" <> NEW."responsableId" THEN
    PERFORM fn_notificar(NEW."creadoPor", 'cambio_estado',
      format('«%s» cambió de %s a %s.', NEW."titulo", OLD."estado", NEW."estado"), 'app', fn_enlace_actividad(NEW."id"));
  END IF;
  RETURN NULL;
END $$;

-- Las alertas de vencimiento no se repiten en el mismo día local (America/Tijuana) y llevan a su actividad
CREATE OR REPLACE PROCEDURE sp_generar_alertas_vencimiento()
LANGUAGE sql AS $$
  INSERT INTO "NOTIFICACION" ("usuarioId", "tipo", "mensaje", "canal", "enlace")
  SELECT v."responsableId", 'vencimiento',
         CASE WHEN v."vencida"
              THEN format('«%s» venció el %s.', v."titulo", to_char(v."fechaLimite", 'DD/MM/YYYY'))
              WHEN v."diasRestantes" = 0
              THEN format('«%s» vence hoy.', v."titulo")
              ELSE format('«%s» vence en %s día(s) (%s).', v."titulo", v."diasRestantes", to_char(v."fechaLimite", 'DD/MM/YYYY'))
         END,
         'app', fn_enlace_actividad(v."id")
    FROM vw_actividades_por_vencer v
   WHERE NOT EXISTS (SELECT 1 FROM "NOTIFICACION" n
                      WHERE n."usuarioId" = v."responsableId" AND n."tipo" = 'vencimiento'
                        AND (n."fechaRegistro" AT TIME ZONE 'America/Tijuana')::DATE = fn_hoy()
                        AND n."mensaje" LIKE '«' || v."titulo" || '»%');
$$;

-- Las que ya existían se enlazan por el título entre comillas, si es único en los proyectos del usuario
UPDATE "NOTIFICACION" n SET "enlace" = fn_enlace_actividad(a."id")
  FROM "ACTIVIDAD" a
 WHERE n."enlace" IS NULL AND n."tipo" IN ('asignacion', 'vencimiento', 'cambio_estado')
   AND n."mensaje" LIKE '%«' || a."titulo" || '»%'
   AND (a."responsableId" = n."usuarioId" OR a."creadoPor" = n."usuarioId")
   AND (SELECT count(*) FROM "ACTIVIDAD" b WHERE b."titulo" = a."titulo"
          AND (b."responsableId" = n."usuarioId" OR b."creadoPor" = n."usuarioId")) = 1;
