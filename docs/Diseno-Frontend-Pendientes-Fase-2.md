# Diseño del frontend — plan completo y pendientes

**Fecha:** 3 de diciembre de 2026  
**Rama:** `dev`  
**Último commit subido:** `0ee250a` — `style(frontend): estandarizar botones, filtros y esqueletos`

Este documento cubre **todo el barrido de diseño del frontend**: fases terminadas, cambios en local, verificaciones pendientes y la fase de cards/evidencias. No incluye entregables de documentación Word ni cambios de backend.

---

## 1. Fases del barrido

| Fase | Alcance | Estado |
|---|---|---|
| Fase 0 | Diagnóstico visual y capturas de los problemas | Terminada |
| Fase 1 | Base visual compartida y pantallas críticas | Terminada y subida a `dev` |
| Fase 2 | Módulos restantes, tablas, acciones, filtros densos y móvil | En local, sin commit; falta verificar |
| Fase 3 | Bordes iguales en cards y vista de evidencias de Incidentes/Presupuesto | Pendiente |
| Fase 4 | Regresión visual, temas, lint/build y cierre | Pendiente |

> Importante: la fase 2 no se debe comprometer ni subir hasta terminar su verificación. La fase 3 todavía no se ha implementado.

---

## 2. Fase 1 — terminada y subida

Commit: `0ee250a`

Incluye:

- Botones estandarizados: primario, secundario, fantasma, peligro y tamaños compactos.
- Selects, buscadores, fechas, chips e interruptores con altura y colores consistentes.
- Editor de reportes/minutas con un solo botón de guardar/publicar.
- Descarga de PDF fuera del editor.
- Nombres de plantillas cortos y campo de dos líneas para nombres largos.
- Barras de calendario y actividades adaptables, sin cortar el switch.
- Esqueletos a medida de Inicio, Registro, Banco, Guías, Voz, Aprendizaje y Conocimiento.
- Corrección de scroll horizontal en escritorio y móvil.

---

## 3. Fase 2 — aplicada en local, sin commit

### Plantillas y nombres

- Se agregó `Frontend/src/modulos/documentos/nombres.js`.
- El helper `nombreCortoPlantilla()` acorta únicamente lo que se muestra:
  - `Plantilla de minuta - App de inventario` → `App de inventario`
  - `Plantilla de reporte · T'MO` → `Reporte T'MO`
  - `Plantilla de minuta de reunión` → `Minuta de reunión`
  - `Plantilla de Minuta` → `Minuta`
- Se usa en:
  - `EditorDocumento.jsx`
  - `DocumentosPage.jsx` (etiquetas de tabla y tarjetas)
  - `Plantillas.jsx` (lista, vista previa y nombre de copia)
- **No se modificaron los nombres guardados en la base de datos.**

### Filtros densos

- `HistorialAgentePage.jsx`:
  - Etiquetas cortas: `Estado`, `Tipo`, `Riesgo`, `Personas`.
  - Fechas agrupadas para que no queden separadas.
  - Barra marcada como `barra-filtros-densa`.
- `RegistroConsola.jsx`:
  - Fechas agrupadas.
  - Barra marcada como `barra-filtros-densa`.
- `estandar-ui.css`:
  - Las barras densas reparten sus controles en dos filas.
  - La búsqueda ya no queda sola en una tercera fila.
  - Solo `Actividades` usa `barra-filtros-una-fila` para forzar una fila en escritorio.
  - Se agregó `.rango-fechas`.

### Usuarios y equipos en móvil

- Los filtros ahora se muestran como `Equipos` y `Áreas`.
- En teléfono, los dos filtros comparten el ancho y el botón `Invitar` pasa a su propio renglón.
- El icono de invitaciones del encabezado se alinea a la derecha en móvil.
- Pendiente: revisar si ese icono aislado se ve suficientemente claro o si conviene mostrarle una etiqueta.

### Acciones y botones de icono

- Se cambiaron los botones de acción de 36 px a **32 × 32 px**.
- Se intentó usar `:has(> svg:only-child)`, pero ese selector también reducía botones con texto porque los nodos de texto no cuentan como hijos CSS.
- Se corrigió a:

```css
.btn.chico[aria-label]:has(> svg)
```

- Esto mantiene en 32 px los botones que solo tienen icono y `aria-label`, sin reducir botones con texto.
- También se ajustaron:
  - `btn-icono` a 32 px.
  - `btn-icono-ticket` a 32 px.
  - El menú de conversaciones del agente a 32 px.
  - La barra de Oficina para que botones y selector midan 40 px.

### Actividades

- La barra usa `barra-filtros-una-fila`.
- En escritorio conserva una fila; en móvil los chips se acomodan sin sacar scroll horizontal.

### Pendiente inmediato de verificación

La última comprobación visual de **Oficina** quedó interrumpida.

- [ ] Abrir `Agente → Oficina` en 1440 px y comprobar que:
  - `Personalizar mi agente`, `Dar día libre` y el selector de proyecto no se encimen.
  - Los tres controles midan 40 px de alto.
  - El selector no se corte.
- [ ] Repetir en 1200 px y 390 px.
- [ ] Verificar que los botones con texto no se hayan reducido a 32 px por el selector `[aria-label]:has(> svg)`:
  - `Personalizar mi agente`
  - `Dar día libre`
  - `Invitar`
  - `Copiar comando`
  - `No entendida`
  - `Cancelar`
- [ ] Verificar que los botones solo-icono sí sigan en 32 px:
  - Plantillas: ver, editar copia, eliminar.
  - Usuarios: editar/eliminar área y equipo, cerrar aviso.
  - Consola: editar/eliminar en Banco, Guías, Voz y Aprendizaje.
  - Visor PDF: zoom.
  - Archivos de proyecto: quitar enlace/archivo.

### Barrido de la fase 2

- [ ] Revisar todas las rutas a 1440 px:
  - `/dashboard`
  - `/proyectos`
  - `/actividades`
  - `/calendario`
  - `/incidentes`
  - `/reportes`
  - `/minutas`
  - `/archivos`
  - `/presupuesto`
  - `/usuarios-equipos`
  - `/perfil`
  - `/agente`
  - `/agente/historial`
  - `/consola`
  - `/consola/registro`
  - `/consola/banco`
  - `/consola/guias`
  - `/consola/conocimiento`
  - `/notificaciones`
  - `/invitaciones`
- [ ] Confirmar `scrollWidth === clientWidth` en todas.
- [ ] Confirmar que no haya textos cortados en selects, buscadores, chips o botones.
- [ ] Repetir a 390 px y comprobar scroll horizontal cero.
- [ ] Revisar tablas con detalle lateral:
  - Incidentes.
  - Presupuesto.
  - Si la tabla queda demasiado comprimida, decidir si se ocultan columnas secundarias o se amplía el panel.
- [ ] Revisar tablas de Documentos y Usuarios con acciones en la última columna.
- [ ] Revisar que las tablas se conviertan correctamente en tarjetas en móvil.
- [ ] Revisar el filtro del Historial del agente: tiene muchos controles y queda muy alto; decidir si se deja así o se convierte en panel colapsable.
- [ ] Revisar el filtro del Registro de la consola: mismo caso.
- [ ] Revisar el encabezado de Usuarios: el icono de invitaciones queda aislado a la derecha.
- [ ] Revisar tema claro y oscuro.

---

## 4. Fase 3 — cards y evidencias

Esta fase todavía **no se ha implementado**. Es la siguiente después de cerrar la verificación de la fase 2.

### 4.1 Bordes iguales en cards

- [ ] Unificar el radio de las cards principales con `var(--r)` y el de las superficies internas con `var(--r-s)`.
- [ ] Revisar que todas las cards tengan el mismo borde, fondo y recorte:
  - `.card`
  - `.kpi`
  - `.doc-mosaico`
  - `.proyecto-card`
  - `.ticket`
  - `.columna-actividades`
  - `.card-cab`
  - `.panel-notif`
  - tarjetas de consola y de guías
- [ ] Revisar casos donde una card hija tiene un radio distinto o queda con esquina recta:
  - Cards dentro de grids.
  - Cards con tablas dentro.
  - Cards con imágenes o previews.
  - Cards con `overflow: visible` que dejan ver esquinas cuadradas.
- [ ] Confirmar que el recorte (`overflow: hidden`) no corte sombras, badges ni botones.
- [ ] Revisar el mismo criterio en escritorio, tablet y móvil.

### 4.2 Evidencias en Incidentes y Presupuesto

La vista de evidencia se comparte entre Incidentes y Presupuesto mediante `Frontend/src/componentes/Ticket.jsx` y `Frontend/src/estilos/modulos/ticket.css`.

- [ ] Revisar el detalle de un incidente con evidencia.
- [ ] Revisar el detalle de un gasto con evidencia.
- [ ] Comprobar que tengan esquinas redondeadas y recorte correcto:
  - Panel del ticket (`.ticket`).
  - Cabecera del ticket (`.ticket-cab`).
  - Cuerpo y secciones (`.ticket-parte`, `.ticket-medio`, `.ticket-pie`).
  - Tarjeta de archivo (`.evidencia-tarjeta`).
  - Archivo cargado (`.evidencia-archivo`).
  - Miniatura de imagen (`.evidencia-miniatura`).
  - Vista de documento (`.evidencia-documento`).
  - Portada de PDF (`.evidencia-pdf-portada`).
  - Zona para arrastrar archivos (`.evidencia-soltar`).
- [ ] Verificar que las imágenes, iframes y previews no muestren esquinas blancas o cuadradas por falta de `overflow: hidden`.
- [ ] Revisar los botones dentro de la evidencia:
  - `Ver completa`.
  - `Adjuntar evidencia`.
  - Quitar/eliminar.
  - Descargar.
- [ ] Revisar la vista de evidencia en móvil, donde el ticket pasa a pantalla completa.
- [ ] Revisar que el panel de detalle y la tabla seleccionada mantengan el mismo radio y no se recorten.
- [ ] Revisar tema claro y oscuro.

### 4.3 Archivos probablemente implicados

```text
Frontend/src/componentes/Ticket.jsx
Frontend/src/componentes/CampoEvidencia.jsx
Frontend/src/estilos/modulos/ticket.css
Frontend/src/estilos/modulos/componentes.css
Frontend/src/estilos/modulos/documentos.css
Frontend/src/estilos/modulos/proyectos.css
Frontend/src/estilos/modulos/actividades.css
Frontend/src/consola/consola.css
```

---

## 5. Fase 4 — cierre

### Verificación técnica

Desde `Frontend/`:

```bash
npm run lint
npm run build
```

Criterios:

- [ ] Sin errores de lint.
- [ ] Build correcto.
- [ ] Sin errores nuevos en la consola del navegador.
- [ ] Sin scroll horizontal de página en 1440, 1200 y 390 px.
- [ ] Sin controles encimados ni texto cortado.
- [ ] Cards y evidencias con bordes consistentes.
- [ ] Tema claro y oscuro revisados.

También conviene repetir la prueba de sesión:

```bash
cd Backend
.venv/bin/python manage.py shell -c "from usuarios.models import Usuario; Usuario.objects.update(sesion_activa=False)"
```

### Commit y push

Cuando terminen las fases 2 y 3:

```bash
git add Frontend/src/...
git commit -m "style(frontend): completar barrido de tablas, acciones y evidencias"
git push origin dev
```

No incluir en ese commit los documentos Word pendientes que siguen sin seguimiento.

---

## 6. Archivos modificados en la fase 2

Sin comprometer:

```text
Frontend/src/consola/RegistroConsola.jsx
Frontend/src/estilos/modulos/estandar-ui.css
Frontend/src/modulos/actividades/ActividadesPage.jsx
Frontend/src/modulos/agente/HistorialAgentePage.jsx
Frontend/src/modulos/documentos/DocumentosPage.jsx
Frontend/src/modulos/documentos/EditorDocumento.jsx
Frontend/src/modulos/documentos/Plantillas.jsx
Frontend/src/modulos/usuarios-equipos/UsuariosEquiposPage.jsx
Frontend/src/modulos/documentos/nombres.js  (nuevo)
```

No se tocó el backend ni los documentos Word.

---

## 7. Criterio para dar por cerrado todo el barrido

1. Oficina verificada en escritorio y móvil.
2. Sin botones con texto reducidos ni controles encimados.
3. Todas las rutas con scroll horizontal cero.
4. Tablas y acciones consistentes en escritorio y móvil.
5. Cards con bordes y recortes iguales.
6. Evidencias de Incidentes y Presupuesto con esquinas redondeadas en todos sus contenedores.
7. Tema claro y oscuro revisados.
8. `lint` y `build` correctos.
9. Commit y push de las fases 2 y 3.
