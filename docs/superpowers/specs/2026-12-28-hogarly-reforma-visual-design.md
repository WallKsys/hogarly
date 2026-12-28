# Hogarly: reforma visual (diseño)

Estado: pendiente de aprobación. Boceto aprobado en lo visual: https://claude.ai/artifact/VZcJajuocSxZUyL8NzXvqf

## Intención y por qué

La app se ve gris y de una sola tinta, y el renglón de cada gasto (`Categoría · Quién paga · Reparto`) hace pensar que quien aparece es quien lo cargó. Se quiere una app moderna y simple, con íconos de colores por categoría y el pagador claramente identificado, en modo claro y oscuro.

## Objetivos

- Paleta nueva clara y oscura: en claro, fondo y tarjetas suaves (ningún canal pasa de 235, regla del dueño: el blanco "quema los ojos"; fondo `#dde5e1`, tarjetas `#e7ebe8`); fondo verde muy oscuro con tarjetas más claras (oscuro). Se mantiene el verde como color de marca.
- Fila de gasto "opción B": a la izquierda, ícono + concepto + `Categoría · Reparto` (más `Reintegro`/`Privado`); a la derecha, monto y debajo `pagó X` (en reintegros, `cobró X`: quien recibe el dinero).
- Set propio de unos 120 íconos de colores, en imágenes dentro de la app, en grupos temáticos. Cada categoría tiene un tinte de fondo para el círculo del ícono.
- Bloque de tope (`Hero`) más suave. Sin degradé: pediría `expo-linear-gradient` (módulo nativo, cambia la huella y obliga a un APK nuevo); queda color sólido.
- Las ocho pantallas del boceto (Inicio, Gastos, Cargar, Detalle, Saldos, Análisis, Configuración, Categorías) siguen el nuevo estilo, y el resto lo hereda de los componentes.

## No objetivos

- Cambiar qué hace cada pantalla, el flujo o los textos (salvo `pagó/devolvió`).
- Aceptar emojis del sistema ni fuentes de emojis: se descartaron por verse distinto en cada celular y poder salir como cuadritos.
- Íconos de pestañas y botones: siguen de línea (MaterialCommunityIcons). El set de color es solo para categorías.
- Selector con búsqueda por nombre: queda para más adelante si el set crece.

## Anti-objetivos (sería un fracaso aunque funcione)

- Una categoría guardada que quede sin ícono o con un hueco vacío.
- Perder legibilidad o contraste en modo oscuro.
- Requerir un APK nuevo sin necesidad, o romper la actualización por internet.

## Restricciones

- El servidor guarda `icon` como texto libre de hasta 40 caracteres, sin validar contra una lista (`src/contract/categories.ts`): no hace falta migración de base ni cambio de contrato.
- Hoy se guarda el nombre de MaterialCommunityIcons (`food-apple`, `cart`…). Esos valores ya guardados tienen que seguir viéndose.
- No tocar los scripts de `package.json`; comparar la huella de actualizaciones con el APK antes de publicar (memoria `hogarly-ota-fingerprint`).
- Los tests actuales de texto de filas se actualizan, no se borran. Probar todas las combinaciones de reglas por persona sigue vigente.

## Enfoques considerados

1. **Emojis del sistema.** Cero dependencias, pero cuadritos en Androids viejos, estilo distinto por marca, sin control en oscuro y ruido en el lector de pantalla. Descartado.
2. **Fuente de emojis propia.** Misma apariencia en todos, pero las fuentes de color son frágiles en Android y suma un cambio nativo. Descartado.
3. **Set propio de imágenes (elegido).** Idéntico en todos los celulares, controlable en oscuro, se guarda por nombre, sin paquete nativo nuevo. Cuesta elegir o dibujar el set y mantener la lista.

Eligió el 3 por: aspecto estable, sin migración de datos y peso bajo.

## Diseño

**Tema.** `src/ui/theme.ts` redefine `Palette` para claro y oscuro (valores de partida en el boceto) y suma un tinte por categoría, uno por modo. Los componentes (`controls.tsx`, `Hero.tsx`, barra de pestañas, `LoadButton`) pasan a tarjetas con radios más grandes y sombra suave en claro. Las pantallas siguen usando `makeStyles`/`useTheme` sin cambios de interfaz.

**Íconos de categoría.**
- Unos 120 PNG (o WebP), 128 px, en `assets/category-icons/<clave>.png`, más un archivo `categoryIcons.ts` con la lista: clave, etiqueta en español, grupo y tinte.
- Se guarda la clave en `icon`. Un mapa de equivalencias traduce los nombres viejos (`food-apple`→`manzana`, etc.) al leer, sin tocar la base. Los nombres de las categorías de ejemplo (`es.defaults.categories`) mantienen su ícono por nombre.
- Si la clave no existe en el set, se muestra la inicial de la categoría (como hoy en `CategoryMark`).
- Componente `CategoryMark` muestra la imagen sobre un círculo tintado; el tamaño sigue el que se le pasa.
- Cada imagen necesita etiqueta accesible; el nombre de la categoría ya está en la fila, así que el ícono va como decorativo salvo en el selector.
- Origen: set libre (Fluent Emoji MIT, Noto Apache o Twemoji CC-BY con atribución en "Acerca de") o dibujo propio; se decide al armarlo. Peso estimado: 0,5 a 1 MB (estimación, a medir).
- Grupos: comida, hogar, servicios, transporte, salud, ocio y salidas, ropa, mascotas y niños, trabajo y estudio, regalos y viajes, varios.

**Selector (`IconPicker`).** Muestra los grupos con título y una grilla de seis por fila; el elegido se resalta con el color de marca.

**Fila de gasto.** `ExpenseList.tsx`, `ExpenseRow.tsx` y `SearchExpenses.tsx` arman el renglón con el nuevo formato; `Row` en `controls.tsx` admite un texto secundario bajo el monto. Las filas de Inicio ("Últimos") usan el mismo formato.

**Pantallas.** Se rehacen Inicio, Gastos, Cargar, Detalle, Saldos, Análisis, Configuración y Categorías según el boceto. Cargar muestra las categorías como mosaico de íconos.

## Orden de trabajo (tres ramas, un PR cada una)

1. **Tema y componentes:** paleta, tarjetas, `Hero`, pestañas y fila con pagador a la derecha. Se ve la mejora aunque los íconos sigan de línea.
2. **Set de íconos:** imágenes, `categoryIcons.ts`, equivalencias de nombres viejos, `CategoryMark` e `IconPicker` con grupos, atribución.
3. **Pantallas:** ajustes por pantalla (mosaico de Cargar, Detalle, Saldos, Análisis, Configuración) y revisión final en claro y oscuro con las combinaciones de reglas por persona.

Antes de publicar: comparar la huella con el APK; si no cambió, sale por actualización por internet.

## Lo que queda al implementador

- Elegir el set y el estilo exacto de los 120 íconos, y los tintes por grupo.
- Valores finales de la paleta (se parte de los del boceto) y comprobar el contraste mínimo en ambos modos.
- Formato (PNG o WebP) según el peso medido.
- Cómo se ve la fila con fuente grande del sistema (ya hay manejo de `useLargeFont`).

## Avance

- Rama 1 (`reforma-visual-tema`): hecha. Paleta, `Row` con nota, `expenseLine.ts`, lista/búsqueda/Inicio con pagador a la derecha. Huella sin cambios (no se tocaron dependencias ni `package.json`).
- Rama 2 (`reforma-visual-iconos`): hecha. 120 PNG de Noto Emoji (2D, 128 px, Apache 2.0) en `src/ui/category-icons/` (712 KB en disco), módulo generado `categoryIconSet.ts`, equivalencias de los 24 nombres viejos, `CategoryBadge` con tinte por grupo, selector por grupos y crédito en "Acerca de". Las imágenes viven en `src/ui/` y no en `assets/` porque el test de capas no deja importar fuera de `src`. Huella: `4526e07a…` = la de las actualizaciones ya publicadas (los PNG no entran en la huella).
- Rama 3 (`reforma-visual-pantallas`): hecha. Saldos, Análisis, Inicio y Gastos ya heredaban el estilo de las ramas 1 y 2. Se sumó: `Circle` con tinte por grupo (Configuración, Detalle, moneda y guía) y el ícono de cada categoría en la leyenda de Análisis (`categories.icon` llega por `fetchAnalysisExpenses`). Sin cambios nativos ni de dependencias.
