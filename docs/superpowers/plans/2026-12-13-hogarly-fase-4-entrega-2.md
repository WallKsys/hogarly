# Hogarly, fase 4, entrega 2: Pagos — Plan de implementación

> **Para quien lo ejecute:** modo nativo (`superpowers:executing-plans`), todo inline. **Parar y avisar al dueño solo al terminar la entrega.** Los pasos usan casillas `- [ ]`.

**Goal:** Saldar deudas con confirmación: quien debe registra un pago, quien cobra lo confirma (o lo rechaza) y recién entonces baja el saldo.

**Architecture:** Las reglas (quién puede cada paso, marcas) son puras en `src/domain/payments.ts`; `api` suma seis operaciones con versión; una migración agrega versión, fechas no futuras, aviso por Realtime y lo que escribe `api`. La app muestra los pagos en el detalle de un par y en Saldos; los saldos siguen saliendo de `my_balances`/`balance_breakdown`.

**Tech Stack:** el de la entrega 1. Sin librerías nuevas.

**Spec:** `docs/superpowers/specs/2026-12-12-hogarly-fase-4-design.md` (entrega 2) y `2026-12-02-hogarly-design.md` 5.1, 5.8, 8 y 10.

## Global Constraints

- Las de la entrega 1 (agnóstico, plata en unidad mínima, textos en `src/i18n/es.ts`, imports con `.ts` en `src/domain`, errores por clave de `src/domain/errors.ts`).
- Estados: `pending` → `confirmed` | `rejected` | `cancelled`; `confirmed` → `pending` (deshacer). Nada más.
- Sin fechas futuras (zona del hogar): lo valida la operación y la base. Monto > 0. Nota ≤ 200; rechazar exige nota (1–200).
- Sin tope de monto. Editar cambia solo monto, fecha y nota.
- Todo cambio manda la `version` abierta; si no coincide, `stale`. Reenviar `registerPayment` con el mismo id no duplica.
- Pagos solo con conexión: no van a la cola.
- La salida del hogar con saldos o pagos pendientes queda fuera.
- Rama `fase-4-pagos`. Commits en español con `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Un tercero o un administrador ajeno no puede hacer nada; el responsable actúa por quien no usa la app; si el responsable de quien cobra es quien paga, confirma otro registrado (y puede verlo en un hogar cerrado). — Tareas 1, 2 y 3.
2. Dos a la vez (confirmar contra editar o cancelar) da `stale`; reenviar el registro no duplica. — Tarea 3.
3. El saldo baja solo al confirmar y vuelve al deshacer; rechazado y cancelado no cuentan. — Tarea 3.
4. Fecha futura, monto 0 y sin señal: no se guarda nada y la app lo dice. — Tareas 2, 3 y 5.
5. Privacidad: en un hogar cerrado nadie ve pagos entre otros. — Tarea 2.

## Estructura de archivos

- `src/domain/payments.ts` (+ test), `src/domain/api/payments.ts` (+ en `index.ts`), `src/domain/errors.ts`.
- `supabase/migrations/20261214000023_payments.sql`, `supabase/tests/280_payments.test.sql`, listas de `250_closed_permissions` y `90_create_household`, `src/lib/database.types.ts`.
- `supabase/functions/api/ops/payments.ts` (+ `payments.test.ts`), `ops/index.ts`.
- `src/features/payments/` (`api.ts`, `PaymentForm.tsx`, `PaymentCard.tsx`, `PaymentsSection.tsx`, tests); `src/features/balances/{PairDetail,Saldos,useRoster}.tsx`; `src/lib/realtime.ts`; `src/i18n/es.ts`; `docs/entornos.md`.

---

### Task 1: Dominio — `payments.ts`

**Files:** Create `src/domain/payments.ts`, `src/domain/payments.test.ts`.

**Interfaces (Produces):**
- `type PaymentStatus = 'pending'|'confirmed'|'rejected'|'cancelled'`; `type PaymentAction = 'edit'|'cancel'|'confirm'|'reject'|'undo'`; `type PayParty = { id: string; userId: string|null; active: boolean; guardianId: string|null }`.
- `nextStatus(action, status): PaymentStatus | null` (edit: pending→pending; cancel: pending→cancelled; confirm: pending→confirmed; reject: pending→rejected; undo: confirmed→pending; el resto `null`).
- `paymentActions(meId, payment: { fromId; toId; status }, people: PayParty[]): PaymentAction[]`
- `registration(meId, fromId, toId, people): 'pending' | 'confirmed' | null`
- `marks(meId, fromId, toId, people): { onBehalf: boolean; byPayer: boolean }`
- `isPayerSide(meId, fromId, people): boolean`

Reglas: *habla por P* = P si usa la app y está activo; si no, su responsable. *Lado pagador* de `meId`: es `from` o habla por `from`. *Confirman*: quien habla por `to`; si es el mismo que habla por `from`, los demás registrados activos (sin contar a quien habla por `from`, `from` ni `to`), y si no hay ninguno, ese mismo. `registration`: `confirmed` si `meId` habla por `to` y no es lado pagador; `pending` si es lado pagador; si no, `null`. `onBehalf = meId !== toId`; `byPayer = isPayerSide`.

- [ ] **Step 1: Pruebas (fallan):** tabla de `nextStatus` (20 combinaciones); persona a persona (quien paga: edit, cancel en pending; quien cobra: confirm, reject en pending y undo en confirmed; tercero y admin ajeno: `[]`; rechazado y cancelado: `[]`); cobra un sin-app: actúa su responsable, `onBehalf`; cobra un ex miembro: actúa su responsable; el responsable de quien cobra es quien paga: con un tercero registrado confirma el tercero y no quien paga (`registration` de quien paga = `pending`); sin tercero confirma quien paga con `byPayer`; `registration` de un tercero = `null`.
- [ ] **Step 2: Ver que fallan:** `npx jest --selectProjects app --testPathPatterns domain/payments`.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Correr** lo anterior y `npm run typecheck`. Expected: pasan.
- [ ] **Step 5: Commit** `feat: reglas de los pagos`.

### Task 2: Base — migración de pagos

**Files:** Create `supabase/migrations/20261214000023_payments.sql`, `supabase/tests/280_payments.test.sql`; Modify `250_closed_permissions.test.sql`, `90_create_household.test.sql`, `database.types.ts`.

Contenido: `version integer not null default 1` con trigger `private.bump_version()` al cambiar monto, fecha, nota o estado; trigger de `paid_on` no futura (como `private.no_future_date`, al insertar o cambiar `paid_on`); trigger `notify_change`; `check (status <> 'rejected' or rejection_note is not null)`; `grant insert (id, household_id, from_member_id, to_member_id, amount_minor, paid_on, note, status, created_by_member_id, resolved_by_member_id, resolved_at, resolved_on_behalf, resolved_by_payer)` y `update (amount_minor, paid_on, note, status, resolved_by_member_id, resolved_at, resolved_on_behalf, resolved_by_payer, rejection_note)` a `hogarly_api`, con políticas de insert y update del hogar propio (sin delete); función `private.needs_third_party(p_from uuid, p_to uuid) returns boolean` (`security definer`, `set search_path = ''`: quien habla por `from` es quien habla por `to`) y `payments_read` recreada sumando `or private.needs_third_party(from_member_id, to_member_id)`.

- [ ] **Step 1: pgTAP (fallan)** en `280_payments.test.sql` (patrón `tests.seed_home`, `tests.as_api`): `hogarly_api` inserta y actualiza un pago de su hogar; `authenticated` no puede escribir; `hogarly_api` no puede borrar ni escribir en otro hogar; `paid_on` de mañana → `23514`; la versión sube al cambiar el estado; rechazado sin nota → `23514`; en hogar cerrado Caro no ve el pago Beto→Ana, y sí ve uno Ana→Fondo (Ana es responsable del fondo).
- [ ] **Step 2:** `npm run db:test` → FAIL.
- [ ] **Step 3: Migración**, `npm run db:reset`, actualizar listas de permisos (columnas, políticas, funciones), `npm run db:types`.
- [ ] **Step 4:** `npm run db:test` → PASS.
- [ ] **Step 5: Commit** `feat: la base deja escribir pagos a api`.

### Task 3: `api` — las seis operaciones

**Files:** Create `src/domain/api/payments.ts`, `supabase/functions/api/ops/payments.ts`, `ops/payments.test.ts`; Modify `src/domain/api/index.ts`, `ops/index.ts`, `src/domain/errors.ts` (razones `payment_state`, `settlement_off`), `src/i18n/es.ts` (`errors.reasons`: 'Ese pago ya cambió de estado.', 'El hogar no lleva saldos.').

**Interfaces (Produces, contrato):**
- `registerPayment` `{ id, fromId, toId, amount: int>0, paidOn, note?: string(trim, ≤200) }` → `{ paymentId, version, status: 'pending'|'confirmed' }`
- `updatePayment` `{ paymentId, version, amount, paidOn, note?: string|null }` → `{ version }`
- `cancelPayment`, `confirmPayment`, `undoConfirmation` `{ paymentId, version }` → `{ version }`
- `rejectPayment` `{ paymentId, version, note: string(trim, 1..200) }` → `{ version }`

Orden de cada cambio: `me` → fila `for update` (si no se ve, `not_found`) → `version` (`stale`) → `nextStatus` (`rule payment_state`) → `paymentActions` (`no_permission`). `registerPayment`: lock por id como `saveRecurring`; id ya guardado → devuelve lo guardado; `settlement_enabled` falso → `rule settlement_off`; miembros del hogar y distintos (`not_found` / `bad_input`); `paidOn` > hoy del hogar → `rule future_date`; `registration` `null` → `no_permission`; si nace confirmado, con `resolved_*` y `marks`. Confirmar y rechazar guardan `resolved_*` y `marks`; deshacer los limpia.

- [ ] **Step 1: Pruebas (fallan)** en `payments.test.ts` (patrón `offlineQueue.test.ts`: `seedHome`, `asMember` con `keep`): registrar pendiente no cambia `my_balances`; confirmar lo baja; deshacer lo sube; rechazar y cancelar no lo tocan; "me pagaron" nace confirmado con `resolved_by`; reenvío del mismo id no duplica; `version` vieja → `stale`; confirmar uno cancelado → `rule payment_state`; tercero → `not_found` (hogar cerrado) y en abierto `no_permission`; fecha futura y monto 0; saldos apagados; el responsable (Ana) confirma lo que recibe la Abuela (`resolved_on_behalf`); Ana paga al Fondo: queda pendiente, Caro confirma.
- [ ] **Step 2:** `npx jest --selectProjects api --testPathPatterns ops/payments` → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4:** `npm run test:api` y `npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `feat: operaciones de pagos en api`.

### Task 4: App — lectura, textos y avisos

**Files:** Create `src/features/payments/api.ts` (+ test); Modify `src/features/balances/useRoster.ts`, `src/lib/realtime.ts` (+ test), `src/i18n/es.ts`.

**Interfaces (Produces):** `type Payment = { id; fromId; toId; amountMinor; paidOn; note: string|null; status: PaymentStatus; version; rejectionNote: string|null; resolvedAt: string|null }`; `paymentsKey(userId) = ['balances', userId, 'payments']`; `fetchPayments()` (tabla `settlement_payments`, sin los cancelados, `paid_on` descendente); `registerPayment`, `updatePayment`, `cancelPayment`, `confirmPayment`, `rejectPayment`, `undoConfirmation` (envuelven `callApi`). `useRoster().people` pasa a `PayParty & { name }` (`active` falso en ex miembros). `TABLE_QUERIES.settlement_payments = ['balances']`. `es.payments`: `title: 'Pagos'`, `register: 'Registrar un pago'`, `received: 'Me pagaron'`, `amount: 'Monto'`, `note: 'Nota (opcional)'`, `save: 'Guardar'`, `line(from, to, money)` → `"{from} le paga {money} a {to}"`, `pending: 'Por confirmar'`, `confirmed: 'Confirmado'`, `rejected(note)` → `"Rechazado: {note}"`, `confirm: 'Confirmar'`, `reject: 'Rechazar'`, `rejectNote: 'Por qué lo rechazás'`, `rejectSend: 'Rechazar el pago'`, `edit: 'Editar'`, `cancel: 'Cancelar el pago'`, `cancelAsk: '¿Cancelar este pago?'`, `cancelYes: 'Sí, cancelarlo'`, `undo: 'Deshacer confirmación'`, `back: 'Volver'`, `needsSignal: 'No hay señal. Los pagos necesitan conexión: probá de nuevo cuando vuelva.'`.

- [ ] Pruebas que fallan → implementar → `npx jest --selectProjects app --testPathPatterns "payments|realtime"` y `npm run typecheck` → commit `feat: lectura de pagos en la app`.

### Task 5: Registrar un pago desde el detalle

**Files:** Create `src/features/payments/PaymentForm.tsx` (+ test); Modify `src/features/balances/PairDetail.tsx` (+ test).

**Interfaces:** `PaymentForm({ fromId, toId, suggestedMinor, payment?, onDone })`: monto (sugerido, editable), fecha con `useDateChoice`/`DateFields`, nota; guarda con `registerPayment` (id `newId()` estable) o `updatePayment`; sin señal muestra `needsSignal`; otros errores, `errorText`.

En `PairDetail`: con total > 0 y `registration(me, memberId, otherId)` → botón `register` (paga `memberId`); con total < 0 y `registration(me, otherId, memberId)` → botón `received`. El formulario va en la misma pantalla.

- [ ] Pruebas que fallan (botón según signo y rol; sin botón para un tercero o en cero; guardar manda monto sugerido y fecha de hoy; monto inválido deja Guardar apagado; sin señal el texto) → implementar → `npx jest --selectProjects app --testPathPatterns "payments|balances"` → commit `feat: registrar un pago`.

### Task 6: Confirmar, rechazar, cancelar, editar y deshacer

**Files:** Create `src/features/payments/PaymentCard.tsx`, `PaymentsSection.tsx` (+ tests); Modify `PairDetail.tsx`, `Saldos.tsx` (+ tests).

**Interfaces:** `PaymentCard({ payment, me, people, money })`: línea `es.payments.line`, fecha, estado y los botones de `paymentActions` (rechazar pide nota; cancelar pregunta; editar abre `PaymentForm`). `PaymentsSection({ … })` en `Saldos`, arriba: pendientes donde `paymentActions` no es vacío, y rechazados del lado pagador con `resolvedAt` de los últimos 30 días; sin ninguno no muestra nada. En `PairDetail` los pagos del par (pendientes, confirmados y rechazados del lado pagador ≤ 30 días) se muestran con `PaymentCard`, en lugar de los renglones `payment` del detalle (sin duplicar); los confirmados siguen sumando.

- [ ] Pruebas que fallan (botones por rol y estado; confirmar manda `version`; rechazar sin nota deshabilitado; `stale` muestra su texto; rechazado de hace 31 días no aparece; sin pagos la sección no está; un pago no sale dos veces en el detalle) → implementar → `npx jest --selectProjects app --testPathPatterns "payments|balances"` → commit `feat: confirmar y rechazar pagos`.

### Task 7: Cierre

- [ ] `npm run check` en verde.
- [ ] Sección "Fase 4, entrega 2 (Pagos): cómo probarla" en `docs/entornos.md`: pasos del dueño (`db push` de la migración 000023 y **subir `api`**: `npx supabase functions deploy api --remote --yes`; APK nuevo) y tabla: registrar; confirmar (el saldo baja en los dos); rechazar con nota; cancelar; editar; "Me pagaron"; deshacer; sin señal; responsable por un sin-app; fecha futura.
- [ ] Revisión final con un revisor de contexto limpio; corregir Crítico e Importante con prueba primero.
- [ ] PR (no mergear sin las pruebas del dueño) y APK.
