# Fijos: cargarlos desde el + y poder borrarlos

## Para qué

Salió del uso real. Un fijo no se puede borrar: solo "Dejar de repetir", y queda en la lista para siempre,
sin nada que lo distinga. Y "Nuevo fijo" está al final de la lista, mientras un gasto se carga con el + desde
cualquier pantalla.

**Sería un fracaso:** que cargar un gasto común sume un toque, o que borrar un fijo se lleve plata ya cargada.

## Enfoques

| Cargar | A favor | En contra |
|---|---|---|
| **Tercera opción en el selector del +** (elegido) | Un solo lugar; gasto común igual que hoy | El fijo sigue siendo un formulario aparte |
| Casilla "se repite" en el gasto | Más integrado | Rehacer el formulario: cuotas y reintegros no aplican |
| Solo subir el botón | Mínimo | Siguen siendo dos caminos |

| Borrar | A favor | En contra |
|---|---|---|
| **Borrado lógico** (elegido) | Sirve siempre y no rompe el historial | Migración y despliegue |
| Borrado real, solo si nunca se confirmó | La base queda limpia | Con un período confirmado no se puede |
| Ocultar los terminados | No toca la base | No hay un "Borrar" claro |

## Cargar

El selector "Qué cargás" del + pasa a **Gasto · Reintegro · Fijo**. Arranca en Gasto. "Fijo" muestra el
formulario de fijo de siempre; al guardar, se cierra como un gasto.

En Gastos → Fijos, "Nuevo fijo" sube arriba de la lista y abre esa misma pantalla con Fijo elegido.

## Borrar

En el detalle del fijo, **Borrar este fijo** reemplaza a "Dejar de repetir". Lo ve quien puede editarlo, también
en uno ya terminado. Pide confirmar:

> ¿Borrar este fijo? Sale de la lista y no se repite más. Lo que falta confirmar se descarta. Los gastos ya
> cargados quedan.

Al borrarlo:

- En Fijos no queda nada de él, tampoco la fila "Confirmado" del período. El gasto sigue en Movimientos.
- Todo lo pendiente, de cualquier período, pasa a salteado: no suma en "Fijos sin confirmar" de Inicio.
- No se crean ocurrencias nuevas ni se confirma solo.
- Su moneda deja de contar como usada si nada más la usa.

**Cómo:** `recurring_expenses` suma `deleted_at` y `deleted_by_member_id`; operación `deleteRecurring` con la
versión que se abrió (si otro celular lo cambió, `stale`; si ya estaba borrado, no hace nada). Editar o
confirmar uno borrado desde una pantalla vieja da "no existe" o "ya se confirmó o se salteó".

## Cómo se comprueba

- Pruebas de base, de `api` y de la app para cada punto de arriba.
- En el teléfono: cargar un fijo desde el +, confirmarlo, borrarlo y ver que el gasto queda.

Sale en este orden: migración, funciones (`api` y `delete-account`), actualización de la app. No hace falta APK
nuevo. Entre el despliegue y la actualización, un celular viejo todavía muestra el fijo borrado.

## Decisiones mías, para revisar

- Borrar descarta también lo pendiente de este período. Si ese mes ya lo pagaste, confirmalo antes de borrarlo.
- Al cambiar de Gasto a Fijo, lo ya escrito no pasa de un formulario al otro.
- La opción se llama "Fijo" y no "Gasto fijo", para que entren las tres con la letra grande.
- Un fijo necesita señal para guardarse, como hoy. El gasto común sigue funcionando sin señal.

## Fuera de alcance

Recuperar un fijo borrado, ver una lista de borrados y cambiar cómo se confirman.
