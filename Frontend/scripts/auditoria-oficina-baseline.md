# Auditoría automática de la oficina

- **Fecha:** 2026-11-30T01:22:26.566Z
- **Commit:** 7f9ee02
- **Contrato:** lado lógico 100, rejilla 100 × 100, centro 50, escala 0.36, lado físico 36
- **Resultado:** ❌ CON FALLOS (28 fallos, 9 avisos, 33 comprobaciones correctas)

> Herramienta de solo lectura: no modifica `motor.js`, `datos.js`, `Muebles.jsx`, `Escena3D.jsx` ni el layout. Los fallos son hallazgos para el agente principal.

## Contrato dimensional

- ℹ️ **deMundo todavía no existe** — la migración 120 debe exportarlo
- ℹ️ **Migración 120 pendiente (lado actual 100)** — la auditoría usará 120 automáticamente cuando plano.js exporte LADO_LOGICO=120
- ⚠️ **Backend acepta 0..120; frontend usa 0..100** — mantener una sola fuente de verdad dimensional
  - Fuente: `Backend/agente/serializers.py:48-54`

## Slots y layout

- ⚠️ **8 rectángulos de escritorio se salen de la zona** — el rectángulo de colisión es más ancho que el mueble; revisar el margen del borde derecho
  - Fuente: `ruta.js:62 (rectEscritorio), datos.js:12 (zona trabajo)`
- ❌ **Cama 15: posición del monito fuera del dormitorio** — actor (95, 76.28); la cama 16–18 se sale del borde inferior
  - Fuente: `datos.js:183-199 (camaEnPosicion/actorY), datos.js:13 (zona dormitorio)`
- ❌ **Cama 15: mueble fuera del dormitorio** — rect [93.28, 69.67, 96.39, 76.33]
  - Fuente: `ruta.js:72-84 (rectCama)`
- ❌ **Cama 16: posición del monito fuera del dormitorio** — actor (85, 76.28); la cama 16–18 se sale del borde inferior
  - Fuente: `datos.js:183-199 (camaEnPosicion/actorY), datos.js:13 (zona dormitorio)`
- ❌ **Cama 16: mueble fuera del dormitorio** — rect [83.28, 69.67, 86.39, 76.33]
  - Fuente: `ruta.js:72-84 (rectCama)`
- ❌ **Cama 17: posición del monito fuera del dormitorio** — actor (75, 76.28); la cama 16–18 se sale del borde inferior
  - Fuente: `datos.js:183-199 (camaEnPosicion/actorY), datos.js:13 (zona dormitorio)`
- ❌ **Cama 17: mueble fuera del dormitorio** — rect [73.28, 69.67, 76.39, 76.33]
  - Fuente: `ruta.js:72-84 (rectCama)`
- ⚠️ **crearAgentes(19) crea un 19.º escritorio** — el backend debe impedir 19 integrantes; el frontend no recorta la lista
  - Fuente: `datos.js:571-596 (crearAgentes), datos.js:158 (CAPACIDAD_SLOTS)`
- ⚠️ **camasParaSlots acepta el slot 18** — el contrato dice 0..17; validar en backend antes de dibujar
  - Fuente: `datos.js:202-205`

## DESTINOS

- ❌ **DESTINOS.recreativa[6] (58, 64.5) dentro de OBSTACULOS_FIESTA[3]** — rect [56.7, 63.57, 59.3, 65.77]
  - Fuente: `datos.js:358-392`
- ℹ️ **27 destinos caen en una celda inflada** — puede ser normal en asientos; las rutas comprueban su punto de acceso

## Fiesta

- ⚠️ **FIESTA: 7 solapamientos con obstáculos** — el motor actual usa PUNTOS_FIESTA; revisar si FIESTA se reactiva
  - Fuente: `datos.js:297-310`
    - FIESTA.platica[2] (40, 50) dentro de OBSTACULOS[56]
    - FIESTA.platica[2] (40, 50) dentro de OBSTACULOS_FIESTA[0]
    - FIESTA.platica[5] (60, 50) dentro de OBSTACULOS[57]
    - FIESTA.come[1] (63.5, 69.5) dentro de OBSTACULOS[17]
    - FIESTA.come[1] (63.5, 69.5) dentro de OBSTACULOS[53]
    - FIESTA.come[2] (60, 73) dentro de OBSTACULOS[17]
    - FIESTA.come[2] (60, 73) dentro de OBSTACULOS[53]

## Mobiliario

- ⚠️ **5 libreros con centro fuera de lectura** — están contra el muro (y=1.5) y la zona empieza en y=2; el frente de lectura sí queda dentro
  - Fuente: `datos.js:99-103, datos.js:10 (zona lectura)`
- ⚠️ **2 frentes de librero en celda inflada** — la ruta termina en el acceso más cercano; revisar la distancia al mueble
  - Fuente: `datos.js:99-103, ruta.js:171-178`
    - librero 1 (41, 6.5) → acceso (41, 6)
    - librero 2 (47, 6.5) → acceso (47, 6)

## NPC

- ⚠️ **13 anclas/dormideros caen en celdas bloqueadas** — puntoLlegada los mueve al caminar; revisar si el punto visual coincide con el mueble
  - Fuente: `npc.js:25-42`
    - Mascota Toby (84, 84)
    - Dormidero 0 (41, 10.5)
    - Dormidero 1 (45, 10.5)
    - Dormidero 2 (35.5, 15)
    - Dormidero 3 (35.5, 19.5)
    - Dormidero 4 (76, 91)
    - Dormidero 5 (76, 95)
    - Dormidero 6 (37, 88)
    - Dormidero 7 (37, 93)
    - Dormidero 8 (50, 34.75)
    - Dormidero 9 (39.5, 42.5)
    - Dormidero 10 (60.5, 42.5)

## Distancias de pie

- ❌ **Mínimo 1.41 u entre juegos:1 y ventana:2** — por debajo de la separación 2
  - Fuente: `motor.js:33-34 (SEPARACION), datos.js:220-266`
    - juegos:1 / ventana:2: 1.41 u

## Solapamientos

- ❌ **1 puntos de pie dentro de obstáculos** — no se puede reservar un lugar que el mueble ocupa
  - Fuente: `datos.js:358-392`
    - recreativa:6 (58, 64.5) dentro de OBSTACULOS_FIESTA[3]

## Rutas

- ℹ️ **Matriz 86 orígenes × 16 destinos = 1376 rutas** — rejillas normal/fiesta/sin patio; 1216 con fallo y 160 sin fallo
- ❌ **sin ruta transitable (fallback de 1 punto): 80 rutas**
    - escritorio:0 (25.5, 38.5) → cafeteria:banco (21.4, 5.5): inicio 3.54, finAcceso 35.9, finAsiento 34.35, fin (29, 39), 1 pts
    - escritorio:0 (25.5, 38.5) → cafeteria:sillon (26.5, 14.07): inicio 3.54, finAcceso 25.37, finAsiento 25.06, fin (29, 39), 1 pts
    - escritorio:0 (25.5, 38.5) → cafeteria:refri (4, 7.5): inicio 3.54, finAcceso 40.22, finAsiento 40.22, fin (29, 39), 1 pts
    - escritorio:0 (25.5, 38.5) → cafeteria:cafetera (10.5, 5.5): inicio 3.54, finAcceso 38.27, finAsiento 38.27, fin (29, 39), 1 pts
    - escritorio:1 (17, 38.5) → cafeteria:banco (21.4, 5.5): inicio 3.04, finAcceso 35.69, finAsiento 34.31, fin (14, 39), 1 pts
    - escritorio:1 (17, 38.5) → cafeteria:sillon (26.5, 14.07): inicio 3.04, finAcceso 26.97, finAsiento 27.89, fin (14, 39), 1 pts
    - escritorio:1 (17, 38.5) → lectura:librero (35, 6.5): inicio 3.04, finAcceso 38.69, finAsiento 38.69, fin (14, 39), 1 pts
    - escritorio:1 (17, 38.5) → lectura:sillon (41, 10.5): inicio 3.04, finAcceso 37.69, finAsiento 39.26, fin (14, 39), 1 pts
    - escritorio:1 (17, 38.5) → lectura:maquina (51.5, 25.5): inicio 3.04, finAcceso 39.86, finAsiento 39.86, fin (14, 39), 1 pts
    - escritorio:1 (17, 38.5) → patio:sofa (50, 34.75): inicio 3.04, finAcceso 36.88, finAsiento 36.25, fin (14, 39), 1 pts
    - escritorio:1 (17, 38.5) → juntas:silla (69, 9): inicio 3.04, finAcceso 63.13, finAsiento 62.65, fin (14, 39), 1 pts
    - escritorio:2 (8.5, 38.5) → cafeteria:refri (4, 7.5): inicio 3.54, finAcceso 32.5, finAsiento 32.5, fin (12, 39), 1 pts
- ❌ **inicio lejos de la posición real: 784 rutas**
    - escritorio:0 (25.5, 38.5) → cafeteria:banco (21.4, 5.5): inicio 3.54, finAcceso 35.9, finAsiento 34.35, fin (29, 39), 1 pts
    - escritorio:0 (25.5, 38.5) → cafeteria:sillon (26.5, 14.07): inicio 3.54, finAcceso 25.37, finAsiento 25.06, fin (29, 39), 1 pts
    - escritorio:0 (25.5, 38.5) → cafeteria:refri (4, 7.5): inicio 3.54, finAcceso 40.22, finAsiento 40.22, fin (29, 39), 1 pts
    - escritorio:0 (25.5, 38.5) → cafeteria:cafetera (10.5, 5.5): inicio 3.54, finAcceso 38.27, finAsiento 38.27, fin (29, 39), 1 pts
    - escritorio:0 (25.5, 38.5) → lectura:librero (35, 6.5): inicio 3.54, finAcceso 32.88, finAsiento 32.88, fin (30, 39), 2 pts
    - escritorio:0 (25.5, 38.5) → lectura:sillon (41, 10.5): inicio 3.54, finAcceso 28.51, finAsiento 30.55, fin (30, 39), 2 pts
    - escritorio:0 (25.5, 38.5) → lectura:maquina (51.5, 25.5): inicio 3.54, finAcceso 25.39, finAsiento 25.39, fin (30, 39), 2 pts
    - escritorio:0 (25.5, 38.5) → patio:pie (50, 48.5): inicio 3.54, finAcceso 0, finAsiento 1.5, fin (50, 50), 6 pts
    - escritorio:0 (25.5, 38.5) → patio:sofa (50, 34.75): inicio 3.54, finAcceso 0, finAsiento 3.75, fin (50, 31), 5 pts
    - escritorio:0 (25.5, 38.5) → juntas:silla (69, 9): inicio 3.54, finAcceso 49.82, finAsiento 49.2, fin (30, 39), 2 pts
    - escritorio:0 (25.5, 38.5) → juegos:futbolito (75.5, 80.3): inicio 3.54, finAcceso 60.78, finAsiento 60.78, fin (30, 40), 2 pts
    - escritorio:0 (25.5, 38.5) → juegos:ventana (76, 91): inicio 3.54, finAcceso 68.59, finAsiento 68.68, fin (30, 40), 2 pts
- ❌ **fin distinto del acceso esperado (posible recorte): 253 rutas**
    - escritorio:0 (25.5, 38.5) → lectura:librero (35, 6.5): inicio 3.54, finAcceso 32.88, finAsiento 32.88, fin (30, 39), 2 pts
    - escritorio:0 (25.5, 38.5) → lectura:sillon (41, 10.5): inicio 3.54, finAcceso 28.51, finAsiento 30.55, fin (30, 39), 2 pts
    - escritorio:0 (25.5, 38.5) → lectura:maquina (51.5, 25.5): inicio 3.54, finAcceso 25.39, finAsiento 25.39, fin (30, 39), 2 pts
    - escritorio:0 (25.5, 38.5) → juntas:silla (69, 9): inicio 3.54, finAcceso 49.82, finAsiento 49.2, fin (30, 39), 2 pts
    - escritorio:0 (25.5, 38.5) → juegos:futbolito (75.5, 80.3): inicio 3.54, finAcceso 60.78, finAsiento 60.78, fin (30, 40), 2 pts
    - escritorio:0 (25.5, 38.5) → juegos:ventana (76, 91): inicio 3.54, finAcceso 68.59, finAsiento 68.68, fin (30, 40), 2 pts
    - escritorio:0 (25.5, 38.5) → recepcion:pie (41, 91): inicio 3.54, finAcceso 52.17, finAsiento 52.17, fin (30, 40), 2 pts
    - escritorio:0 (25.5, 38.5) → dormitorio:cama (95, 42.28): inicio 3.54, finAcceso 61.03, finAsiento 65.04, fin (30, 40), 2 pts
    - cama:0 (95, 42.28) → cafeteria:banco (21.4, 5.5): inicio 4.01, finAcceso 5.39, finAsiento 5.42, fin (16, 6), 9 pts
    - escritorio:1 (17, 38.5) → cafeteria:refri (4, 7.5): inicio 3.04, finAcceso 32.5, finAsiento 32.5, fin (12, 39), 2 pts
    - escritorio:1 (17, 38.5) → cafeteria:cafetera (10.5, 5.5): inicio 3.04, finAcceso 33.53, finAsiento 33.53, fin (12, 39), 2 pts
    - escritorio:1 (17, 38.5) → patio:pie (50, 48.5): inicio 3.04, finAcceso 37.36, finAsiento 36.99, fin (14, 40), 2 pts
- ❌ **fin lejos del asiento/cama: 73 rutas**
    - escritorio:0 (25.5, 38.5) → fiesta:sofa (48, 34.75): inicio 3.54, finAcceso 0, finAsiento 7.25, fin (43, 40), 3 pts
    - cama:0 (95, 42.28) → fiesta:sofa (48, 34.75): inicio 4.01, finAcceso 0, finAsiento 7.25, fin (43, 40), 6 pts
    - cama:1 (85, 42.28) → fiesta:sofa (48, 34.75): inicio 4.01, finAcceso 0, finAsiento 7.25, fin (43, 40), 6 pts
    - cama:2 (75, 42.28) → fiesta:sofa (48, 34.75): inicio 4.01, finAcceso 0, finAsiento 7.25, fin (43, 40), 6 pts
    - escritorio:3 (25.5, 47.5) → fiesta:sofa (48, 34.75): inicio 3.54, finAcceso 0, finAsiento 7.25, fin (43, 40), 3 pts
    - cama:3 (95, 49.08) → fiesta:sofa (48, 34.75): inicio 4, finAcceso 0, finAsiento 7.25, fin (43, 40), 6 pts
    - cama:4 (85, 49.08) → fiesta:sofa (48, 34.75): inicio 4, finAcceso 0, finAsiento 7.25, fin (43, 40), 6 pts
    - cama:5 (75, 49.08) → fiesta:sofa (48, 34.75): inicio 4, finAcceso 0, finAsiento 7.25, fin (43, 40), 6 pts
    - escritorio:6 (25.5, 56.5) → fiesta:sofa (48, 34.75): inicio 3.54, finAcceso 0, finAsiento 7.25, fin (43, 40), 5 pts
    - cama:6 (95, 55.88) → fiesta:sofa (48, 34.75): inicio 4, finAcceso 0, finAsiento 7.25, fin (43, 40), 6 pts
    - cama:7 (85, 55.88) → fiesta:sofa (48, 34.75): inicio 4, finAcceso 0, finAsiento 7.25, fin (43, 40), 6 pts
    - cama:8 (75, 55.88) → fiesta:sofa (48, 34.75): inicio 4, finAcceso 0, finAsiento 7.25, fin (43, 40), 5 pts
- ❌ **origen bloqueado sin punto de acceso: 1120 rutas**
    - escritorio:0 (25.5, 38.5) → cafeteria:banco (21.4, 5.5): inicio 3.54, finAcceso 35.9, finAsiento 34.35, fin (29, 39), 1 pts
    - escritorio:0 (25.5, 38.5) → cafeteria:sillon (26.5, 14.07): inicio 3.54, finAcceso 25.37, finAsiento 25.06, fin (29, 39), 1 pts
    - escritorio:0 (25.5, 38.5) → cafeteria:refri (4, 7.5): inicio 3.54, finAcceso 40.22, finAsiento 40.22, fin (29, 39), 1 pts
    - escritorio:0 (25.5, 38.5) → cafeteria:cafetera (10.5, 5.5): inicio 3.54, finAcceso 38.27, finAsiento 38.27, fin (29, 39), 1 pts
    - escritorio:0 (25.5, 38.5) → lectura:librero (35, 6.5): inicio 3.54, finAcceso 32.88, finAsiento 32.88, fin (30, 39), 2 pts
    - escritorio:0 (25.5, 38.5) → lectura:sillon (41, 10.5): inicio 3.54, finAcceso 28.51, finAsiento 30.55, fin (30, 39), 2 pts
    - escritorio:0 (25.5, 38.5) → lectura:maquina (51.5, 25.5): inicio 3.54, finAcceso 25.39, finAsiento 25.39, fin (30, 39), 2 pts
    - escritorio:0 (25.5, 38.5) → patio:pie (50, 48.5): inicio 3.54, finAcceso 0, finAsiento 1.5, fin (50, 50), 6 pts
    - escritorio:0 (25.5, 38.5) → patio:sofa (50, 34.75): inicio 3.54, finAcceso 0, finAsiento 3.75, fin (50, 31), 5 pts
    - escritorio:0 (25.5, 38.5) → juntas:silla (69, 9): inicio 3.54, finAcceso 49.82, finAsiento 49.2, fin (30, 39), 2 pts
    - escritorio:0 (25.5, 38.5) → juegos:futbolito (75.5, 80.3): inicio 3.54, finAcceso 60.78, finAsiento 60.78, fin (30, 40), 2 pts
    - escritorio:0 (25.5, 38.5) → juegos:ventana (76, 91): inicio 3.54, finAcceso 68.59, finAsiento 68.68, fin (30, 40), 2 pts
- ❌ **asiento/cama bloqueado sin punto de acceso: 258 rutas** — faltan nodos de acceso en los asientos/camas
    - escritorio:0 (25.5, 38.5) → cafeteria:banco (21.4, 5.5): inicio 3.54, finAcceso 35.9, finAsiento 34.35, fin (29, 39), 1 pts
    - escritorio:0 (25.5, 38.5) → juntas:silla (69, 9): inicio 3.54, finAcceso 49.82, finAsiento 49.2, fin (30, 39), 2 pts
    - escritorio:0 (25.5, 38.5) → dormitorio:cama (95, 42.28): inicio 3.54, finAcceso 61.03, finAsiento 65.04, fin (30, 40), 2 pts
    - cama:0 (95, 42.28) → cafeteria:banco (21.4, 5.5): inicio 4.01, finAcceso 5.39, finAsiento 5.42, fin (16, 6), 9 pts
    - cama:0 (95, 42.28) → juntas:silla (69, 9): inicio 4.01, finAcceso 0, finAsiento 1, fin (69, 8), 5 pts
    - cama:0 (95, 42.28) → dormitorio:cama (95, 42.28): inicio 4.01, finAcceso 0, finAsiento 4.01, fin (91, 42), 2 pts
    - escritorio:1 (17, 38.5) → cafeteria:banco (21.4, 5.5): inicio 3.04, finAcceso 35.69, finAsiento 34.31, fin (14, 39), 1 pts
    - escritorio:1 (17, 38.5) → juntas:silla (69, 9): inicio 3.04, finAcceso 63.13, finAsiento 62.65, fin (14, 39), 1 pts
    - escritorio:1 (17, 38.5) → dormitorio:cama (95, 42.28): inicio 3.04, finAcceso 77.03, finAsiento 81.03, fin (14, 40), 2 pts
    - cama:1 (85, 42.28) → cafeteria:banco (21.4, 5.5): inicio 4.01, finAcceso 5.39, finAsiento 5.42, fin (16, 6), 9 pts
    - cama:1 (85, 42.28) → juntas:silla (69, 9): inicio 4.01, finAcceso 0, finAsiento 1, fin (69, 8), 5 pts
    - cama:1 (85, 42.28) → dormitorio:cama (95, 42.28): inicio 4.01, finAcceso 0, finAsiento 4.01, fin (91, 42), 4 pts
- ❌ **punto de acceso bloqueado: 258 rutas**
    - escritorio:0 (25.5, 38.5) → patio:sofa (50, 34.75): inicio 3.54, finAcceso 0, finAsiento 3.75, fin (50, 31), 5 pts
    - escritorio:0 (25.5, 38.5) → juegos:ventana (76, 91): inicio 3.54, finAcceso 68.59, finAsiento 68.68, fin (30, 40), 2 pts
    - escritorio:0 (25.5, 38.5) → fiesta:sofa (48, 34.75): inicio 3.54, finAcceso 0, finAsiento 7.25, fin (43, 40), 3 pts
    - cama:0 (95, 42.28) → patio:sofa (50, 34.75): inicio 4.01, finAcceso 0, finAsiento 3.75, fin (50, 31), 4 pts
    - cama:0 (95, 42.28) → juegos:ventana (76, 91): inicio 4.01, finAcceso 0, finAsiento 2.83, fin (78, 89), 5 pts
    - cama:0 (95, 42.28) → fiesta:sofa (48, 34.75): inicio 4.01, finAcceso 0, finAsiento 7.25, fin (43, 40), 6 pts
    - escritorio:1 (17, 38.5) → patio:sofa (50, 34.75): inicio 3.04, finAcceso 36.88, finAsiento 36.25, fin (14, 39), 1 pts
    - escritorio:1 (17, 38.5) → juegos:ventana (76, 91): inicio 3.04, finAcceso 80.6, finAsiento 80.28, fin (14, 40), 2 pts
    - escritorio:1 (17, 38.5) → fiesta:sofa (48, 34.75): inicio 3.04, finAcceso 29, finAsiento 34.4, fin (14, 40), 2 pts
    - cama:1 (85, 42.28) → patio:sofa (50, 34.75): inicio 4.01, finAcceso 0, finAsiento 3.75, fin (50, 31), 4 pts
    - cama:1 (85, 42.28) → juegos:ventana (76, 91): inicio 4.01, finAcceso 0, finAsiento 2.83, fin (78, 89), 3 pts
    - cama:1 (85, 42.28) → fiesta:sofa (48, 34.75): inicio 4.01, finAcceso 0, finAsiento 7.25, fin (43, 40), 6 pts
- ⚠️ **cruce de extremos al unir posición real: 1248 rutas** — transición de salida/llegada pendiente
    - escritorio:0 (25.5, 38.5) → cafeteria:banco (21.4, 5.5): inicio 3.54, finAcceso 35.9, finAsiento 34.35, fin (29, 39), 1 pts
    - escritorio:0 (25.5, 38.5) → cafeteria:sillon (26.5, 14.07): inicio 3.54, finAcceso 25.37, finAsiento 25.06, fin (29, 39), 1 pts
    - escritorio:0 (25.5, 38.5) → cafeteria:refri (4, 7.5): inicio 3.54, finAcceso 40.22, finAsiento 40.22, fin (29, 39), 1 pts
    - escritorio:0 (25.5, 38.5) → cafeteria:cafetera (10.5, 5.5): inicio 3.54, finAcceso 38.27, finAsiento 38.27, fin (29, 39), 1 pts
    - escritorio:0 (25.5, 38.5) → lectura:librero (35, 6.5): inicio 3.54, finAcceso 32.88, finAsiento 32.88, fin (30, 39), 2 pts
    - escritorio:0 (25.5, 38.5) → lectura:sillon (41, 10.5): inicio 3.54, finAcceso 28.51, finAsiento 30.55, fin (30, 39), 2 pts
    - escritorio:0 (25.5, 38.5) → lectura:maquina (51.5, 25.5): inicio 3.54, finAcceso 25.39, finAsiento 25.39, fin (30, 39), 2 pts
    - escritorio:0 (25.5, 38.5) → patio:pie (50, 48.5): inicio 3.54, finAcceso 0, finAsiento 1.5, fin (50, 50), 6 pts
    - escritorio:0 (25.5, 38.5) → patio:sofa (50, 34.75): inicio 3.54, finAcceso 0, finAsiento 3.75, fin (50, 31), 5 pts
    - escritorio:0 (25.5, 38.5) → juntas:silla (69, 9): inicio 3.54, finAcceso 49.82, finAsiento 49.2, fin (30, 39), 2 pts
    - escritorio:0 (25.5, 38.5) → juegos:futbolito (75.5, 80.3): inicio 3.54, finAcceso 60.78, finAsiento 60.78, fin (30, 40), 2 pts
    - escritorio:0 (25.5, 38.5) → juegos:ventana (76, 91): inicio 3.54, finAcceso 68.59, finAsiento 68.68, fin (30, 40), 2 pts
- ❌ **16 orígenes sin ruta a algún destino** — revisar la rejilla sin patio: el patio inflado y los escritorios pueden encerrar el acceso
  - Fuente: `ruta.js:89-119 (crearRejilla), ruta.js:321-339 (recorte sin ruta), motor.js:650-652`
    - escritorio:0
    - escritorio:1
    - escritorio:2
    - escritorio:3
    - escritorio:4
    - escritorio:5
    - escritorio:6
    - escritorio:7
    - escritorio:8
    - escritorio:9
    - escritorio:10
    - escritorio:11
    - escritorio:12
    - escritorio:13
    - escritorio:14
    - destino:cafeteria:1
- ❌ **Salida escritorio: 288/288 rutas con fallo** — el inicio se sustituye por una celda libre cercana o falta el acceso
  - Fuente: `ruta.js:281-339, motor.js:592-606`
- ❌ **Salida cama: 288/288 rutas con fallo** — el inicio se sustituye por una celda libre cercana o falta el acceso
  - Fuente: `ruta.js:281-339, motor.js:592-606`
- ❌ **Salida asiento: 544/672 rutas con fallo** — el inicio se sustituye por una celda libre cercana o falta el acceso
  - Fuente: `ruta.js:281-339, motor.js:592-606`
- ❌ **Llegada cafeteria: 109/344 rutas con fallo** — revisar acceso, asiento y recorte silencioso
  - Fuente: `ruta.js:171-178, 281-360`
- ❌ **Llegada lectura: 39/258 rutas con fallo** — revisar acceso, asiento y recorte silencioso
  - Fuente: `ruta.js:171-178, 281-360`
- ❌ **Llegada recreativa: 96/172 rutas con fallo** — revisar acceso, asiento y recorte silencioso
  - Fuente: `ruta.js:171-178, 281-360`
- ❌ **Llegada juntas: 86/86 rutas con fallo** — revisar acceso, asiento y recorte silencioso
  - Fuente: `ruta.js:171-178, 281-360`
- ❌ **Llegada juegos: 104/172 rutas con fallo** — revisar acceso, asiento y recorte silencioso
  - Fuente: `ruta.js:171-178, 281-360`
- ❌ **Llegada recepcion: 18/86 rutas con fallo** — revisar acceso, asiento y recorte silencioso
  - Fuente: `ruta.js:171-178, 281-360`
- ❌ **Llegada fiesta: 96/172 rutas con fallo** — revisar acceso, asiento y recorte silencioso
  - Fuente: `ruta.js:171-178, 281-360`
- ❌ **Llegada dormitorio: 86/86 rutas con fallo** — revisar acceso, asiento y recorte silencioso
  - Fuente: `ruta.js:171-178, 281-360`

## Casos límite

- ℹ️ **Bordes 0/100 comprobados** — se repetirán con 0/120 tras la migración

## Resumen

- Comprobaciones correctas: **33**
- Avisos: **9**
- Fallos: **28**
- Información: **5**

## Fuentes principales

- `datos.js:8-18` zonas; `datos.js:22-33` muros/patio
- `datos.js:55-97` cafetería, barra y sofás; `datos.js:99-118` libreros y máquinas
- `datos.js:121-146` juegos; `datos.js:149-150` recepción
- `datos.js:157-215` capacidad, escritorios y camas
- `datos.js:220-266` DESTINOS; `datos.js:281-312` PUNTOS_FIESTA/FIESTA
- `datos.js:316-323` sillas de juntas y macetas; `datos.js:339-392` respaldos y obstáculos
- `ruta.js:6` LADO; `ruta.js:62-119` rectángulos y rejilla
- `ruta.js:171-178` punto de llegada; `ruta.js:281-360` buscarRuta (inicio sustituto y recorte)
- `motor.js:592-606` unión de posición real y asiento a la ruta
- `plano.js:1-7` aMundo, centro y escala

