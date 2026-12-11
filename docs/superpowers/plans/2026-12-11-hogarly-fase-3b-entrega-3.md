# Hogarly, fase 3b, entrega 3: fijos — Plan de implementación

> **Para quien lo ejecute:** modo nativo (`superpowers:executing-plans`), todo inline, sin subagentes. **Parar y avisar al dueño solo al terminar la entrega**, no por tarea. Los pasos usan casillas `- [ ]`.

**Goal:** Poder definir gastos fijos (monto estimado, regla de fecha, reparto), ver el de cada período como pendiente, confirmarlo (a mano o solo al llegar su día) o saltearlo, y que al confirmar se cree el gasto y se pueda cambiar la estimación futura.

**Architecture:** Las tablas `recurring_expenses`, `recurring_shares` y `recurring_occurrences` y su lectura por RLS ya existen (esquema inicial). Una migración agrega lo que falta: permisos de `hogarly_api`, `version` del fijo, aviso por Realtime. No hay tarea diaria: `api` crea la ocurrencia de cada período **al guardar un fijo y al sincronizar** (`syncRecurring`, que la app llama al abrir Gastos), con el hogar bloqueado, y ahí mismo confirma las automáticas cuyo día ya llegó. Confirmar es crear una compra con `createPurchase` (de una cuota, con el id de la ocurrencia), así que reparto, período y resumen salen de lo ya hecho en la entrega 1. Las ocurrencias pendientes no tienen transacción, por eso no suman a ninguna deuda.

**Tech Stack:** el de la entrega 1.

**Spec:** `docs/superpowers/specs/2026-12-02-hogarly-design.md` (5.7, 5.8, 9) y `docs/superpowers/specs/2026-12-03-hogarly-ajuste-d.md` (sección de tareas diarias y 5). Plan de la entrega 1: `docs/superpowers/plans/2026-12-09-hogarly-fase-3b.md`; de la 2: `docs/superpowers/plans/2026-12-09-hogarly-fase-3b-entrega-2.md` (lo que se reutiliza está ahí).

## Global Constraints

- Las de la entrega 1 (agnóstico, plata en unidad mínima, mayor resto con empate por id, sin fechas futuras con la zona del hogar, `version`/`stale`, textos en `src/i18n/es.ts`, imports con `.ts` en `src/domain`, migraciones sin tablas nuevas).
- **Una ocurrencia por fijo y por período** (`unique (recurring_id, cycle_id)`). Nace `pending` con `estimated_minor` = la estimación vigente del fijo; sin transacción. Pendientes **no suman a la deuda**.
- **Regla de fecha:** solo `day_of_month` y `week_of_month` (no `manual`). La fecha esperada de un período es la primera que da la regla dentro de él; si ninguna cae adentro (día 31 en un período corto), la última fecha del período. Un período solo tiene ocurrencia si su fecha esperada es ≥ `starts_on` y, si hay `ends_on`, ≤ `ends_on`.
- **Solo hasta el período actual:** se crean ocurrencias de períodos que ya empezaron (hoy según la zona del hogar); nunca de futuros. `starts_on` no puede ser anterior al inicio del período actual ni pasar de 366 días a futuro (`date_too_far`).
- **Confirmar** crea una compra de una cuota con `id` = el de la ocurrencia, monto = el confirmado (por defecto la estimación), fecha = la esperada o hoy si la esperada es futura, medio/tarjeta/categoría/concepto/pagador del fijo y reparto del fijo. Reconfirmar la misma ocurrencia devuelve lo ya creado; una salteada no se confirma (`occurrence_done`).
- **Reparto del fijo:** sin `recurring_shares` (`split_basis` nulo) sigue la regla vigente del hogar **al confirmar**; "Algunas personas" y "Solo yo/una persona" guardan su propio reparto (`recurring_shares.weight`, con `fromWeight` al confirmar). Visibilidad: la que da `planSplit` al guardar (lo privado vuelve privado el fijo, sus ocurrencias y el gasto que nace).
- **Confirmación automática** (`auto_confirm`): cuando `expected_on <= hoy`. Si falla (medio o categoría archivados, pagador que salió…), la ocurrencia **queda pendiente** y la sincronización sigue: el error se ve al confirmar a mano.
- **Quién edita, termina, confirma o saltea un fijo:** `canEditExpense(me, creador, scope)`. La confirmación automática la hace quien sincroniza, sin ese control (la pidió la persona que armó el fijo). `api` lee como quien llama: lo privado que no ve ni se sincroniza ni se confirma (`not_found`).
- Rama: `fase-3b-fijos`. Commits en español con `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Comandos y avisos del Docker: los de la entrega 1.

## Review Focus

1. **Sincronizar dos veces o desde dos celulares a la vez** no duplica ocurrencias ni gastos. — Tarea 5.
2. **Confirmar dos veces la misma ocurrencia** (doble toque, reintento) crea un solo gasto; confirmar una salteada falla. — Tarea 4.
3. **Fijo privado:** quien no participa no lo ve, no ve su ocurrencia, no lo sincroniza ni lo confirma, y el gasto que nace es privado. — Tareas 3, 4 y 5.
4. **Auto-confirmación que no puede** (pagador que salió, medio archivado): la sincronización no se rompe y la ocurrencia queda pendiente. — Tarea 5.
5. **Fechas:** día 31 en un período corto, "última semana" y un `starts_on` a mitad de período dan una sola ocurrencia con la fecha dentro del período (o ninguna si la fecha esperada queda antes de `starts_on`). — Tareas 2 y 5.

## Estructura de archivos

| Archivo | Responsabilidad |
|---|---|
| `supabase/migrations/20261211000021_recurring.sql`, `supabase/tests/270_recurring.test.sql` | `version` del fijo, permisos y políticas de `hogarly_api`, Realtime |
| `src/domain/recurring.ts` (+test) | `occurrenceDate`, `periodsDue` (puros) |
| `src/domain/api/recurring.ts` (+test), `index.ts` | contrato de `saveRecurring`, `confirmOccurrence`, `skipOccurrence`, `syncRecurring` |
| `src/domain/errors.ts`, `src/i18n/es.ts` | + `occurrence_done` y los textos de Fijos |
| `supabase/functions/api/ops/recurring.ts` (+test), `ops/index.ts` | las cuatro operaciones y `ensureOccurrences` |
| `supabase/functions/api/ops/fiveHouseholds.test.ts` | un fijo por hogar de ejemplo |
| `src/features/recurring/api.ts` (+test) | lecturas (RLS) y llamadas |
| `src/features/recurring/RecurringList.tsx`, `RecurringForm.tsx`, `ConfirmOccurrence.tsx`, `useSyncRecurring.ts` (+tests) | pantallas y sincronización |
| `app/(tabs)/gastos.tsx`, `app/fijo/nuevo.tsx`, `app/fijo/[id].tsx`, `app/fijo/confirmar/[id].tsx` | rutas |
| `src/lib/realtime.ts` | + tablas de fijos |

---

### Task 1: Migración 000021 — versión, permisos y Realtime

**Files:**
- Create: `supabase/migrations/20261211000021_recurring.sql`, `supabase/tests/270_recurring.test.sql`
- Modify: `src/lib/database.types.ts` (regenerar), `supabase/tests/250_closed_permissions.test.sql` solo si su lista de tablas lo pide

- [ ] **Step 1: pgTAP (falla)** en `270_recurring.test.sql`, con `tests.seed_home()` y `tests.as_api(...)` como `260_purchases`: (a) `api` inserta un fijo con sus partes y una ocurrencia en su hogar; (b) no inserta en otro hogar (política); (c) cambiar `estimated_minor` o `concept` sube `version` de 1 a 2; (d) `api` actualiza una ocurrencia a `confirmed` con `transaction_id` y el check `(status = 'confirmed') = (transaction_id is not null)` rechaza confirmarla sin transacción; (e) `api` no puede borrar un fijo ni una ocurrencia; (f) un cambio en cualquiera de las tres tablas deja un mensaje en `realtime.messages` con su nombre.
- [ ] **Step 2: Correr y ver que falla:** `npm run db:reset && npm run db:test` → FAIL en `270`.
- [ ] **Step 3: Escribir la migración.** `alter table recurring_expenses add column version integer not null default 1` y disparador `before update` con `private.bump_version()` (ya existe); `grant insert (...)`/`update (...)` a `hogarly_api` solo sobre las columnas que escribe `api` (fijo: todo salvo `id`/`created_at` en update; partes: insert y delete; ocurrencias: insert y update de `expected_on, estimated_minor, status, transaction_id`) con políticas por `private.my_household_id()` como en la 000020; `notify_change` en las tres tablas. Sin `returning` en las inserciones de `api` (la RLS de privados). Regenerar `database.types.ts`.
- [ ] **Step 4: Correr** `npm run db:reset && npm run db:test` → verde.
- [ ] **Step 5: Commit** `feat: migración de fijos (versión, permisos y Realtime)`.

### Task 2: Dominio y contrato

**Files:**
- Create: `src/domain/recurring.ts`, `src/domain/recurring.test.ts`, `src/domain/api/recurring.ts`, `src/domain/api/recurring.test.ts`
- Modify: `src/domain/api/index.ts`, `src/domain/errors.ts`, `src/i18n/es.ts`, `src/i18n/es.test.ts` si lo pide

**Interfaces:**
- Produces: `occurrenceDate(rule: DateRule, cycle: Cycle): LocalDate` (primera fecha de la regla dentro del período; si no cae ninguna, `cycle.endsOn`); `periodsDue(args: { rule: DateRule; cycles: Cycle[]; startsOn: LocalDate; endsOn: LocalDate | null; today: LocalDate }): { cycle: Cycle; expectedOn: LocalDate }[]` (períodos que ya empezaron —`cycle.startsOn <= today`— con fecha esperada ≥ `startsOn` y ≤ `endsOn`); `RuleReason` `occurrence_done` ("Ese fijo ya se confirmó o se salteó."); contrato:

```ts
saveRecurring: {
  input: z.strictObject({
    id: z.guid(), version: version.optional(),          // sin version: crear (reenviar el mismo id devuelve lo guardado)
    concept: z.string().trim().min(1).max(120),
    categoryId: z.guid(), methodId: z.guid(), cardId: z.guid().nullable().optional(), paidById: z.guid().optional(),
    estimated: z.int().positive(), dateRule: dayOfMonth | weekOfMonth,   // el esquema de household.ts sin manual
    autoConfirm: z.boolean(), split,                    // el mismo `split` de compras
    startsOn: localDate, endsOn: localDate.nullable().optional(),
  }).refine((v) => v.endsOn == null || v.endsOn >= v.startsOn),
  output: z.strictObject({ recurringId: z.guid(), version }),
},
confirmOccurrence: { input: z.strictObject({ occurrenceId: z.guid(), amount: z.int().positive().optional(), updateEstimate: z.boolean().optional() }),
                     output: z.strictObject({ purchaseId: z.guid(), version, countsIn: z.strictObject({ startsOn: localDate, endsOn: localDate }) }) },
skipOccurrence:    { input: z.strictObject({ occurrenceId: z.guid() }), output: z.null() },
syncRecurring:     { input: z.strictObject({}), output: z.strictObject({ created: z.int().min(0), confirmed: z.int().min(0) }) },
```

- [ ] **Step 1: Pruebas (fallan).** `recurring.test.ts`: período 25 dic–24 ene con `day_of_month` 10 → 10 ene; con día 28 → 28 dic; con día 31 en 25 feb–24 mar (28 días, sin 31) → `endsOn` si ninguna fecha cae; `week_of_month` última semana, lunes, en un período de febrero → el último lunes dentro; `periodsDue` con `startsOn` el 15 de un período cuya fecha esperada es el 10 → ese período no entra y el siguiente sí; con `endsOn` el 20 → no entran los posteriores; con `today` antes del inicio de un período → no entra. `recurring.test.ts` de `api`: `saveRecurring` acepta crear sin `version` y editar con ella; rechaza `concept` vacío, `estimated` 0, regla `manual`, `endsOn` anterior a `startsOn`; `skipOccurrence` y `syncRecurring` aceptan solo lo suyo (`strictObject`).
- [ ] **Step 2: Correr y ver que fallan:** `npm test -- src/domain`.
- [ ] **Step 3: Implementar** las dos funciones puras (con `resolveDateRule`/`nextOccurrence` de `dateRule.ts`), el contrato (registrarlo en `index.ts`), la razón y los textos. Falta el registro en `api`: dejar stubs que lancen `not_found` (lo cierran las Tareas 3 a 5), como en las entregas anteriores.
- [ ] **Step 4: Correr** `npm test -- src/domain` y `npm run typecheck`.
- [ ] **Step 5: Commit** `feat: contrato y reglas de fecha de fijos`.

### Task 3: `api` — `saveRecurring`

**Files:**
- Modify: `supabase/functions/api/ops/recurring.ts` (nuevo), `ops/index.ts`, `ops/recurring.test.ts` (nuevo)

**Interfaces:**
- Consumes: `planSplit`, `me`, `householdMembers`, `householdToday`, `ensureCycleForDate`, `canEditExpense`, `rule` (entregas 1 y 2).
- Produces: `saveRecurring(ctx, input): Promise<Out<'saveRecurring'>>`.

- [ ] **Step 1: Pruebas (fallan)** en `ops/recurring.test.ts`: (a) crear un fijo común: `split_basis` nulo, sin partes, `scope` common, `visibility` open, `version` 1; reenviar el mismo id devuelve lo mismo sin duplicar; (b) "Algunas personas" 70/30: guarda `split_basis`, dos `recurring_shares` con `weight` 70 y 30; (c) con una persona privada vuelve `visibility` private y Caro (que no participa) no lo ve; (d) medio, categoría o tarjeta archivados o de otro hogar/otro medio → `archived`/`not_found`; pagador del medio distinto del mandado → `payer_invalid`; (e) `startsOn` antes del período actual → `date_too_far`; (f) editar con `version` vieja → `stale`; con la vigente cambia estimación, regla y reparto y sube la versión; (g) editar un fijo ajeno siendo miembro común → `no_permission`; un admin sí edita uno común; (h) poner `endsOn` ya pasado salta (`skipped`) las ocurrencias pendientes con fecha esperada posterior; (i) cambiar la estimación o la regla actualiza `estimated_minor`/`expected_on` de las pendientes.
- [ ] **Step 2: Correr y ver que fallan:** `npm run db:start` (si no corre) y `npm run test:api -- recurring`.
- [ ] **Step 3: Implementar `saveRecurring`** en `ops/recurring.ts` y registrarla (reemplaza el stub). Mismo orden que `createPurchase`: lock por id, reintento, validaciones de medio/tarjeta/categoría/pagador, `planSplit` para la visibilidad y las partes (`recurring_shares.weight` = `value` en igual, `value / 100` en porcentajes; `split_basis` nulo con `common`). Al editar: `version` contra la guardada y `canEditExpense` con el creador. Terminar con una llamada a `ensureOccurrences(ctx, householdId)` (Tarea 5; hasta entonces, vacía).
- [ ] **Step 4: Correr** `npm run test:api` y `npm run typecheck`.
- [ ] **Step 5: Commit** `feat: saveRecurring en api`.

### Task 4: `api` — `confirmOccurrence` y `skipOccurrence`

**Files:**
- Modify: `supabase/functions/api/ops/recurring.ts`, `ops/index.ts`, `ops/recurring.test.ts`

**Interfaces:**
- Consumes: `createPurchase` (entrega 1), `saveRecurring` (Tarea 3).
- Produces: `confirmOccurrence`, `skipOccurrence`, y `confirmOne(ctx, occurrence, { amount?, updateEstimate? }, { auto })` (la usa la Tarea 5).

- [ ] **Step 1: Pruebas (fallan):** (a) confirmar con el monto por defecto crea una compra de una cuota con id = el de la ocurrencia, mismo concepto, categoría, medio, pagador y reparto del fijo (común → reparto vigente del hogar; 70/30 → 70/30 en plata, con centavos por mayor resto), la ocurrencia queda `confirmed` con su `transaction_id`; (b) con `amount` distinto el gasto sale con ese monto y la ocurrencia sigue guardando la estimación; (c) `updateEstimate: true` cambia `estimated_minor` del fijo (sube su `version`) y `false` no; (d) la fecha del gasto es la esperada, o hoy si la esperada es futura; (e) confirmar dos veces devuelve lo mismo y deja **un** solo gasto; confirmar una salteada → `rule(occurrence_done)`; (f) saltear deja `skipped` sin transacción y no se puede saltear una confirmada; saltear dos veces no falla; (g) un miembro común no confirma ni saltea un fijo ajeno (`no_permission`); quien no ve un fijo privado recibe `not_found`; (h) el gasto de un fijo privado sale privado; (i) con el medio archivado, confirmar falla con `archived` y la ocurrencia sigue pendiente.
- [ ] **Step 2: Correr y ver que fallan:** `npm run test:api -- recurring`.
- [ ] **Step 3: Implementar.** `confirmOne` arma el `split` de `createPurchase` desde el fijo (sin partes → `{ scope: 'common' }`; con partes → `partial`/`personal` con `fromWeight`), llama a `createPurchase` con `id` = id de la ocurrencia y `amount: { kind: 'total', minor }`, y marca la ocurrencia (`status`, `transaction_id`, solo si seguía `pending`). Lock por id de ocurrencia. Un fallo de `createPurchase` no deja nada escrito.
- [ ] **Step 4: Correr** `npm run test:api` y `npm run typecheck`.
- [ ] **Step 5: Commit** `feat: confirmar y saltear ocurrencias de fijos`.

### Task 5: `api` — `syncRecurring`, creación de ocurrencias y confirmación automática

**Files:**
- Modify: `supabase/functions/api/ops/recurring.ts`, `ops/index.ts`, `ops/recurring.test.ts`, `ops/fiveHouseholds.test.ts`

**Interfaces:**
- Consumes: `periodsDue` (Tarea 2), `confirmOne` (Tarea 4).
- Produces: `ensureOccurrences(ctx, householdId): Promise<{ created: number; confirmed: number }>`; `syncRecurring(ctx, input)` la expone; `saveRecurring` ya la llama.

- [ ] **Step 1: Pruebas (fallan):** (a) un fijo creado hoy con regla que cae en el período actual tiene una ocurrencia `pending` con la estimación y la fecha esperada; (b) `syncRecurring` dos veces seguidas, y dos llamadas a la vez, dejan una sola por período (`created` 0 la segunda); (c) con varios períodos desde `starts_on` hasta hoy hay una por período, ninguna de períodos futuros; (d) `auto_confirm` con fecha esperada ≤ hoy: la sincronización la confirma y crea el gasto (`confirmed` 1); con fecha esperada futura queda pendiente; (e) sin `auto_confirm` nunca se confirma sola; (f) `auto_confirm` con el medio archivado o el pagador que salió: la sincronización termina bien, `confirmed` 0 y la ocurrencia queda pendiente, y las demás sí se procesan; (g) fijo privado: sincronizar como Caro no crea ocurrencias ni gastos de ese fijo, sincronizar como un participante sí; (h) `ends_on` pasado: no se crean ocurrencias posteriores; (i) hogar en UTC−3 con el servidor ya en el día siguiente en UTC: "hoy" es el del hogar; (j) `fiveHouseholds`: un fijo por hogar de ejemplo se guarda y sincroniza sin error.
- [ ] **Step 2: Correr y ver que fallan:** `npm run test:api -- recurring`.
- [ ] **Step 3: Implementar `ensureOccurrences`.** Bloquea el hogar (`pg_advisory_xact_lock` sobre el id del hogar, además del del período), asegura el período actual (`ensureCycleForDate`), lee como quien llama los fijos visibles y los períodos existentes del hogar hasta el actual, y por cada fijo inserta con `on conflict (recurring_id, cycle_id) do nothing` lo que devuelve `periodsDue`; después, por cada ocurrencia pendiente de un fijo con `auto_confirm` y `expected_on <= hoy`, llama a `confirmOne` **dentro de un `tx.savepoint`**, y si falla (cualquier `DomainError` o error de la base) la deja pendiente. Registrar `syncRecurring` (reemplaza el stub) y llamar a `ensureOccurrences` al final de `saveRecurring`.
- [ ] **Step 4: Correr** `npm run test:api`, `npm run db:test` y `npm run typecheck`.
- [ ] **Step 5: Commit** `feat: sincronizar fijos, crear ocurrencias y confirmar las automáticas`.

### Task 6: App — lectura, sincronización y lista de Fijos

**Files:**
- Create: `src/features/recurring/api.ts`, `api.test.ts`, `useSyncRecurring.ts`, `RecurringList.tsx`, `recurring.test.tsx`
- Modify: `app/(tabs)/gastos.tsx`, `src/lib/realtime.ts`, `realtime.test.tsx`, `src/i18n/es.ts`

**Interfaces:**
- Produces: `Recurring = { id, concept, categoryId, categoryName, methodId, methodName, paidById, createdById, estimatedMinor, dateRule, autoConfirm, scope, visibility, startsOn, endsOn: string | null, version, shares: { memberId: string; weight: number }[] }`; `Occurrence = { id, recurringId, cycleId, expectedOn, estimatedMinor, status: 'pending' | 'confirmed' | 'skipped', transactionId: string | null }`; `recurringKey(userId)`, `fetchRecurring(): Promise<Recurring[]>`; `occurrencesKey(userId, cycleId)`, `fetchOccurrences(cycleId): Promise<Occurrence[]>`; `fetchRecurringById(id)`; `saveRecurring`, `confirmOccurrence`, `skipOccurrence`, `syncRecurring` por `callApi`; `useSyncRecurring()` (llama `syncRecurring` una vez al montar y cuando vuelve la app a primer plano, e invalida `recurring`, `occurrences` y `expenses` si creó o confirmó algo); `RecurringList`.
- `TABLE_QUERIES`: `recurring_expenses` y `recurring_shares` → `['recurring']`; `recurring_occurrences` → `['occurrences', 'expenses', 'expense']`.

- [ ] **Step 1: Pruebas (fallan).** `api.test.ts`: `fetchRecurring` lee con sus partes y los nombres; `fetchOccurrences` filtra por período; las cuatro llamadas van a `callApi` con su operación. `realtime.test.tsx`: un aviso de `recurring_occurrences` relee `occurrences` y `expenses`. `recurring.test.tsx`: Gastos tiene dos solapas "Movimientos" y "Fijos" (la primera, por defecto); Fijos muestra "Para confirmar este período" con las pendientes (concepto, monto estimado, fecha esperada) y botones "Confirmar" (abre `/fijo/confirmar/<id>`) y "Saltear" (con confirmación, llama `skipOccurrence`); debajo, todos los fijos con estimación y regla en palabras ("Día 10 de cada mes", "Primer lunes del mes"), "Automático" si corresponde y un candado en lo privado; sin fijos, un texto que invita a crear; "Nuevo fijo" abre `/fijo/nuevo`; las confirmadas del período aparecen como "Confirmado" con su monto; un miembro común no ve "Saltear" en un fijo ajeno; `useSyncRecurring` llama `syncRecurring` una sola vez por montaje y, si devuelve `created > 0`, relee.
- [ ] **Step 2: Correr y ver que fallan:** `npm test -- src/features/recurring src/lib/realtime`.
- [ ] **Step 3: Implementar** (reutilizar `Row`, `LinkButton`, `Chips`, `formatMoney`, `formatDate`, `QueryStatus` y el período actual de `ExpenseList`; sacar el selector de período a un hook compartido si evita copiarlo).
- [ ] **Step 4: Correr** `npm test` y `npm run typecheck`.
- [ ] **Step 5: Commit** `feat: lista de fijos y sincronización`.

### Task 7: App — crear, editar y terminar un fijo

**Files:**
- Create: `src/features/recurring/RecurringForm.tsx`, `RecurringForm.test.tsx`, `RecurringDetail.tsx`, `app/fijo/nuevo.tsx`, `app/fijo/[id].tsx`
- Modify: `src/i18n/es.ts`

**Interfaces:**
- Consumes: `useFormData`, `SplitChoice`, `useSplitChoice`, `DateRulePicker` (sin la opción manual), `saveRecurring`, `fetchRecurringById`, `useOpenedVersion`, `useSave`.
- Produces: `RecurringForm({ onDone, recurring?: Recurring })`; `RecurringDetail({ id })` (datos, "Editar", "Terminar este fijo").

- [ ] **Step 1: Pruebas (fallan):** (a) crear: pide concepto, monto estimado, categoría, medio (y tarjeta/pagador como en un gasto), regla de fecha, reparto y "Confirmar solo al llegar su día" (no por defecto), y manda `saveRecurring` con `estimated` entero, `dateRule` y `split`, sin `version`; (b) el reparto "Común" dice que sigue la regla del hogar; "Algunas personas" usa los chips de `SplitChoice`; (c) un monto 0 o vacío no deja guardar; (d) editar precarga y manda la `version` abierta; `stale` muestra "Alguien lo cambió mientras lo editabas" sin perder lo escrito (como `EditPurchase`); (e) "Terminar este fijo" pregunta y manda `saveRecurring` con `endsOn` de hoy y lo demás igual; (f) un miembro común no ve Editar ni Terminar en un fijo ajeno; (g) al guardar vuelve a la lista y muestra el período en que cuenta la primera ocurrencia si ya la hay.
- [ ] **Step 2: Correr y ver que fallan:** `npm test -- src/features/recurring/RecurringForm`.
- [ ] **Step 3: Implementar.** Mismo estilo que `PurchaseForm`/`EditPurchase`; la regla de fecha usa `DateRulePicker` con las dos formas permitidas; el id lo genera `newId` al abrir el formulario.
- [ ] **Step 4: Correr** `npm test` y `npm run typecheck`.
- [ ] **Step 5: Commit** `feat: crear, editar y terminar fijos`.

### Task 8: App — confirmar una ocurrencia

**Files:**
- Create: `src/features/recurring/ConfirmOccurrence.tsx`, `ConfirmOccurrence.test.tsx`, `app/fijo/confirmar/[id].tsx`
- Modify: `src/i18n/es.ts`

- [ ] **Step 1: Pruebas (fallan):** (a) muestra el concepto, la fecha esperada y el monto estimado precargado; confirmar sin tocar nada manda `confirmOccurrence` con `occurrenceId` y sin `amount`; (b) cambiar el monto lo manda en `amount` y aparece la pregunta "¿Usar este monto como estimación de los próximos?" con "Sí"/"No" (por defecto "No"); con "Sí" manda `updateEstimate: true`; sin cambiar el monto no pregunta; (c) al confirmar muestra "Guardado." con "Cuenta en …" (el `countsIn` devuelto) y vuelve a Fijos; (d) un error `archived` muestra el texto de siempre y deja confirmar de nuevo tras corregir el fijo; (e) una ocurrencia ya confirmada o salteada (Realtime) muestra "Ese fijo ya se confirmó o se salteó." y no deja confirmar.
- [ ] **Step 2: Correr y ver que fallan:** `npm test -- src/features/recurring/ConfirmOccurrence`.
- [ ] **Step 3: Implementar** con `useSave`, `Saved` y los campos de monto de la carga.
- [ ] **Step 4: Correr** `npm test` y `npm run typecheck`.
- [ ] **Step 5: Commit** `feat: confirmar ocurrencias de fijos`.

### Task 9: Revisión final, pasos del dueño y PR

- [ ] **Step 1: Revisión final, una sola, con modelo intermedio** (`/code-review medium` sobre el diff contra `main`); arreglar lo importante con prueba que falle primero y volver a correr `npm test`, `npm run test:api`, `npm run db:test`, `npm run typecheck`.
- [ ] **Step 2: Documentar** en `docs/entornos.md` la sección "Fase 3b, entrega 3 (fijos): cómo probarla" con la tabla (≈10 filas): crear un fijo común con estimación y ver que aparece en "Para confirmar" y **no** suma a lo gastado; confirmarlo con el monto estimado y ver el gasto en Movimientos; confirmar con otro monto y elegir "Sí" para la estimación (el próximo período arranca con ese monto); saltear un período; un fijo con "Confirmar solo al llegar su día" (poner la regla en el día de hoy: al abrir Gastos queda confirmado); un fijo "Algunas personas" 70/30 y el gasto con esos montos; un fijo privado (el otro celular no lo ve ni en Fijos ni en Movimientos); editar la estimación de un fijo y ver cambiar la pendiente; terminar un fijo; los dos celulares a la vez (Realtime, y abrir Gastos en los dos no duplica). Hay migración nueva (000021): `npx supabase db push --remote` y volver a subir `api`.
- [ ] **Step 3: Pasos del dueño** (en español, con "Tu turno:", qué pegar y qué se verá, qué no pegar): si el remoto está pausado, restaurarlo y comprobar con `select max(version) from supabase_migrations.schema_migrations` que muestra `20261204000019` o `20261209000020`; yo aplico la migración y subo `api` (con su OK para `--yes`); yo compilo el APK y lo copio con un nombre **nuevo** a `~/Downloads/hogarly-apk/`; él lo instala y prueba la tabla.
- [ ] **Step 4: Commit** `docs: cómo probar la entrega 3 de la fase 3b`, subir la rama y abrir el PR; **no mergear sin el OK del dueño** y sus resultados.

---

## Entrega 4

Sigue como esquema en el plan de la entrega 1 (cola sin señal); se detalla al terminar esta.

## Auto-revisión

- **Cobertura del spec (5.7 y 9):** monto estimado, regla de fecha y reparto, uno por período (Tareas 1, 3, 5); estimado comprometido que no suma a la deuda (sin transacción hasta confirmar; 4, 5); se confirma a mano o solo al llegar su día (4, 5, 8); se puede saltear un período (4, 6); al confirmar se elige si cambia la estimación futura (4, 8); sigue la regla vigente del hogar salvo reparto propio (3, 4); ocurrencias creadas al leer o guardar desde `api`, con el hogar bloqueado y sin tarea programada (5); `saveRecurring`, `confirmOccurrence`, `skipOccurrence` (2 a 4); pantalla "Fijos" dentro de Gastos (6 a 8). "Fijos sin confirmar" en Inicio y el tope son de la fase 4.
- **Decisiones mías para revisar:** (a) **cuarta operación `syncRecurring`**, fuera de las tres del spec: sin tarea diaria, hace falta algo que la app llame al abrir Gastos para crear ocurrencias y confirmar las automáticas; quien nunca abre la app no confirma nada (los avisos de la fase 5 lo mejoran); (b) "reparto propio" se resuelve con "Algunas personas" o "Solo una persona"; un fijo común con porcentajes distintos a los del hogar no existe en esta entrega; (c) el gasto que nace de una confirmación figura creado por **quien confirma** (también en las automáticas: quien sincronizó); (d) un fijo privado solo se sincroniza y se confirma solo cuando abre la app alguien que lo ve; (e) `starts_on` no puede ser anterior al período actual (no se arman períodos viejos a mano) y solo se crean ocurrencias de períodos que ya empezaron; si no se abre la app en varios períodos, al volver aparecen todas las pendientes para confirmar o saltear; (f) una ocurrencia salteada o confirmada no se deshace; (g) terminar un fijo es poner `ends_on`, no se borra (queda el historial); (h) con un medio con resúmenes, el gasto confirmado cae en el período que le toca por su resumen, que puede no ser el de la ocurrencia (el "Cuenta en…" lo dice); (i) el fijo no se puede vincular a cuotas.
