# Pantallas como en el boceto: plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gastos, el detalle con una persona y Cargar se ven como el boceto aprobado, y arrastrar hacia abajo actualiza.

**Architecture:** Solo interfaz. Las categorías del detalle de saldos se leen de `transactions` (la RLS ya limita a lo visible), así que no hay migración ni cambios en `api`.

**Tech Stack:** Expo / React Native, expo-router, TanStack Query, Jest (proyecto `app`).

**Spec:** `docs/superpowers/specs/2026-12-12-hogarly-rediseno-design.md`, sección "Ajustes para seguir el boceto". Boceto: `.superpowers/brainstorm/17848-1797102522/content/estilo-verde.html`.

## Global Constraints

- Sin migración, sin cambios en `supabase/`, sin librerías nuevas; no tocar los `scripts` de `package.json`. La huella debe seguir siendo `32e2c381a7ea56551e32f442b82d587669e4e8a9`.
- Todo `Text`/`TextInput` vive en `src/ui`; los colores salen de `src/ui/theme.ts`.
- Toda pantalla interior conserva la flecha para volver.
- Todo lo que se toca es un botón (fondo, radio 14, alto 48), no un texto suelto.
- Textos nuevos en `src/i18n/es.ts`, en español rioplatense.
- Nada se corta con letra grande.

## Review Focus

1. Ver el detalle de alguien a cargo, o ser la otra persona: "Tu parte" / "Su parte" / "Parte de X" nombra a quien corresponde. (Tarea 2)
2. Un gasto privado de otros: sin concepto, categoría ni enlace. (Tarea 2)
3. Reintegro abierto desde un gasto (sin selector): el título dice "Reintegro" y la flecha vuelve al gasto. (Tarea 3)
4. Una hoja abierta desde una fila que está dentro de la tarjeta se ve igual que antes, no "agrupada". (Tarea 3)
5. Monto de muchos dígitos o letra grande: el número grande no se corta. (Tarea 3)

---

### Task 1: Movimientos en Gastos e Inicio

**Files:**
- Modify: `src/features/expenses/{ExpenseRow.tsx,ExpenseList.tsx}`, `src/features/home/Home.tsx`, `src/i18n/es.ts`
- Test: `src/features/expenses/expenses.test.tsx`, `src/features/home/Home.test.tsx`

**Interfaces:**
- Produces: `ExpenseRow({ expense, category, detail })`, igual que hoy; agrega la cuota al nombre y `positive` si es reintegro.

- [ ] **Step 1: Pruebas.** En Gastos: un gasto con concepto muestra `Comida · Ana · Común`; sin concepto el nombre es `Comida` y el detalle `Ana · Común`; `partial` dice `Algunas personas`; un reintegro agrega `Reintegro`; privado agrega `Privado`; en cuotas el nombre es `Heladera 3/6` y el detalle no repite la cuota. El importe de un reintegro usa el color `positive`. Cada gasto es una tarjeta (no hay un `Group` que los junte). En Inicio: el nombre lleva la cuota y el reintegro va en verde.
- [ ] **Step 2: Run** `npx jest --selectProjects app expenses Home` → FAIL.
- [ ] **Step 3: Implementar.** `ExpenseList` toma los nombres con `useRoster`; el día es un `SectionTitle` y las filas van sueltas. `Home` deja de envolver los últimos en `Group` y sigue diciendo "quién · día".
- [ ] **Step 4: Run** el mismo comando → PASS.
- [ ] **Step 5: Commit** — `feat: movimientos como en el boceto`

### Task 2: Detalle con una persona

**Files:**
- Create: `src/features/balances/sourceLine.ts`, `src/features/balances/sourceLine.test.ts`
- Modify: `src/features/balances/{PairDetail.tsx,CurrencySection.tsx,api.ts}`, `src/i18n/es.ts`
- Test: `src/features/balances/{PairDetail.test.tsx,api.test.ts}`

**Interfaces:**
- Produces:
  - `sourceLine(line: BalanceLine, view: { memberId: string; otherId: string; meId: string; total: number; nameOf: (id: string) => string }): { shownMinor: number; detail: string }`
  - `fetchPurchaseCategories(purchaseIds: string[]): Promise<Record<string, string>>` (compra → categoría; lista vacía no consulta), clave `['balances', userId, 'categories', purchaseIds]`.

Reglas de `sourceLine`:
- `shownMinor = total > 0 ? line.amountMinor : -line.amountMinor`.
- Pagó `memberId` si: en un gasto `amountMinor < 0`; en un reintegro `amountMinor > 0`. Si no, pagó `otherId`. La parte es de quien no pagó.
- Parte: `Tu parte` si es `meId`; `Su parte` si quien mira es `memberId`; si no, `Parte de X`.
- Pagó: `pagaste vos` / `pagó X`; en reintegros `cobraste vos` / `cobró X`.
- `detail` = parte · pagó · fecha (`formatDayMonth`).

- [ ] **Step 1: Pruebas de `sourceLine`**, con los casos: me deben, gasto que pagué (`Su parte · pagaste vos · 12 dic`, positivo); me deben, gasto que pagó la otra persona (`Tu parte · pagó Beto`, negativo); debo (los signos se invierten); total 0; reintegro en los dos sentidos; mirando a alguien a cargo (`Parte de Dani · pagó Beto`).
- [ ] **Step 2: Pruebas de pantalla.** El bloque: encabezado `Beto`, número y `te debe al período actual` / `le debés al período actual`; a mano, `Están a mano`; mirando a alguien a cargo sigue la frase de hoy. Cada renglón es una tarjeta con el ícono de su categoría; lo que resta va con `−` y color `positive`; un gasto privado muestra `Gasto privado`, un candado y no se puede tocar; la cuota va junto al nombre (`Ropa 1/4`). Los pagos siguen como tarjetas con sus botones.
- [ ] **Step 3: Run** `npx jest --selectProjects app balances` → FAIL.
- [ ] **Step 4: Implementar.** `PairDetail` pide las categorías de las compras visibles; `CurrencySection` cambia `Group` por `SectionTitle` y filas sueltas.
- [ ] **Step 5: Run** → PASS. **Commit** — `feat: detalle de saldos como en el boceto`

### Task 3: Cargar y editar

**Files:**
- Create: `src/features/expenses/OptionalConcept.tsx`
- Modify: `src/ui/{controls.tsx,Sheet.tsx}`, `src/features/household/CurrencyAmountField.tsx`, `src/features/expenses/{PurchaseForm,RefundForm,EditPurchase,MethodPicker,DateChoice,SplitChoice}.tsx`, `app/carga/index.tsx`, `src/i18n/es.ts`
- Test: `src/features/expenses/{PurchaseForm,expenses,refundLink,DateChoice}.test.tsx`, `src/ui/{controls,form}.test.tsx`

**Interfaces:**
- Produces:
  - `AmountField` y `CurrencyAmountField` con `big?: boolean`: centrado, color de acento, sin caja; la etiqueta queda solo como `accessibilityLabel`.
  - `OptionalConcept({ value, onChange }: { value: string; onChange: (text: string) => void })`: con `value` vacío, el botón `Agregar concepto`; al tocarlo o si ya hay texto, el `Field` de hoy (al tocarlo, con el foco puesto).
  - `SheetRow` dentro de un `Group` se ve como un renglón; `Sheet` corta ese contexto para su contenido.

- [ ] **Step 1: Pruebas de piezas.** `big`: sin borde, centrado, color `accent`, con `adjustsFontSizeToFit` o ancho que no corte 12 dígitos; el campo se sigue encontrando por `Monto`. `SheetRow` en un `Group` no tiene fondo ni radio propios, y lo que abre su hoja sí los conserva.
- [ ] **Step 2: Pruebas de pantalla.** Cargar no tiene encabezado `Nuevo gasto` ni botón `Cancelar`; el selector dice `Gasto` y `Reintegro`; guarda con `Guardar gasto` / `Guardar reintegro`; abierto desde un gasto, el encabezado es `Reintegro`; el concepto aparece al tocar `Agregar concepto` y viaja al guardar; editar un gasto con concepto lo muestra directo; "Pagado con" es un título y la tarjeta nombra el medio elegido y debajo los demás (`Master · Efectivo`); Fecha, Cuotas, Pagó y Reparto están en una sola tarjeta. Editar conserva su `Cancelar` (cierra la edición, no la pantalla).
- [ ] **Step 3: Run** `npx jest --selectProjects app expenses refundLink PurchaseForm DateChoice controls form` → FAIL.
- [ ] **Step 4: Implementar**, y actualizar las pruebas que tocaban `Guardar` o escribían el concepto sin abrirlo.
- [ ] **Step 5: Run** `npx jest --selectProjects app && npm run typecheck` → PASS. **Commit** — `feat: Cargar como en el boceto`

### Task 4: Arrastrar para actualizar

**Files:**
- Create: `src/ui/useRefresh.ts`
- Modify: `src/ui/controls.tsx`, `src/features/home/Home.tsx`, `app/(tabs)/gastos.tsx`, `src/features/balances/{Saldos,PairDetail}.tsx`
- Test: `src/ui/controls.test.tsx`, `src/features/home/Home.test.tsx`

**Interfaces:**
- Produces: `useRefresh(): { refreshing: boolean; onRefresh: () => void }` (relee las consultas activas y llama `syncRecurring`); `Screen` acepta `refresh?: ReturnType<typeof useRefresh>` y pone un `RefreshControl` en su `ScrollView`.

- [ ] **Step 1: Pruebas.** Con `refresh`, la pantalla tiene el control y arrastrar llama `onRefresh`; sin `refresh` (un formulario) no lo tiene. En Inicio, arrastrar vuelve a pedir los gastos y los fijos; el indicador se apaga al terminar, también sin señal, y queda lo último leído.
- [ ] **Step 2: Run** `npx jest --selectProjects app controls Home` → FAIL.
- [ ] **Step 3: Implementar.** `refetchQueries({ type: 'active' })`; un error de `syncRecurring` no rompe nada, como en `useSyncRecurring`. El indicador usa `accent` sobre `card`.
- [ ] **Step 4: Run** `npx jest --selectProjects app && npm run typecheck` → PASS.
- [ ] **Step 5: Commit** — `feat: arrastrar para actualizar`

### Task 5: Cómo publicar y probar

**Files:**
- Modify: `docs/entornos.md`

- [ ] **Step 1:** Sección "Pantallas como en el boceto: cómo publicarla y probarla": huella, `eas update` (sin base ni `api`) y tabla de prueba en el celular (Gastos, detalle con una persona en los dos sentidos, cargar con y sin concepto, reintegro desde un gasto, editar, arrastrar para actualizar con y sin señal), borrando lo cargado.
- [ ] **Step 2: Run** `npm run check` → código 0; `npx expo-updates fingerprint:generate --platform android` → el `hash` de las restricciones.
- [ ] **Step 3: Commit** — `docs: publicar las pantallas como en el boceto`
