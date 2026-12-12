# Hogarly, fase 4, entrega 1: Saldos (lectura) — Plan de implementación

> **Para quien lo ejecute:** modo nativo (`superpowers:executing-plans`), todo inline, sin subagentes. **Parar y avisar al dueño solo al terminar la entrega**, no por tarea. Los pasos usan casillas `- [ ]`.

**Goal:** Que cada persona vea en la pestaña **Saldos** quién le debe a quién, gasto por gasto, y (si el hogar es abierto) la menor cantidad de transferencias para saldar todo; y que los cinco hogares de prueba den el saldo esperado.

**Architecture:** Una migración con dos consultas SQL de solo lectura (`balance_breakdown`, `household_transfers`) que suman con las mismas reglas que `my_balances`. La decisión de las transferencias mínimas vive en TypeScript (`src/domain/transfers.ts`). La app lee con `supabase.rpc` (sin pasar por `api`: no hay operación nueva). Pantallas nuevas en `src/features/balances/`, pestaña `saldos` y detalle `app/saldos/[otherId].tsx`. La lectura entra en la caché persistida para verla sin señal.

**Tech Stack:** el de la fase 3b. Sin librerías nuevas.

**Spec:** `docs/superpowers/specs/2026-12-12-hogarly-fase-4-design.md` (entrega 1) y, de donde sale, `2026-12-02-hogarly-design.md` secciones 5.2, 5.8, 7, 10 y 12. Planes anteriores: `2026-12-12-hogarly-fase-3b-entrega-4.md` (patrón de pruebas y de caché).

## Global Constraints

- Las de la fase 3b (agnóstico: los hogares del dueño son casos de prueba, no fuente de reglas; plata en unidad mínima con la moneda y exponente del hogar; textos en `src/i18n/es.ts`; imports con `.ts` en `src/domain`).
- **Mismas reglas que `my_balances`:** cuentan los gastos no borrados cuyo período ya empezó (`c.starts_on <= hoy del hogar`), con reintegros en negativo; los pagos solo si están **confirmados**. Los pendientes se muestran aparte y no descuentan. Nunca se cuentan cuotas futuras ni fijos sin confirmar.
- **Positivo = `p_member` le debe a `other`**, igual que `my_balances`.
- **Solo lectura y sin conexión nueva:** nada de esta entrega escribe en la base. Los pagos son la entrega 2.
- **Privacidad (5.2):** quien llama ve solo renglones donde participa quien representa; el concepto se oculta si no puede ver el gasto (`private.can_see_transaction`). `household_transfers` devuelve **vacío** si hay un miembro privado o un gasto privado guardado (`private.household_is_open()`).
- **Quién puede pedir un saldo:** `p_member` tiene que estar en `private.my_payable_ids()` (si no, `42501`, como `my_balances`).
- Funciones nuevas: `security definer`, `set search_path = ''`, `revoke all ... from public, anon`, `grant execute ... to authenticated, hogarly_api`. Hay que actualizar las listas de permisos de `250_closed_permissions` y `90_create_household`.
- Migración nueva `20261213000022_balances.sql`; después `npm run db:types`.
- Rama: `fase-4-saldos` (ya creada). Commits en español con `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Docker y base local: los de entregas anteriores (`npm run db:start`, `supabase_db_hogarly`).

## Review Focus

1. **La suma del detalle es igual a `my_balances`** para cada par, también con reintegros, centavos de reparto y pagos confirmados. — Tareas 2 y 3.
2. **Pago pendiente, rechazado o cancelado no descuenta**; solo el confirmado. Gasto borrado y compra en un período que no empezó no cuentan. — Tareas 2 y 3.
3. **Privacidad:** un tercero no ve el gasto privado entre otros dos ni en su saldo ni en su detalle; con un miembro privado o un privado guardado, "Para saldar todo" no existe; el responsable de un ex miembro ve los montos pero no el concepto. — Tareas 2, 3 y 5.
4. **Transferencias mínimas:** la suma que sale de cada persona y la que entra coinciden con su neto; nunca más de (personas − 1) transferencias; ciclos se cancelan. — Tarea 1.
5. **Sin señal / saldos apagados / sin deudas:** se ve la última lectura con su hora; con "Dividir gastos y saldos" apagado no hay pestaña; sin deudas dice que está al día, no una lista vacía. — Tareas 4 y 5.

## Estructura de archivos

- `src/domain/transfers.ts` (+ test): transferencias mínimas.
- `supabase/migrations/20261213000022_balances.sql`; `supabase/tests/55_balance_breakdown.test.sql`; ajustes en `250_closed_permissions.test.sql` y `90_create_household.test.sql`; `src/lib/database.types.ts` (generado).
- `supabase/functions/api/test/households.ts` (ayudas compartidas sacadas de `fiveHouseholds.test.ts`), `supabase/functions/api/fiveHouseholdsBalances.test.ts`.
- `src/features/balances/` (`api.ts`, `useBalances.ts`, `Saldos.tsx`, `PairDetail.tsx`, tests); `app/(tabs)/saldos.tsx`, `app/(tabs)/_layout.tsx`, `app/saldos/[otherId].tsx`.
- `src/lib/realtime.ts`, `src/offline/persist.ts` (+ tests), `src/i18n/es.ts`, `docs/entornos.md`.

---

### Task 1: Dominio — `transfers.ts`

**Files:** Create `src/domain/transfers.ts`, `src/domain/transfers.test.ts`.

**Interfaces:**
- Produces: `type Debt = { debtorId: string; creditorId: string; owedMinor: number }`; `type Transfer = { fromId: string; toId: string; amountMinor: number }`; `minimalTransfers(debts: Debt[]): Transfer[]`.

- [ ] **Step 1: Pruebas (fallan)** en `transfers.test.ts`: (a) sin deudas → `[]`; (b) A debe 100 a B → una transferencia `A→B 100`; (c) A debe 100 a B y B debe 100 a C → una sola, `A→C 100`; (d) A debe 50 a B y B debe 50 a A → `[]`; (e) tres deudores y un acreedor → tres transferencias al acreedor; (f) caso mixto de cinco personas: por cada persona, lo que sale menos lo que entra es igual a su neto de las deudas de entrada, y hay a lo sumo `personas − 1` transferencias; (g) el resultado no depende del orden de entrada y desempata por id ascendente; (h) un `owedMinor` negativo se toma como la deuda inversa.
- [ ] **Step 2: Ver que fallan:** `npx jest --selectProjects app --testPathPatterns domain/transfers`. Expected: FAIL (el módulo no existe).
- [ ] **Step 3: Implementar** `minimalTransfers`: netos por persona (acreedor suma, deudor resta), ordenar deudores y acreedores por monto descendente y luego por id, y emparejar el mayor deudor con el mayor acreedor por el menor de los dos montos hasta agotar. Sin mutar la entrada.
- [ ] **Step 4: Correr** `npx jest --selectProjects app --testPathPatterns domain/transfers` y `npm run typecheck`. Expected: pasan.
- [ ] **Step 5: Commit** `feat: transferencias mínimas para saldar todo`.

### Task 2: Base — `balance_breakdown` y `household_transfers`

**Files:** Create `supabase/migrations/20261213000022_balances.sql`, `supabase/tests/55_balance_breakdown.test.sql`; Modify `supabase/tests/250_closed_permissions.test.sql` (lista de funciones, ~línea 179), `supabase/tests/90_create_household.test.sql` (~línea 24: se suman `balance_breakdown`, `household_transfers`); regenerar `src/lib/database.types.ts`.

**Interfaces:**
- Produces: `public.balance_breakdown(p_member uuid, p_other uuid) returns table (kind text, purchase_id uuid, payment_id uuid, occurred_on date, concept text, amount_minor bigint, installment_number smallint, installment_count smallint, status text)`.
  - `kind`: `'expense'`, `'refund'` o `'payment'`. `amount_minor` con signo (positivo: aumenta lo que `p_member` le debe a `p_other`). `status`: `'counted'`, o `'pending'` solo para pagos pendientes (esos **no** suman). Un renglón por cuota/parte entre los dos; `concept` es `null` si `private.can_see_transaction` da falso; los de pago llevan `concept null` y `purchase_id null`. Orden: `occurred_on desc`, luego `created_at desc`.
  - Falla con `42501` si `p_member` no está en `private.my_payable_ids()`, o si `p_other` no es del hogar de quien llama.
- Produces: `public.household_transfers() returns table (debtor_id uuid, creditor_id uuid, owed_minor bigint)`: deudas de a pares de **todo el hogar**, con las mismas reglas de `my_balances`, solo las de `owed_minor > 0`, **vacía** si `not private.household_is_open()` o quien llama no tiene hogar.

- [ ] **Step 1: Pruebas pgTAP (fallan)** en `55_balance_breakdown.test.sql` con `tests.seed_home()` y `tests.seed_balances()` (leer `00_helpers.test.sql`): (a) para Beto y Ana, la suma de `amount_minor` de los renglones `status = 'counted'` es igual a `my_balances()` de ese par; (b) el pago pendiente de seed aparece con `status = 'pending'` y no entra en la suma; tras `tests.confirm_payments()` aparece `counted` y la suma baja; (c) la compra del período futuro (`c1`) no aparece; (d) un gasto borrado (poner `deleted_at`/`deleted_by_member_id`) no aparece; (e) un reintegro (`tests.tx('1a', -2000000, ...)`) aparece como `refund` con signo contrario y la suma sigue igualando a `my_balances`; (f) Caro (tercera) pide `balance_breakdown(Caro, Ana)` y no ve los privados entre Ana y Beto; (g) Caro pide `balance_breakdown(Beto, Ana)` → `throws_ok 42501`; (h) Ana ve el concepto de un gasto suyo y de Ana por el fondo a su cargo (`my_represented_ids`); el `concept` es `null` para un renglón que no puede ver (ex miembro a cargo: usar el escenario de `80_member_exit.test.sql`); (i) `household_transfers()` con los privados de `seed_balances` → **0 filas**; (j) con un hogar solo con gastos abiertos (borrar los privados de seed) devuelve las deudas esperadas y un par no aparece dos veces ni en las dos direcciones; (k) un usuario sin hogar → 0 filas / `42501` en `balance_breakdown`.
- [ ] **Step 2: Ver que fallan:** `npm run db:test`. Expected: FAIL (las funciones no existen).
- [ ] **Step 3: Migración** con las dos funciones, copiando el cuerpo de movimientos de `my_balances` (`transactions` + `transaction_shares` + `billing_cycles` con `starts_on <= private.household_today(hh)` y los `settlement_payments`), `security definer`, `set search_path = ''`, `stable`, y los `revoke`/`grant` de las Global Constraints. Reglas: el signo de un gasto es `+` si `p_member` tiene la parte y `p_other` pagó, `−` al revés; el de un pago es `−` si `p_member` pagó (`from_member_id`) y `+` si recibió. Aplicar con `npm run db:reset`.
- [ ] **Step 4: Permisos:** sumar las dos funciones a las listas de `250_closed_permissions` (`app,api`) y `90_create_household`; `npm run db:types` y revisar que el diff de `database.types.ts` sea solo las dos funciones.
- [ ] **Step 5: Correr** `npm run db:test`. Expected: todo en verde (incluidos los de permisos).
- [ ] **Step 6: Commit** `feat: detalle de saldos y deudas del hogar en la base`.

### Task 3: Los cinco hogares dan el saldo esperado

**Files:** Create `supabase/functions/api/test/households.ts`, `supabase/functions/api/fiveHouseholdsBalances.test.ts`; Modify `supabase/functions/api/fiveHouseholds.test.ts` (importa las ayudas).

**Interfaces:**
- Consumes: Tarea 2 (las dos consultas) y las ayudas de `fiveHouseholds.test.ts`.
- Produces (`test/households.ts`): exporta, sin cambiarles el comportamiento, `TZ, NOW, FIRST_CLOSING, user, email, call, look, memberOf, create, inviteAndJoin, account, debit, buy, seenBy` y el `beforeEach` de las diez personas pasa a una función `seedUsers()`. `fiveHouseholds.test.ts` queda igual de verde.

Valores esperados (calculados a mano; **si la operación da otra cosa es un hallazgo a revisar contra 5.3, no se ajusta el número sin verlo**). Todos con compras de hoy, medio efectivo (`paidById` explícito) o débito propio, y la lectura de cada persona por `look(n, tx => tx\`select * from public.my_balances()\`)` y las dos consultas nuevas; positivo = esa persona debe.

- [ ] **Step 1: Mover las ayudas** a `test/households.ts` y verificar `npx jest --selectProjects api --testPathPatterns fiveHouseholds` en verde (sin cambiar sus aserciones).
- [ ] **Step 2: Pruebas (fallan)** en `fiveHouseholdsBalances.test.ts`, una por hogar:
  1. **Pareja con tarjetas (P1, P2, reparto igual):** P1 paga 100,00 común en efectivo; P2 paga 30,00 común en efectivo; P2 compra 100,00 común con la cuenta de P1 con `firstCycleOffset: 1` (su resumen cae en un período que no empezó). Esperado: P2 debe a P1 **3500**; P1 ve **−3500**; el detalle de P2 con P1 tiene dos renglones contados (+5000 y −1500) y la compra de la cuenta no aparece; `household_transfers` da una fila `P2→P1 3500` y `minimalTransfers` una transferencia.
  2. **Pareja según ingresos 65/35:** P3 paga 100,00 común; P4 paga 20,00 común; P3 paga 33,33 común. Esperado: P4 debe a P3 **3367** (3500 − 1300 + 1167; el centavo del reparto de 33,33 va a P4: 2166 / 1167) y el detalle suma lo mismo.
  3. **Roommates (P7 privado):** P5 paga 90,00 común con su débito; P6 paga 60,00 común con su débito; P5 paga 10,00 *entre P5 y P7* (parcial, queda privado). Esperado: P5 ve **P6 −1000, P7 −3500**; P6 ve **P5 +1000, P7 −2000**; P7 ve **P5 +3500, P6 +2000**; el detalle de P6 con P7 **no** incluye el privado; `household_transfers` para cualquiera devuelve **0 filas**. Luego, por `asOwner`, se inserta un pago pendiente P6→P5 de 1000 en `settlement_payments` (con `created_by_member_id` de P6): el saldo de P6 con P5 sigue en **+1000** y el detalle trae un renglón `pending`; al confirmarlo (`status 'confirmed'`, `resolved_by_member_id` P5, `resolved_at now()`) el saldo es **0** y el renglón pasa a contado.
  4. **Familia con fondo:** el fondo paga 100,00 común en efectivo (`paidById` = fondo; el hijo sin conexión no tiene parte). Esperado: P8 ve **fondo +5000**; P9 ve **fondo +5000**; `my_balances(fondo)` como P9 da **P8 −5000, P9 −5000**; `my_balances(hijo)` como P8 da 0 filas; `household_transfers` da dos filas hacia el fondo y `minimalTransfers` dos transferencias; P8 pidiendo `my_balances(fondo)` → falla (no es su responsable).
  5. **Una persona:** `my_balances()` de P10 vacío, `household_transfers()` vacío y `settlement_enabled = false`.
- [ ] **Step 3: Correr y ver que fallan o pasan por la razón correcta:** `npx jest --selectProjects api --testPathPatterns fiveHouseholdsBalances`. Expected: pasan si la Tarea 2 está bien; si alguna falla, se investiga con `superpowers:systematic-debugging` antes de tocar nada.
- [ ] **Step 4: Comprobar que detectan errores:** cambiar a mano en la migración `c.starts_on <= ...` por `true` (los futuros pasarían a contar) y ver que la prueba 1 falla; revertir.
- [ ] **Step 5: Correr** `npm run test:api`. Expected: todo en verde.
- [ ] **Step 6: Commit** `test: los cinco hogares dan el saldo esperado`.

### Task 4: App — lectura, claves y caché

**Files:** Create `src/features/balances/api.ts`, `src/features/balances/api.test.ts`; Modify `src/lib/realtime.ts` (+ `realtime.test.tsx`), `src/offline/persist.ts` (+ `persist.test.ts`), `src/i18n/es.ts`.

**Interfaces:**
- Produces (`api.ts`): `type PairBalance = { otherId: string; owedMinor: number }`; `type BalanceLine = { kind: 'expense' | 'refund' | 'payment'; purchaseId: string | null; paymentId: string | null; occurredOn: LocalDate; concept: string | null; amountMinor: number; installmentNumber: number; installmentCount: number; pending: boolean }`; `balancesKey(userId, memberId: string | null) = ['balances', userId, 'pairs', memberId]`, `detailKey(userId, memberId, otherId) = ['balances', userId, 'detail', memberId, otherId]`, `transfersKey(userId) = ['balances', userId, 'transfers']`; `fetchBalances(memberId: string | null): Promise<PairBalance[]>` (`supabase.rpc('my_balances', ...)`, omite `p_member` si es `null`); `fetchDetail(memberId: string, otherId: string): Promise<BalanceLine[]>`; `fetchTransfers(): Promise<Debt[]>` (de `@/domain/transfers`). Los errores de la base se lanzan como están.
- Produces (es): sección `es.balances` con `tab: 'Saldos'`, `title: 'Saldo exigible al período actual'`, `owesYou(name, money)`, `youOwe(name, money)`, `settled: 'Estás al día: nadie le debe nada a nadie.'`, `detail`, `pendingTitle: 'Pagos por confirmar (todavía no descuentan)'`, `transfersTitle: 'Para saldar todo'`, `transferLine(from, to, money)`, `forMember: 'Saldos de'`, `me: 'Yo'`, `exMember: 'Ex miembro'`, `lastRead(dateTime)`, `installment(n, total)`, `refund: 'Reintegro'`, `payment: 'Pago'`, `noConcept: 'Gasto privado'`, `total`.

- [ ] **Step 1: Pruebas (fallan):** `api.test.ts` con `supabase.rpc` simulado: `fetchBalances(null)` llama a `my_balances` sin `p_member` y mapea; con id lo manda; `fetchDetail` mapea columnas (`pending` = `status === 'pending'`); un error de la base se lanza. `realtime.test.tsx`: `transactions`, `transaction_shares`, `purchases`, `households`, `household_members` y `billing_cycles` invalidan `balances`. `persist.test.ts`: `PERSISTED_KEYS` pasa a `['my-household', 'members', 'payment-methods', 'categories', 'household-info', 'balances', 'settlement']`.
- [ ] **Step 2: Ver que fallan:** `npx jest --selectProjects app --testPathPatterns "balances/api|realtime|offline/persist"`. Expected: FAIL.
- [ ] **Step 3: Implementar** `api.ts`, el mapeo en `TABLE_QUERIES` (la tabla `settlement_payments` se suma en la entrega 2), `PERSISTED_KEYS`, y los textos.
- [ ] **Step 4: Correr** lo anterior y `npm run typecheck`. Expected: pasan.
- [ ] **Step 5: Commit** `feat: lectura de saldos en la app`.

### Task 5: Pantalla Saldos y pestaña

**Files:** Create `src/features/balances/useBalances.ts`, `src/features/balances/Saldos.tsx`, `src/features/balances/Saldos.test.tsx`, `app/(tabs)/saldos.tsx`; Modify `app/(tabs)/_layout.tsx`.

**Interfaces:**
- Consumes: Tarea 4; `useMembers()` (`src/features/members/useMembers.ts`: `me`, `query.data.members` con `guardianId`), `fetchSettlement`/`settlementKey` (`src/features/household/settlement.ts`), `fetchHouseholdInfo`/`householdInfoKey` (moneda, hoy y período), `minimalTransfers`.
- Produces: `useBalances(memberId)` → `{ pairs, transfers, represented, info }` (queries combinadas, nada de lógica de negocio); `Saldos()` pantalla; la pestaña `saldos` después de "+" en `_layout.tsx`, con `href: null` cuando `settlement` no es `true` (mientras carga, oculta).

Qué muestra `Saldos`:
- Título `es.balances.title` y el período (`formatDate(inicio) – formatDate(fin)`) de `info.period`.
- Si quien llama representa a más de una persona (`me` + miembros sin conexión/fondo/ex miembros con `guardianId === me.id`): chips arriba (`es.balances.forMember`) con "Yo" y los nombres; por defecto, "Yo".
- Una `Row` por persona con saldo ≠ 0: `owesYou` si `owedMinor < 0` (la otra persona le debe), `youOwe` si `> 0`; al tocar va a `/saldos/<otherId>?member=<memberId>`. Nombre de un miembro que no está entre los activos: `es.balances.exMember`.
- Sin filas → `es.balances.settled`.
- "Para saldar todo" (`transfersTitle`) solo si `fetchTransfers` devolvió filas; cada transferencia con `transferLine`.
- Sin conexión con datos guardados: se muestra lo guardado y `lastRead(...)` con la hora de `dataUpdatedAt`; sin datos guardados, `QueryStatus` como en el resto.
- Misma `OutboxBanner` que las otras pestañas.

- [ ] **Step 1: Pruebas (fallan)** en `Saldos.test.tsx` (con `renderScreen`, `supabase`/`api` simulados como en `outbox.test.tsx`): (a) dos personas con deudas en los dos sentidos → textos "Beto te debe ..." y "Le debés ... a Caro"; (b) sin deudas → `settled` y sin lista; (c) con `transfers` vacíos no aparece "Para saldar todo", con filas sí y con los nombres; (d) un responsable ve los chips y al elegir el fondo pide `fetchBalances(fondoId)`; (e) quien no representa a nadie más no ve chips; (f) un `otherId` desconocido se muestra como "Ex miembro"; (g) con la lectura fallando y datos previos, se ve el saldo y "Última lectura"; (h) la pestaña: con `settlement === false` el layout no la ofrece (probar `app/(tabs)/_layout.tsx` por su `href` o con la ruta en `routing.test.tsx` según el patrón existente).
- [ ] **Step 2: Ver que fallan:** `npx jest --selectProjects app --testPathPatterns balances/Saldos`. Expected: FAIL.
- [ ] **Step 3: Implementar** `useBalances`, `Saldos`, la ruta y la pestaña.
- [ ] **Step 4: Correr** `npx jest --selectProjects app --testPathPatterns "balances|household/routing"` y `npm run typecheck`. Expected: pasan.
- [ ] **Step 5: Commit** `feat: pestaña Saldos`.

### Task 6: Detalle de un par, renglón por renglón

**Files:** Create `src/features/balances/PairDetail.tsx`, `src/features/balances/PairDetail.test.tsx`, `app/saldos/[otherId].tsx`.

**Interfaces:**
- Consumes: Tarea 4 (`fetchDetail`, `detailKey`), `fetchHouseholdInfo` para el dinero; ruta `/saldos/[otherId]?member=<id>` (si falta `member`, es quien llama: `me.id`).
- Produces: `PairDetail({ memberId, otherId })`.

Qué muestra: nombre de la otra persona y el total (suma de los renglones contados) con el mismo texto de la tarjeta; cada renglón con fecha, concepto (`es.balances.noConcept` si es `null`), "cuota n de total" si `installmentCount > 1`, `refund`/`payment`, y el monto con signo; los de gasto con `purchaseId` y concepto visible abren `/gasto/<id>`; los pagos pendientes en una sección aparte (`pendingTitle`) fuera del total.

- [ ] **Step 1: Pruebas (fallan):** (a) tres renglones (gasto, reintegro, pago) suman el total mostrado; (b) un pago pendiente aparece en su sección y no cambia el total; (c) concepto `null` muestra "Gasto privado" y no navega; (d) con concepto, tocar el renglón va a `/gasto/<id>`; (e) cuota "2 de 6"; (f) error de lectura → `QueryStatus` con reintento.
- [ ] **Step 2: Ver que fallan:** `npx jest --selectProjects app --testPathPatterns balances/PairDetail`. Expected: FAIL.
- [ ] **Step 3: Implementar** `PairDetail` y la ruta `app/saldos/[otherId].tsx` (mismo patrón que `app/gasto/[id].tsx`).
- [ ] **Step 4: Correr** `npx jest --selectProjects app --testPathPatterns balances` y `npm run typecheck`. Expected: pasan.
- [ ] **Step 5: Commit** `feat: detalle de saldos renglón por renglón`.

### Task 7: Cierre — suite completa, pruebas del celular y notas

**Files:** Modify `docs/entornos.md` (sección nueva "Fase 4, entrega 1 (Saldos): cómo probarla"), memoria del proyecto.

- [ ] **Step 1: Suite completa:** `npm run check`. Expected: typecheck, `npm test`, `npm run test:api` y `npm run db:test` en verde. Cualquier falla se informa con su salida; no se sigue con rojo.
- [ ] **Step 2: Tabla de pruebas en `docs/entornos.md`** (cada fila "Pendiente"), con el paso exacto y lo que se tiene que ver: (1) pestaña Saldos con el período en el título; (2) una deuda en cada sentido tras cargar compras comunes con los dos celulares; (3) el detalle suma lo mismo que la tarjeta y tocar un gasto lo abre; (4) un reintegro baja el saldo; (5) "Para saldar todo" aparece con gastos abiertos y desaparece al cargar un gasto personal privado; (6) con "Dividir gastos y saldos" apagado no hay pestaña; (7) modo avión: se ve el último saldo con "Última lectura"; (8) un responsable ve los saldos del fondo o del miembro sin conexión; (9) una compra con tarjeta que cae en un período futuro no cambia el saldo y dice en qué período cuenta (ya existía). Más los pasos del dueño: **migración nueva**: `npx supabase db push --remote --dry-run`, luego con el visto bueno `npx supabase db push --remote --yes`; **no hay que subir `api`**; APK nuevo con un nombre que no exista en `~/Downloads/hogarly-apk/`; si el proyecto remoto está pausado, reactivarlo ("Restore project").
- [ ] **Step 3: Revisión final de la rama:** `superpowers:requesting-code-review` sobre el diff completo con el Review Focus de arriba; corregir lo Crítico e Importante con prueba que falle primero.
- [ ] **Step 4: Commit y PR** `docs: cómo probar la entrega 1 de la fase 4`; `git push -u origin fase-4-saldos` y `gh pr create` (cuerpo en español; termina con la línea de Claude Code). **No mergear** sin el OK del dueño y sus pruebas en los celulares.
