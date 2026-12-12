# Rediseño, entrega 2 (Cargar): plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cargar un gasto o un reintegro, editarlo y los fijos usan la disposición nueva (monto grande, grilla de categorías con íconos, filas que abren una hoja, calendario), sin cambiar lo que se manda al servidor.

**Architecture:** Las piezas nuevas van en `src/ui/` (la hoja con `Modal` de React Native) y cada formulario se reescribe sobre ellas conservando su estado y su `submit`. Lo único que se lee de más es cuánto usó cada categoría la persona, guardado en el celular para cargar sin señal.

**Tech Stack:** Expo 58, expo-router, React Native 0.88, `@react-native-community/datetimepicker` 9.2 (ya instalado), TanStack Query, Jest con Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-12-hogarly-rediseno-design.md`, "Pantalla por pantalla".

## Global Constraints

- Llega con `eas update`: **no** se tocan `package.json`, `app.config.ts` ni `assets/`, ni se suman librerías.
- Sin cambios en `supabase/` ni en `src/domain/`. Lo que se manda a `api` es lo mismo que hoy (`saveCategory` ya recibe `icon`).
- Textos en español en `src/i18n/es.ts`. Colores solo del tema. `Text` y `TextInput` nativos solo dentro de `src/ui/` (`colors.test.ts` lo revisa).
- Monto al cargar 48, con cifras de ancho fijo (`fontVariant: ['tabular-nums']`). Alto mínimo de toque 48.
- **Un gasto común de hoy con el medio sugerido sigue siendo monto, categoría y Guardar.**
- Junto al monto va el código de moneda como texto. Elegir moneda es otro trabajo: acá no.
- Commits en español, con la línea de coautoría. Rama `rediseno-cargar`.

## Review Focus

1. Sin señal, con categorías guardadas de antes (sin ícono) y sin datos de uso: se puede cargar, con inicial o ícono de ejemplo y las primeras siete (tarea 3).
2. Una categoría elegida desde "Todas" queda a la vista y marcada, y es la que se manda (tarea 3).
3. La fecha elegida en el calendario es la que se manda, también cerca de medianoche o con el celular en otra zona (tarea 4).
4. Abrir "Reparto" al editar y cerrar sin elegir no cambia el reparto ni traba Guardar (tareas 7 y 8).
5. Cambiar de medio después de poner cuotas, tarjeta o pagador no manda nada del medio anterior (tarea 5).

---

### Task 1: Piezas

**Files:** Create: `src/ui/Sheet.tsx`, `src/ui/form.test.tsx`, `src/test/form.ts`; Modify: `src/ui/controls.tsx`, `src/i18n/es.ts`

**Interfaces — Produces:**
- `Sheet({ title: string; visible: boolean; onClose: () => void; children: ReactNode })`: hoja desde abajo con título, botón `es.nav.close` ("Cerrar"), fondo que cierra, `onRequestClose={onClose}` (botón atrás) y contenido que se desplaza.
- `SheetRow({ label: string; value: string; error?: string; children: (close: () => void) => ReactNode })`: fila con rol `button` y nombre accesible `` `${label}: ${value}` ``; abre una `Sheet` titulada `label`. `error` va debajo, en rojo. Con letra grande, el valor pasa a un segundo renglón (`flexWrap`), sin alturas fijas.
- `Segmented<T>({ label, options, value, onChange })`: dos opciones partidas; `radiogroup` con `radio`, como `Chips`.
- `ChoiceList<T>({ label, options, value, onChange })`: radios a todo el ancho, para las hojas.
- `AmountField({ label: string; value: string; onChangeText; currency: string; error?: string })`: campo grande con nombre accesible `label` y la moneda al lado.
- `Screen` suma `footer?: ReactNode`: fuera del desplazamiento, dentro del que esquiva el teclado.
- `src/test/form.ts`: `openRow(label)`, `pick(rowLabel, radioName)`.

- [ ] **Step 1: Pruebas que fallan** en `form.test.tsx`:

```tsx
test('la fila muestra su valor y abre la hoja', /* getByRole('button', { name: 'Pagó: Ana' }); al tocarla aparece el contenido */);
test('la hoja se cierra con Cerrar y desde adentro', /* el contenido desaparece con es.nav.close y con close() */);
test('el error de la fila se lee sin abrirla', /* getByRole('alert') con el texto */);
test('el selector partido marca una sola', /* radios; checked solo la elegida */);
test('el monto grande usa cifras de ancho fijo y muestra la moneda', /* fontSize 48, fontVariant tabular-nums, getByText('ARS') */);
test('el pie queda fuera de lo que se desplaza', /* el botón del pie no es descendiente del ScrollView */);
```

- [ ] **Step 2:** `npx jest src/ui/form --selectProjects app` → FALLA.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** La prueba pasa y `npm run typecheck` también. **Step 5:** Commit `feat: piezas para cargar (hoja, filas, monto grande)`

### Task 2: Categorías con íconos

**Files:** Create: `src/ui/categoryIcons.ts`, `src/ui/CategoryMark.tsx`, `src/ui/IconPicker.tsx`, `src/ui/categoryIcons.test.ts`; Modify: `src/features/household/categories.ts`, `app/configuracion/categorias.tsx`, `src/i18n/es.ts`; Test: `categories.test.ts`, `settings.test.tsx`

**Interfaces — Produces:**
- `Category = { id: string; name: string; icon?: string | null }`; `CategoryChange` suma `icon?: string`. `fetchCategories` pide `id, name, icon`.
- `CATEGORY_ICONS`: 24 de `{ name: IconName; label: string }`: food-apple, cart, silverware-fork-knife, coffee, home, sofa, lightning-bolt, water, fire, wifi, bus, car, gas-station, heart-pulse, pill, school, tshirt-crew, paw, baby-carriage, gift, airplane, glass-cocktail, dumbbell, dots-horizontal.
- `categoryIcon(category): IconName | null`: el guardado si está en la lista; si no, el de ejemplo por nombre (Comida food-apple, Casa home, Servicios lightning-bolt, Transporte bus, Salud heart-pulse, Salidas glass-cocktail, Ropa tshirt-crew, Otros dots-horizontal; sin distinguir acentos ni mayúsculas); si no, `null`.
- `CategoryMark({ category, color, size })`: el ícono, o la inicial.
- `IconPicker({ value: IconName | null; onChange })`: `radio` por ícono, nombre = `label`.

- [ ] **Step 1: Pruebas que fallan:**

```ts
test('los 24 íconos existen en la fuente y no se repiten', /* cada name está en MaterialCommunityIcons.glyphMap; new Set(...).size === 24 */);
test.each([['Comida', null, 'food-apple'], ['  salud ', null, 'heart-pulse'], ['Mascotas', 'paw', 'paw'], ['Comida', 'cart', 'cart'],
  ['Mascotas', null, null], ['Mascotas', 'no-existe', null]])('%s con %s usa %s', ...);
test('guardar una categoría manda el ícono elegido', /* callApi('saveCategory', { name: 'Mascotas', icon: 'paw' }) */);
test('renombrar sin tocar el ícono no lo manda', /* callApi('saveCategory', { id, name }) sin icon */);
```

- [ ] **Step 2:** FALLAN. **Step 3:** Implementar; en la pantalla de categorías, elegir ícono al crear y al editar. **Step 4:** Pasan. **Step 5:** Commit `feat: ícono en cada categoría`

### Task 3: Grilla de categorías

**Files:** Create: `src/features/household/categoryUsage.ts`, `categoryUsage.test.ts`, `src/ui/CategoryGrid.tsx`, `CategoryGrid.test.tsx`; Modify: `src/features/expenses/useFormData.ts`, `src/offline/persist.ts`, `src/i18n/es.ts`

**Interfaces — Consumes:** tareas 1 y 2. **Produces:**
- `countByCategory(rows: { purchase_id: string; category_id: string }[], limit = 100): Record<string, number>`: cuenta compras (no cuotas) entre las `limit` primeras.
- `fetchCategoryUsage(memberId): Promise<Record<string, number>>`: `transactions` con `created_by_member_id`, sin reintegros ni borrados, lo más nuevo primero, hasta 300 filas. Clave `['category-usage', userId]`, sumada a `PERSISTED_KEYS`. `CACHE_VERSION` no cambia.
- `gridCategories(all, usage | undefined, selectedId | null): { shown: Category[]; more: boolean }`: hasta 8, todas y `more: false`. Con más, las 7 más usadas (empate: por nombre; sin datos: las primeras 7), ordenadas por nombre; si la elegida no está, reemplaza a la última.
- `CategoryGrid({ categories, usage, value, onChange })`: 4 por fila (3 con letra muy grande), `radio` por nombre; con `more`, botón `es.categories.all` ("Todas") que abre una `Sheet` con campo `es.categories.search` sin distinguir acentos ni mayúsculas.
- `useFormData()` suma `usage`. La pide solo con más de 8 categorías y espera **solo mientras se está pidiendo y no hay nada guardado**; si falla, sigue.
- Elegida de entrada: `shown[0]` (con 8 o menos, la misma que hoy).

- [ ] **Step 1: Pruebas que fallan:**

```ts
test('una compra en 12 cuotas cuenta una vez', ...);
test('con 8 categorías se ven todas, sin "Todas"', ...);
test('con 10, las 7 más usadas en orden de nombre y "Todas"', ...);
test('sin datos de uso, las primeras 7', ...);
test('la elegida desde "Todas" queda en la grilla y marcada', ...);
test('buscar "cafe" encuentra "Café"', ...);
test('categorías guardadas sin ícono se muestran con inicial o ícono de ejemplo', ...);
```

- [ ] **Step 2:** FALLAN. **Step 3:** Implementar. **Step 4:** Pasan. **Step 5:** Commit `feat: grilla de categorías con las más usadas`

### Task 4: Fecha con calendario

**Files:** Create: `src/ui/calendarDate.ts`, `calendarDate.test.ts`, `src/test/calendar.tsx`; Modify: `src/features/expenses/DateChoice.tsx`, `DateChoice.test.tsx`, `src/features/payments/PaymentForm.test.tsx`, `src/i18n/es.ts`

**Interfaces — Consumes:** tarea 1. **Produces:**
- `toDate(local: LocalDate): Date` (mediodía del celular) y `fromDate(date: Date): LocalDate`.
- `useDateChoice(info, now?, initial?)` devuelve `{ choice, date: LocalDate, ok, error, startsOn, today, setChoice('today' | 'yesterday'), pick(date) }`.
- `DateFields({ state, periodNote })` (mismo nombre: Pagos no cambia): fila `es.expenses.date` con "Hoy", "Ayer" o `formatDate`; la hoja tiene radios Hoy, Ayer y `es.expenses.otherDate` ("Otra fecha"), que abre `DateTimePicker` con `maximumDate` = hoy del hogar, `onValueChange` y `onDismiss`. Se quita la fecha escrita a mano (`dateText`, `invalidDate`).
- `src/test/calendar.tsx`: reemplazo del calendario para las pruebas, que expone `maximumDate` y deja "elegir" un día.

- [ ] **Step 1: Pruebas que fallan:**

```ts
test.each(['2026-01-01', '2026-03-08', '2026-12-31'])('%s ida y vuelta por el calendario', ...);
test('Otra fecha abre el calendario con hoy como máximo', /* maximumDate -> fromDate === info.today */);
test('el día elegido queda en la fila y es el que se guarda', /* date === '2026-11-10' */);
test('cerrar el calendario sin elegir deja la fecha como estaba', ...);
test('al editar, una fecha vieja se muestra en la fila', /* initial '2026-10-05' */);
```

- [ ] **Step 2:** FALLAN. **Step 3:** Implementar. **Step 4:** Pasan, y las de Pagos ajustadas al calendario. **Step 5:** Commit `feat: fecha con el calendario del sistema`

### Task 5: Cargar un gasto

**Files:** Create: `src/features/expenses/MethodPicker.tsx`; Modify: `PurchaseForm.tsx`, `SplitChoice.tsx`, `app/carga/index.tsx`, `src/i18n/es.ts`; Test: `PurchaseForm.test.tsx`

**Interfaces — Consumes:** tareas 1 a 4. **Produces:**
- `MethodPicker({ methods, persons, method, card, onChange(methodId: string, cardId: string | null) })`: tarjeta "Pagado con" con el medio y la tarjeta adicional, y botón `es.expenses.change` ("Cambiar"). La hoja lista medios; si el elegido tiene tarjetas, las muestra ahí y queda abierta.
- `SplitSheetRow({ props, unchanged?: boolean })` en `SplitChoice.tsx`: fila `es.expenses.split` con "Común", "Algunas personas", el nombre (personal), "Elegir" (en rojo con `es.expenses.chooseSplit`) o "Sin cambios" (`unchanged`); en la hoja, `SplitChoice`.
- `PurchaseForm({ title, onDone, refundOf })` dibuja su `Screen`, con **Guardar** en `footer`.

Orden: `Segmented` Gasto/Reintegro, monto, concepto, grilla, "Pagado con", filas Fecha, Cuotas, Pagó, Reparto, error general, Cancelar. Cuotas solo si el medio las permite ("Sin cuotas" o "3 cuotas"; en la hoja: cantidad, "El monto es" y cuota inicial; la vista previa queda bajo la fila; cuotas inválidas o monto chico, la fila en rojo). Pagó es fila solo si el medio no define quién paga; si no, `InfoRow`.

- [ ] **Step 1: Ajustar las pruebas a las filas (fallan)** y sumar:

```ts
test('un gasto común de hoy: monto, categoría y Guardar', /* sin abrir ninguna fila; createPurchase con fecha de hoy, medio sugerido, split common */);
test('cambiar de medio no arrastra cuotas, tarjeta ni pagador del anterior', ...);
test('la tarjeta adicional se elige en la hoja de medios y se manda', ...);
test('cuotas inválidas se avisan en la fila y Guardar queda apagado', ...);
test('un medio que pregunta muestra "Elegir" en Reparto', ...);
test('Guardar está en el pie', ...);
```

- [ ] **Step 2:** FALLAN. **Step 3:** Implementar. **Step 4:** Pasan, también `outbox.test.tsx` y `routing.test.tsx`. **Step 5:** Commit `feat: pantalla Cargar nueva`

### Task 6: Reintegro

**Files:** Modify: `src/features/expenses/RefundForm.tsx`; Test: `PurchaseForm.test.tsx`, `refundLink.test.tsx`

**Interfaces — Consumes:** tareas 1 a 5. `RefundForm` recibe `title` y la pantalla (con el `Segmented` arriba) y deja Guardar en `footer`.

Las mismas piezas. Compra original: fila `es.expenses.original` cuya hoja tiene el buscador y `ChoiceList` (primero "Sin compra original"). Vinculado: sin grilla ni Reparto, como hoy.

- [ ] **Step 1: Ajustar pruebas (fallan)** y sumar: `test('la compra original se busca y se elige en una hoja', ...)`.
- [ ] **Step 2:** FALLAN. **Step 3:** Implementar. **Step 4:** Pasan. **Step 5:** Commit `feat: reintegro con las piezas nuevas`

### Task 7: Editar un gasto

**Files:** Modify: `src/features/expenses/EditPurchase.tsx`; Test: `expenses.test.tsx`

**Interfaces — Consumes:** `AmountField`, `CategoryGrid`, `SplitSheetRow`, `useCategoryUsage` (tarea 3).

Monto grande, concepto, grilla (no en reintegro vinculado), "Qué cuotas" como hoy y fila Reparto en "Sin cambios". Desaparece el estado `changeSplit`: el reparto se manda solo si se eligió un alcance.

- [ ] **Step 1: Ajustar pruebas (fallan)** y sumar:

```ts
test('abrir Reparto y cerrar sin elegir no cambia el reparto ni traba Guardar', ...);
test('cambiar solo la categoría desde la grilla manda solo la categoría', ...);
```

- [ ] **Step 2:** FALLAN. **Step 3:** Implementar. **Step 4:** Pasan. **Step 5:** Commit `feat: editar gasto con las piezas nuevas`

### Task 8: Fijos

**Files:** Modify: `src/features/recurring/RecurringForm.tsx`, `ConfirmOccurrence.tsx`, `RecurringDetail.tsx`; Test: `RecurringForm.test.tsx`, `ConfirmOccurrence.test.tsx`, `recurring.test.tsx`

**Interfaces — Consumes:** tareas 1 a 5.

Alta y edición: monto estimado grande, nombre, grilla, "Pagado con", filas Pagó, Fecha (valor `ruleText(rule)`, hoja con `DateRulePicker`) y Reparto ("Sin cambios" al editar, hasta que se toque algo adentro), y `Segmented` para confirmar solo. Confirmar: monto grande y `Segmented`. Detalle: la estimación en grande (40) en lugar de su fila.

- [ ] **Step 1: Ajustar pruebas (fallan)** y sumar: `test('editar un fijo sin tocar el reparto manda el que tenía', ...)`.
- [ ] **Step 2:** FALLAN. **Step 3:** Implementar. **Step 4:** Pasan. **Step 5:** Commit `feat: fijos con las piezas nuevas`

### Task 9: Cierre

**Files:** Modify: `docs/entornos.md`

- [ ] **Step 1:** Tabla "Rediseño, entrega 2: cómo probarla" en `docs/entornos.md`, en claro y en oscuro: gasto común en tres toques; más de 8 categorías y "Todas"; elegir ícono; fecha de ayer y del calendario; cuotas; tarjeta adicional; reintegro de una compra; editar; fijo y su confirmación; sin señal; letra al máximo; teclado abierto (Guardar a la vista); botón atrás con una hoja abierta.
- [ ] **Step 2:** `npm run check` → pasa. `git diff main --stat` no lista `package.json`, `app.config.ts`, `assets/`, `supabase/` ni `src/domain/`.
- [ ] **Step 3:** Commit `docs: cómo probar la entrega 2`, revisión final de la rama, push y PR.
- [ ] **Step 4 (con el OK del dueño):** publicar con `eas update` los tres comandos de "Actualizaciones a distancia" en `docs/entornos.md`. El dueño abre la app, la cierra del todo y la abre de nuevo en los dos celulares (hace falta el APK `rediseno-3`) y recorre la tabla. Merge solo con su OK.

## Decisiones mías para revisar

1. La categoría que viene elegida es la primera de la grilla.
2. Las siete más usadas se muestran en orden alfabético, para que no cambien de lugar todo el tiempo.
3. Al editar, Reparto dice "Sin cambios" hasta que se toca.
4. "Guardar" fijo abajo solo en Cargar; en editar y fijos queda al final.
