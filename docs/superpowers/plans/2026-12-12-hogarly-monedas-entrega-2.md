# Monedas, entrega 2: elegir y corregir — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que se pueda elegir la moneda al cargar y corregirla después, desde la app.

**Architecture:** La base y la API ya guardan la moneda (entrega 1). Se agrega la moneda de cada ocurrencia de un fijo y una vista con las monedas usadas; en la app, un único campo de monto con selector (`CurrencyAmountField`) que usan todos los formularios.

**Tech Stack:** Expo SDK 58, React Native, TanStack Query, Supabase (Postgres + función `api` en Deno/TS), pgTAP, Jest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-12-hogarly-monedas-design.md` (incluida la sección "Entrega 2").

## Global Constraints

- Sin librerías nuevas ni APK nuevo. **No agregar ni cambiar `scripts` en `package.json`**: cambia la huella y la actualización no llega.
- Cargar un gasto de hoy en la moneda predeterminada sigue siendo monto, categoría y Guardar.
- Nada suma ni convierte monedas. La moneda no agrega permisos.
- Montos en unidades mínimas; decimales de `currencyExponent` (`src/domain/currencies.ts`).
- Textos en `src/i18n/es.ts`, en español; nombres de monedas en español, escritos en la app.
- Commits en español con la línea `Co-Authored-By`. Publicar, subir y mergear piden el visto bueno del dueño.

## Review Focus

1. Cambiar la moneda y volver a la anterior repone el monto y no cuenta como cambio. (Tarea 5)
2. Cargar en USD sin señal: queda en "Sin enviar" en USD y se envía en USD. (Tarea 3)
3. La predeterminada cambia (otro celular) con un formulario abierto: la moneda del formulario no cambia sola bajo lo escrito. (Tarea 3)
4. El servidor rechaza el cambio de moneda (apareció un reintegro, o alguien editó antes): se ve el motivo y lo escrito sigue ahí. (Tarea 5)
5. Buscar "usd" o "dolar" encuentra USD; una búsqueda sin resultados lo dice. (Tarea 2)

---

### Task 1: Moneda de cada ocurrencia y monedas usadas

**Files:**
- Create: `supabase/migrations/20261217000026_currency_occurrences.sql`, `supabase/tests/300_currency_occurrences.test.sql`
- Modify: `supabase/functions/api/ops/recurring.ts` (`refreshPending`), `supabase/tests/250_closed_permissions.test.sql`, `src/lib/database.types.ts`
- Test: `supabase/functions/api/ops/recurring.test.ts` (describe `monedas`)

**Interfaces:**
- Produces: `recurring_occurrences.currency_code text not null` (la del fijo al crearse); vista `public.household_currencies(currency_code text)`.

- [ ] **Step 1: Escribir las pruebas.** pgTAP: una ocurrencia insertada sin moneda toma la del fijo; la vista lista cada moneda una vez, de movimientos no borrados y fijos; la moneda de un gasto privado ajeno no aparece; `anon` no puede leerla. En `recurring.test.ts`: `'cambiar la moneda del fijo alcanza a lo pendiente y no a lo confirmado ni a lo salteado'`.
- [ ] **Step 2: Run** `npm run db:reset && npm run db:test` y `npm run test:api -- ops/recurring` → FAIL.
- [ ] **Step 3: Implementar.** Columna con relleno desde el fijo (sin disparadores de usuario durante el relleno), `check` de tres mayúsculas, disparador `before insert` `private.default_occurrence_currency()` (security definer), permisos de `insert`/`update` de la columna para `hogarly_api`. Vista con `security_invoker = true` (`union` de `transactions` sin borrados y `recurring_expenses`), `select` solo para `authenticated`. `refreshPending` actualiza `currency_code` con la del fijo. Actualizar el inventario de permisos.
- [ ] **Step 4: Run** `npm run db:reset && npm run db:test && npm run test:api && npm run db:types && npm run typecheck` → PASS.
- [ ] **Step 5: Commit** — `feat: moneda de cada ocurrencia y monedas usadas`

---

### Task 2: El selector

**Files:**
- Create: `src/i18n/currencyNames.ts`, `src/ui/CurrencySheet.tsx`, `src/features/household/currencies.ts`, `src/features/household/CurrencyAmountField.tsx`
- Modify: `src/domain/currencies.ts`, `src/ui/controls.tsx` (`AmountField`), `src/i18n/es.ts`
- Test: `src/ui/CurrencySheet.test.tsx`, `src/domain/currencies.test.ts`

**Interfaces:**
- Produces:
  - `currencyCodes(): string[]` (ordenados); `currencyNames: Record<string, string>`.
  - `CurrencySheet({ visible: boolean; value: string; preferred: string; used: string[]; onChange: (code: string) => void; onClose: () => void })`.
  - `usedCurrenciesKey(userId)`, `fetchUsedCurrencies(): Promise<string[]>` (lee la vista).
  - `AmountField` acepta `onPressCurrency?: () => void`: con ella el código es un botón `"Moneda: ARS"` con flecha.
  - `CurrencyAmountField({ label, value, onChangeText, currency, onCurrency?: (code: string) => void, locked?: string, error? })`: sin `onCurrency` es el `AmountField` de hoy; `locked` es el motivo por el que no se puede elegir, mostrado debajo.
  - `es.currency`: `label: 'Moneda'`, `search: 'Buscar por código o nombre'`, `noMatch: 'No hay ninguna moneda así.'`.

- [ ] **Step 1: Escribir las pruebas.** Cada código de `currencyCodes()` tiene nombre y `currencyNames` no tiene códigos de más. Con `preferred='ARS'`, `used=['USD','ARS','BRL']`: el orden empieza `ARS, BRL, USD` y sigue por código sin repetirlos; la opción dice `ARS · Peso argentino`; la de `value` está marcada; buscar `usd` y `dolar` encuentran USD; `xyz` muestra `es.currency.noMatch`; elegir llama `onChange('USD')` y `onClose`. `AmountField` sin `onPressCurrency` no tiene botón.
- [ ] **Step 2: Run** `npx jest --selectProjects app CurrencySheet currencies` → FAIL.
- [ ] **Step 3: Implementar** sobre `Sheet` (alta), `Field` y `ChoiceList`, buscando con `plain()` en código y nombre (como `CategoryGrid`). La consulta de usadas se pide al montar el campo, no al abrir la hoja, para tenerla sin señal; si falla, la lista va sin "usadas".
- [ ] **Step 4: Run** `npx jest --selectProjects app && npm run typecheck` → PASS.
- [ ] **Step 5: Commit** — `feat: selector de moneda`

---

### Task 3: Elegirla al cargar

**Files:**
- Modify: `src/features/expenses/PurchaseForm.tsx`, `src/features/expenses/RefundForm.tsx`
- Test: `src/features/expenses/PurchaseForm.test.tsx`, `src/features/outbox/outbox.test.tsx`

**Interfaces:**
- Consumes: `CurrencyAmountField`.
- Produces: `createPurchase` y el reintegro suelto mandan siempre `currencyCode`.

- [ ] **Step 1: Escribir las pruebas.** Elegir USD y escribir `20,50` manda `currencyCode: 'USD'`, `amount.minor: 2050`; sin tocar el selector manda `'ARS'`; en CLP `20,50` no deja guardar; si `info.currencyCode` pasa a `USD` con el formulario abierto, sigue diciendo ARS; sin señal queda en "Sin enviar" como `USD 20,50`; reintegro suelto igual; reintegro de una compra: sin botón de moneda y sin `currencyCode`. A las expectativas existentes solo se les agrega `currencyCode: 'ARS'`.
- [ ] **Step 2: Run** `npx jest --selectProjects app PurchaseForm outbox` → FAIL.
- [ ] **Step 3: Implementar.** La moneda se fija al abrir (`useState(info.currencyCode)`); interpretar el monto y la vista previa de cuotas con sus decimales.
- [ ] **Step 4: Run** `npx jest --selectProjects app && npm run typecheck` → PASS.
- [ ] **Step 5: Commit** — `feat: elegir la moneda al cargar`

---

### Task 4: Fijos

**Files:**
- Modify: `src/features/recurring/{api.ts,RecurringForm.tsx,ConfirmOccurrence.tsx,RecurringList.tsx}`, `src/offline/persist.ts`
- Test: `src/features/recurring/{recurring.test.tsx,RecurringForm.test.tsx,ConfirmOccurrence.test.tsx}`, `src/offline/persist.test.ts`

**Interfaces:**
- Consumes: `recurring_occurrences.currency_code`, `CurrencyAmountField`.
- Produces: `Occurrence.currencyCode: string`; `CACHE_VERSION = 'v3'`.

- [ ] **Step 1: Escribir las pruebas.** Una ocurrencia confirmada en ARS de un fijo que ahora es USD dice `ARS`; alta de fijo manda `currencyCode`; al editar, cambiar a USD vacía el estimado y volver a ARS lo repone; al confirmar eligiendo USD el monto queda vacío, no aparece "actualizar el estimado" y se manda `{ occurrenceId, amount, currencyCode: 'USD' }`; confirmar sin tocar nada manda solo `occurrenceId`; `CACHE_VERSION` es `'v3'`.
- [ ] **Step 2: Run** `npx jest --selectProjects app recurring persist` → FAIL.
- [ ] **Step 3: Implementar.** Las filas y la confirmación usan `occurrence.currencyCode`; `saveRecurring` manda siempre `currencyCode`; `confirmOccurrence`, solo si difiere de la de la ocurrencia.
- [ ] **Step 4: Run** `npx jest --selectProjects app && npm run typecheck` → PASS.
- [ ] **Step 5: Commit** — `feat: moneda de los fijos y de cada confirmación`

---

### Task 5: Corregir un gasto

**Files:**
- Modify: `src/features/expenses/{EditPurchase.tsx,ExpenseDetail.tsx}`, `src/i18n/es.ts`
- Test: `src/features/expenses/expenses.test.tsx`

**Interfaces:**
- Consumes: `CurrencyAmountField`.
- Produces: `EditPurchase` recibe `hasRefunds: boolean`; `es.currency.confirm: 'Cambiar la moneda'`, `es.currency.crossed(old, next)` → "Si ya se habían saldado en USD, va a quedar un saldo a favor en USD y una deuda en ARS.".

- [ ] **Step 1: Escribir las pruebas.** Cambiar a USD vacía el monto y apaga Guardar; con monto, en un gasto compartido Guardar muestra `crossed('ARS','USD')` y "Cambiar la moneda" manda `changes: { currencyCode: 'USD', amount: { kind: 'total', minor: 2050 } }`; un gasto solo de quien pagó guarda directo; volver a ARS repone el monto y Guardar queda apagado; en cuotas con alcance "esta", se ve `es.errors.reasons.currency_whole_purchase` y no hay botón; pasar de "todas" a "esta" deshace el cambio; con reintegros, `currency_has_refunds` y sin botón; un reintegro vinculado no tiene botón; si el servidor responde `currency_has_refunds` o `stale`, el monto escrito sigue.
- [ ] **Step 2: Run** `npx jest --selectProjects app expenses.test` → FAIL.
- [ ] **Step 3: Implementar.** Compartido: alguna parte distinta de cero es de alguien que no es `paidById`. La confirmación es en la misma pantalla (como borrar). Se puede elegir solo si no es un reintegro vinculado, el alcance abarca todas las cuotas y no tiene reintegros.
- [ ] **Step 4: Run** `npx jest --selectProjects app && npm run typecheck` → PASS.
- [ ] **Step 5: Commit** — `feat: corregir la moneda de un gasto`

---

### Task 6: Predeterminada y pago a medio escribir

**Files:**
- Create: `src/features/household/DefaultCurrencyRow.tsx`
- Modify: `app/configuracion/index.tsx`, `src/features/household/currencies.ts`, `src/features/balances/CurrencySection.tsx`, `src/i18n/es.ts`
- Test: `src/features/household/settings.test.tsx`, `src/features/balances/PairDetail.test.tsx`

**Interfaces:**
- Consumes: `CurrencySheet`, `fetchUsedCurrencies`.
- Produces: `updateDefaultCurrency(code: string)` (op `updateHousehold`); `es.settings.currency: 'Moneda predeterminada'`.

- [ ] **Step 1: Escribir las pruebas.** Quien no administra no ve la fila; quien administra ve `ARS`, elige USD y se llama `updateHousehold` con `{ currencyCode: 'USD' }`; si falla, se ve el error. En el detalle: con el formulario de pago abierto y algo escrito, aparece una segunda moneda (refrescar la consulta) y lo escrito sigue.
- [ ] **Step 2: Run** `npx jest --selectProjects app settings PairDetail` → FAIL.
- [ ] **Step 3: Implementar.** La fila abre la hoja directamente y guarda con `useSave`. `CurrencySection` envuelve siempre en la misma `View`; el `testID` solo cuando hay varias.
- [ ] **Step 4: Run** `npx jest --selectProjects app && npm run typecheck` → PASS.
- [ ] **Step 5: Commit** — `feat: moneda predeterminada en Configuración`

---

### Task 7: Cómo publicar y probar

**Files:**
- Modify: `docs/entornos.md`

- [ ] **Step 1:** Sección "Monedas, entrega 2: cómo publicarla y probarla". Antes: los dos celulares con la entrega 1. Orden: huella igual a la del APK; `db push --remote --dry-run` (solo `20261217000026_currency_occurrences.sql`) y `--yes`; `functions deploy api --remote --yes`; `eas update`. Tabla de prueba en el celular: el punto 6 de "Listo cuando" del diseño, un fijo confirmado en otra moneda y la predeterminada.
- [ ] **Step 2: Run** `npm run check && node scripts/check-currency-migration.mjs` → código 0; `npx expo-updates fingerprint:generate --platform android` → el mismo `hash` que el APK.
- [ ] **Step 3: Commit** — `docs: publicar monedas, entrega 2`
