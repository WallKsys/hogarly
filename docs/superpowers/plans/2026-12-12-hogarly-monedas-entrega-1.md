# Monedas, entrega 1: cada monto con su moneda Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** La base, `api` y la app guardan y muestran cada monto en su moneda, y los saldos van separados por moneda. Todavía no hay forma de elegirla: con una sola moneda la app se ve igual que hoy y los saldos son idénticos.

**Architecture:** Columna `currency_code` en compras, cuotas, fijos, pagos y tope, con un trigger que completa la del hogar cuando quien escribe no la manda (así la `api` y las apps viejas siguen andando). Las tres consultas de saldos agrupan por moneda. `api` acepta y aplica todas las reglas de moneda; la entrega 2 solo agrega pantallas.

**Tech Stack:** Postgres (Supabase local), pgTAP, función `api` en TypeScript con zod, Jest, Expo / React Native.

**Spec:** `docs/superpowers/specs/2026-12-12-hogarly-monedas-design.md`

## Global Constraints

- Sin conversiones, sin servicios externos, sin librerías nuevas y sin cambios que pidan un APK nuevo (`package.json`, `app.config.ts`, `assets/` sin cambios salvo el script de npm de la tarea 3).
- Nada suma monedas distintas ni compensa una con otra.
- Una compra tiene una sola moneda, en todas sus cuotas.
- La moneda no agrega permisos: quién carga, edita, paga, confirma o ve no cambia.
- Montos enteros en la unidad mínima de su moneda; los decimales salen de `currencyExponent` (`src/domain/currencies.ts`).
- Con una sola moneda, cada pantalla se ve igual que hoy: las pruebas de pantalla que ya existen pasan sin cambiar sus expectativas.
- Campo de la moneda en contratos y tipos: `currencyCode`; en la base: `currency_code`.
- Textos y commits en español. Cada commit termina con `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Publicar (migración, `api` y `eas update`) necesita el visto bueno del dueño; no está en ninguna tarea.

## Review Focus

1. Quien edita sin mandar moneda (app vieja, o la app de esta entrega) un gasto o fijo que está en otra: conserva la suya, no vuelve a la del hogar. Pruebas en tareas 4 y 5.
2. Datos guardados en el celular antes de actualizar, sin moneda: se descartan y se vuelven a leer. Prueba en tarea 6.
3. A mano en ARS pero con deuda en USD: no dice "Sin deudas pendientes". Pruebas en tareas 8 y 9.
4. Un pago pendiente en una moneda que ya no tiene deuda (se corrigió el gasto) sigue visible y se puede cancelar. Prueba en tarea 9.
5. Un reintegro borrado no impide cambiar la moneda de la compra; uno vivo que quien edita no ve, sí. Prueba en tarea 4.

---

### Task 1: La moneda en las tablas

**Files:**
- Create: `supabase/migrations/20261216000025_currencies.sql`
- Test: `supabase/tests/290_currencies.test.sql`

**Interfaces:**
- Produces: columna `currency_code char(3) not null check (currency_code ~ '^[A-Z]{3}$')` en `purchases`, `transactions`, `recurring_expenses`, `settlement_payments`, `budget_configs`; función `private.has_live_refunds(p_purchase uuid) returns boolean` (security definer, `execute` para `hogarly_api`).

- [ ] **Step 1: Write the failing test** (`290_currencies.test.sql`, con `tests.seed_home()` y `tests.seed_balances()`, que no mandan moneda)

Aserciones:
- `has_column` de `currency_code` en las cinco tablas.
- Las filas sembradas de `purchases`, `transactions` y `settlement_payments` tienen la moneda del hogar (`count(*) where currency_code <> (select currency_code from households ...)` = 0).
- Con el hogar cambiado a `'USD'` (como owner), un `tests.tx` nuevo nace en `USD` y los anteriores siguen en la suya.
- Un `insert` en `purchases` con `currency_code = 'EUR'` seguido de su cuota sin moneda deja la cuota en `EUR` (la cuota toma la de su compra, no la del hogar).
- `throws_ok` al hacer `update public.transactions set currency_code = 'BRL'` sobre una cuota cuya compra está en otra (la FK lo impide).
- `update public.purchases set currency_code = 'BRL'` cambia también sus cuotas.
- `throws_ok` con `currency_code = 'us'`.
- `private.has_live_refunds`: falso sin reintegros, verdadero con uno vivo (`refund_of_purchase_id`), falso si ese está borrado (`deleted_at` y `deleted_by_member_id`).

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run db:reset && npm run db:test`
Expected: FAIL en `290_currencies` (no existe `currency_code`); el resto PASS.

- [ ] **Step 3: Escribir la migración**

- Agregar la columna sin `not null`, rellenar desde `households.currency_code` y recién ahí `set not null`. El relleno va con `alter table ... disable trigger user` / `enable trigger user`, para no subir versiones ni avisar por Realtime.
- `private.default_currency()` `before insert` en `purchases`, `recurring_expenses`, `settlement_payments` y `budget_configs`: si `new.currency_code is null`, la del hogar. `private.default_transaction_currency()` en `transactions`: la de su compra. Las dos `security definer` con `search_path` vacío: al insertar, quien escribe todavía no ve por RLS la compra sin cuotas.
- `purchases`: `unique (household_id, id, currency_code)`; `transactions`: `foreign key (household_id, purchase_id, currency_code) references purchases (household_id, id, currency_code) on update cascade`.
- Grants por columna para `hogarly_api` (mismo estilo que las migraciones 000020, 000021 y 000023): `insert (currency_code)` en las cinco; `update (currency_code)` en `purchases`, `recurring_expenses` y `budget_configs`; `update (currency_code, currency_exponent)` en `households`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run db:reset && npm run db:test`
Expected: PASS todos.

- [ ] **Step 5: Commit** — `feat: moneda en compras, cuotas, fijos, pagos y tope`

---

### Task 2: Saldos por moneda

**Files:**
- Modify: `supabase/migrations/20261216000025_currencies.sql` (todavía no está publicada)
- Modify: `src/lib/database.types.ts` (generado)
- Test: `supabase/tests/290_currencies.test.sql`

**Interfaces:**
- Produces, las tres con `currency_code text` como **última** columna:
  - `my_balances(p_member)` → `(other_member_id, owed_minor, currency_code)`, una fila por persona y moneda.
  - `balance_breakdown(p_member, p_other)` → las columnas de hoy más `currency_code`.
  - `household_transfers()` → `(debtor_id, creditor_id, owed_minor, currency_code)`, neto por par y moneda.

- [ ] **Step 1: Write the failing test** (sumar a `290_currencies`, con `seed_balances` en ARS: Beto debe 55000000 a Ana)

- Un gasto pagado por `1b` en USD (compra con `currency_code = 'USD'`, parte de `1a` = 1000): `my_balances` de Beto tiene 2 filas: ARS `55000000` y USD `-1000`.
- `balance_breakdown` de Beto con Ana: la suma contada por moneda es igual a `my_balances` en cada una.
- `household_transfers` (hogar abierto, sin lo privado de `seed_balances`, como hace `55_balance_breakdown`): dos deudas en sentidos opuestos, sin compensar.
- Un pago confirmado en USD baja solo la fila USD.

- [ ] **Step 2: Run** `npm run db:reset && npm run db:test` → FAIL (no existe la columna de salida).
- [ ] **Step 3:** `drop function` y `create function` de las tres, con las mismas reglas y los mismos `revoke`/`grant` que tienen hoy (mirar las migraciones 000000, 000012, 000018 y 000022).
- [ ] **Step 4: Run** `npm run db:reset && npm run db:test && npm run db:types && npm run typecheck` → PASS; `database.types.ts` muestra `currency_code` en las tres.
- [ ] **Step 5: Commit** — `feat: saldos y transferencias por moneda`

---

### Task 3: Probar que ningún saldo se mueve

**Files:**
- Create: `scripts/check-currency-migration.mjs`
- Modify: `package.json` (script `"check:migration": "node scripts/check-currency-migration.mjs"`)

**Interfaces:**
- Produces: `npm run check:migration`, que sale con código 0 si nada cambió.

El script, contra la base local:
1. `supabase db reset --version 20261215000024`.
2. Carga `supabase/tests/00_helpers.test.sql`, `tests.seed_home()`, `tests.seed_balances()`, un reintegro (`tests.tx` con monto negativo) y `tests.confirm_payments()`.
3. Foto: para cada miembro con cuenta, con `tests.as_user`, `my_balances()` y `balance_breakdown` con cada otro; las versiones de `purchases`, `recurring_expenses` y `settlement_payments`.
4. `supabase migration up --local`.
5. La misma foto, sin la columna `currency_code`; falla mostrando las diferencias, o si alguna fila de saldo quedó en una moneda que no es la del hogar.
6. `supabase db reset`.

- [ ] **Step 1: Escribir el script** con la librería `postgres` que ya usa `supabase/functions/api/test/harness.ts`.
- [ ] **Step 2: Comprobar que detecta:** agregar a mano, después del paso 4, `update public.transaction_shares set amount_minor = amount_minor + 1 where ...` sobre una fila y correr `npm run check:migration` → sale distinto de 0 y muestra la diferencia. Sacar esa línea.
- [ ] **Step 3: Run** `npm run check:migration` → `Saldos idénticos` y código 0.
- [ ] **Step 4: Commit** — `test: la migración de monedas no mueve ningún saldo`

---

### Task 4: `api`: compras y reintegros

**Files:**
- Modify: `src/domain/api/purchases.ts`, `supabase/functions/api/ops/purchases.ts`, `src/domain/errors.ts`, `src/i18n/es.ts`
- Test: `supabase/functions/api/ops/purchases.test.ts`

**Interfaces:**
- Produces:
  - `export const currencyCode = z.string().regex(/^[A-Z]{3}$/)` en `src/domain/api/purchases.ts`.
  - `createPurchase.currencyCode?`, `createRefund.currencyCode?` (el `refine` lo rechaza junto con `refundOf`), `updatePurchase.changes.currencyCode?` (el `refine` exige `changes.amount`).
  - `export function checkCurrency(code: string | undefined): void` en `ops/purchases.ts`: `bad_input` si no está en `currencyExponent`.
  - Motivos nuevos: `currency_has_refunds` ("Primero borrá los reintegros de esta compra.") y `currency_whole_purchase` ("La moneda se cambia en todas las cuotas a la vez.").

- [ ] **Step 1: Write the failing tests** (hogar en ARS)

- `sin moneda, la compra queda en la del hogar` (cuotas incluidas); `con USD, todas las cuotas en USD`.
- `una moneda que no existe es bad_input` (`'XYZ'`).
- `el reintegro vinculado toma la moneda de la compra` (USD); `mandarle una moneda es bad_input`; `el suelto elige`.
- `cambiar moneda y monto con alcance all cambia todas las cuotas`, y los saldos pasan de una moneda a la otra.
- `cambiar la moneda sin monto es bad_input`.
- `cambiar la moneda de algunas cuotas es currency_whole_purchase` (`scope: 'this'` en una de 3); en una compra de una cuota, `this` sirve; después de cambiar, `this` con solo el monto ajusta esa cuota en la moneda nueva.
- `editar sin moneda la conserva`: compra en USD, cambiar concepto, monto y reparto → sigue en USD.
- `con un reintegro vivo es currency_has_refunds`, también si quien edita no lo ve (reintegro privado de otra persona, insertado como owner); `con el reintegro borrado se puede`.
- `un reintegro vinculado no cambia de moneda` → `refund_invalid`.
- `mandar la moneda que ya tiene no pide nada más` (con reintegro vivo, sin error).

- [ ] **Step 2: Run** `npm run test:api -- ops/purchases` → FAIL (`bad_input`: el contrato no admite `currencyCode`).
- [ ] **Step 3: Implementar.** `createPurchase` inserta `currency_code: input.currencyCode ?? null` en la compra y deja que las cuotas la tomen; el reintegro vinculado lee la de la compra original dentro del mismo `for share`; en `updatePurchase`, si la moneda cambia: comprobar alcance y `private.has_live_refunds`, y actualizar `purchases` antes que las cuotas.
- [ ] **Step 4: Run** `npm run test:api && npm run typecheck && npx jest --selectProjects app` → PASS (incluida la prueba de que todo motivo tiene texto).
- [ ] **Step 5: Commit** — `feat: api de compras y reintegros con moneda`

---

### Task 5: `api`: fijos, pagos, tope y predeterminada

**Files:**
- Modify: `src/domain/api/{recurring,payments,categories,household}.ts`, `supabase/functions/api/ops/{recurring,payments,budget,household}.ts`
- Test: los `*.test.ts` de esas cuatro operaciones

**Interfaces:**
- Consumes: `currencyCode` y `checkCurrency` (tarea 4).
- Produces: `saveRecurring.currencyCode?`, `confirmOccurrence.currencyCode?` (exige `amount`), `registerPayment.currencyCode?`, `setBudget.currencyCode?`, `updateHousehold.currencyCode?`. `updatePayment` no la admite.

- [ ] **Step 1: Write the failing tests**

- Fijos: `nace en la del hogar o en la que se manda`; `editar sin moneda la conserva`; `confirmar (a mano y automática) usa la del fijo`, con el hogar en otra predeterminada; `confirmar con otra moneda cambia solo ese gasto`; `confirmar con otra moneda y updateEstimate es bad_input`; `confirmar con moneda y sin monto es bad_input`; `cambiar la del fijo no toca lo ya confirmado`.
- Pagos: `sin moneda toma la del hogar`; `uno en USD confirmado baja solo USD`; `updatePayment no cambia la moneda` (la fila sigue igual; mandarla es `bad_input`).
- Tope: `nace en la del hogar`; `guardar de nuevo sin moneda conserva la suya` (tope en USD, hogar en ARS); `con moneda la cambia`.
- Hogar: `cambiar la predeterminada guarda código y decimales` (`CLP` → 0) y no toca gastos, fijos, pagos ni tope; `solo un admin` (`no_permission`); `una moneda que no existe es bad_input`.

- [ ] **Step 2: Run** `npm run test:api` → FAIL en los casos nuevos.
- [ ] **Step 3: Implementar.** Ojo en `setBudget`: el trigger completa `excluded.currency_code` con la del hogar, así que el `do update` usa `coalesce(${input.currencyCode ?? null}, budget_configs.currency_code)`. `confirmOne` pasa a `createPurchase` `input.currencyCode ?? <la del fijo>`; `openOccurrence` la lee.
- [ ] **Step 4: Run** `npm run test:api && npm run typecheck` → PASS.
- [ ] **Step 5: Commit** — `feat: api de fijos, pagos, tope y moneda predeterminada`

---

### Task 6: La app muestra y edita en la moneda de cada registro

**Files:**
- Modify: `src/domain/currencies.ts`, `src/i18n/format.ts`, `src/offline/persist.ts`
- Modify: `src/features/expenses/{api.ts,ExpenseList.tsx,ExpenseDetail.tsx,EditPurchase.tsx,RefundForm.tsx}`, `src/features/recurring/{api.ts,RecurringList.tsx,RecurringDetail.tsx,RecurringForm.tsx,ConfirmOccurrence.tsx}`, `src/features/payments/api.ts`, `src/features/balances/api.ts`, `src/features/outbox/NoEnviados.tsx`
- Test: `src/domain/currencies.test.ts` (nuevo), y las pruebas de pantalla de esos archivos

**Interfaces:**
- Produces:
  - `byCurrency<T extends { currencyCode: string }>(items: readonly T[], first: string): { currencyCode: string; items: T[] }[]` en `src/domain/currencies.ts`: `first` adelante si está, el resto por código.
  - `formatMoney(minor: number, currencyCode: string): string` (decimales de `currencyExponent`, 2 si no la conoce); se actualizan todas las llamadas.
  - `currencyCode: string` en `Expense`, `Recurring`, `Payment`, `PairBalance`, `BalanceLine`; `fetchTransfers(): Promise<(Debt & { currencyCode: string })[]>`.
  - `CACHE_VERSION = 'v2'`.

- [ ] **Step 1: Write the failing tests**

```ts
// currencies.test.ts
expect(byCurrency([{ currencyCode: 'USD' }, { currencyCode: 'ARS' }, { currencyCode: 'BRL' }], 'ARS').map((g) => g.currencyCode))
  .toEqual(['ARS', 'BRL', 'USD']);
expect(byCurrency([], 'ARS')).toEqual([]);
```

En las pantallas, con `info.currencyCode = 'ARS'`:
- La lista muestra un gasto en USD como `USD 20,00` y uno en CLP sin decimales (`CLP 2.000`).
- Editar un gasto en CLP: el campo dice `CLP`, "20,50" muestra "monto inválido" y no deja guardar; en un gasto en USD, "20,50" guarda `minor: 2050`.
- Reintegro vinculado a una compra en USD: el campo dice `USD` y el monto se envía en centavos de USD.
- Fijo en USD: lista, detalle, edición y confirmación muestran `USD`.
- Un no enviado con `currencyCode: 'USD'` la muestra; sin ella, la del hogar.
- `persist`: `CACHE_VERSION` es `'v2'` (lo guardado con `'v1'` se descarta).

- [ ] **Step 2: Run** `npx jest --selectProjects app` → FAIL en los nuevos.
- [ ] **Step 3: Implementar.** Las lecturas piden `currency_code`; cada formulario que edita algo existente usa su moneda para mostrar y para `parseAmount`; los de carga nueva siguen con la del hogar. Los sitios de `Saldos`, `PairDetail` y pagos quedan con la del hogar hasta las tareas 7 a 9.
- [ ] **Step 4: Run** `npx jest --selectProjects app && npm run typecheck` → PASS.
- [ ] **Step 5: Commit** — `feat: cada importe en la moneda de su registro`

---

### Task 7: Pagos en su moneda

**Files:**
- Modify: `src/features/payments/{PaymentForm,PaymentCard,PaymentsSection}.tsx`, y sus llamadas en `Saldos.tsx` y `PairDetail.tsx`
- Test: `src/features/payments/{PaymentForm,PaymentsSection}.test.tsx`

**Interfaces:**
- Consumes: `Payment.currencyCode`, `formatMoney(minor, code)`.
- Produces: `PaymentForm` recibe `currencyCode: string`; `PaymentCard` y `PaymentsSection` pierden la prop `money`.

- [ ] **Step 1: Write the failing tests:** una tarjeta de un pago en USD dice `USD`; editarlo muestra `USD` y manda `amount` en centavos de USD; el formulario con `currencyCode="USD"` manda `currencyCode: 'USD'` en `registerPayment` y no la manda en `updatePayment`.
- [ ] **Step 2: Run** `npx jest --selectProjects app features/payments` → FAIL.
- [ ] **Step 3: Implementar.** `PairDetail` pasa por ahora `info.data.currencyCode`.
- [ ] **Step 4: Run** `npx jest --selectProjects app && npm run typecheck` → PASS.
- [ ] **Step 5: Commit** — `feat: pagos en su moneda`

---

### Task 8: Saldos separados por moneda

**Files:**
- Modify: `src/ui/Hero.tsx`, `src/features/balances/{Saldos.tsx,net.ts}`
- Test: `src/features/balances/{Saldos,net}.test.*`

**Interfaces:**
- Consumes: `byCurrency`, `PairBalance.currencyCode`.
- Produces: `Hero` acepta `more?: { title: string; figure?: string }[]`, líneas debajo de la primera con el mismo estilo.

- [ ] **Step 1: Write the failing tests**

- Con ARS a favor y USD en contra: el bloque dice "te deben" con `ARS 1.096,00` y "debés" con `USD 20,00`, en ese orden (la del hogar primero); no hay ningún total que las mezcle.
- Una fila por persona y moneda, agrupadas por moneda; tocar cualquiera abre el detalle de esa persona.
- A mano en ARS (sin filas) y debiendo USD: no aparece "Sin deudas pendientes" y el bloque habla solo de USD.
- Una moneda con deudas que se compensan entre dos personas, habiendo otra moneda: su línea no tiene número y dice el código.
- "Para saldar todo" con deudas cruzadas en dos monedas: una transferencia por moneda, sin compensarlas.
- Con una sola moneda, las pruebas que ya existen pasan sin cambios.

- [ ] **Step 2: Run** `npx jest --selectProjects app features/balances` → FAIL.
- [ ] **Step 3: Implementar:** `netHeading` y `minimalTransfers` por cada grupo de `byCurrency`.
- [ ] **Step 4: Run** `npx jest --selectProjects app && npm run typecheck` → PASS.
- [ ] **Step 5: Commit** — `feat: saldos separados por moneda`

---

### Task 9: El detalle con una persona, por moneda

**Files:**
- Modify: `src/features/balances/PairDetail.tsx` (y extraer `CurrencySection.tsx` al lado), `src/i18n/es.ts`
- Test: `src/features/balances/PairDetail.test.tsx`

**Interfaces:**
- Consumes: `byCurrency`, `BalanceLine.currencyCode`, `PaymentForm.currencyCode`.
- Produces: `es.balances.pairTitle(subject: string | null, other: string)` → "Con Jose" / "Ana y Jose".

Con una sola moneda (contando líneas y rechazados) la pantalla queda como hoy. Con más de una: el bloque dice `pairTitle`, sin número, y hay una sección por moneda, la del hogar primero, con su frase de hoy (`heading`) y su total, sus avisos, su botón de pago, sus pendientes, "De dónde sale" y sus rechazados.

- [ ] **Step 1: Write the failing tests**

- ARS y USD en sentidos opuestos: dos secciones, cada una con su total; "Registrar un pago" en una y "Me pagaron" en la otra.
- Registrar desde la sección USD manda `currencyCode: 'USD'` y el monto de esa deuda; el formulario abierto en una sección no abre el de la otra.
- "Ya hay un pago pendiente" cuenta solo los de esa moneda.
- ARS en cero y USD con deuda: la sección USD tiene su botón; no dice que están a mano en general.
- Un pago pendiente en USD sin ninguna deuda en USD: su sección aparece, con "Cancelar" para quien paga.
- Con una sola moneda, las pruebas que ya existen pasan sin cambios.

- [ ] **Step 2: Run** `npx jest --selectProjects app PairDetail` → FAIL.
- [ ] **Step 3: Implementar.** `paying` y `saved` viven en cada sección.
- [ ] **Step 4: Run** `npx jest --selectProjects app && npm run typecheck` → PASS.
- [ ] **Step 5: Commit** — `feat: detalle por persona separado por moneda`

---

### Task 10: Situaciones, cinco hogares y cómo publicar

**Files:**
- Create: `supabase/functions/api/fiveHouseholdsCurrencies.test.ts`
- Modify: `docs/entornos.md`

**Interfaces:**
- Consumes: `test/households.ts`; `currencyCode` en `createPurchase`, `registerPayment`, `saveRecurring`, `confirmOccurrence`, `updateHousehold`.

- [ ] **Step 1: Escribir las pruebas.** Un helper `balancesBy(n)` → `{ ARS: {otro: debe}, USD: {...} }` y otro `zeroSum(users)` que, por moneda, suma los `owed_minor` de todos y espera 0.
  - Los cinco hogares de `fiveHouseholdsBalances.test.ts` con una segunda moneda cada uno, con los números calculados a mano en la prueba: (1) pareja, un gasto en USD cruzado contra la deuda en ARS; (2) 65/35, `USD 33,33` reparte 2166 y 1167; (3) con privado, un gasto privado en USD que no se ve ni aparece en transferencias; (4) con fondo, el fondo paga en USD; (5) una persona, gasto en USD y sin saldos.
  - La tabla "Situaciones" del diseño, una prueba por fila que se resuelve en el servidor, con el nombre de la fila: gasto en USD; deudas cruzadas; pago en USD; saldar USD transfiriendo pesos (pago USD con nota); corregir USD a ARS; tarjeta con impuestos (corregir el total y cargar otro gasto); corregir con pago hecho (queda saldo a favor en USD y deuda en ARS); cuotas; reintegro de una compra; compra con reintegros; reintegro suelto; fijo cobrado en otra; cambiar la predeterminada; compra sin moneda (app sin actualizar).
  - `zeroSum` se comprueba en todas.
- [ ] **Step 2: Run** `npm run test:api -- fiveHouseholdsCurrencies` → PASS. Si un número no coincide, revisar el cálculo contra el diseño antes de tocarlo.
- [ ] **Step 3:** En `docs/entornos.md`, sección "Monedas, entrega 1: cómo publicarla": anotar los saldos que muestra Saldos; `npx supabase db push --remote --dry-run`, con el visto bueno `--yes`; `npx supabase functions deploy api --remote --yes`; `eas update` con los pasos de "Actualizaciones a distancia"; comprobar que Saldos muestra lo mismo. En ese orden: la app nueva no funciona contra la base vieja.
- [ ] **Step 4: Run** `npm run check && npm run check:migration` → ambos código 0.
- [ ] **Step 5: Commit** — `test: monedas en las situaciones y los cinco hogares; docs para publicar`
