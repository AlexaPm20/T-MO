# Guía de diseño

Reglas para que todas las pantallas de T'MO se vean y se lean igual. El tema claro es la base; el modo oscuro cambia
solo los valores de los tokens. No es un rediseño: se conserva la paleta, la tipografía y la estructura de cada pantalla.

## Anatomía de una página

1. `Encabezado({ titulo, sub, children })`: el título va en la barra superior y las acciones como `children`.
2. `BarraFiltros` solo si hay filtros: a la izquierda qué ver; a la derecha buscar y cómo verlo. Usa `Interruptor`,
   `Busqueda` y `Alternar`, y `Selector` con `className="chico"` en lugar de un `<select>` nativo.
3. El contenido va en `section.card.columna`, con `h2` para el título de la tarjeta.
4. Los estados se muestran en el mismo lugar del contenido:
   - Carga: `Esqueleto` con la forma que tendrá el contenido.
   - Vacío: `EstadoContenido` con un título y una invitación a actuar.
   - Error: `EstadoContenido error` con `titulo` y `descripcion` que digan qué pasó y qué hacer.

No anides `<details>`: si hace falta agrupar información técnica, usa pestañas con `Interruptor pestanas`.

## Escala tipográfica

Un solo tamaño por intención. No escribas tamaños sueltos en el CSS; usa estos tokens de `src/estilos/global.css`.

| Token | Tamaño | Uso |
| --- | --- | --- |
| `--t-2xs` | 11 px | Contadores e insignias |
| `--t-xs` | 12 px | Notas y ayudas |
| `--t-sm` | 13 px | Texto secundario y etiquetas de KPI |
| `--t-md` | 14 px | Tablas y listas largas |
| `--t-base` | 15 px | Cuerpo |
| `--t-lg` | 18 px | Títulos de tarjeta (`h2`) |
| `--t-xl` | 22 a 28 px | Título de página (`h1`) |
| `--t-kpi` | 30 a 40 px | Cifra de un KPI |

`h1`, `h2` y `h3` se definen una sola vez en `global.css`. Los títulos de página y las cifras de KPI son los únicos
elementos fluidos; el resto de la escala es fija. Los pesos disponibles son 400, 500, 600, 700 y 800.

## Colores semánticos

Los colores viven en `:root` de `global.css` y tienen su valor en `:root[data-tema="oscuro"]`. Nunca escribas un color
hex en JSX.

| Variable | Significado |
| --- | --- |
| `--p` | Azul principal: títulos, cifras y acciones primarias |
| `--a` | Lila: acciones secundarias |
| `--ok` | Correcto o resuelto |
| `--warn` | Revisar o atención |
| `--bad` | Solo vencido o peligro |
| `--ia` | Lo que resolvió la IA (alias de `--via-ia`) |

Usa `--bad` únicamente para vencido o peligro. Una respuesta de la IA no es un error: va con `--ia`.

## KPI

Usa `Indicador` cuando el dato sea una cifra que resuma una pantalla. No lo uses para íconos de encabezado de panel,
aunque compartan la clase `kpi-ico`.

La nota va en la prop `nota` y se muestra debajo de la cifra: explica el dato en una frase corta («12 hoy»,
«35 % del total»). No repitas la unidad ni encadenes datos con « · ». Si el dato no cabe, ajusta la consulta o elige el
dato más útil antes que reducir la letra.

El KPI tiene una sola forma: ícono y etiqueta arriba, cifra en peso 800 con dígitos de ancho fijo y nota visible abajo.
La barra de avance y el ancho de columnas son modificadores de cada pantalla. Un sobregiro lleva la clase `sobregiro`.

## Reglas de escritura

- Español, con mayúscula solo al inicio.
- Botones con verbo claro: «Guardar cambios», no «Enviar».
- Subtítulos de una sola frase. Sin cadenas «A · B · C».
- Sin rótulos nuevos en MAYÚSCULAS.
- Los errores dicen qué pasó y qué hacer.
- Los estados vacíos invitan a actuar.
- Un elemento escribe una sola idea.

## Dónde va el CSS

| Archivo | Contenido |
| --- | --- |
| `src/estilos/global.css` | Tokens, tema oscuro, reset, base tipográfica, layout general y utilidades |
| `src/estilos/modulos/componentes.css` | Componentes compartidos: tarjetas, botones, etiquetas, campos, tablas, KPI y estados |
| `src/estilos/modulos/graficas.css` | Gráficas compartidas |
| `src/estilos/modulos/<modulo>.css` | Lo propio de cada módulo |
| `src/<modulo>/<modulo>.css` | Lo propio de una página que ya vive con su componente |

Cada selector se define una sola vez. Si una pantalla necesita otro valor, usa un modificador con nombre propio en su
hoja, no una copia de la regla general.
