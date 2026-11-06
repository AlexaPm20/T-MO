BEGIN;

CREATE OR REPLACE PROCEDURE sp_exigir_lider(p_usuario BIGINT)
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT fn_es_lider(p_usuario) THEN
    RAISE EXCEPTION 'Acción reservada para un líder activo.' USING ERRCODE = 'insufficient_privilege';
  END IF;
END $$;

CREATE OR REPLACE PROCEDURE sp_exigir_lider_proyecto(p_usuario BIGINT, p_proyecto BIGINT)
LANGUAGE plpgsql AS $$
BEGIN
  IF p_proyecto IS NOT NULL AND NOT fn_es_lider_proyecto(p_usuario, p_proyecto) THEN
    RAISE EXCEPTION 'Acción reservada para un líder del proyecto.' USING ERRCODE = 'insufficient_privilege';
  END IF;
END $$;

CREATE OR REPLACE PROCEDURE sp_aprobar_reunion(p_reunion BIGINT, p_lider BIGINT, p_aprobar BOOLEAN)
LANGUAGE plpgsql AS $$
DECLARE
  v_proyecto BIGINT := (SELECT "proyectoId" FROM "REUNION" WHERE "id" = p_reunion);
BEGIN
  CALL sp_exigir_lider_proyecto(p_lider, v_proyecto);
  UPDATE "REUNION"
     SET "estado" = CASE WHEN p_aprobar THEN 'aprobada' ELSE 'rechazada' END
   WHERE "id" = p_reunion AND "estado" = 'propuesta';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La reunión % no existe o ya fue resuelta.', p_reunion USING ERRCODE = 'no_data_found';
  END IF;
END $$;

CREATE OR REPLACE PROCEDURE sp_resolver_peticion(p_peticion BIGINT, p_lider BIGINT, p_aprobar BOOLEAN, p_respuesta TEXT DEFAULT NULL)
LANGUAGE plpgsql AS $$
DECLARE
  v_usuario BIGINT := (SELECT "usuarioId" FROM "PETICION_AGENTE" WHERE "id" = p_peticion);
BEGIN
  IF v_usuario IS NOT NULL AND NOT fn_lidera_a(p_lider, v_usuario) THEN
    RAISE EXCEPTION 'Solo un líder de un proyecto de quien hizo la petición puede resolverla.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE "PETICION_AGENTE"
     SET "estado"    = CASE WHEN p_aprobar THEN 'aprobada' ELSE 'rechazada' END,
         "respuesta" = COALESCE(p_respuesta,
                                CASE WHEN p_aprobar THEN 'Acción ejecutada tras la aprobación del líder.'
                                     ELSE 'El líder rechazó la petición.' END)
   WHERE "id" = p_peticion AND "estado" = 'pendiente';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La petición % no existe o ya fue resuelta.', p_peticion USING ERRCODE = 'no_data_found';
  END IF;
END $$;

CREATE OR REPLACE PROCEDURE sp_cambiar_estado_actividad(p_actividad BIGINT, p_usuario BIGINT, p_estado TEXT)
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT fn_es_lider_proyecto(p_usuario, (SELECT "proyectoId" FROM "ACTIVIDAD" WHERE "id" = p_actividad))
     AND NOT EXISTS (SELECT 1 FROM "ACTIVIDAD" WHERE "id" = p_actividad AND "responsableId" = p_usuario)
     AND EXISTS (SELECT 1 FROM "ACTIVIDAD" WHERE "id" = p_actividad) THEN
    RAISE EXCEPTION 'Solo el responsable o un líder del proyecto pueden cambiar el estado.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE "ACTIVIDAD" SET "estado" = p_estado WHERE "id" = p_actividad;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La actividad % no existe.', p_actividad USING ERRCODE = 'no_data_found';
  END IF;
END $$;

CREATE OR REPLACE PROCEDURE sp_reasignar_actividad(p_actividad BIGINT, p_responsable BIGINT, p_lider BIGINT)
LANGUAGE plpgsql AS $$
DECLARE
  v_proyecto BIGINT := (SELECT "proyectoId" FROM "ACTIVIDAD" WHERE "id" = p_actividad);
BEGIN
  CALL sp_exigir_lider_proyecto(p_lider, v_proyecto);
  UPDATE "ACTIVIDAD" SET "responsableId" = p_responsable WHERE "id" = p_actividad;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La actividad % no existe.', p_actividad USING ERRCODE = 'no_data_found';
  END IF;
END $$;

CREATE OR REPLACE PROCEDURE sp_cambiar_estado_incidente(p_incidente BIGINT, p_lider BIGINT, p_estado TEXT)
LANGUAGE plpgsql AS $$
DECLARE
  v_proyecto BIGINT := (SELECT fn_proyecto_de_equipo("equipoId") FROM "INCIDENTE" WHERE "id" = p_incidente);
BEGIN
  CALL sp_exigir_lider_proyecto(p_lider, v_proyecto);
  UPDATE "INCIDENTE" SET "estado" = p_estado WHERE "id" = p_incidente;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El incidente % no existe.', p_incidente USING ERRCODE = 'no_data_found';
  END IF;
END $$;

CREATE OR REPLACE PROCEDURE sp_eliminar_comentario(p_comentario BIGINT, p_usuario BIGINT)
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "COMENTARIO" c
   WHERE c."id" = p_comentario
     AND (c."usuarioId" = p_usuario OR fn_es_lider_proyecto(p_usuario, COALESCE(
           (SELECT "proyectoId" FROM "ACTIVIDAD" WHERE "id" = c."actividadId"),
           (SELECT fn_proyecto_de_equipo("equipoId") FROM "REPORTE" WHERE "id" = c."reporteId"),
           (SELECT fn_proyecto_de_equipo("equipoId") FROM "MINUTA" WHERE "id" = c."minutaId"))));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El comentario no existe o no tienes permiso para eliminarlo.' USING ERRCODE = 'insufficient_privilege';
  END IF;
END $$;

CREATE OR REPLACE PROCEDURE sp_cambiar_estado_usuario(p_usuario BIGINT, p_lider BIGINT, p_activo BOOLEAN)
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT fn_lidera_a(p_lider, p_usuario) THEN
    RAISE EXCEPTION 'Solo un líder de un proyecto de esa persona puede cambiar su cuenta.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_usuario = p_lider AND NOT p_activo THEN
    RAISE EXCEPTION 'Un líder no puede desactivar su propia cuenta.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE "USUARIO" SET "estado" = CASE WHEN p_activo THEN 'activo' ELSE 'inactivo' END WHERE "id" = p_usuario;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El usuario % no existe.', p_usuario USING ERRCODE = 'no_data_found';
  END IF;
END $$;

CREATE OR REPLACE PROCEDURE sp_registrar_vista(p_usuario BIGINT, p_actividad BIGINT DEFAULT NULL,
                                               p_reporte BIGINT DEFAULT NULL, p_minuta BIGINT DEFAULT NULL)
LANGUAGE sql AS $$
  INSERT INTO "VISTA" ("usuarioId", "actividadId", "reporteId", "minutaId")
  VALUES (p_usuario, p_actividad, p_reporte, p_minuta)
  ON CONFLICT ON CONSTRAINT "uq_vista" DO NOTHING;
$$;

CREATE OR REPLACE PROCEDURE sp_marcar_notificaciones_leidas(p_usuario BIGINT)
LANGUAGE sql AS $$
  UPDATE "NOTIFICACION" SET "leida" = TRUE WHERE "usuarioId" = p_usuario AND NOT "leida";
$$;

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

-- Acepta o rechaza una invitación; solo la persona invitada (por su correo) puede responderla.
-- Al aceptar entra como miembro con el área elegida por el líder
CREATE OR REPLACE PROCEDURE sp_responder_invitacion(p_invitacion BIGINT, p_usuario BIGINT, p_aceptar BOOLEAN)
LANGUAGE plpgsql AS $$
DECLARE
  i "INVITACION"%ROWTYPE;
BEGIN
  SELECT * INTO i FROM "INVITACION" WHERE "id" = p_invitacion AND "estado" = 'pendiente' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La invitación no existe o ya fue respondida.' USING ERRCODE = 'no_data_found';
  END IF;
  IF i."correo" <> (SELECT "correo" FROM "USUARIO" WHERE "id" = p_usuario) THEN
    RAISE EXCEPTION 'Esta invitación es para otro correo.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE "INVITACION" SET "estado" = CASE WHEN p_aceptar THEN 'aceptada' ELSE 'rechazada' END, "fechaRespuesta" = now()
   WHERE "id" = p_invitacion;
  IF p_aceptar THEN
    INSERT INTO "PROYECTO_MIEMBRO" ("proyectoId", "usuarioId", "rol", "funcionId")
    VALUES (i."proyectoId", p_usuario, i."rol", i."funcionId")
    ON CONFLICT ("proyectoId", "usuarioId") DO UPDATE SET
      "rol" = CASE WHEN EXCLUDED."rol" = 'lider' THEN 'lider' ELSE "PROYECTO_MIEMBRO"."rol" END,
      "funcionId" = COALESCE(EXCLUDED."funcionId", "PROYECTO_MIEMBRO"."funcionId");
  END IF;
  PERFORM fn_notificar(i."invitadoPor", 'invitacion',
    format('%s %s tu invitación al proyecto «%s».', fn_nombre_usuario(p_usuario),
           CASE WHEN p_aceptar THEN 'aceptó' ELSE 'rechazó' END,
           (SELECT "nombre" FROM "PROYECTO" WHERE "id" = i."proyectoId")));
END $$;

COMMIT;
