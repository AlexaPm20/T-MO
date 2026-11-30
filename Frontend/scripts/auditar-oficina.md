# Auditoría automática de la oficina

Herramienta de solo lectura para revisar el plano lógico, los datos de `datos.js` y las rutas de
`ruta.js` antes y después de la migración a 120 × 120. **No modifica** `motor.js`, `datos.js`,
`Muebles.jsx`, `Escena3D.jsx` ni el layout. Solo importa los módulos y reporta hallazgos.

## Ejecutar

```bash
cd Frontend

# Resumen legible en consola. Sale con código 1 si hay fallos.
npm run auditar:oficina

# Incluye también las comprobaciones correctas.
npm run auditar:oficina -- --detalle

# Guarda un informe Markdown y no falla el comando (útil para línea base).
npm run auditar:oficina -- --out scripts/auditoria-oficina-baseline.md --permitir-fallos

# Salida JSON completa, incluidos todos los pares de ruta con fallo.
npm run auditar:oficina -- --json > /tmp/auditoria-oficina.json
```

Opciones:

| Opción | Efecto |
|---|---|
| `--detalle`, `-v` | Muestra también las comprobaciones correctas. |
| `--out <archivo>` | Escribe el informe Markdown en la ruta indicada. |
| `--json` | Imprime JSON a la salida estándar. |
| `--permitir-fallos` | Devuelve código 0 aunque haya fallos. |

La ruta de `--out` se interpreta desde `Frontend/`.

## Qué audita

- **Contrato dimensional:** detecta el lado lógico desde `LADO_LOGICO`, `LADO` o
  `LADO_FISICO / ESCALA`; descubre el lado real de la rejilla de `ruta.js`; comprueba centro, escala,
  `aMundo` en centro y esquinas, `deMundo` si existe, y bordes 0/lado (0/120 cuando la migración está
  presente). También avisa si el backend ya acepta 120 y el frontend sigue en 100.
- **Slots y layout:** 18 escritorios y 18 camas, slots 0..17, sin duplicados ni posiciones fuera de
  zona; posición del monito en las camas; rectángulos de colisión; `camasPara`, `camasParaSlots`,
  `camaParaSlot`, `crearAgentes(18)` y el caso 19.
- **DESTINOS:** coordenadas finitas, rango, zona esperada, pose, asiento y solapamiento de los puntos
  de pie con muebles.
- **Fiesta:** 22 puntos de `PUNTOS_FIESTA`, claves y coordenadas únicas, dentro del patio y fuera de
  los obstáculos de fiesta; separación mínima; revisión de `FIESTA` como dato secundario.
- **Juegos:** dos lados por mesa, dentro de la sala, fuera de la mesa y libres en la rejilla.
- **Mobiliario:** sofás, sillas, bancos, máquinas, libreros y mesas dentro de su zona y de 0..lado.
- **NPC:** recepcionista, payaso, tiburón, dinosaurio, mascotas y dormideros; zona, rango y celdas
  bloqueadas.
- **Distancias y solapamientos:** separación mínima de 2 unidades entre puntos de pie y puntos de pie
  dentro de obstáculos reales.
- **Rutas:** matriz de 18 escritorios + 18 camas + asientos + lados de juego contra destinos
  representativos de todas las zonas. Comprueba que exista ruta, `rutaLibre`, inicio cerca de la
  posición real o del acceso declarado, fin en el acceso/asiento/cama y recorte silencioso cuando el
  destino no se alcanza. Los fallos se agrupan por motivo, salida y llegada.
- **Casos límite:** bordes 0/lado, destino encerrado, ruta al mismo punto y activación automática de
  0/120.

## Interpretación

- `❌ fail`: incumple un invariante o produce un salto/recorte. Debe corregirse antes de la salida.
- `⚠️ warn`: riesgo o dato que conviene revisar; no siempre bloquea (por ejemplo, un mueble contra el
  muro o un NPC que se recoloca al caminar).
- `ℹ️ info`: contexto, migración pendiente o recuento.
- `✅ ok`: comprobación superada. Solo se muestra con `--detalle`.

Los mensajes incluyen una **fuente aproximada** (`archivo:línea` o función). Las líneas pueden
moverse después de la migración; el nombre de la función o del bloque sigue siendo la referencia.

## Prueba del contrato dimensional

`src/modulos/oficina/plano.test.js` valida `aMundo`, centro y escala con el lado actual. La prueba
específica de 120 (centro 60, escala 0.30, esquinas ±18) y la de `deMundo` se **saltan solas**
mientras no exista la migración; al exportar `LADO_LOGICO = 120` y `deMundo`, se activan sin tocar el
archivo.

```bash
cd Frontend
node --test src/modulos/oficina/plano.test.js
```

## Estado actual (línea base)

El informe generado en `scripts/auditoria-oficina-baseline.md` corresponde al commit de la rama
`feat/oficina-qa` antes de aplicar el layout 120. Resume los fallos conocidos para que el agente
principal los use como lista de trabajo. Los principales son:

1. El backend acepta `0..120`, pero `ruta.js` y `plano.js` siguen en 100.
2. Las camas 15–17 se salen del dormitorio (posición del monito y rectángulo del mueble).
3. Las rutas desde escritorios, camas y asientos empiezan en una celda libre sustituta, no en la
   posición real, porque no hay nodos de acceso declarados.
4. La rejilla `sinPatio` encierra el acceso de 16 escritorios: el patio inflado y los escritorios
   compactos dejan un bolsillo de 1–2 celdas sin salida.
5. Varios accesos de sillón calculados con `conAcceso` caen dentro de obstáculos (sofás del patio,
   ventana, fiesta).
6. `DESTINOS.recreativa[6]` (58, 64.5) cae dentro de una bocina de fiesta, y `juegos:1` está a
   1.41 u de `ventana:2` (mínimo 2).
7. Los libreros tienen el centro en `y=1.5`, fuera de la zona de lectura que empieza en `y=2`; es un
   aviso de borde, no un bloqueo. Los frentes de los libreros 1 y 2 caen en una celda inflada y la
   ruta termina en el acceso más cercano.
8. `FIESTA` (datos secundarios) tiene puntos dentro de plantas, árboles y bocinas; el motor actual usa
   `PUNTOS_FIESTA`, así que se reporta como aviso.

La auditoría no corrige nada por sí sola: el agente principal decide el layout, los accesos y la
migración. Después de cada cambio, volver a ejecutar el comando y comparar el informe.
