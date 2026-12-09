# Hogarly, fase 3b: gastos — Plan de implementación

> **Para quien lo ejecute:** modo nativo (`superpowers:executing-plans`), todo inline, sin subagentes. **Al terminar cada tarea, parar y avisar al dueño antes de seguir con la próxima** (lo pidió el 2026-12-09). Los pasos usan casillas `- [ ]`.

**Goal:** Poder cargar, ver, editar y borrar compras (con cuotas) desde la app, con las reglas en `src/domain` y toda escritura por la Edge Function `api`. Es la entrega 1 de 4 de la fase 3b; las entregas 2 a 4 van como esquema al final y se detallan cuando termine la anterior.

**Architecture:** Las tablas `purchases`, `transactions` y `transaction_shares` ya existen (migración inicial). Esta entrega agrega una migración con los permisos de `hogarly_api`, la versión de la compra, la fecha sin futuro y Realtime. El reparto, las cuotas y el período de cada cuota se calculan en `src/domain`; `api` valida, crea períodos y resúmenes que falten (con el hogar bloqueado) y escribe en una transacción, como quien llama. La app lee directo (RLS) y escribe con `callApi`.

**Tech Stack:** Expo/React Native + expo-router, TanStack Query, zod, Jest (app y api), Supabase local (Docker) con pgTAP, Edge Function en Deno con `postgres`.

**Spec:** `docs/superpowers/specs/2026-12-02-hogarly-design.md` (secciones 5.2, 5.3, 5.4, 5.5, 5.6, 7, 9) y `docs/superpowers/specs/2026-12-03-hogarly-ajuste-d.md` (secciones 5, 6, 8, 12). Bocetos aprobados (fuera de git): `.superpowers/brainstorm/73916-1796223276/content/carga-v2.html`, `compra-en-cuotas.html`, `pantallas-principales.html`.

## Global Constraints

- **Agnóstico:** ninguna regla sale de cómo reparte el dueño; todo depende de la configuración del hogar (medio, reparto, privacidad). Los cinco hogares de la sección 6 del spec son casos de prueba.
- **Plata** en la unidad mínima de la moneda (`bigint` en la base, `number` entero en TypeScript). Los centavos sobrantes van a quien tenga **mayor resto; si empatan, por orden de id**. En cuotas, la diferencia va a **la última**.
- **Reparto:** en un gasto las partes son positivas y suman el total; el fondo común no tiene parte. Porcentajes en centésimas (3333 = 33,33 %), suman 10 000. En partes iguales cada uno vale 1 o 0, al menos uno.
- **Visibilidad:** común = abierto. Si corresponde a varios, es privado si alguno lo es. Se guarda al cargar.
- **Sin fechas futuras**, con la zona del hogar y la hora del servidor (`private.household_today`). La app solo propone la fecha.
- **Una compra = un id generado por el celular**: reenviar no duplica.
- **Borrar es lógico** (`deleted_at`, `deleted_by_member_id`). Editar o borrar: esta, siguientes (incluye la actual) o todas.
- **Permiso de editar/borrar:** quien lo cargó; un administrador también lo común y lo cargado por miembros sin usuario, siempre que pueda verlo (RLS lo garantiza, porque `api` lee como quien llama).
- **Ediciones a la vez:** lo que se guarda junto lleva `version`; si cambió, `DomainError('stale')`.
- Textos en español rioplatense, todos en `src/i18n/es.ts`. Archivos de `src/domain` y `src/domain/api` importan con extensión `.ts` (los carga Deno).
- Las migraciones nuevas no crean tablas ni secuencias; si alguna lo hiciera, antes se revocan los privilegios por defecto y se extiende `250_closed_permissions`.
- Commits en español, con `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Rama: `fase-3b-compras`.
- Comandos: `npm run db:start`, `npm run db:reset`, `npm run db:test` (pgTAP), `npm run test:api`, `npm test`, `npm run typecheck`. El Docker puede colgarse si la Mac está cargada: pedir al dueño que libere memoria, no reiniciar OrbStack.

## Review Focus

Cada línea tiene su prueba en la tarea que se indica.

1. **Centavos:** 100,00 en 3 cuotas (33,33 + 33,33 + 33,34) y 10,00 entre 3 personas en partes iguales (mayor resto, empate por id). — Tareas 2 y 3.
2. **Reenvío del mismo id** no duplica compra, cuotas ni partes, y devuelve lo mismo. — Tarea 5.
3. **Fecha "de hoy" según la zona del hogar** (hogar en UTC−3, servidor ya en el día siguiente en UTC): se acepta; mañana se rechaza. — Tareas 1 y 5.
4. **Participante inválido:** fondo común con parte, miembro que salió, medio/categoría/tarjeta de otro hogar o de otro medio. — Tarea 5.
5. **Privado:** una parte privada vuelve privada toda la compra; quien no participa, no la carga ni la ve en la lista; los saldos simplificados se apagan (`household_is_open`). — Tareas 1 y 9.

## Estructura de archivos

| Archivo | Responsabilidad |
|---|---|
| `supabase/migrations/20261209000020_purchases.sql` | Permisos y políticas de `hogarly_api`, `purchases.version`, fecha sin futuro, Realtime |
| `supabase/tests/260_purchases.test.sql` | pgTAP de lo anterior |
| `src/domain/purchase.ts` | Monto, cuotas, períodos por orden (puro) |
| `src/domain/expenseSplit.ts` | Reparto en plata, visibilidad, participantes propuestos (puro) |
| `src/domain/permissions.ts` | + `canEditExpense` |
| `src/domain/statement.ts` | + `statementsToSeq` |
| `src/domain/api/purchases.ts` | Contrato de `createPurchase`, `updatePurchase`, `deletePurchase`, `moveToNextStatement` |
| `supabase/functions/api/ops/purchases.ts` | Las cuatro operaciones |
| `supabase/functions/api/ops/statements.ts` | + `ensureStatementForSeq` |
| `src/features/expenses/` | `api.ts` (lecturas y llamadas), `PurchaseForm.tsx`, `ExpenseList.tsx`, `ExpenseDetail.tsx`, `scopes.ts` |
| `app/carga/index.tsx`, `app/(tabs)/gastos.tsx`, `app/gasto/[id].tsx` | Pantallas |
| `src/lib/realtime.ts` | + tablas de gastos |

---

### Task 1: Migración 000020 — permisos, versión, fecha sin futuro, Realtime (y deuda técnica)

**Files:**
- Create: `supabase/migrations/20261209000020_purchases.sql`, `supabase/tests/260_purchases.test.sql`
- Modify: `supabase/tests/250_closed_permissions.test.sql`, `supabase/tests/245_methods_and_statements.test.sql` (rama verdadera de `statement_has_transactions`), `supabase/tests/60_privacy.test.sql` (pasar a privado no toca gastos), `supabase/tests/220_realtime.test.sql`, `src/lib/database.types.ts` (`npm run db:types`)

**Interfaces:**
- Produces: `purchases.version integer not null default 1`, que sube sola cuando cambia cualquier `transactions` de esa compra; `hogarly_api` puede insertar/actualizar `purchases` y `transactions` (columnas listadas abajo) e insertar/borrar `transaction_shares`, solo en su hogar; `transactions` y `purchases` rechazan `purchased_on > private.household_today(household_id)` con `check_violation`; los cambios de las tres tablas emiten `notify_change`.

- [ ] **Step 1: Escribir `260_purchases.test.sql` (falla):** con `tests.seed_home()` y `set local role hogarly_api` + claims de Ana, comprobar: (a) insertar una compra con dos cuotas y sus partes por la vía de `hogarly_api` funciona y en otro hogar falla por RLS; (b) `purchased_on` = mañana del hogar falla con `check_violation`; hoy del hogar (zona `America/Argentina/Buenos_Aires` con hora UTC ya en el día siguiente) pasa; (c) actualizar una cuota sube `purchases.version` en 1 por cambio y borrar lógicamente (`deleted_at`) también; (d) `authenticated` sigue sin poder escribir; (e) cada insert/update en `purchases`, `transactions` y `transaction_shares` emite un `realtime.messages` con `table`.
- [ ] **Step 2: Correr y ver que falla:** `npm run db:test` → FAIL en `260_purchases`.
- [ ] **Step 3: Escribir la migración.** Un solo archivo, estas partes en orden:
  - `alter table public.purchases add column version integer not null default 1;` y `create function private.bump_purchase_version()` (security definer, `search_path = ''`, `revoke all` a public/anon/authenticated) que hace `update public.purchases set version = version + 1 where id = coalesce(new.purchase_id, old.purchase_id)`; disparador `after insert or update or delete` por fila en `transactions`. Que el `update` interno no pase por `bump_version` de nadie (no hay uno en `purchases`).
  - `grant insert (id, household_id, payment_method_id, purchased_on, first_installment, installment_count, statement_shift, created_by_member_id), update (statement_shift) on public.purchases to hogarly_api;`
  - `grant insert (household_id, purchase_id, cycle_id, statement_id, category_id, payment_method_id, card_id, paid_by_member_id, concept, purchased_on, amount_minor, is_refund, refund_of_purchase_id, installment_number, installment_count, scope, visibility, created_by_member_id), update (cycle_id, statement_id, category_id, concept, amount_minor, scope, visibility, updated_by_member_id, updated_at, deleted_by_member_id, deleted_at) on public.transactions to hogarly_api;`
  - `grant insert (transaction_id, household_id, member_id, amount_minor), delete on public.transaction_shares to hogarly_api;`
  - Políticas para `hogarly_api` (insert; update donde corresponde; delete en shares) con `household_id = (select private.my_household_id())`, siguiendo `methods_api_insert` / `statements_api_update` de la 000016.
  - `private.no_future_date()` (trigger, `check_violation`, mensaje `La fecha no puede ser futura`) usando `private.household_today(new.household_id)`; disparadores `before insert or update of purchased_on` en `purchases` y `transactions`.
  - `notify_change` after insert/update/delete en `purchases`, `transactions`, `transaction_shares` (como en la 000011).
- [ ] **Step 4: Deuda técnica en las pruebas existentes.** En `250_closed_permissions`: sumar a las listas esperadas de `hogarly_api` los permisos, políticas y funciones nuevos (también columna SELECT, flag SECURITY DEFINER y políticas, como pide la nota de fase 3a) y ajustar el `plan(n)`. En `245_methods_and_statements`: agregar la prueba de que `private.statement_has_transactions` da `true` con un consumo y `false` sin él, y el caso de un consumo privado ajeno. En `60_privacy`: volver a agregar que pasar un miembro a privado no cambia ningún `transactions`/`transaction_shares`. En `220_realtime`: las tres tablas nuevas.
- [ ] **Step 5: `npm run db:reset && npm run db:test`** → todo PASS (incluidas las pruebas viejas). `npm run db:types` y `npm run typecheck`.
- [ ] **Step 6: Commit:** `feat: permisos, versión y fecha sin futuro para las compras`

---

### Task 2: Dominio — monto y cuotas (`src/domain/purchase.ts`)

**Files:**
- Create: `src/domain/purchase.ts`, `src/domain/purchase.test.ts`
- Modify: `src/domain/currencies.ts` (si falta, exportar `currencyExponent`; ya existe)

**Interfaces:**
- Produces:
  - `parseAmount(text: string, exponent: number): number | null` — acepta coma o punto, hasta `exponent` decimales, separador de miles opcional con punto o espacio solo si hay coma decimal; `null` si no es un monto positivo. `parseAmount('1.250,50', 2) === 125050`.
  - `formatAmount(minor: number, exponent: number): string` — `125050 → '1.250,50'`; con exponente 0, sin decimales.
  - `type AmountInput = { kind: 'total' | 'perInstallment'; minor: number }`
  - `installmentAmounts(amount: AmountInput, count: number): number[]` — `total`: `floor(total/count)` en todas y la diferencia en la última; `perInstallment`: todas iguales.
  - `installmentNumbers(count: number, first: number): number[]` — de `first` a `count`.
  - `installmentSeq(firstSeq: number, first: number, number: number): number` — número de período de la cuota `number` si la cuota `first` cae en `firstSeq`.

- [ ] **Step 1: Pruebas (fallan):** `parseAmount('1.250,50',2)=125050`, `('1250.5',2)=125050`, `('0',2)=null`, `('12,345',2)=null`, `('abc',2)=null`, `('1250',0)=1250`, `('1,5',0)=null`. `installmentAmounts({kind:'total',minor:10000},3)` = `[3333,3333,3334]`; `({kind:'perInstallment',minor:3333},3)` = `[3333,3333,3333]`; `count=1` devuelve `[minor]`. `installmentNumbers(12,5)` = 8 números del 5 al 12. `installmentSeq(40,5,7) === 42`. `formatAmount(125050,2)==='1.250,50'`, `(5,2)==='0,05'`.
- [ ] **Step 2: Correr:** `npx jest src/domain/purchase.test.ts` → FAIL (módulo no existe).
- [ ] **Step 3: Implementar** las cinco funciones en `src/domain/purchase.ts`; solo enteros, sin `Number` de punto flotante para los montos (parsear por texto).
- [ ] **Step 4: Correr** → PASS. `npm run typecheck`.
- [ ] **Step 5: Commit:** `feat: monto y cuotas en el dominio`

---

### Task 3: Dominio — reparto en plata, visibilidad, participantes y permiso (`expenseSplit.ts`)

**Files:**
- Create: `src/domain/expenseSplit.ts`, `src/domain/expenseSplit.test.ts`
- Modify: `src/domain/permissions.ts`, `src/domain/permissions.test.ts`, `src/domain/exitSplit.ts` (extraer a `split.ts` el reparto por mayor resto si se puede reusar sin cambiar su comportamiento; si no, no tocarlo)

**Interfaces:**
- Consumes: `SplitBasis`, `Member` (de `permissions.ts`: `id`, `kind`, `userId`, `role`, `weight`).
- Produces:
  - `type Part = { memberId: string; value: number }` — en partes iguales 1 o 0; en porcentajes centésimas.
  - `splitMoney(amountMinor: number, basis: SplitBasis, parts: Part[]): { memberId: string; amountMinor: number }[]` — solo los de valor > 0; suman exactamente `amountMinor`; mayor resto, empate por id; acepta monto negativo (para reintegros, entrega 2) con el mismo cálculo sobre el valor absoluto. Lanza `DomainError('rule', { reason: 'split_total' })` si no suman (porcentajes ≠ 10 000, o iguales sin nadie).
  - `type Scope = 'common' | 'partial' | 'personal'`
  - `visibilityFor(scope: Scope, participants: { visibility: 'open' | 'private' }[]): 'open' | 'private'`.
  - `proposeParticipants(input: { mode: 'household_rule' | 'assigned_to_member' | 'ask_always'; assignedId: string | null; cardHolderId: string | null; creatorId: string; household: { basis: SplitBasis; members: { id: string; weight: number }[] } }): Part[] | null` — `household_rule`: pesos del hogar; `assigned_to_member`: esa persona (con `assignedId` nulo, el titular de la tarjeta; sin tarjeta, quien carga) al 100 % (en partes iguales, valor 1; en porcentajes, 10 000); `ask_always`: `null`.
  - `canEditExpense(me: Member, createdBy: Member, scope: Scope): boolean` en `permissions.ts`.
- [ ] **Step 1: Pruebas (fallan):** `splitMoney(1000, 'equal', [a1,b1,c1])` con ids `a<b<c` = a 334, b 333, c 333 (mayor resto, empate por id); `splitMoney(10000,'percentage',[{a,6500},{b,3500}])` = 6500/3500; `(100,'percentage',[a 3333,b 3333,c 3334])` suma 100; `(1000,'percentage',[a 5000])` lanza `split_total`; `splitMoney(-1000,'equal',[a,b,c])` suma −1000 con todas negativas. `visibilityFor('common', [privado])='open'`, `('partial',[open,private])='private'`, `('personal',[open])='open'`. `proposeParticipants` para los cinco hogares: pareja 65/35, roommates con `ask_always`→`null`, "quien la usa" con y sin tarjeta, una persona. `canEditExpense`: el autor sí; un miembro con el gasto ajeno no; un admin sí en `common` y en lo cargado por un miembro sin `userId`; un admin no en lo `personal` de otro con usuario.
- [ ] **Step 2: Correr:** `npx jest src/domain/expenseSplit.test.ts src/domain/permissions.test.ts` → FAIL.
- [ ] **Step 3: Implementar** (mayor resto: la misma cuenta que `proposeExitSplit`, reusándola si se extrajo).
- [ ] **Step 4: Correr** → PASS; `npm test -- src/domain` completo y `npm run typecheck`.
- [ ] **Step 5: Commit:** `feat: reparto en plata, visibilidad y permiso de editar gastos`

---

### Task 4: Dominio — resúmenes por orden y contrato de las operaciones

**Files:**
- Modify: `src/domain/statement.ts`, `src/domain/statement.test.ts`, `src/domain/errors.ts` (nuevos `RuleReason`: `'future_date' | 'installments_not_allowed' | 'split_invalid' | 'payer_invalid' | 'method_mismatch'`), `src/i18n/es.ts` (mensajes de esos motivos), `src/domain/api/index.ts` (sumar `...purchases`), `supabase/functions/api/ops/index.test.ts` si cuenta operaciones
- Create: `src/domain/api/purchases.ts`, `src/domain/api/purchases.test.ts`

**Interfaces:**
- Produces:
  - `statementsToSeq(closing: AnyDateRule, due: AnyDateRule, edges: { first: PlacedStatement; last: PlacedStatement }, seq: number): PlacedStatement[]` — los que faltan para que exista el de ese número (hacia adelante o atrás), con el mismo tope `MAX_NEW` de `statementsToDate`.
  - Contrato (zod, `z.strictObject`), con `const split = z.discriminatedUnion('scope', [...])`:
    - `split`: `{ scope: 'common' }` | `{ scope: 'partial', basis: 'equal'|'percentage', parts: { memberId: guid, value: int ≥ 0 }[] (1–30) }` | `{ scope: 'personal', memberId: guid }`.
    - `createPurchase` entrada: `{ id: guid, purchasedOn: iso date, methodId: guid, cardId: guid.nullable().optional(), categoryId: guid, concept: string trim ≤120 .nullable().optional(), paidById: guid.optional(), amount: { kind: 'total'|'perInstallment', minor: int > 0 }, installments: { count: int 1–120, first: int ≥ 1 }.optional(), shiftStatement: boolean.optional(), split }`; salida `{ purchaseId: guid, version: int, countsIn: { startsOn: iso date, endsOn: iso date } }` (período de la primera cuota que se carga).
    - `updatePurchase` entrada: `{ purchaseId: guid, version: int ≥ 1, scope: 'this'|'following'|'all', installmentNumber: int ≥ 1, changes: { concept?: string|null, categoryId?: guid, amount?: { kind, minor }, split?: split } }` (al menos un cambio); salida `{ version: int }`.
    - `deletePurchase` entrada `{ purchaseId, version, scope: 'this'|'following'|'all', installmentNumber }`; salida `null`.
    - `moveToNextStatement` entrada `{ purchaseId, version, shifted: boolean }`; salida `{ version: int }`.
- [ ] **Step 1: Pruebas (fallan):** en `statement.test.ts`, `statementsToSeq` hacia adelante (cierre día 10, último seq 5, pedir 8 → seqs 6, 7, 8), hacia atrás, y que ya existente devuelve `[]`. En `purchases.test.ts`, el contrato acepta una compra común simple y una en 12 cuotas desde la 5, y rechaza: `count` 0 o 121, `first` > `count`, monto 0, id no guid, campo extra, `partial` sin partes, `updatePurchase` con `changes` vacío.
- [ ] **Step 2: Correr** → FAIL.
- [ ] **Step 3: Implementar** `statementsToSeq` (misma estructura que `statementsToDate`, parando por `seq`), el contrato (refinement: `first <= count`), los motivos y sus textos.
- [ ] **Step 4: Correr** `npx jest src/domain` y `npm run typecheck` → PASS (el tipo `ops` de `ops/index.ts` va a quejarse de que faltan las operaciones: dejar los cuatro con `() => { throw new DomainError('bad_input'); }` provisorios, que la Tarea 5 y 6 reemplazan).
- [ ] **Step 5: Commit:** `feat: contrato de las operaciones de compras`

---

### Task 5: `api` — `createPurchase`

**Files:**
- Create: `supabase/functions/api/ops/purchases.ts`, `supabase/functions/api/ops/purchases.test.ts`
- Modify: `supabase/functions/api/ops/statements.ts` (exportar `ensureStatementForSeq`), `supabase/functions/api/ops/index.ts` (registrar), `supabase/functions/api/fiveHouseholds.test.ts` (sumar una compra por hogar)

**Interfaces:**
- Consumes: `ensureCycleForDate`, `ensureCycleForSeq` (`cycles.ts`), `ensureStatement` (`statements.ts`), `me`, `membersOf`, `methodOf`, `rule` (`access.ts`), y de dominio `installmentAmounts`, `installmentNumbers`, `installmentSeq`, `splitMoney`, `visibilityFor`, `proposeParticipants`.
- Produces: `createPurchase(ctx: Ctx, input: In<'createPurchase'>): Promise<Out<'createPurchase'>>`; `ensureStatementForSeq(ctx: Ctx, householdId: string, methodId: string, seq: number): Promise<string>` (crea los que falten con `statementsToSeq`, hogar y medio bloqueados, igual que `ensureStatement`).

Orden dentro de la operación (una sola transacción):
1. Si ya hay una compra con ese `id` en mi hogar: devolver su resultado leyendo la base, sin escribir (reenvío). Si el id existe en otro hogar: `already_exists`.
2. Validar: medio y categoría de mi hogar (`not_found` si no), medio no archivado, tarjeta del medio, `installments.count > 1` solo si `allows_installments` (`rule('installments_not_allowed')`), `purchasedOn` no futuro (`rule('future_date')`, con `todayIn(time_zone, now)`), pagador: `method.payerId ?? input.paidById ?? yo`, y si el medio tiene pagador y `paidById` es otro, `rule('payer_invalid')`; el pagador debe ser un miembro activo (puede ser el fondo). Participantes: personas activas, nunca el fondo, sin repetir (`rule('split_invalid')`); `common` usa los pesos del hogar; `personal` es una persona activa.
3. Períodos: con resúmenes (medio con `closing`), la primera cuota cae en `ensureStatement(…, purchasedOn)` (+1 resumen con `shiftStatement`, por `ensureStatementForSeq`) y cada cuota siguiente en el resumen de su orden; el período de cada cuota es el del resumen (`card_statements.cycle_id`). Sin resúmenes: la primera cuota en `ensureCycleForDate(purchasedOn)` y las demás en `ensureCycleForSeq(installmentSeq(...))`; `statement_id` nulo.
4. Escribir `purchases`, una `transactions` por cuota (`purchased_on` = fecha de la compra, `scope`, `visibility`, `paid_by_member_id`, `card_id`), y sus `transaction_shares` con `splitMoney(cuota, basis, partes)`.
5. Devolver `{ purchaseId, version, countsIn }` con la `version` leída al final y el rango del período de la primera cuota cargada.

- [ ] **Step 1: Pruebas (fallan)** en `purchases.test.ts`, con `asMember` y `NOW = 2026-12-03T15:04:05Z`: compra simple común en efectivo entre Ana y Beto (partes iguales) → una transacción, dos partes que suman; 100,00 en 3 cuotas con tarjeta → montos 3333/3333/3334, cada cuota en un período distinto y consecutivo, resúmenes creados; desde la cuota 2 de 3 → solo dos filas, números 2 y 3; `shiftStatement` mueve un resumen; reenvío del mismo `id` → mismas filas (contar) y mismo resultado; fecha de mañana → `rule/future_date`; fecha de hoy con el reloj corrido a las 01:00 UTC del 04 en un hogar `America/Argentina/Buenos_Aires` → pasa; cuotas en un medio sin `allows_installments` → `installments_not_allowed`; fondo como participante → `split_invalid`; miembro que salió como participante → `split_invalid`; categoría, medio y tarjeta de otro hogar → `not_found`; tarjeta de otro medio → `not_found`; `partial` con un participante privado → `visibility = 'private'` y Beto (no participante, no autor) no la ve (`select` como Beto da 0 filas); `personal` de Beto cargado por Ana: queda con autor Ana, pagador según medio; pagador distinto al del medio → `payer_invalid`; un usuario sin hogar → `no_household`. En `fiveHouseholds.test.ts`: por cada hogar, una compra que no exige código propio (pareja 65/35 con porcentajes, roommates con uno privado, familia con fondo pagador y un hijo sin conexión, una persona).
- [ ] **Step 2: `npm run db:start` y `npm run test:api -- purchases`** → FAIL.
- [ ] **Step 3: Implementar** `createPurchase` y `ensureStatementForSeq` según el orden de arriba; reemplazar el provisorio de la Tarea 4 en `ops/index.ts`. Los errores de la base (`check_violation` por fecha) también se traducen a `rule('future_date')` si por una carrera pasaran la validación.
- [ ] **Step 4: Correr** `npm run test:api` completo → PASS; `npm run typecheck`.
- [ ] **Step 5: Commit:** `feat: crear compras desde api`

---

### Task 6: `api` — `updatePurchase`, `deletePurchase`, `moveToNextStatement`

**Files:**
- Modify: `supabase/functions/api/ops/purchases.ts`, `supabase/functions/api/ops/purchases.test.ts`

**Interfaces:**
- Consumes: lo de la Tarea 5, más `canEditExpense`.
- Produces: `updatePurchase(ctx, In<'updatePurchase'>): Promise<{ version: number }>`, `deletePurchase(ctx, In<'deletePurchase'>): Promise<null>`, `moveToNextStatement(ctx, In<'moveToNextStatement'>): Promise<{ version: number }>`.

Reglas:
- Las tres bloquean la fila de `purchases` (`for update`) en mi hogar (`not_found` si no la veo: RLS), y comparan `version` con la recibida: distinta → `DomainError('stale')`.
- El conjunto afectado: `this` = la cuota `installmentNumber`; `following` = esa y las siguientes; `all` = todas las no borradas. Solo cuotas no borradas. Si el conjunto queda vacío → `not_found`.
- Permiso: `canEditExpense(me, autor, scope)` sobre cada cuota afectada; si falla, `no_permission`.
- `updatePurchase`: `changes.amount` se reparte entre las cuotas afectadas como si fueran toda la compra (`total`: diferencia a la última afectada; `perInstallment`: igual en todas); `changes.split` recalcula partes y visibilidad de las afectadas (mismas validaciones que al crear); `concept` y `categoryId` (de mi hogar) se copian. Siempre marca `updated_by_member_id` y `updated_at` con `ctx.now`. **No se cambian** fecha, medio, tarjeta ni cantidad de cuotas: para eso se borra y se vuelve a cargar (decisión de este plan).
- `deletePurchase`: marca `deleted_at` (`ctx.now`) y `deleted_by_member_id` de las afectadas. Borrar una ya borrada no falla (reintento).
- `moveToNextStatement`: solo medios con resúmenes (si no, `rule('method_mismatch')`); pone `purchases.statement_shift` en `shifted ? 1 : 0` y vuelve a ubicar `statement_id` y `cycle_id` de cada cuota no borrada con la misma regla de la Tarea 5. Si ya estaba así, no cambia nada.

- [ ] **Step 1: Pruebas (fallan):** editar `this` en una compra de 3 cuotas cambia solo esa; `following` desde la 2 cambia la 2 y la 3; `all` cambia las tres; cambiar el monto total a 200,00 en `all` da 6666/6666/6668 (`floor` y la diferencia a la última); cambiar `split` a otro participante recalcula partes y visibilidad; `stale` con versión vieja y la compra intacta; versión sube después de editar; autor sí, otro miembro no (`no_permission`), admin sí en común; borrar `this` / `following` / `all` marca las filas y deja las partes; borrar dos veces no falla; `moveToNextStatement` mueve cada cuota al resumen siguiente y vuelve con `shifted: false`; en un medio sin resúmenes → `method_mismatch`; compra de otro hogar → `not_found`.
- [ ] **Step 2: Correr** `npm run test:api -- purchases` → FAIL.
- [ ] **Step 3: Implementar** las tres; reutilizar de la Tarea 5 la función que ubica período/resumen por cuota (extraerla a una función interna `placeInstallments`).
- [ ] **Step 4: Correr** `npm run test:api` completo y `npm run db:test` → PASS; `npm run typecheck`.
- [ ] **Step 5: Commit:** `feat: editar, borrar y mover compras desde api`

---

### Task 7: App — datos de gastos y Realtime (`src/features/expenses/api.ts`)

**Files:**
- Create: `src/features/expenses/api.ts`, `src/features/expenses/api.test.ts`, `src/features/expenses/scopes.ts`, `src/features/expenses/scopes.test.ts`
- Modify: `src/lib/realtime.ts`, `src/lib/realtime.test.tsx`, `src/i18n/es.ts` (bloque `expenses`)

**Interfaces:**
- Produces:
  - `type Expense = { id: string; purchaseId: string; concept: string | null; categoryId: string; categoryName: string; methodId: string; methodName: string; amountMinor: number; purchasedOn: string; installmentNumber: number; installmentCount: number; scope: 'common'|'partial'|'personal'; visibility: 'open'|'private'; paidById: string; createdById: string; cycleId: string; shares: { memberId: string; amountMinor: number }[]; version: number }` (`version` de la compra).
  - `expensesKey(userId: string | null, cycleId: string | null)` = `['expenses', userId, cycleId]`; `expenseKey(userId, purchaseId)` = `['expense', userId, purchaseId]`.
  - `fetchExpenses(cycleId: string): Promise<Expense[]>` — `transactions` del período, no borradas, no reintegros (en esta entrega), con `transaction_shares`, categoría, medio y la `version` de `purchases` (la RLS decide qué se ve), ordenadas por `purchased_on` descendente.
  - `fetchPurchase(purchaseId: string): Promise<Expense[]>` — todas sus cuotas no borradas.
  - `createPurchase(input: Input<'createPurchase'>)`, `updatePurchase`, `deletePurchase`, `moveToNextStatement`: envoltorios de `callApi` con el mismo nombre.
  - `scopes.ts`: `scopeChoices(installmentNumber: number, installmentCount: number): ('this'|'following'|'all')[]` — compra de una cuota: solo `['all']`; si no, `['this','following','all']` (`following` solo si no es la última).
  - `TABLE_QUERIES` con `purchases`, `transactions`, `transaction_shares` → `['expenses', 'expense']`.
- [ ] **Step 1: Pruebas (fallan):** `fetchExpenses` arma `Expense` desde filas simuladas de supabase (mock como en `features/household/categories.test.ts`); `scopeChoices(1,1)=['all']`, `(2,3)=['this','following','all']`, `(3,3)=['this','all']`; Realtime invalida `['expenses']` al cambiar `transactions`.
- [ ] **Step 2: Correr** `npx jest src/features/expenses src/lib/realtime.test.tsx` → FAIL.
- [ ] **Step 3: Implementar** lo de arriba y los textos `es.expenses.*` que haga falta (se suman en las Tareas 8 y 9).
- [ ] **Step 4: Correr** → PASS; `npm run typecheck`.
- [ ] **Step 5: Commit:** `feat: lectura y llamadas de gastos en la app`

---

### Task 8: App — pantalla de carga (`+`)

**Files:**
- Create: `src/features/expenses/PurchaseForm.tsx`, `src/features/expenses/PurchaseForm.test.tsx`, `app/carga/index.tsx`
- Modify: `app/(tabs)/_layout.tsx` (pestañas Inicio · Gastos · `+`; el `+` abre `/carga` con `tabPress` y no es una pantalla propia), `src/i18n/es.ts`

**Interfaces:**
- Consumes: `fetchMethods`/`methodsKey` (payment-methods), `fetchCategories`/`categoriesKey`, miembros del hogar (`src/features/members`), `SplitEditor`, `useSave`, `newId`, `parseAmount`, `installmentAmounts`, `proposeParticipants`, `createPurchase`.
- Produces: `PurchaseForm({ onDone }: { onDone: () => void })`, que arma `Input<'createPurchase'>` y llama a `createPurchase`.

Comportamiento (según `carga-v2.html` y `compra-en-cuotas.html`): monto, concepto, categoría (chips; las más usadas primero), medio (chips) y tarjeta si el medio tiene; fecha (propone hoy del celular; no deja pasar a futuro); si el medio permite cuotas: cantidad, "Monto total / por cuota" y desde qué cuota; reparto: "Común", "Algunas personas" (SplitEditor) o "Personal" (una persona); el medio propone el reparto con `proposeParticipants` y siempre se puede cambiar; si es `ask_always`, se pide elegir antes de guardar. Antes de guardar se ve el resumen de cuotas (`installmentAmounts`). Tras guardar, el aviso "Cuenta en 25 dic – 24 ene" con `countsIn`, y si la fecha cae en un período anterior al actual, el aviso de que cambian sus totales **antes** de guardar. El id de la compra se genera una vez al abrir y se reusa si se reintenta. Un error de regla muestra el texto de `es` del motivo.

- [ ] **Step 1: Pruebas (fallan)** con `test-renderer` (como `members` y `payment-methods`): con un hogar de dos personas y un medio "Efectivo", cargar 1.250,50 en "Comida" común arma `createPurchase` con `amount: { kind:'total', minor:125050 }` y `split: { scope:'common' }`; un medio con cuotas muestra los montos de 3 cuotas (33,33 / 33,33 / 33,34 para 100); un medio `ask_always` no deja guardar hasta elegir reparto; un medio con persona asignada trae a esa persona marcada; el botón queda deshabilitado con monto inválido o fecha futura; al reintentar tras un error se manda el mismo `id`; se muestra "Cuenta en …" con la respuesta.
- [ ] **Step 2: Correr** `npx jest src/features/expenses/PurchaseForm.test.tsx` → FAIL.
- [ ] **Step 3: Implementar** el formulario y la ruta `app/carga/index.tsx` (presentación modal; al terminar vuelve a Gastos y refresca vía Realtime/invalidación de `['expenses']`).
- [ ] **Step 4: Correr** `npm test` completo y `npm run typecheck` → PASS.
- [ ] **Step 5: Commit:** `feat: pantalla de carga de gastos`

---

### Task 9: App — Gastos: lista, detalle, editar y borrar

**Files:**
- Create: `src/features/expenses/ExpenseList.tsx`, `src/features/expenses/ExpenseDetail.tsx`, `src/features/expenses/expenses.test.tsx`, `app/(tabs)/gastos.tsx`, `app/gasto/[id].tsx`
- Modify: `src/i18n/es.ts`

**Interfaces:**
- Consumes: `fetchExpenses`, `fetchPurchase`, `updatePurchase`, `deletePurchase`, `moveToNextStatement`, `scopeChoices`, `canEditExpense`, `useOpenedVersion`, `useSave`, el período actual (`currentPeriod` de `features/household/period.ts`).
- Produces: `ExpenseList` (Movimientos del período actual, con selector de período anterior/siguiente), `ExpenseDetail({ purchaseId })`.

Comportamiento: la lista muestra concepto o categoría, monto, fecha, `cuota 2/3` y un candado en lo privado; vacía, un texto que invita a cargar. El detalle muestra autor, pagador, reparto en plata por persona y las cuotas con su período. Editar permite concepto, categoría, monto y reparto (no fecha, medio ni cuotas) y pregunta "esta / siguientes / todas" con `scopeChoices` cuando hay más de una cuota. Borrar pregunta lo mismo y confirma. "Mover al próximo resumen" solo si el medio tiene resúmenes. Los botones de editar y borrar solo aparecen con `canEditExpense`. Si al guardar da `stale` o llega un cambio ajeno (`useOpenedVersion`), se muestra "Alguien lo cambió mientras lo editabas" con lo nuevo. Si Realtime avisa de un borrado mientras se mira el detalle, vuelve a la lista con un aviso.

- [ ] **Step 1: Pruebas (fallan):** la lista muestra lo que devuelve `fetchExpenses` y un candado en el privado; un gasto de otro miembro (no admin) no muestra Editar ni Borrar; borrar una cuota 2/3 pide el alcance y llama `deletePurchase` con `scope`, `installmentNumber` y `version` recibida; una compra de una cuota no pregunta alcance; `stale` muestra el aviso y relee; cambiar la versión por Realtime mientras se edita muestra el aviso y no pisa lo escrito.
- [ ] **Step 2: Correr** `npx jest src/features/expenses/expenses.test.tsx` → FAIL.
- [ ] **Step 3: Implementar** lista, detalle y rutas; `app/(tabs)/_layout.tsx` ya tiene la pestaña Gastos de la Tarea 8.
- [ ] **Step 4: Correr** `npm test` completo, `npm run typecheck` y `npm run test:api && npm run db:test` → PASS.
- [ ] **Step 5: Commit:** `feat: lista y detalle de gastos, editar y borrar`

---

### Task 10: Prueba en el celular, documentos, PR y revisión final

**Files:**
- Modify: `docs/entornos.md` (migración 000020 y la entrega 1), memoria `hogarly-option-d-next` (estado)
- Create: sección "Prueba de la entrega 1 de la fase 3b" en `docs/entornos.md`

- [ ] **Step 1: Revisión final, una sola, con modelo intermedio** (`/code-review medium` sobre el diff contra `main`); arreglar lo real y volver a correr `npm test`, `npm run test:api`, `npm run db:test`, `npm run typecheck`.
- [ ] **Step 2: Pasos del dueño (en español, con "Tu turno:")**, escribiéndolos completos cuando llegue el momento: (1) reactivar el proyecto en el panel de Supabase (botón "Restore project") y esperar a que figure activo; (2) comprobar en el SQL Editor que `select max(version) from supabase_migrations.schema_migrations` muestra `20261204000019` (los datos siguen) — qué pegar y qué debería verse; (3) yo aplico la migración 000020 y despliego `api` (`npx supabase db push --remote`, `npx supabase functions deploy api --remote`, con su OK para `--yes`); (4) compilar el APK (comando de la memoria `hogarly-option-d-next`) o abrir con Expo; (5) lista de pruebas en el celular: cargar un gasto común en efectivo; uno en cuotas con tarjeta y ver "Cuenta en…"; uno en "Algunas personas" con un privado y mirar desde el otro celular que no aparece; editar "esta / siguientes / todas"; borrar; mover al próximo resumen; que en el otro celular aparezca solo el cambio (Realtime); modo avión **no** se prueba todavía (entrega 4).
- [ ] **Step 3: Registrar resultados** en `docs/entornos.md` y actualizar la memoria.
- [ ] **Step 4: Commit** `docs: prueba de la entrega 1 de la fase 3b`; PR con el visto bueno del dueño. No mergear sin su OK.

---

## Entregas 2 a 4 (esquema; se detallan al terminar la anterior)

**Entrega 2 — Reintegros.** `createRefund` (categoría siempre, compra original opcional; vinculado copia categoría, reparto y visibilidad; montos y partes **negativos**; cuenta en el período en que se acredita; aviso, sin bloquear, si la suma supera lo original), borrar una compra con reintegros pregunta si borrarlos también, pantalla de carga con modo "Reintegro", lista y detalle muestran el vínculo. Reutiliza `splitMoney` con signo negativo (Tarea 3).

**Entrega 3 — Fijos.** `saveRecurring`, `confirmOccurrence`, `skipOccurrence`; ocurrencias creadas **al leer o guardar** desde `api` (sin tarea programada, que queda para los avisos de la fase 5), con el hogar bloqueado como los períodos; confirmar a mano o sola al llegar su día; elegir si cambia la estimación futura; pantalla "Fijos" dentro de Gastos; sigue la regla de reparto vigente salvo reparto propio. Los fijos sin confirmar no suman a la deuda.

**Entrega 4 — Cola sin señal.** Cola local de gastos nuevos (incluye cuotas y reintegros) con el id generado en el celular; se envía la intención, en orden; lo rechazado queda en "No enviados" con el motivo y no frena a los demás; se aceptan medios/categorías/tarjetas archivados mientras tanto; cerrar sesión con pendientes pide confirmación y borra los datos locales. Se elige el almacenamiento local al planificarla. Prueba: modo avión, cargar, volver la señal y ver que llega una sola vez.

## Auto-revisión

- **Cobertura del spec:** 5.2 privacidad (Tareas 3, 5, 9), 5.3 reparto y redondeo (3), 5.4 períodos creados al guardar con el hogar bloqueado (5), 5.5 consumo en el primer resumen y mover al próximo (5, 6), 5.6 cuotas, editar/borrar por alcance, sin fechas futuras, borrado lógico (1, 2, 5, 6), ajuste D 5 y 8 (versión, `stale`, reenvío sin duplicar) (1, 5, 6, 9), Realtime (1, 7), deuda técnica de la memoria (1). Reintegros, fijos y cola quedan en las entregas 2 a 4. Pantalla Inicio, Saldos y Análisis son de las fases 4 y 5.
- **Decisiones mías para revisar:** (a) en esta entrega no se puede cambiar fecha, medio, tarjeta ni cantidad de cuotas de una compra: se borra y se vuelve a cargar; (b) `purchases.version` la sube un disparador de `transactions`, así que una compra de N cuotas queda con versión N+1 al crearse (solo importa el orden); (c) el monto editado en `following`/`all` se vuelve a repartir entre las cuotas afectadas, no entre las originales; (d) la cantidad máxima de participantes en "Algunas personas" es 30.
