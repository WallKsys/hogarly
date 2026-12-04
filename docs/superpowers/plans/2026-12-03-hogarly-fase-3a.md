# Hogarly, fase 3a: Realtime y paso a la D — Plan de implementación

> **Estado: para aprobar.**

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que todo lo de las fases 1 y 2 funcione igual que hoy, pero con las reglas en `src/domain`, toda escritura por la Edge Function `api` y la app avisada por Realtime. Los gastos (fase 3b) se planifican después, sobre esto.

**Architecture:** Cada operación de `api` valida su entrada con el contrato de `src/domain/api`, abre una transacción como quien llama (rol `hogarly_api`, sin saltear RLS), decide con `src/domain` y escribe. La base conserva invariantes, RLS y las lecturas. Las áreas se pasan de a una y en la misma migración se borra la función SQL reemplazada.

**Tech Stack:** el de la fase 2, más `zod` (contrato, en la app y en Deno) y `postgres` (cliente de la función y de sus pruebas). Edge Functions de Supabase (Deno).

**Spec:** [diseño](../specs/2026-12-02-hogarly-design.md), secciones 4, 10, 11 y 12 · [ajuste D](../specs/2026-12-03-hogarly-ajuste-d.md), todo · [fase 2](2026-12-02-hogarly-fase-2.md)

## Decisiones

1. **Las operaciones viven en `supabase/functions/api/ops/`** y no dependen de Deno: reciben una transacción y la hora del servidor. Así Jest las prueba en Node contra la base local, sin levantar la función.
2. **Pruebas de operaciones:** un arnés se conecta como `postgres`, inserta los datos de la prueba, pasa a `hogarly_api` con `set local role` y la identidad de un usuario, corre la operación y deshace todo. Las pocas pruebas de concurrencia usan transacciones reales y un hogar propio, que borran al final.
3. **Contrato con `zod`**, en `src/domain/api/`. Esquemas estrictos: un campo de más es `bad_input`. La misma versión de `zod` en `package.json` y en `deno.json`; una prueba lo controla.
4. **Identidad:** la función verifica el token con `supabase.auth.getClaims(token)` y exige `role = 'authenticated'`. Pasa a la base los datos verificados, nunca los del cuerpo.
5. **Contraseña de `hogarly_api`:** la migración crea el rol sin contraseña. En local la pone `supabase/seed.sql` (`solo-local`; el seed nunca va al remoto). En remoto la pone un script que corre el dueño y que nadie ve (tarea 9).
6. **`preview_invitation` y `my_balances` quedan en SQL:** leen datos que quien llama no ve y no deciden nada.
7. **Crear un hogar:** la app genera el id. Antes de ser miembro no se puede releer la fila, así que la operación no usa `returning` sobre `households`.
8. **"Hoy"** sale de `ctx.now` (la hora del servidor) y la zona del hogar, con `todayIn` de `src/domain/dateRule.ts`.
9. **Ediciones a la vez:** columnas `version integer not null default 1` que sube un disparador de la base cuando cambia su grupo. La operación escribe con `where version = $abierta`; cero filas es `stale`.
10. **Realtime:** disparador por fila que llama a `realtime.send(jsonb_build_object('table', tg_table_name), 'changed', 'hogar:' || household_id, true)`. La app agrupa los avisos 300 ms y relee las consultas de esa tabla.

## Global Constraints

- Valen todas las de las fases 1 y 2. Migraciones nuevas, nunca se edita una aplicada. `db push` al remoto, solo con el visto bueno del dueño.
- `src/domain` no importa nada de red, base, React ni Deno, y no lee el reloj: la hora entra por parámetro.
- Ninguna operación recibe el usuario ni el hogar por parámetro: salen de la identidad verificada y de `private.my_household_id()`.
- Claves de error (`src/domain/errors.ts`): `unauthenticated`, `no_household`, `no_permission`, `not_found`, `bad_input`, `already_exists`, `stale`, `rule`, `unexpected`. `rule` lleva `reason` (lista cerrada en el mismo archivo; cada tarea suma las suyas). Ningún texto de la app mira un código de PostgreSQL.
- Traducción en la función: `28000` → `no_household`, `42501` → `no_permission`, `P0002` → `not_found`, `22023` → `bad_input`, `23505` → `already_exists`, `23514` → `rule` con `reason: 'integrity'`. Cualquier otro error es `unexpected` y se registra completo en el log de la función, sin devolverlo.
- Respuesta: `200 { ok: true, result }` o `{ ok: false, error: { key, ...datos } }` con 401 (`unauthenticated`), 400 (`bad_input`), 403, 404, 409 (`stale`, `already_exists`), 422 (`rule`) o 500.
- Bloquear el hogar (`select … for update`) solo para crear períodos o resúmenes que falten y para cambiar algo de todo el hogar (reparto, roles, salidas).
- `npm test` corre solo la app; `npm run test:api` corre las operaciones (necesita la base local). `npm run check` corre los dos, más pgTAP.

## Review Focus

1. **Medianoche en el hogar:** a las 23:30 de Buenos Aires (02:30 UTC del día siguiente), `currentPeriod` devuelve el período del día de Buenos Aires, no el de UTC (tarea 3).
2. **Respuesta perdida y reintento:** `createHousehold` con el mismo id devuelve el hogar ya creado; `addUnconnectedMember` y `savePaymentMethod` repetidos dan `already_exists`, nunca un duplicado (tareas 3, 4 y 6).
3. **Una app vieja** manda un campo que ya no existe o una operación desconocida: `bad_input` con 400, nunca 500 (tarea 2).
4. **Dos celulares guardan el mismo reparto o el mismo medio:** el segundo recibe `stale` y la pantalla muestra "Alguien lo cambió mientras lo editabas" con lo nuevo (tareas 4 y 6).
5. **A alguien lo sacan del hogar con la app abierta:** su siguiente operación da `no_household` y la app vuelve a la pantalla sin hogar, sin quedarse colgada (tareas 2 y 4).

## Archivos

| Ruta | Responsabilidad |
|---|---|
| `supabase/migrations/202612030000{11..17}_*.sql` | Una por tarea 1 a 7, en ese orden (después de `…010`, la última aplicada) |
| `src/domain/errors.ts` | Claves de error y `DomainError` |
| `src/domain/api/*.ts` | Contrato `zod` por área y el registro `contract` |
| `src/domain/permissions.ts`, `cycles.ts`, `invitations.ts` | Reglas que hoy están en SQL o repetidas en la app |
| `supabase/functions/api/index.ts` | HTTP: token, cuerpo, despacho, respuesta |
| `supabase/functions/api/db.ts`, `errors.ts` | Transacción como quien llama; traducción de errores |
| `supabase/functions/api/ops/*.ts` | Una por área; `ops/index.ts` las registra |
| `supabase/functions/api/test/harness.ts` | Arnés de Jest para las operaciones |
| `supabase/functions/api/deno.json` | `@/` → `../../../src/`, `zod`, `postgres`, `@supabase/supabase-js` |
| `src/lib/api.ts` | `callApi` y `ApiError` |
| `src/lib/realtime.ts` | Escucha del canal del hogar |
| `scripts/api-password.sh`, `scripts/api-smoke.mjs` | Contraseña remota; prueba HTTP de la función servida |

---

### Task 1: Realtime

**Interfaces — Produces:**

```ts
// src/lib/realtime.ts
export type HouseholdTable = 'households' | 'household_members' | 'household_invitations' | 'billing_cycles'
  | 'categories' | 'payment_methods' | 'payment_cards' | 'card_statements' | 'budget_configs';
export const TABLE_QUERIES: Record<HouseholdTable, string[]>   // tabla → primer elemento de las queryKey a releer
export function useHouseholdChanges(householdId: string | null): void
```

- [ ] **Step 1: pgTAP que falla (`220_realtime.test.sql`):** un update en `household_members` deja un mensaje en `realtime.messages` con tópico `hogar:<id>`, evento `changed`, payload `{"table":"household_members"}` y `private = true`; el payload no trae ninguna columna de la fila. Un miembro activo puede leer los mensajes de su tópico; uno de otro hogar y `anon`, no.
- [ ] **Step 2:** `npm run db:test`. Expected: FAIL.
- [ ] **Step 3:** Migración: `private.notify_change()` y un disparador `after insert or update or delete … for each row` en `households`, `household_members`, `household_invitations`, `billing_cycles`, `categories`, `payment_methods`, `payment_cards`, `card_statements`, `budget_configs`. Política `select` en `realtime.messages` para `authenticated` con `realtime.topic() = 'hogar:' || private.my_household_id()`. Si `realtime.send` no existe en la versión local, parar y avisar: la alternativa del ajuste (avisar desde `api`) cambia este plan.
- [ ] **Step 4: Pruebas de Jest:** con un canal simulado, un aviso de `payment_methods` invalida solo las consultas de `TABLE_QUERIES.payment_methods`; tres avisos en 300 ms dan una sola relectura; sin hogar no se suscribe; al cambiar de hogar se va del canal anterior.
- [ ] **Step 5:** Implementar `useHouseholdChanges` (canal `{ config: { private: true } }`, `supabase.realtime.setAuth()` antes de suscribirse y al renovarse la sesión). Usarlo en `app/_layout.tsx` en lugar de `useRefetchOnNavigation`, que se borra con su uso.
- [ ] **Step 6:** `npm run db:reset && npm run check`. Expected: pasa. Commit: `feat: Realtime avisa qué tabla cambió`.

### Task 2: Base de la D y perfil

**Interfaces — Produces:**

```ts
// src/domain/errors.ts
export type ErrorKey = 'unauthenticated' | 'no_household' | 'no_permission' | 'not_found' | 'bad_input'
  | 'already_exists' | 'stale' | 'rule' | 'unexpected';
export type RuleReason = 'integrity';   // cada tarea suma las suyas
export class DomainError extends Error { constructor(readonly key: ErrorKey, readonly data?: { reason?: RuleReason } & Record<string, unknown>) }

// src/domain/api/index.ts
export const contract: { [op: string]: { input: z.ZodType; output: z.ZodType } };
export type Op = keyof typeof contract;
export type Input<O extends Op> = z.input<(typeof contract)[O]['input']>;
export type Output<O extends Op> = z.output<(typeof contract)[O]['output']>;

// supabase/functions/api/db.ts
export type Claims = { sub: string; role: 'authenticated' } & Record<string, unknown>;   // los verificados, enteros
export type Ctx = { tx: postgres.TransactionSql; now: Date };
export function asUser<T>(claims: Claims, work: (ctx: Ctx) => Promise<T>): Promise<T>;
// supabase/functions/api/ops/index.ts
export const ops: { [O in Op]: (ctx: Ctx, input: z.output<(typeof contract)[O]['input']>) => Promise<Output<O>> };

// supabase/functions/api/test/harness.ts
export function asMember<T>(userId: string, work: (ctx: Ctx) => Promise<T>, opts?: { now?: Date }): Promise<T>;  // siempre deshace
export function seedHome(): Promise<void>;   // mismos datos que tests.seed_home de pgTAP, dentro de la transacción

// src/lib/api.ts
export class ApiError extends Error { key: ErrorKey; data: Record<string, unknown> }
export function callApi<O extends Op>(op: O, input: Input<O>): Promise<Output<O>>;
export const errorText: (error: unknown) => string | undefined;   // reemplaza a saveErrorText
```

Operación de esta tarea: `setMyProfile({ displayName?, visibility?, notifications? })`, solo lo que cambió.

- [ ] **Step 1: Migración:** rol `hogarly_api` (`login`, `nobypassrls`, `inherit`, miembro de `authenticated`, sin contraseña). `grant update (display_name, visibility, notifications_enabled) on household_members` y política `update` para `hogarly_api` solo sobre la fila propia (`user_id = auth.uid()` y activo). `supabase/seed.sql`: `alter role hogarly_api password 'solo-local'`.
- [ ] **Step 2: pgTAP que falla (`230_api_role.test.sql`):** `hogarly_api` no saltea RLS; sin identidad no ve ninguna fila; con identidad no actualiza el perfil de otro (0 filas) ni de otro hogar.
- [ ] **Step 3: Jest de la app que falla:** `callApi` manda `{ op, input }` a `functions.invoke('api')` y devuelve `result`; un `{ ok: false, error: { key: 'stale' } }` lanza `ApiError` con `key = 'stale'`; sin red lanza `ApiError('unexpected')`. `errorText` da el texto de `es.errors[key]`. `useSave` con `stale` relee y deja el error a la vista.
- [ ] **Step 4: Jest de `api` que falla (`npm run test:api`):** `setMyProfile({ displayName: 'Anita' })` cambia solo el nombre; un campo desconocido es `bad_input`; sin hogar, `no_household`; nombre vacío, `bad_input`. Traducción de errores: cada código de las restricciones globales da su clave. `deno.json` y `package.json` piden la misma versión de `zod`.
- [ ] **Step 5:** Implementar errores, contrato, `db.ts`, `errors.ts`, `ops/profile.ts`, `index.ts` (cuerpo inválido u operación desconocida → `bad_input`) y el cliente. `jest.config.js` pasa a dos proyectos: `app` (el actual) y `api` (`testEnvironment: 'node'`, `supabase/functions/**/*.test.ts`). `es.errors` con los textos, incluido `stale`: "Alguien lo cambió mientras lo editabas".
- [ ] **Step 6:** `scripts/api-smoke.mjs` contra `supabase functions serve api --env-file supabase/functions/.env.local` (ignorado por git): sin token 401; firma falsa 401; token de `anon` 401; operación desconocida 400; `setMyProfile` bien 200. `npm run api:smoke`. Expected: pasa.
- [ ] **Step 7:** La pantalla de perfil usa `callApi('setMyProfile', …)` con solo lo que cambió; se borra `public.set_my_profile` en la misma migración de la tarea y sale de la lista de la prueba 90; `100_profile.test.sql` se borra (lo cubren las pruebas de `api`).
- [ ] **Step 8:** `npm run db:reset && npm run check && npm run api:smoke`. Expected: pasa. Commit: `feat: función api y perfil`.

### Task 3: Hogar y período

**Interfaces — Consumes:** tarea 2. **Produces:**

```ts
// src/domain/cycles.ts
export type Cycle = { seq: number; startsOn: LocalDate; endsOn: LocalDate };
export function firstCycle(rule: DateRule, date: LocalDate): Cycle;
export function cycleAfter(rule: DateRule, last: Cycle): Cycle;    // como add_cycle hacia adelante
export function cycleBefore(rule: DateRule, first: Cycle): Cycle;  // hacia atrás
export function redateFuture(rule: DateRule, current: Cycle, future: Cycle[]): Cycle[];  // mismo seq, fechas nuevas
// supabase/functions/api/ops/cycles.ts
export function ensureCycleForDate(ctx: Ctx, householdId: string, date: LocalDate): Promise<string>;  // bloquea solo si falta
export function ensureCycleForSeq(ctx: Ctx, householdId: string, seq: number): Promise<string>;
```

Operaciones: `createHousehold({ id, name, currencyCode, currencyExponent, timeZone, periodRule, defaultVisibility, splitBasis, displayName, myWeight, unconnected, categories, cashName })`, `updateHousehold({ name?, defaultVisibility?, settlementEnabled?, cardCounting?, timeZone? })`, `setPeriodRule({ rule })`, `currentPeriod()`.

- [ ] **Step 1: Jest de `src/domain` que falla:** `20_cycles.test.sql` y `130_period_and_categories.test.sql` pasados a `cycles.test.ts` con los mismos valores: duración entre 15 y 49 días al cambiar la regla, futuros con el mismo `seq` y sin huecos, más de 240 períodos de distancia es `rule` con `reason: 'date_too_far'`.
- [ ] **Step 2: Jest de `api` que falla:** lo de `90_create_household.test.sql` (salvo los permisos de funciones, que siguen en pgTAP): todo o nada; con hogar `already_exists`; el mismo `id` otra vez devuelve el mismo hogar; zona inexistente `bad_input`. `updateHousehold` de un miembro común `no_permission`; zona inexistente `bad_input`. `currentPeriod` con `now = 2026-12-25T02:30Z` y zona de Buenos Aires da el período que contiene el 24. Dos `currentPeriod` concurrentes sin período crean uno solo; con período existente ninguna bloquea (lo de `210_lock_only_to_create`).
- [ ] **Step 3:** Implementar. Migración: permisos y políticas de `hogarly_api` para `households` (insert si no tengo hogar; update de las columnas de `updateHousehold`, `period_rule` y `split_basis` si administro), `household_members` (insert de mi fila de administrador en un hogar sin miembros, e insert de sin conexión si administro), `categories`, `payment_methods` (insert si administro) y `billing_cycles` (insert y update en mi hogar). `authenticated` pierde `update` sobre `households`. Se borran `create_household`, `set_period_rule`, `current_period`, `ensure_cycle_for_date`, `ensure_cycle_for_seq`, `add_cycle` y sus pruebas pgTAP ya cubiertas.
- [ ] **Step 4:** La app llama a `api` en el alta, Período, Saldos y el inicio. `period.ts` deja de calcular nada que no sea la previa de `nextPeriod`. `settlement.ts` y `household/api.ts` dejan de mirar `23505`.
- [ ] **Step 5:** `npm run db:reset && npm run check`. Expected: pasa. Commit: `feat: hogar y período en api`.

### Task 4: Miembros y reparto

**Interfaces — Consumes:** tareas 2 y 3. **Produces:**

```ts
// src/domain/permissions.ts (se mudan desde src/features/members/members.ts)
export function payersFor(me: Member, all: Member[]): Member[];
export function canManage(payerId: string | null, me: Member, all: Member[]): boolean;
export function canDropRole(member: Member, all: Member[]): boolean;
export function exitBlockers(member: Member, all: Member[], basis: SplitBasis): ExitBlocker[];
// src/domain/splitChange.ts
export function planSplitChange(activeIds: string[], basis: SplitBasis, values: SplitValue[]): SplitChange;  // como en la prueba de la D
```

Operaciones: `addUnconnectedMember`, `updateMember`, `setHouseholdSplit({ basis, values, version })`, `deactivateMember`, `enableFund`. `RuleReason` suma `split_total`, `members_mismatch`, `last_admin`, `has_wards`, `has_share`, `has_resources`, `guardian_invalid`.

- [ ] **Step 1: Jest que falla:** los casos de `110_members`, `170_initial_weight` y `80_member_exit` como pruebas de `permissions.test.ts`, `splitChange.test.ts` y de `api`. Además: dos `setHouseholdSplit` con la misma versión, el segundo `stale`; cambiar el nombre del hogar no invalida un reparto abierto; después de `deactivateMember`, la siguiente operación del que salió es `no_household`.
- [ ] **Step 2: pgTAP que falla (red de la base):** con `hogarly_api`, dejar el hogar sin administrador falla al confirmar aunque la operación no lo controle; `households.split_version` sube al cambiar un `split_weight` o `split_basis` y no al cambiar el nombre.
- [ ] **Step 3:** Implementar. Migración: disparador diferido "al menos un administrador activo"; `split_version` con su disparador; permisos y políticas de `hogarly_api` para miembros, tarjetas y medios que archiva una salida, e invitaciones que anula; se borran las funciones SQL del área y `check_guardian`, `check_has_admin`, `initial_weight`, `require_admin`.
- [ ] **Step 4:** Pantallas Miembros, Miembro, Reparto y Salir: usan `api` y `src/domain/permissions.ts`; Reparto manda la versión que abrió. Con `no_household`, la app invalida `myHouseholdKey` y la ruta lleva a la pantalla sin hogar.
- [ ] **Step 5:** `npm run db:reset && npm run check`. Expected: pasa. Commit: `feat: miembros y reparto en api`.

### Task 5: Invitaciones y salida

**Interfaces — Produces:** `createInvitation`, `revokeInvitation`, `acceptInvitation({ invitationId })`, `leaveHousehold({ confirmName?, successors, archive })`, `invitations()` (lista con estado). `previewInvitation` sigue en SQL. `src/domain/invitations.ts`: `invitationStatus(inv, now: Date): 'pending' | 'expired' | 'accepted' | 'revoked'`. `RuleReason` suma `name_mismatch`, `successor_invalid`, `needs_admin`, `not_claimable`.

- [ ] **Step 1: Jest que falla:** los casos de `120_invitations`, incluidos: otro email, vencida, anulada o usada dan `not_found` sin revelar el hogar; con hogar `already_exists`; dos aceptaciones seguidas, entra una. `invitations()` devuelve el estado calculado con `ctx.now`, no la app.
- [ ] **Step 2:** Implementar. Migración: políticas angostas de `hogarly_api` — leer invitaciones pendientes a `private.my_email()`; insertar mi fila de miembro solo con una de esas invitaciones, para ese hogar y ese rol; reclamar un perfil sin conexión solo si esa invitación lo nombra; marcarla aceptada; borrar mi hogar si soy el único registrado. `created_by_member_id` toma por defecto `private.my_member_id()` y la política exige que sea ese. Se borran `create_invitation`, `revoke_invitation`, `accept_invitation`, `leave_household` y `check_claimable`.
- [ ] **Step 3:** La app usa `api`; `invitations/api.ts` deja de usar el reloj del celular y de mirar `23505` y `28000`.
- [ ] **Step 4:** `npm run db:reset && npm run check`. Expected: pasa. Commit: `feat: invitaciones y salida en api`.

### Task 6: Medios y resúmenes

**Interfaces — Produces:** `savePaymentMethod({ …, version? })`, `saveCard({ …, version? })`, `archivePaymentMethod`, `archiveCard`, `prepareStatements`, `confirmStatement`, `setStatementDates({ id, closesOn, dueOn, version })`. En `src/domain/statement.ts`: `previousStatement` y `redateStatements`, con los mismos casos que hoy tiene SQL. `RuleReason` suma `archived`, `crossed_statement`, `needs_payer`, `first_closing_missing`.

- [ ] **Step 1: Jest que falla:** los casos de `140`, `150`, `160`, `180` y `200_review_fixes`. Además: dos ediciones del mismo medio con la misma versión, la segunda `stale`; un miembro común no edita el medio de otro (`no_permission`) aunque la base lo deje; `prepareStatements` con tres resúmenes por vencer no bloquea el hogar.
- [ ] **Step 2:** Implementar. Migración: `version` en `payment_methods`, `payment_cards` y `card_statements` con sus disparadores; permisos y políticas de `hogarly_api`; se borran todas las funciones SQL del área y las de reglas de fecha (`resolve_date_rule`, `next_occurrence`, `last_occurrence`, `month_start`, `first_due`, `next_statement`, `previous_statement`, `redate_statements`). `scripts/build-shared-cases.mjs` deja de generar SQL y se borra `15_shared_date_rules.test.sql`; los JSON siguen probando TypeScript.
- [ ] **Step 3:** La app usa `api`; Medio y Resumen mandan la versión que abrieron; `EditStatement` deja de mirar `23514` y usa `reason: 'crossed_statement'`.
- [ ] **Step 4:** `npm run db:reset && npm run check && npm run cases:build -- --check`. Expected: pasa. Commit: `feat: medios y resúmenes en api`.

### Task 7: Categorías, tope y avisos; cierre de permisos

**Interfaces — Produces:** `saveCategory({ id?, name, icon? })`, `archiveCategory({ id })`, `setBudget({ amountMinor, thresholds })`, `savePushToken({ token, platform })`.

- [ ] **Step 1: Jest que falla:** categoría repetida sin distinguir mayúsculas `already_exists`; archivar libera el nombre y pone la hora del servidor; miembro común `no_permission`; un token de avisos se guarda solo para mí.
- [ ] **Step 2: pgTAP que falla (`240_closed_permissions.test.sql`):** `authenticated` no tiene `insert`, `update` ni `delete` sobre ninguna tabla; de `public` solo ejecuta `my_balances` y `preview_invitation`; `hogarly_api` tiene exactamente los permisos de escritura de las tareas 2 a 7 (lista cerrada); ninguna función de escritura queda en `public`.
- [ ] **Step 3:** Implementar. Migración: se quitan los permisos de escritura de `authenticated` sobre `categories`, `budget_configs` y `push_tokens`.
- [ ] **Step 4:** Ningún archivo de `src` ni `app` contiene `.rpc(` salvo `my_balances` y `preview_invitation`, ni `.insert(`, `.update(` o `.delete(`; ninguno compara `code` con un código de PostgreSQL. `grep` lo confirma.
- [ ] **Step 5:** `npm run db:reset && npm run check`. Expected: pasa. Commit: `feat: toda escritura por api`.

### Task 8: Los cinco hogares

- [ ] **Step 1:** `190_five_households.test.sql` pasa a `supabase/functions/api/fiveHouseholds.test.ts`: arma los cinco de la sección 6 del diseño **solo** con operaciones de `api` y comprueba lo mismo que hoy. Si alguno exige una operación propia, parar: el diseño falló.
- [ ] **Step 2:** `supabase/seed.sql` arma los mismos cinco sin llamar a funciones SQL borradas.
- [ ] **Step 3:** `npm run db:reset && npm run check && npm run api:smoke`. Expected: pasa. Commit: `test: los cinco hogares por api`.

### Task 9: Prueba en el entorno remoto y en los celulares

- [ ] **Step 1:** Mostrar `npx supabase db push --dry-run` y, **con el visto bueno del dueño**, aplicar.
- [ ] **Step 2 [Vos]:** Correr `! scripts/api-password.sh`. Pide la conexión de administrador sin mostrarla, genera la contraseña con `openssl rand`, la asigna a `hogarly_api` y la guarda con `supabase secrets set API_DB_URL=…` (pooler de transacciones de São Paulo, usuario `hogarly_api.<ref>`, puerto 6543). No imprime la contraseña.
- [ ] **Step 3:** `npx supabase functions deploy api`. Correr `api:smoke` contra el remoto con una cuenta de prueba.
- [ ] **Step 4 [Vos]:** En el panel, Realtime: apagar el acceso a canales públicos. Security Advisor: anotar lo que marque.
- [ ] **Step 5:** APK nuevo en la Mac (incluye `allowBackup: false` del PR 4).
- [ ] **Step 6 [Vos]:** En los dos celulares, repetir las pruebas 2 a 24 de la fase 2 (`docs/entornos.md`) y además: con los dos en Miembros, uno cambia un nombre y el otro lo ve sin salir de la pantalla; los dos abren Reparto, guardan uno y después el otro, y el segundo ve el aviso; medir cuánto tarda guardar. Anotar resultados en `docs/entornos.md`.
- [ ] **Step 7:** Commit: `docs: prueba de la fase 3a`; PR con el visto bueno.
