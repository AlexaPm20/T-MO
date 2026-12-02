# Limpieza de lo aprendido en el servidor

> **Solo lectura para diagnosticar. Nada se borra sin exportar antes y sin aprobación.**
> Este documento acompaña al plan `docs/plan-mejora-agente.md` (fase 3).

## 1. Qué se busca

Frases aprendidas, respuestas del banco y variantes que:

- apuntan a una tool equivocada;
- son errores de transcripción de voz;
- guardan fechas, conteos o nombres que caducan;
- son variantes activas sin aprobación;
- son demasiado genéricas y secuestran consultas nuevas;
- tienen 0 usos y no aportan una forma nueva de pedir lo mismo.

## 2. Consultas de solo lectura

Ajustar los nombres de tabla/columnas al esquema real. No ejecutar `UPDATE` ni `DELETE` en esta etapa.

### 2.1 Preguntas por vía (últimos 30 días)

```sql
SELECT via, count(*) AS total
FROM "PREGUNTA_AGENTE"
WHERE "fechaRegistro" >= now() - interval '30 days'
GROUP BY via
ORDER BY total DESC;
```

### 2.2 Mensajes que caen a la IA o no se entienden

```sql
SELECT mensaje, via, tool, count(*) AS veces, max("fechaRegistro") AS ultima
FROM "PREGUNTA_AGENTE"
WHERE "fechaRegistro" >= now() - interval '30 days'
  AND (via IN ('fuera', 'ia') OR "tokensSalida" > 0)
GROUP BY mensaje, via, tool
ORDER BY veces DESC
LIMIT 50;
```

### 2.3 Campos que más se preguntan

```sql
SELECT "pendienteTool", "pendienteCampo", count(*) AS veces
FROM "PREGUNTA_AGENTE"
WHERE "fechaRegistro" >= now() - interval '30 days'
GROUP BY "pendienteTool", "pendienteCampo"
ORDER BY veces DESC;
```

### 2.4 Frases aprendidas

```sql
SELECT id, frase, tool, origen, activa, usos, argumentos, "fechaRegistro"
FROM "APRENDIZAJE_AGENTE"
ORDER BY activa DESC, usos DESC;
```

### 2.5 Banco de respuestas

```sql
SELECT id, pregunta, respuesta, activa, usos
FROM "RESPUESTA_BANCO"
ORDER BY usos DESC;
```

### 2.6 Acciones preparadas

```sql
SELECT tool, count(*) AS total, min("fechaRegistro") AS primera, max("fechaRegistro") AS ultima
FROM "ACCION_AGENTE"
GROUP BY tool
ORDER BY total DESC;
```

### 2.7 Conversaciones con contexto pendiente

```sql
SELECT count(*) AS turnos_con_contexto
FROM agente_turnoagente
WHERE resultado -> 'contexto' ? 'accion'
   OR resultado -> 'contexto' ? 'pendiente';
```

## 3. Candidatos conocidos

Verificar con el export actual antes de actuar. **No borrar por ID a ciegas.**

| Candidato | Por qué | Acción |
|---|---|---|
| «¿Qué actividades tengo?» → `consultar_vencimientos` | Tool equivocada; el atajo ya cubre la frase | Desactivar o borrar |
| «cambia de proyecto» y variantes → `preparar_asignar_actividad` | Crea una actividad en vez de cambiar de proyecto | Borrar; el comando de control lo maneja |
| «gíndame una nueva reunión» → `consultar_reuniones` | Error de voz y tool equivocada | Borrar; corregir «gindame» → «agéndame» |
| «Amanda un aviso» | Error de voz | Borrar; corregir «amanda» → «manda» |
| «en via 1 abizo» / «en Biale un aviso a Alexa» | Errores de voz | Borrar; corregir «en via» → «envía», «abizo» → «aviso», «biale» → «envíale» |
| «y esta semana?» → `consultar_reuniones` | Consulta ambigua y probable fecha fija | Borrar; pedir que aclare el tema |
| Banco «Que onda_» | La comparación estricta no encontraba el guion bajo | El parche 1 lo corrige; revisar la respuesta |
| Banco con fechas, conteos o nombres | Datos que caducan | Editar a genérico o convertir a frase aprendida |

## 4. Procedimiento seguro

1. **Exportar** `APRENDIZAJE_AGENTE` y `RESPUESTA_BANCO` a JSON antes de tocar nada.
2. Ejecutar `python manage.py revisar_aprendizaje` (parche 0) o el script de solo lectura equivalente.
3. Revisar la lista de sospechosas y clasificar cada una:
   - tool equivocada;
   - error de voz;
   - dato que caduca;
   - variante sin aprobar;
   - duplicado de un atajo;
   - basura.
4. **Desactivar** primero. Borrar solo lo claramente basura y con aprobación.
5. Para errores de voz, agregar una corrección en la consola (pestaña de correcciones) en vez de una frase nueva.
6. Para respuestas fijas con datos que cambian, convertirlas en una frase aprendida con tool o en una guía genérica.
7. Volver a ejecutar `medir_agente` y `revisar_aprendizaje`; comparar con la línea base.
8. Guardar el export y un informe breve fuera del repo si contiene datos personales.

## 5. Criterio de terminado

- Ninguna frase activa apunta a una tool equivocada.
- Ninguna frase activa guarda una fecha fija o un conteo que caduca.
- Ninguna variante está activa sin aprobación.
- El banco no tiene respuestas con datos caducados.
- Todo lo desactivado o borrado está exportado.
- La medición posterior muestra menos consultas `fuera` y menos llamadas a la IA en los casos de la matriz de comandos.

## 6. Conflictos y voz (segunda ronda)

- `python manage.py revisar_conflictos` lista las frases aprendidas y respuestas del banco que el sistema ya cubre.
- `python manage.py desactivar_conflictos` solo muestra lo que haría; con `--aplicar` apaga las frases conflictivas (no las borra). `--banco` incluye las respuestas fijas y `--todos` incluye las redundantes.
- En la consola, **Aprendizaje → Conflictos** permite revisar y desactivar en lote.
- **Consola → Voz** permite agregar correcciones «se oye → debe decir», probar una frase y escuchar las muestras.
- Las muestras solo se guardan con `VOZ_GUARDAR_MUESTRAS=1`; quedan en `Backend/voces/muestras/` (fuera de git). Apaga la bandera al terminar y no publiques esa carpeta.
- No borres correcciones ni frases: desactívalas para poder revisarlas después.
