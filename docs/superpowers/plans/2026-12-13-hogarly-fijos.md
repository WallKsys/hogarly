# Fijos desde el + y borrado. Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Los pasos usan `- [ ]`.

**Goal:** un fijo se carga desde el + y se puede borrar sin perder lo ya cargado.

**Architecture:** borrado lógico en `recurring_expenses` por una operación nueva de `api`; las lecturas lo ignoran. El formulario de fijo entra como tercera opción del selector de carga.

**Spec:** `docs/superpowers/specs/2026-12-13-hogarly-fijos-design.md`

## Global Constraints

- Sin dependencias ni scripts nuevos en `package.json`; `app.config.ts` no se toca (huella `4526e07afa09b67d4bd567c93af763ef38941283`).
- `architecture.test.ts` sigue en verde; `src/contract` y `src/domain` importan con `.ts`.
- Las pruebas existentes cambian solo donde el diseño cambia lo que pasa: "terminar" y la ruta `fijo/nuevo`.
- Sin `supabase db reset`: hay otra sesión usando la base local. La migración se aplica con `npx supabase migration up`.
- Los archivos de "importar planilla" sin commitear no son de este trabajo: se agregan archivos por nombre.
- Migrar, desplegar, mergear y publicar se consultan.
- Commits en español, con `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

- Borrar mientras otro celular sincroniza no deja una ocurrencia pendiente del borrado.
- Borrar un fijo con un período confirmado deja el gasto, y Fijos e Inicio no se rompen por la ocurrencia sin fijo.
- Un automático borrado con fecha de hoy no crea el gasto al sincronizar.
- Un celular con la pantalla vieja que edita o confirma uno borrado recibe un aviso entendible.
- Un miembro común no borra el fijo de otro; uno terminado también se puede borrar.

---

### Task 1: Base de datos

**Files:**
- Create: `supabase/migrations/20261226000035_delete_recurring.sql`
- Modify: `supabase/tests/270_recurring.test.sql`, `src/lib/database.types.ts` (generado)

**Interfaces:**
- Produces: `recurring_expenses.deleted_at timestamptz`, `deleted_by_member_id uuid`; `household_currencies` ignora los borrados.

- [ ] **Step 1:** en `270_recurring.test.sql` (subir `plan`): `api` marca `deleted_at` y `deleted_by_member_id` (lives_ok); marcar solo `deleted_at` falla (`23514`); la moneda de un fijo borrado sin otro uso no está en `household_currencies`; `delete from recurring_expenses` sigue en `42501`.
- [ ] **Step 2:** `npm run db:test`. Expected: falla (no existe la columna).
- [ ] **Step 3:** migración: las dos columnas, `check ((deleted_at is null) = (deleted_by_member_id is null))`, FK `(household_id, deleted_by_member_id)` a `household_members` como en `transactions`, `grant update (deleted_at, deleted_by_member_id) ... to hogarly_api`, y la vista con `where deleted_at is null`.
- [ ] **Step 4:** `npx supabase migration up && npm run db:test && npm run db:types`. Expected: pasa; el diff de tipos son las columnas nuevas.
- [ ] **Step 5:** commit.

### Task 2: Operación `deleteRecurring`

**Files:**
- Modify: `src/contract/recurring.ts`, `supabase/functions/api/ops/recurring.ts`, `ops/index.ts`, `ops/recurring.test.ts`

**Interfaces:**
- Consumes: las columnas de la tarea 1.
- Produces: `deleteRecurring: { input: { id: guid; version: int >= 1 }, output: null }`.

- [ ] **Step 1:** pruebas de `api`:
  - borra: el fijo queda marcado, todas sus pendientes `skipped`, la confirmada y su gasto intactos
  - `syncRecurring` después no crea ocurrencias ni confirma un automático borrado
  - con otra `version` → `stale`; ya borrado → `null` sin error
  - otro miembro sin permiso → `no_permission`; uno terminado se borra
  - `saveRecurring` con `version` sobre un borrado → `not_found`; `confirmOccurrence` de su pendiente → `occurrence_done`
- [ ] **Step 2:** `npx jest "ops/recurring" --selectProjects api`. Expected: fallan las nuevas.
- [ ] **Step 3:** implementar. Orden de candados de `saveRecurring` (id, fila, hogar) y la fila `for no key update`, para no cruzarse con una sincronización; `ensureOccurrences` filtra `deleted_at is null` al leer fijos y automáticos.
- [ ] **Step 4:** `npm run typecheck && npm run test:api`. Expected: código 0.
- [ ] **Step 5:** commit.

### Task 3: Borrar desde la app

**Files:**
- Modify: `src/features/recurring/api.ts`, `RecurringDetail.tsx`, `split.ts`, `src/i18n/es.ts`, `src/i18n/guide.ts`, `RecurringForm.test.tsx`, `api.test.ts`

**Interfaces:**
- Produces: `deleteRecurring(input: Input<'deleteRecurring'>)`; `es.recurring.remove`, `removeAsk`, `removeYes`.

Textos: `remove` "Borrar este fijo"; `removeAsk` "¿Borrar este fijo? Sale de la lista y no se repite más. Lo que falta confirmar se descarta. Los gastos ya cargados quedan."; `removeYes` "Sí, borrarlo". Ayuda, en "Gastos fijos": "Borrarlo no borra los gastos que ya se cargaron."

- [ ] **Step 1:** pruebas: "Borrar este fijo" pregunta antes y manda `{ id: 'r1', version: 3 }`; aparece también en uno terminado; un miembro común no lo ve en el de otro. Reemplazan a las de "terminar". `fetchRecurring` pide solo `deleted_at` nulo.
- [ ] **Step 2:** `npx jest "features/recurring" --selectProjects app`. Expected: fallan las nuevas.
- [ ] **Step 3:** implementar; salen `end`, `endAsk`, `endYes` y `toInput` si nadie más lo usa.
- [ ] **Step 4:** `npm test`. Expected: código 0.
- [ ] **Step 5:** commit.

### Task 4: Cargar desde el +

**Files:**
- Modify: `src/features/expenses/PurchaseForm.tsx`, `app/carga/index.tsx`, `src/features/recurring/RecurringList.tsx`, `RecurringForm.tsx`, `src/i18n/es.ts`, `guide.ts`, `PurchaseForm.test.tsx`, `recurring.test.tsx`, `RecurringForm.test.tsx`
- Delete: `app/fijo/nuevo.tsx`

**Interfaces:**
- Produces: `PurchaseForm({ onDone, refundOf?, start?: 'recurring' })`; `/carga?tipo=fijo`; `es.expenses.kindRecurring` = "Fijo".

- [ ] **Step 1:** pruebas: el selector ofrece Gasto, Reintegro y Fijo y arranca en Gasto; Fijo muestra "Guardar el fijo" sin "Cancelar"; `/carga?tipo=fijo` arranca en Fijo; con `refundOf` sigue sin selector; "Nuevo fijo" va antes de "Para confirmar" y abre la carga. Las de "crear un fijo" pasan a montarse sobre `/carga?tipo=fijo`.
- [ ] **Step 2:** `npx jest "PurchaseForm|recurring|RecurringForm" --selectProjects app`. Expected: fallan las nuevas.
- [ ] **Step 3:** implementar. `RecurringForm` muestra "Cancelar" solo al editar. Ayuda, en "Gastos fijos": "Se carga con el +, eligiendo Fijo."
- [ ] **Step 4:** `npm run check`. Expected: código 0.
- [ ] **Step 5:** commit.

## Al terminar

1. `npm run api:serve` y `npm run api:smoke`: la función arranca en Deno. Huella igual a la del APK.
2. Subir la rama, abrir el PR, GitHub en verde.
3. Con tu OK: `npx supabase db push --remote` (antes `--dry-run`), desplegar `api` y `delete-account`, mergear y publicar la actualización.
