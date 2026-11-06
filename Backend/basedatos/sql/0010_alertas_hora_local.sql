-- Las alertas de vencimiento no se repiten en el mismo día local (America/Tijuana), aunque la sesión use UTC
CREATE OR REPLACE PROCEDURE sp_generar_alertas_vencimiento()
LANGUAGE sql AS $$
  INSERT INTO "NOTIFICACION" ("usuarioId", "tipo", "mensaje", "canal")
  SELECT v."responsableId", 'vencimiento',
         CASE WHEN v."vencida"
              THEN format('«%s» venció el %s.', v."titulo", to_char(v."fechaLimite", 'DD/MM/YYYY'))
              WHEN v."diasRestantes" = 0
              THEN format('«%s» vence hoy.', v."titulo")
              ELSE format('«%s» vence en %s día(s) (%s).', v."titulo", v."diasRestantes", to_char(v."fechaLimite", 'DD/MM/YYYY'))
         END,
         'app'
    FROM vw_actividades_por_vencer v
   WHERE NOT EXISTS (SELECT 1 FROM "NOTIFICACION" n
                      WHERE n."usuarioId" = v."responsableId" AND n."tipo" = 'vencimiento'
                        AND (n."fechaRegistro" AT TIME ZONE 'America/Tijuana')::DATE = fn_hoy()
                        AND n."mensaje" LIKE '«' || v."titulo" || '»%');
$$;
