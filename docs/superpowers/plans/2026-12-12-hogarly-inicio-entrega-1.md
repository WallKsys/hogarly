# Inicio, entrega 1: resumen y tope. Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Inicio muestra cómo viene el gasto común contra el tope, y quien administra puede poner el tope.

**Architecture:** La cuenta es una función pura en `src/domain/budget.ts` sobre lo que el celular ya puede leer. Sin migración ni cambios en `api` (`setBudget` ya está publicada). Va como actualización a distancia.

**Tech Stack:** Expo / React Native, TanStack Query, Supabase (lectura con RLS), Jest.

**Spec:** `docs/superpowers/specs/2026-12-12-hogarly-inicio-design.md`

## Global Constraints

- Sin migraciones, sin cambios en `supabase/functions/api/ops`, sin librerías nuevas, sin tocar `scripts` de `package.json`. La huella sigue siendo la del APK.
- Montos enteros en la unidad mínima; nunca se suman dos monedas.
- Colores solo del tema (`hero`, `heroWarn`, `heroOver`, `onHero`).
- El tope cuenta **solo gasto común** del período en curso, en la moneda del tope; los reintegros restan.
- Color por lo gastado: verde, ámbar desde el primer umbral (75), rojo desde el 100 %.
- Umbrales por defecto `[75, 90, 100]`.
- Textos en español, en `src/i18n/es.ts`.

## Review Focus

1. Abrir sin señal: se ve lo último leído, sin `NaN` ni secciones rotas. (Tarea 2)
2. Tope en una moneda distinta de la del hogar o sin decimales: cada importe en su formato. (Tarea 1)
3. Período recién empezado, sin movimientos: "te quedan" el tope entero y sin secciones vacías. (Tarea 5)
4. Otro celular cambia el tope: Inicio se relee solo. (Tarea 2)
5. Importes muy grandes o letra grande: el número del bloque no se corta. (Tarea 3)

---

### Task 1: La cuenta del tope

**Files:**
- Create: `src/domain/budget.ts`, `src/domain/budget.test.ts`

**Interfaces:**
- Produces:

```ts
export type Budget = { amountMinor: number; currencyCode: string; thresholds: number[] };
export type Spending = { amountMinor: number; currencyCode: string; scope: 'common' | 'partial' | 'personal' };
export type BudgetSummary = {
  currencyCode: string; spentMinor: number; committedMinor: number;
  leftMinor: number;      // tope − gastado − fijos, nunca negativo
  overMinor: number;      // gastado − tope si ya se pasó, si no 0
  willOverMinor: number;  // gastado + fijos − tope si todavía no se pasó, si no 0
  spentShare: number; committedShare: number; // 0..1, juntas no pasan de 1
  tone: 'ok' | 'warn' | 'over';
  others: { currencyCode: string; spentMinor: number }[]; // por código; sin las que dan 0
};
export function budgetSummary(input: { budget: Budget | null; homeCurrency: string; spent: Spending[]; pending: Spending[] }): BudgetSummary;
export const DEFAULT_THRESHOLDS: number[]; // [75, 90, 100]
```

Sin tope: `currencyCode = homeCurrency`, `tone: 'ok'`, todo lo del tope en 0.

- [ ] **Step 1: Pruebas**, una por fila de la tabla del diseño, con tope 1000: (620, 210) → `ok`, `leftMinor` 170, shares 0,62 y 0,21; 750 → `warn`; 749 → `ok`; 1000 → `over`, `leftMinor` 0, `overMinor` 0; 1070 → `overMinor` 70, `spentShare` 1; (800, 300) → `warn`, `willOverMinor` 100, shares 0,8 y 0,2; gastado −200 → `spentShare` 0, `leftMinor` 1200; sin tope con gastado 500; solo USD con tope en ARS → 0 y `others: [USD]`. Además: `partial` y `personal` no cuentan; fijos en otra moneda no entran en `committedMinor`; umbral propio `[50]` → 500 es `warn`.
- [ ] **Step 2: Run** `npx jest --selectProjects app budget` → FAIL (no existe el módulo).
- [ ] **Step 3: Implementar.** El tono se decide con enteros: `spent * 100 >= tope * umbralMenor`.
- [ ] **Step 4: Run** lo mismo → PASS.
- [ ] **Step 5: Commit** — `feat: cuenta del tope`

### Task 2: Las lecturas

**Files:**
- Create: `src/features/home/api.ts`, `src/features/home/api.test.ts`
- Modify: `src/features/expenses/api.ts` (`HouseholdInfo.name?: string`, leído de `households`), `src/lib/realtime.ts`, `src/offline/persist.ts` y sus pruebas
- Test: `supabase/functions/api/fiveHouseholdsBalances.test.ts`

**Interfaces:**
- Consumes: `Budget`, `Spending`, `DEFAULT_THRESHOLDS`.
- Produces:

```ts
export const budgetKey = (userId: string | null) => ['budget', userId] as const;
export function fetchBudget(): Promise<Budget | null>;               // budget_configs, maybeSingle
export function saveBudget(input: Input<'setBudget'>): Promise<void>;
export const upcomingKey = (userId: string | null, cycleIds: string[]) => ['expenses', userId, 'upcoming', cycleIds] as const;
export function fetchUpcoming(cycleIds: string[]): Promise<(Spending & { cycleId: string })[]>; // común, sin borrados
export type DueStatement = { id: string; methodId: string; closesOn: string };
export const dueStatementsKey = (userId: string | null, today: string) => ['statements', 'due', userId, today] as const;
export function fetchDueStatements(today: string): Promise<DueStatement[]>; // estimated, closes_on <= today; el más reciente de cada medio
```

- [ ] **Step 1: Pruebas.** Cada lectura arma el filtro dicho y mapea los nombres; `fetchDueStatements` deja uno por medio (el de cierre más reciente). `TABLE_QUERIES.budget_configs` es `['budget']`. `PERSISTED_KEYS` suma `budget`, `cycles`, `expenses`, `occurrences`, `recurring`. En los cinco hogares: el gasto común por período y moneda que ve cada miembro (consulta como `authenticated`) es el mismo para todos.
- [ ] **Step 2: Run** `npx jest --selectProjects app home realtime persist && npm run test:api` → FAIL salvo la de los cinco hogares, que debe PASAR (comprueba un supuesto del diseño; si falla, parar y revisar el enfoque).
- [ ] **Step 3: Implementar.** No subir `CACHE_VERSION`: ninguna forma guardada cambia de manera incompatible.
- [ ] **Step 4: Run** lo mismo → PASS.
- [ ] **Step 5: Commit** — `feat: lecturas de Inicio`

### Task 3: El bloque del tope

**Files:**
- Create: `src/features/home/BudgetHero.tsx`, `src/features/home/BudgetHero.test.tsx`
- Modify: `src/ui/Hero.tsx`, `src/i18n/es.ts`

**Interfaces:**
- Consumes: `BudgetSummary`.
- Produces: `Hero` suma `tone?: 'ok' | 'warn' | 'over'` y `children?: ReactNode` (debajo de `caption`). `BudgetHero({ title, summary, totalMinor, periodEnd, action }: { title: string; summary: BudgetSummary; totalMinor: number | null; periodEnd: LocalDate; action: ReactNode })`.

Disposición (maqueta `estilo-verde.html`): nombre y engranaje; número; "te quedan hasta el 24 dic"; barra (alto 10, radio 6, riel blanco al 22 %, gastado blanco, fijos blanco al 45 % con 2 de separación); renglón "Gastado X … Tope Y"; "Fijos sin confirmar Z" si hay; un renglón por cada otra moneda.

| Situación | Número | Frase |
|---|---|---|
| queda | `leftMinor` | "te quedan hasta el {fecha}" |
| `overMinor > 0` | `overMinor` | "te pasaste" |
| `willOverMinor > 0` | `willOverMinor` | "con los fijos te pasás" |
| sin tope (`totalMinor` null) | `spentMinor` | "gastado en este período" |

- [ ] **Step 1: Pruebas.** Cada fila muestra su número y frase; el fondo es `hero`, `heroWarn` o `heroOver` según `tone`; la barra tiene `accessibilityLabel` con los dos porcentajes y sin tope no se dibuja; el número usa `maxFontSizeMultiplier` y `adjustsFontSizeToFit`.
- [ ] **Step 2: Run** `npx jest --selectProjects app BudgetHero` → FAIL.
- [ ] **Step 3: Implementar.** La barra es de `View`s con `flex` por tramo.
- [ ] **Step 4: Run** `npx jest --selectProjects app && npm run typecheck` → PASS.
- [ ] **Step 5: Commit** — `feat: bloque del tope con su barra`

### Task 4: Poner el tope

**Files:**
- Create: `app/configuracion/tope.tsx`, `src/features/home/BudgetForm.tsx`
- Modify: `app/configuracion/index.tsx`, `src/i18n/es.ts`
- Test: `src/features/household/settings.test.tsx`

**Interfaces:**
- Consumes: `fetchBudget`, `saveBudget`, `CurrencyAmountField`.
- Produces: ruta `/configuracion/tope`; fila "Tope" en "El hogar", solo administradores.

- [ ] **Step 1: Pruebas.** Un miembro no ve la fila. Sin tope: moneda del hogar, Guardar apagado hasta un monto válido, y manda `{ amountMinor, currencyCode, thresholds: [75,90,100] }`. Con tope: muestra monto y moneda, manda los umbrales que tenía; cambiar de moneda vacía el monto y volver lo repone; un error de `api` se ve y lo escrito sigue.
- [ ] **Step 2: Run** `npx jest --selectProjects app settings` → FAIL.
- [ ] **Step 3: Implementar**, con `useSave` y volviendo atrás al guardar.
- [ ] **Step 4: Run** `npx jest --selectProjects app && npm run typecheck` → PASS.
- [ ] **Step 5: Commit** — `feat: poner el tope`

### Task 5: La pantalla

**Files:**
- Create: `src/features/home/{Home.tsx,Home.test.tsx}`, `src/features/expenses/ExpenseRow.tsx`
- Modify: `app/(tabs)/index.tsx` (solo devuelve `Home`), `src/features/expenses/ExpenseList.tsx` (usa `ExpenseRow`), `src/features/household/{api.ts,routing.test.tsx}`, `src/i18n/{es.ts,format.ts}` y la prueba de `format`

**Interfaces:**
- Consumes: todo lo anterior, `PaymentCard`, `useSyncRecurring`, `fetchExpenses`, `fetchCycles`, `fetchOccurrences`, `fetchRecurring`, `fetchPayments`, `fetchSettlement`, `fetchBalances`, `useRoster`.
- Produces: `ExpenseRow({ expense, category, detail })`; `formatShortMoney(minor: number, currencyCode: string): string`.

`formatShortMoney`: menos de mil, sin decimales ("ARS 950"); desde mil, "ARS 9,5 mil" y "ARS 210 mil" (un decimal solo por debajo de diez, sin ",0"); desde un millón, "ARS 1,3 M". Lo que redondearía a "1.000 mil" es "1 M".

Orden y condiciones:
1. `OutboxBanner`.
2. Pagos `pending` para los que `paymentActions` incluye `confirm`: `PaymentCard`.
3. Resúmenes por confirmar, solo de medios con `canManage(payerId, me, members)`: fila que abre `/configuracion/medio/{methodId}/resumen/{id}`.
4. Saldo propio, una fila por persona y moneda con deuda ("Beto te debe", "Le debés a Ana"), que abre `/saldos/[otherId]`; solo si el hogar divide.
5. "Lo que viene": hasta tres períodos con `seq` mayor al actual, en columnas, con el día en que empiezan y `formatShortMoney` por moneda ("—" si uno está vacío); si todos están vacíos no hay sección.
6. "Últimos movimientos": los primeros cinco del período en curso, con "quién pagó · hoy/ayer/fecha"; "Ver todos" lleva a `/gastos`. Sin ninguno: `es.expenses.empty`.

Desaparecen la lista de miembros, "Administrás este hogar", "Cerrar sesión" y `fetchHouseholdSummary`.

- [ ] **Step 1: Pruebas.** Cada punto de la lista, presente y ausente; el bloque suma solo lo común del período en curso y cuenta como fijos solo los `pending` de fijos comunes; período sin movimientos → "te quedan" el tope entero; se llama a `syncRecurring`; si la lectura del hogar falla, se puede reintentar. `routing.test` sigue pasando.
- [ ] **Step 2: Run** `npx jest --selectProjects app Home routing format expenses` → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Run** `npx jest --selectProjects app && npm run typecheck` → PASS.
- [ ] **Step 5: Commit** — `feat: Inicio con resumen del período`

### Task 6: Cómo publicar y probar

**Files:**
- Modify: `docs/entornos.md`

- [ ] **Step 1:** Sección "Inicio, entrega 1: cómo publicarla y probarla": huella igual a la del APK, `eas update` (sin base ni `api`), y tabla de prueba en el celular (poner un tope chico, ver verde, ámbar y rojo, gasto en otra moneda, miembro sin la fila, sin señal), borrando al final lo cargado.
- [ ] **Step 2: Run** `npm run check` → código 0; `npx expo-updates fingerprint:generate --platform android` → el mismo `hash` que el APK.
- [ ] **Step 3: Commit** — `docs: publicar Inicio, entrega 1`
