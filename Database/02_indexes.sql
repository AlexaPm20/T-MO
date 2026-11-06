BEGIN;

CREATE INDEX "ix_usuario_equipo_usuario" ON "USUARIO_EQUIPO" ("usuarioId");
CREATE INDEX "ix_proyecto_miembro_funcion" ON "PROYECTO_MIEMBRO" ("funcionId");
CREATE INDEX "ix_equipo_proyecto"        ON "EQUIPO" ("proyectoId");
CREATE INDEX "ix_proyecto_estado"        ON "PROYECTO" ("estado");
CREATE INDEX "ix_proyecto_miembro_usuario" ON "PROYECTO_MIEMBRO" ("usuarioId");
CREATE INDEX "ix_invitacion_correo"      ON "INVITACION" (lower("correo"), "estado");

CREATE INDEX "ix_actividad_proyecto_estado" ON "ACTIVIDAD" ("proyectoId", "estado");
CREATE INDEX "ix_actividad_responsable"     ON "ACTIVIDAD" ("responsableId", "estado");
CREATE INDEX "ix_actividad_funcion"         ON "ACTIVIDAD" ("funcionId");
CREATE INDEX "ix_actividad_fecha_limite"    ON "ACTIVIDAD" ("fechaLimite") WHERE "estado" <> 'terminada';

CREATE INDEX "ix_entregable_actividad"       ON "ENTREGABLE" ("actividadId");
CREATE INDEX "ix_archivo_proyecto_proyecto"  ON "ARCHIVO_PROYECTO" ("proyectoId");

CREATE INDEX "ix_plantilla_documento_tipo" ON "PLANTILLA_DOCUMENTO" ("tipo", "equipoId");
CREATE INDEX "ix_reporte_equipo"           ON "REPORTE" ("equipoId", "fechaRegistro" DESC);
CREATE INDEX "ix_minuta_equipo"            ON "MINUTA" ("equipoId", "fechaRegistro" DESC);
CREATE INDEX "ix_comentario_actividad"     ON "COMENTARIO" ("actividadId") WHERE "actividadId" IS NOT NULL;
CREATE INDEX "ix_comentario_reporte"       ON "COMENTARIO" ("reporteId")   WHERE "reporteId" IS NOT NULL;
CREATE INDEX "ix_comentario_minuta"        ON "COMENTARIO" ("minutaId")    WHERE "minutaId" IS NOT NULL;
CREATE INDEX "ix_vista_actividad"          ON "VISTA" ("actividadId") WHERE "actividadId" IS NOT NULL;
CREATE INDEX "ix_vista_reporte"            ON "VISTA" ("reporteId")   WHERE "reporteId" IS NOT NULL;
CREATE INDEX "ix_vista_minuta"             ON "VISTA" ("minutaId")    WHERE "minutaId" IS NOT NULL;

CREATE INDEX "ix_gasto_proyecto"      ON "GASTO" ("proyectoId", "fechaGasto" DESC);
CREATE INDEX "ix_incidente_equipo"    ON "INCIDENTE" ("equipoId", "estado");
CREATE INDEX "ix_incidente_actividad" ON "INCIDENTE" ("actividadId");
CREATE INDEX "ix_reunion_proyecto"    ON "REUNION" ("proyectoId", "fecha");
CREATE INDEX "ix_reunion_propuestas"  ON "REUNION" ("proyectoId") WHERE "estado" = 'propuesta';
CREATE INDEX "ix_usuario_reunion_usuario" ON "USUARIO_REUNION" ("usuarioId");

CREATE INDEX "ix_peticion_agente_pendiente" ON "PETICION_AGENTE" ("fechaRegistro") WHERE "estado" = 'pendiente';
CREATE INDEX "ix_peticion_agente_usuario"   ON "PETICION_AGENTE" ("usuarioId", "fechaRegistro" DESC);
CREATE INDEX "ix_notificacion_usuario"      ON "NOTIFICACION" ("usuarioId", "fechaRegistro" DESC);
CREATE INDEX "ix_notificacion_no_leida"     ON "NOTIFICACION" ("usuarioId") WHERE NOT "leida";

CREATE INDEX "ix_conjunto_datos_extraccion" ON "CONJUNTO_DATOS" ("extraccionId");
CREATE INDEX "ix_modelo_analisis_conjunto"  ON "MODELO_ANALISIS" ("conjuntoDatosId");

COMMIT;
