# Fronteras verificadas, etapa 2: ordenar el servidor. Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Los pasos usan `- [ ]`.

**Goal:** las reglas mezcladas con SQL en `ops/` pasan a `src/domain` con sus pruebas, y los helpers genéricos a un módulo propio. La función se comporta igual.

**Architecture:** cada operación sigue leyendo y escribiendo como hoy; lo que decide con esos datos pasa a una función pura que los recibe.

**Spec:** `docs/superpowers/specs/2026-12-13-hogarly-fronteras-design.md` (etapa 2)

## Global Constraints

- Mismos errores, en el mismo orden, y las mismas consultas. Sin migraciones ni cambios en `src/contract`.
- Las pruebas existentes no cambian lo que comprueban.
- `src/domain` no importa nada de afuera (`architecture.test.ts`), y sus imports llevan `.ts`: la función corre en Deno.
- Sin dependencias ni scripts nuevos en `package.json`.
- Desplegar la función y mergear se consultan.
- Commits en español, con `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

- Un pedido con dos problemas a la vez devuelve el mismo error que antes.
- Un medio cuyo pagador ya salió del hogar sigue dando `payer_invalid`, también en una compra cargada sin señal.
- Un fijo con reparto propio de alguien que salió reparte entre quienes quedan.
- La función arranca en Deno: un import sin `.ts` pasa en Jest y falla publicado.

## Qué se mueve

| Regla | Hoy | Por qué se mueve |
|---|---|---|
| Quién pagó | `createPurchase`, `createRefund`, `saveRecurring` | repetida |
| Quién puede editar lo cargado | `mustEdit`, `deletePurchase`, `saveRecurring`, `mustEditRecurring` | repetida |
| El reparto de una compra | `planSplit` | decide con varios datos |
| El reparto de un fijo cuando alguien salió | `splitOf` | decide con varios datos |
| Desde cuándo puede empezar un fijo | `saveRecurring` | decide con varios datos |

El resto se queda: existencia, versión, comparaciones de una línea y lo que ya delega en `domain` (saldos al salir, pagos, cambios de reparto). El reparto de un fijo no estaba entre las candidatas del diseño; entra porque cumple el criterio.

---

### Task 1: Módulo compartido de `ops/`

**Files:**
- Create: `supabase/functions/api/ops/shared.ts`
- Modify: `ops/{purchases,members,statements,access,recurring,payments,budget}.ts` y los que importen lo movido, pruebas incluidas

**Interfaces:**
- Produces: `checkCurrency(code: string | undefined): void`, `householdToday(ctx: Ctx, householdId: string): Promise<LocalDate>`, `householdMembers(tx, householdId)`, `type Row = Member & { active: boolean }`, todos en `./shared.ts`.

- [ ] **Step 1:** mover las cuatro definiciones sin tocar su cuerpo y actualizar los imports (sin reexportar desde el lugar viejo).
- [ ] **Step 2:** `npm run typecheck && npm run test:api`. Expected: código 0, 505 pruebas.
- [ ] **Step 3:** commit.

### Task 2: Quién pagó y quién puede editar

**Files:**
- Modify: `src/domain/purchase.ts`, `src/domain/permissions.ts`, sus `.test.ts`, `ops/purchases.ts`, `ops/recurring.ts`, `ops/purchases.test.ts`

**Interfaces:**
- Produces: `payerFor({ methodPayerId: string | null, chosenId: string | undefined, callerId: string, members: { id: string; active: boolean }[] }): string`, lanza `rule` / `payer_invalid`.
- Produces: `canEditRecord(members: Member[], callerId: string, createdById: string, scope: Scope): boolean`.

- [ ] **Step 1:** antes de tocar nada, una prueba de `api` en `purchases.test.ts`: compra con pagador inválido y reparto inválido a la vez → `payer_invalid`. Expected: pasa con el código de hoy (fija el orden).
- [ ] **Step 2:** pruebas sin base:
  - `payerFor`: medio con pagador `ana`, sin elegir o eligiendo `ana` → `'ana'`; eligiendo `beto` → lanza. Sin pagador, eligiendo `caro` → `'caro'`; sin elegir → quien carga. Pagador del medio inactivo → lanza. Elegido que no es del hogar → lanza.
  - `canEditRecord`: con el autor entre los miembros, da lo mismo que `canEditExpense` (un caso `true` y uno `false`); autor que no está → `false`.
- [ ] **Step 3:** `npx jest "purchase|permissions" --selectProjects app`. Expected: fallan las nuevas (no existen las funciones).
- [ ] **Step 4:** implementar y usar en los siete lugares de la tabla; `mustEdit` y `mustEditRecurring` quedan como envoltorios que lanzan `no_permission`.
- [ ] **Step 5:** `npm run check`. Expected: código 0.
- [ ] **Step 6:** commit.

### Task 3: El reparto

**Files:**
- Modify: `src/domain/expenseSplit.ts`, `expenseSplit.test.ts`, `ops/purchases.ts`, `ops/recurring.ts`

**Interfaces:**
- Produces:
  ```ts
  type SplitChoice =
    | { scope: 'common'; basis: SplitBasis }
    | { scope: 'partial'; basis: SplitBasis; parts: Part[] }
    | { scope: 'personal'; memberId: string };
  type SplitPerson = { id: string; active: boolean; kind: Member['kind']; weight: number; visibility: 'open' | 'private' };
  type SplitPlan = { scope: Scope; basis: SplitBasis; parts: Part[]; visibility: 'open' | 'private' };
  splitPlan(choice: SplitChoice, members: SplitPerson[]): SplitPlan   // lanza rule / split_invalid
  survivingParts(basis: SplitBasis, saved: { memberId: string; weight: number }[], activeIds: ReadonlySet<string>): Part[]
  ```

- [ ] **Step 1:** pruebas de `splitPlan`:
  - común en partes iguales: entran las personas activas, no el fondo ni quien salió, con `value` 1
  - común en porcentajes con pesos 60 y 40: `6000` y `4000`
  - común con alguien de peso 0: figura con 0 y no cambia la visibilidad
  - personal: `basis: 'equal'`, `[{ memberId, value: 1 }]`
  - lanza con: persona repetida, persona que salió, el fondo, y partes iguales con `value` 2
- [ ] **Step 2:** pruebas de `survivingParts`: nadie salió, porcentajes 50 y 50 → `5000`, `5000`; partes iguales con uno afuera → solo los activos con 1; porcentajes 50/30/20 sin el de 20 → `6250`, `3750`; salieron todos → las guardadas.
- [ ] **Step 3:** `npx jest expenseSplit --selectProjects app`. Expected: fallan las nuevas.
- [ ] **Step 4:** implementar. `planSplit` de `ops` queda leyendo miembros, visibilidades y (solo si es común) `split_basis`, y llama a `splitPlan`; `splitOf` usa `survivingParts`.
- [ ] **Step 5:** `npm run check`. Expected: código 0.
- [ ] **Step 6:** commit.

### Task 4: Inicio de un fijo

**Files:**
- Modify: `src/domain/recurring.ts`, `recurring.test.ts`, `ops/recurring.ts`

**Interfaces:**
- Produces: `startAllowed(startsOn: LocalDate, { currentStartsOn, today }: { currentStartsOn: LocalDate; today: LocalDate }): boolean`; `MAX_AHEAD_DAYS = 366` pasa con ella.

- [ ] **Step 1:** con período desde `2026-12-01` y hoy `2026-12-13`: `2026-11-30` no, `2026-12-01` sí, `2027-12-14` sí, `2027-12-15` no.
- [ ] **Step 2:** `npx jest "domain/recurring" --selectProjects app`. Expected: falla.
- [ ] **Step 3:** implementar; `saveRecurring` conserva la condición de cuándo comprobarlo y lanza `date_too_far`.
- [ ] **Step 4:** `npm run check`. Expected: código 0.
- [ ] **Step 5:** commit.

## Al terminar

1. `npm run api:serve` en segundo plano y `npm run api:smoke`. Expected: pasa; comprueba que la función arranca en Deno.
2. Subir la rama, abrir el PR y esperar las pruebas de GitHub en verde.
3. Con tu OK: mergear y `npx supabase functions deploy api --remote --yes` desde `main`. La app no cambia: no hay actualización que publicar.
4. Tu turno: `npm run api:smoke:remote` (pide las claves del panel) y cargar un gasto y un fijo desde el teléfono.
