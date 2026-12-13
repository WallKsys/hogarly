# Hogarly: rediseño de todas las pantallas

Diseño del estilo visual. Parte del [diseño general](2026-12-02-hogarly-design.md) (sección 7), que dejaba color y tipografía "para la construcción: limpio, minimalista, modo claro y oscuro". Las reglas de plata, permisos y privacidad no cambian.

## Intención

La app funciona y se probó, pero se ve como una herramienta sin terminar. El dueño quiere una **UI moderna y simple en todas las pantallas**, y la quiere **antes de construir Inicio**, para que Inicio nazca con el estilo final (2026-12-12).

## Qué se busca

- Un mismo estilo en todas las pantallas: verde actual, tarjetas, número importante grande.
- Modo claro y oscuro, según el celular.
- Cargar un gasto con menos deslizamiento.
- Todo lo que hoy se puede hacer, se sigue pudiendo hacer.

## Fuera de alcance

- Los **datos nuevos de Inicio** (gasto común, tope, lo que viene, últimos movimientos), la **pantalla del tope** y la **búsqueda**: son la entrega siguiente (ver "Lo que sigue").
- Análisis.
- ~~Ícono de la app y pantalla de arranque.~~ Se sumaron a la entrega 1 (pedido del dueño, 2026-12-12): un techo sobre tres piezas que forman la H (`assets/icon.svg`), y arranque del mismo verde en claro y en oscuro.
- Elegir tema a mano, tipografía propia, animaciones.

**Sería un fracaso** si queda lindo pero cargar un gasto pide más toques que hoy, si alguna pantalla queda con el estilo viejo, o si una función se pierde en el camino.

## Restricciones

- Sin cambios en la base ni en la función `api`, ni reglas nuevas. Quién ve qué queda **igual para todas las personas**: cambia cómo se muestra, no qué se muestra.
- Android primero, sin nada exclusivo de Android.
- Hace falta **un APK nuevo**, una sola vez: el modo oscuro en Android pide `expo-system-ui`, que es nativo. Las demás librerías nativas entran en ese mismo APK. Después, `eas update` como siempre.

## Alternativas consideradas

**Estilo** (bocetos en `.superpowers/brainstorm/`, fuera de git):

| | Cómo es | Resultado |
|---|---|---|
| A. Aire | Verde, redondeada, mucho espacio | Descartada |
| **B. Color, en verde (elegida por el dueño)** | Bloque de color con el número clave, categorías con íconos. La original era violeta | Elegida: "en tonos verdes para mantener el colorido actual" |
| C. Nítida | Blanco y negro, líneas finas | Descartada |

**Cómo construirlo** (mi llamada):

| Camino | A cambio | Resultado |
|---|---|---|
| **Piezas propias: tema y componentes, después pantalla por pantalla** | Hay que escribir cada componente | Elegido: la app ya pasa casi todo por `src/ui/controls.tsx`, y queda igual al boceto |
| Librería de componentes (Material) | Más rápido al principio; se ve como Material, no como el boceto | Descartado |
| Reescribir todas las pantallas de una vez | Una sola entrega enorme, sin probar en el medio | Descartado |

## El estilo

### Color

| Uso | Claro | Oscuro |
|---|---|---|
| Fondo | `#d3ddd7` | `#0f1412` |
| Tarjeta | `#e0e8e3` | `#1a221f` |
| Texto | `#14201b` | `#e8efeb` |
| Texto secundario | `#45524b` | `#93a29b` |
| Acento (botones, activo) | `#175740` | `#5fcba2` |
| Sobre el acento | `#ffffff` | `#08231a` |
| Acento suave | `#c3d8cd` | `#1f382e` |
| Bloque de arriba | `#1d5744` | `#174a39` |
| Bloque en aviso | `#8a5a00` | `#6e4900` |
| Bloque en tope superado | `#9f2a20` | `#7d241d` |
| Importe a favor | `#155c39` | `#5fcba2` |

El modo claro se apagó después de probarlo en el celular (el dueño, 2026-12-12: "me quema los ojos tanto blanco"); eligió la versión más suave de tres.

El texto sobre el bloque de arriba es blanco en los dos modos. Error y bordes de campos: los elige quien construye, con contraste de texto de al menos 4,5 a 1.

### Forma

- Tarjetas con radio 18 y sombra suave; botones con radio 14; alto mínimo de toque 48.
- Letra del sistema. Número clave 40, monto al cargar 48, títulos 22, texto 14 a 16. Los montos usan cifras de ancho fijo.
- La letra respeta el tamaño elegido en el celular; con letra grande las filas pasan a dos renglones y nada se corta.

### Piezas

| Pieza | Qué es |
|---|---|
| Pantalla | Fondo, título y flecha para volver donde hoy solo se vuelve con el botón del celular |
| Bloque de arriba | Color pleno, número clave, línea de detalle y barra opcional; la hoja de abajo monta encima. Tres estados: normal, aviso, superado |
| Tarjeta y fila de lista | Ícono o inicial en un círculo, texto, detalle, importe o flecha |
| Botones | Principal, suave (secundario) y texto |
| Selector partido | Dos opciones excluyentes (Gasto o Reintegro, Movimientos o Fijos) |
| Pastillas | Elegir entre pocas opciones |
| Campos | Caja con etiqueta y error debajo |
| Fila que abre | Etiqueta y valor actual; abre una hoja desde abajo (`Modal` de React Native) para elegir |
| Grilla de categorías | Cuatro por fila, ícono y nombre |
| Barra de abajo | Inicio, Gastos, Saldos y un botón **Cargar** destacado. Sin Saldos si el hogar no divide |

**El bloque grande va solo donde hay un número clave:** Inicio y Saldos. El resto de las pantallas va claro, con las mismas tarjetas y botones.

**Color según el tope** (lo usa Inicio en la entrega siguiente): verde por debajo del primer umbral del hogar (75 si no lo cambiaron), ámbar desde ahí y rojo desde el 100 %. Cuenta **lo gastado**, no los fijos sin confirmar (decisión 1 del diseño general).

## Pantalla por pantalla

### Cargar un gasto o un reintegro

De arriba abajo: selector Gasto / Reintegro, monto grande, concepto, categorías, "Pagado con", filas y **Guardar** fijo abajo.

- **Categorías:** hasta ocho activas, se ven todas. Con más, las siete que más usó la persona en sus últimos 100 gastos y **Todas**, que abre una hoja con buscador sin distinguir acentos ni mayúsculas. Sin señal se calcula con lo guardado en el celular; si no hay nada, van las primeras siete.
- **Pagado con:** tarjeta con el medio elegido (empieza en el mismo que hoy) y "Cambiar", que abre la hoja de medios. La tarjeta adicional se elige en esa hoja.
- **Filas:** Fecha, Cuotas (solo si el medio las permite), Pagó (solo si el medio no lo define; si lo define, se informa) y Reparto. Cada una muestra su valor y abre su hoja. La vista previa de las cuotas queda bajo la fila.
- **Errores:** si un dato de una fila está mal o falta (reparto sin elegir, cuotas inválidas), la fila lo dice en rojo y Guardar queda apagado, como hoy.
- **Fecha:** Hoy, Ayer u "Otra fecha", que abre el **calendario del sistema**. Reemplaza escribir la fecha a mano. No deja elegir días futuros.
- El reintegro usa las mismas piezas; la compra original se elige en una hoja con buscador.

### Categorías e íconos

- Al crear o editar una categoría (administradores) se elige un ícono de una lista de unos 24. La base ya lo guarda (`categories.icon`) y `saveCategory` ya lo recibe.
- Sin ícono elegido: si el nombre es uno de los ocho de ejemplo, usa el suyo; si no, la inicial.

### Las demás

| Pantalla | Cambio |
|---|---|
| Inicio | Bloque de arriba con el nombre del hogar y el período, sin número todavía; lo demás como hoy, en tarjetas. Configuración pasa a un engranaje |
| Gastos | Selector Movimientos / Fijos, período con flechas a los lados, movimientos agrupados por día ("Hoy", "Ayer", fecha) con ícono de categoría |
| Detalle de gasto y edición | Monto grande, datos en filas; editar usa las piezas de Cargar |
| Fijos (alta, detalle, confirmar) | Mismas piezas que Cargar |
| Saldos | Bloque de arriba con el neto de la persona mirada ("Te deben", "Debés" o "Están a mano"; mirando a alguien a cargo, con su nombre) y una tarjeta por persona. Pagos y "para saldar todo" como tarjetas |
| Detalle con una persona | Bloque de arriba con el saldo, botón de pago, pagos pendientes y "De dónde sale" como lista |
| Pagos | "Confirmar" y "Rechazar" pasan a decir **"Lo recibí"** y **"No lo recibí"** |
| Configuración y sus pantallas | Lista agrupada en tarjetas; formularios con los campos nuevos. Las fechas exactas (resúmenes) usan el calendario; las reglas "día 25" o "último viernes" siguen como están |
| Ingresar, crear hogar, invitación | Mismas piezas; sin cambios de pasos |
| Estados | Cargando, sin señal, error, vacío y "no enviados" con el mismo estilo |

El neto de Saldos sale de los mismos saldos de a pares que la persona ya ve: no muestra nada nuevo.

## Cómo se construye y se entrega

Librerías nuevas: `@expo/vector-icons`, `expo-system-ui` y `@react-native-community/datetimepicker`. Se instalan las tres en la primera entrega para que haya **un solo APK**.

El tema va en `src/ui/theme.ts` y sigue a `useColorScheme`. Los componentes reemplazan a los de `src/ui/controls.tsx` conservando sus nombres y roles de accesibilidad donde se pueda, así las pruebas de pantalla siguen sirviendo. La barra de estado cambia de color con el tema y con el bloque de arriba.

| Entrega | Qué trae | Cómo llega |
|---|---|---|
| 1. Base | Tema claro y oscuro, piezas, barra de abajo. Toda la app cambia de cara, con las disposiciones actuales | APK nuevo |
| 2. Cargar | Cargar, reintegro, edición, fijos, categorías con íconos, calendario | `eas update` |
| 3. El resto | Gastos, Saldos, detalles, pagos, configuración, ingreso y alta del hogar | `eas update` |

Cada entrega: plan, pruebas, una revisión final, rama y PR, prueba en los dos celulares y merge con el OK del dueño.

## Lo que sigue: monedas (antes de Inicio, se diseña aparte)

Acordado con el dueño (2026-12-12); reemplaza a "gastos en dólares". La app tiene que servir en cualquier país, no solo en Argentina. El rediseño no lo incluye; solo deja lugar para elegir la moneda junto al monto.

- **Cada gasto, reintegro, fijo y pago tiene su moneda**, cualquiera de las que la app ya admite.
- **El hogar tiene una moneda predeterminada, que solo sugiere:** viene elegida al cargar, para no elegirla cada vez. Cambiarla no toca lo ya cargado.
- **No hay conversiones** ni cotización estimada.
- **Totales, saldos y pagos van por moneda**; al registrar un pago se elige cuál.
- **El tope tiene su propia moneda.** Suma solo los gastos en esa moneda; el resto se muestra aparte.
- Opcional, después: cuánto se cobró en la moneda del hogar. El gasto sale del total de su moneda y entra al otro. Si ya se había pagado entre ellos, la app avisa antes (el saldo quedaría cruzado).
- Lo ya cargado toma la moneda que tenga el hogar al hacer el cambio.

Para revisar al diseñarlo (mis llamadas): la predeterminada la cambian los administradores, desde Configuración; al crear el hogar se sigue sugiriendo la del celular; al poner el tope se sugiere la del hogar.

## Lo que sigue después: Inicio (se diseña aparte)

Ya conversado, para no perderlo: lo que queda del tope (en su moneda) en el bloque de arriba; tarjetas de pago por confirmar y de fecha de resumen por confirmar; tu saldo; los próximos tres períodos; últimos movimientos; buscar gasto o reintegro (pantalla propia, todos los períodos; falta saber de qué se acuerda el dueño al buscar); y una pantalla para poner el tope, que hoy no existe (`setBudget` sí).

## Listo cuando

1. Ninguna pantalla usa colores sueltos: todo sale del tema (una prueba lo revisa).
2. `npm run check` pasa; las pruebas de pantalla cubren las filas que abren, las categorías con "Todas", el calendario y la elección de ícono.
3. En el celular, en claro y en oscuro, se recorren todas las pantallas de la tabla.
4. Cargar un gasto común de hoy con el medio sugerido sigue siendo monto, categoría y Guardar.

## Lo que queda a quien construye

Medidas y espaciados finos, los íconos de la lista y sus nombres guardados, el formato interno de las hojas, y cómo partir los archivos de componentes.

## Decisiones mías para revisar

1. Piezas propias, sin librería de componentes.
2. Un APK nuevo en la primera entrega; el resto a distancia.
3. Fecha con el calendario del sistema.
4. "Todas" recién con más de ocho categorías.
5. Saldos muestra el neto arriba.
6. "Lo recibí" y "No lo recibí" en los pagos.
7. Las categorías de ejemplo ya tienen ícono sin elegirlo.
8. Tres entregas.

## Ajustes para seguir el boceto (2026-12-12)

Al comparar la app con el boceto en verde (`.superpowers/brainstorm/17848-1797102522/content/estilo-verde.html`) quedaron diferencias. El dueño pidió corregirlas. No cambian la base ni `api`.

**Gastos (y "Últimos movimientos" de Inicio)**
- Cada gasto es una tarjeta propia, bajo el título del día.
- En Gastos, la segunda línea dice "categoría · quién pagó · Común / Personal / Algunas personas", más "Reintegro" o "Privado". Si no hay concepto, el nombre es la categoría y no se repite.
- Las cuotas van junto al nombre ("Heladera 3/6") y el reintegro en verde.

**Detalle con una persona**
- El bloque: el nombre de la persona, el número y "te debe al período actual" o "le debés al período actual".
- "De dónde sale": una tarjeta por renglón, con el ícono de la categoría y "Su parte · pagaste vos" o "Tu parte · pagó Beto", más la fecha.
- Signo: suma al número de arriba, sin signo; resta, con "−" y en verde. Los pagos confirmados, igual.

**Cargar y editar**
- Arriba, la flecha y el selector "Gasto / Reintegro", sin título repetido. Sin el enlace "Cancelar": la flecha hace lo mismo.
- El monto grande, al centro, sin caja ni etiqueta a la vista; la moneda, en un botón al lado.
- El concepto se abre con el botón "Agregar concepto"; si ya hay uno, se ve el campo.
- "Pagado con": título y tarjeta con el medio elegido, los otros en letra chica y "Cambiar".
- Fecha, Cuotas, Pagó y Reparto en una sola tarjeta.
- El botón dice "Guardar gasto" o "Guardar reintegro".

**El Efectivo de un hogar nuevo** reparte según la regla del hogar, como cualquier otro medio (antes preguntaba cada vez). "Preguntar" sigue para quien lo elija en un medio.

**Arrastrar para actualizar** (pedido por el dueño, 2026-12-12; no está en el boceto): en Inicio, Gastos, Saldos y el detalle con una persona, arrastrar hacia abajo vuelve a leer todo y genera los fijos pendientes. La app ya se actualiza sola con los cambios de otros y al volver a ella; esto es para cuando vuelve la señal o un aviso se perdió. Los formularios no lo tienen: releer debajo de lo que se está escribiendo confunde.

**Se apartan del boceto a propósito:** la flecha para volver (regla de la app), el selector de moneda, "Nueva" categoría, las ocho categorías en dos filas y que todo lo que se toca sea un botón. La lupa llega con la búsqueda. Fijos y Tope no cambian.
