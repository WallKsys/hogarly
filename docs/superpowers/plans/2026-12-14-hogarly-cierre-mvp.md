# Cierre del MVP: errores, ayuda por pantalla y guía inicial — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que ninguna falla quede muda y que la app se explique sola, sin leer "Cómo funciona".

**Architecture:** Un componente `Problem` para las pantallas completas de error; el resto reusa `QueryStatus` y `Screen`. La ayuda es contenido en `src/i18n` más un botón en el encabezado de cada pantalla; la guía inicial son las mismas hojas, encadenadas.

**Tech Stack:** Expo Router, React Native, TanStack Query, AsyncStorage, Jest con React Native Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-14-hogarly-cierre-mvp-design.md`

## Global Constraints

- Sin librerías nativas, sin migraciones, sin cambios en `api` ni en `scripts` de `package.json`: todo sale por `eas update`.
- Textos en español con voseo, en `src/i18n`. Commits en español.
- Capas (`architecture.test.ts`): `app` → `features` → (`ui`, `lib`, `offline`, `i18n`) → `contract` → `domain`.
- Trabajar en el worktree `../hogarly-cierre` (`npm ci` la primera vez). Otro agente usa el repo principal y la base local: no correr `db:reset` sin preguntar.
- Tres entregas, una rama y un PR cada una: `cierre-mvp` (tareas 1-5), `ayuda-pantallas` (6-8), `guia-inicial` (9-10). Cada rama sale de `main` con la anterior mergeada.
- No publicar (`eas update`) ni mergear sin el OK del dueño.
- Pruebas de pantalla con `renderScreen` (`src/test/renderScreen.tsx`); de rutas, como `src/features/household/routing.test.tsx`.

## Review Focus

1. Cerrar sesión, salir del hogar o borrar la cuenta a propósito: no aparece "sesión venció" ni "ya no sos parte" (tareas 4 y 5).
2. Sin señal con el token vencido: la app abre como hoy, no dice que venció (tarea 4).
3. Abrir el **?** a mitad de un formulario: lo escrito sigue al cerrar (tarea 6).
4. Guía sin señal o antes de saber rol y saldos: espera, no muestra tarjetas de más ni de menos (tarea 10).
5. La pantalla que falla vuelve a fallar al reintentar: se sigue pudiendo ir a Inicio (tarea 1).

---

## Entrega 1: pantallas de error

### Task 1: Falla inesperada y dirección desconocida

**Files:**
- Create: `src/ui/Problem.tsx`, `app/+not-found.tsx`, `src/ui/Problem.test.tsx`, `src/features/household/problems.test.tsx`
- Modify: `app/_layout.tsx`, `src/i18n/es.ts`

**Interfaces — Produces:**
- `Problem({ title, detail, label, onPress, children }: { title: string; detail?: string; label: string; onPress: () => void; children?: ReactNode })`: `Screen` con el texto y un botón; `children` va debajo.
- `es.problem`:

```ts
problem: {
  crashTitle: 'Algo salió mal',
  crashDetail: 'Probá de nuevo. Lo que ya estaba guardado no se pierde.',
  home: 'Ir a Inicio',
  notFound: 'No encontramos esa pantalla',
  noSignal: 'No hay señal',
  loadFailed: 'No pudimos traer los datos',
  expiredTitle: 'Tu sesión venció',
  expiredDetail: 'Volvé a entrar. Lo que quedó sin enviar sigue guardado.',
  signInAgain: 'Volver a entrar',
  removedTitle: 'Ya no sos parte de este hogar',
  removedDetail: 'Alguien te sacó, o saliste desde otro celular.',
  carryOn: 'Seguir',
},
```

- [ ] **Step 1: Pruebas que fallan**
  - `Problem.test.tsx`, "muestra título, detalle y botón": `getByText('Algo salió mal')`, y al apretar `Reintentar` se llama `onPress` una vez.
  - `problems.test.tsx`, "una pantalla que rompe muestra la falla y deja ir a Inicio": `renderRouter` con `_layout` que re-exporta `ErrorBoundary` de `app/_layout`, una ruta que hace `throw new Error('x')`. Espera `es.problem.crashTitle`, `es.offline.retry` y `es.problem.home`; reintentar vuelve a mostrar la falla; `es.problem.home` lleva a `/`.
  - "una dirección desconocida ofrece Inicio": con `+not-found` registrado, navegar a `/no-existe` muestra `es.problem.notFound`.
- [ ] **Step 2:** `npx jest --selectProjects app Problem problems` → FAIL (no existen).
- [ ] **Step 3:** Implementar `Problem`; exportar desde `app/_layout.tsx` `ErrorBoundary({ retry }: ErrorBoundaryProps)` (de `expo-router`): `label` = `es.offline.retry`, y debajo `LinkButton` `es.problem.home` que hace `router.replace('/')` y después `retry()`. `app/+not-found.tsx`: `Problem` con `es.problem.home`.
- [ ] **Step 4:** Mismo comando → PASS.
- [ ] **Step 5:** Commit "Pantallas para una falla inesperada y una dirección desconocida".

### Task 2: Algo no carga: sin señal o falló

**Files:**
- Modify: `src/lib/api.ts`, `src/lib/api.test.ts`, `src/ui/QueryStatus.tsx`, `src/features/home/Home.tsx:126`
- Test: `src/ui/QueryStatus.test.tsx`

**Interfaces — Produces:**
- `isOffline(error: unknown): boolean` en `src/lib/api.ts`: `isNoSignal(error)`, o un objeto cuyo `message` contiene `Network request failed` o `Failed to fetch` (así llegan las lecturas de Supabase).
- `QueryStatus` recibe además `error`: `Pick<UseQueryResult, 'isError' | 'isFetching' | 'refetch' | 'error'>`.

- [ ] **Step 1: Pruebas que fallan**

```ts
expect(isOffline({ message: 'TypeError: Network request failed' })).toBe(true);
expect(isOffline(new ApiError('unexpected', { noSignal: true }))).toBe(true);
expect(isOffline({ message: 'permission denied', code: '42501' })).toBe(false);
expect(isOffline(null)).toBe(false);
```
  - `QueryStatus.test.tsx`: con error de red muestra `es.problem.noSignal`; con otro, `es.problem.loadFailed`; los dos con `es.offline.retry` que llama `refetch`.
- [ ] **Step 2:** `npx jest --selectProjects app api QueryStatus` → FAIL.
- [ ] **Step 3:** Implementar. En `Home`, la consulta compuesta pasa `error` de la primera que falló, prefiriendo una que no sea de red. Actualizar las pruebas que esperaban `es.offline.title` para un error que no es de red.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit "La espera distingue sin señal de una falla".

### Task 3: Algo que ya no existe

**Files:**
- Create: `src/ui/Gone.tsx`
- Modify: `app/configuracion/miembro/[id].tsx`, `src/features/payment-methods/MethodPage.tsx`, `app/configuracion/medio/[id]/tarjeta/[cardId].tsx`, `app/configuracion/medio/[id]/resumen/[statementId].tsx`, `src/features/balances/PairDetail.tsx`, `src/features/recurring/{ConfirmOccurrence,RecurringDetail}.tsx`, `src/features/expenses/ExpenseDetail.tsx`
- Test: `src/ui/Gone.test.tsx` y un caso en la prueba de cada pantalla

**Interfaces — Produces:** `Gone({ children }: { children: ReactNode })`: el texto (`Empty`) y un `Button` `es.nav.back` que hace `router.back()` o, sin historia, `router.replace('/')`. Va adentro del `Screen` de quien lo usa.

- [ ] **Step 1: Pruebas que fallan:** para miembro, medio, tarjeta, resumen, confirmar fijo, fijo, gasto y detalle de saldo, con un id que no está en lo leído: se ve el texto actual (`es.members.unavailable`, `es.recurring.gone`, `es.expenses.gone`) y el botón `es.nav.back`. Detalle de saldo con `otherId` que no es de nadie del hogar: `es.members.unavailable` (hoy muestra "ex miembro" sin saldo). Un ex miembro real sigue viéndose.
- [ ] **Step 2:** `npm test` → FAIL en los casos nuevos.
- [ ] **Step 3:** Reemplazar cada `Help`/`Empty` de "no está" por `Gone`. En `PairDetail`, "no es de nadie" se decide contra `people` (activos y ex miembros), después de que `members` cargó.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit "Lo que ya no existe lo dice y deja volver".

### Task 4: La sesión venció

**Files:**
- Create: `src/lib/intent.ts`, `src/features/auth/SessionExpired.tsx`, `src/features/auth/checkSession.ts`
- Modify: `src/features/auth/SessionProvider.tsx` (+ su prueba), `src/features/auth/api.ts`, `src/features/household/nextRoute.ts`, `app/_layout.tsx`, `src/features/household/routing.test.tsx`

**Interfaces — Produces:**
- `src/lib/intent.ts`: `startSigningOut(): void`, `signingOut(): boolean`, `doneSigningOut(): void`; `startLeavingHousehold(): void`, `leavingHousehold(): boolean`, `doneLeavingHousehold(): void`.
- `SessionStatus` suma `'expired'`; `Route` suma `'expired'`.
- `checkSessionIfRejected(error: unknown): void`: si es `ApiError` `unauthenticated` o un error con `code === 'PGRST301'`, llama `supabase.auth.refreshSession()`. Si el token ya no sirve, Supabase cierra la sesión solo y eso produce `'expired'`.

- [ ] **Step 1: Pruebas que fallan**
  - `SessionProvider.test.tsx`: "Supabase cierra la sesión sin que nadie lo pida → expired"; "cerrar sesión a propósito → signed-out"; "al abrir, `getSession` devuelve un error no reintentable → expired"; "error reintentable con sesión guardada → signed-in" (ya existe: no debe cambiar); "sin sesión y sin error → signed-out".
  - `routing.test.tsx`: con `status: 'expired'` se ve `es.problem.expiredTitle`; el botón `es.problem.signInAgain` llama `signInWithGoogle`.
- [ ] **Step 2:** `npx jest --selectProjects app SessionProvider routing` → FAIL.
- [ ] **Step 3:** `signOut()` de `features/auth/api` llama `startSigningOut()` antes de cerrar. `SessionProvider`: sesión nula después de `signed-in` y sin `signingOut()` → `expired`; al entrar, `doneSigningOut()`. `SessionExpired`: `Problem` que entra con `signInWithGoogle` y muestra `es.signIn.retry` si falla. En `app/_layout.tsx`, `expired` también borra la caché leída (la cola sin enviar no: solo la borra `wipe`), y `checkSessionIfRejected` se suma a `onError` de `QueryCache` y `MutationCache`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit "Si la sesión vence, lo dice y deja volver a entrar".

### Task 5: Ya no sos parte del hogar

**Files:**
- Modify: `app/_layout.tsx`, `app/configuracion/salir.tsx`, `app/configuracion/perfil.tsx` (borrar cuenta), `src/features/household/routing.test.tsx`

**Interfaces — Consumes:** `intent.ts` (tarea 4), `Problem` (tarea 1).

- [ ] **Step 1: Pruebas que fallan** en `routing.test.tsx`: "me sacan del hogar": `householdId` devuelve `'h1'` y después `null` → `es.problem.removedTitle`, y `es.problem.carryOn` lleva a lo de siempre (invitación o crear hogar). "salgo yo": con `startLeavingHousehold()` antes, va directo, sin el aviso.
- [ ] **Step 2:** `npx jest --selectProjects app routing` → FAIL.
- [ ] **Step 3:** En `Routes`, recordar el último hogar de esa persona (`userId`); si pasa de un id a `null` sin `leavingHousehold()`, mostrar `Problem` hasta `carryOn`. `salir.tsx` y borrar cuenta llaman `startLeavingHousehold()` antes de mandar y `doneLeavingHousehold()` si falla.
- [ ] **Step 4:** `npm run check` → PASS.
- [ ] **Step 5:** Commit, push y PR "Pantallas de error". Con el OK del dueño: comparar la huella con el APK y publicar (`docs/entornos.md`).

---

## Entrega 2: ayuda por pantalla

### Task 6: El contenido y el botón ?

**Files:**
- Create: `src/i18n/screenHelp.ts`, `src/features/help/ScreenHelp.tsx`, `src/features/help/ScreenHelp.test.tsx`
- Modify: `src/i18n/es.ts` (`info.screen: 'Ayuda de esta pantalla'`)

**Interfaces — Produces:**

```ts
export type ScreenId =
  | 'inicio' | 'gastos' | 'saldos' | 'analisis' | 'buscar' | 'sin-enviar'
  | 'cargar-gasto' | 'cargar-reintegro' | 'cargar-fijo' | 'gasto' | 'fijo' | 'confirmar-fijo' | 'saldo-detalle'
  | 'configuracion' | 'perfil' | 'miembros' | 'miembro' | 'reparto' | 'invitaciones' | 'periodo' | 'tope'
  | 'medios' | 'medio-nuevo' | 'medio' | 'medio-datos' | 'tarjeta' | 'resumen' | 'categorias' | 'salir'
  | 'crear-hogar' | 'crear-periodo' | 'crear-miembros' | 'invitacion';
export type Only = 'admin' | 'settlement';
export type ScreenHelpEntry = { title: string; intro: string; items: { label: string; text: string; only?: Only }[] };
export const screenHelp: Record<ScreenId, ScreenHelpEntry>;
```
- `ScreenHelp({ id, onHero }: { id: ScreenId; onHero?: boolean })`: botón **?** (48×48, etiqueta `es.info.screen`) que abre una `Sheet` con `intro` y cada `label`/`text`. `onHero` usa `colors.onHero`.

Regla de contenido: `intro` dice qué se hace ahí; un ítem por cada campo, número, botón o gesto que la pantalla muestra, leyendo su código. Incluir monedas, categorías, editar y borrar, salir del hogar y borrar la cuenta donde corresponden. No prometer nada que la app no haga.

- [ ] **Step 1: Pruebas que fallan**
  - "toda entrada tiene título, intro y al menos un ítem".
  - "abre y cierra la hoja con el texto de la pantalla".
  - "un ítem `admin` no lo ve quien no administra; uno `settlement` no aparece sin saldos".
  - "antes de abrir no lee nada": `fetchMembers` sin llamadas.
  - "lo escrito en un campo sigue después de abrir y cerrar".
- [ ] **Step 2:** `npx jest --selectProjects app ScreenHelp` → FAIL.
- [ ] **Step 3:** Implementar. El filtro por rol y saldos vive en el contenido de la hoja (solo se monta abierta), con `useMembers` y `fetchSettlement`; mientras no se sabe, el ítem con `only` no se muestra. Las pantallas sin hogar (`crear-*`, `invitacion`) no tienen ítems `only`.
- [ ] **Step 4:** Mismo comando → PASS.
- [ ] **Step 5:** Commit "Ayuda por pantalla: contenido y botón".

### Task 7: El ? en todas las pantallas

**Files:**
- Modify: las pantallas de `app/` y `src/features/` que dibujan `Screen` o `Hero`
- Create: `src/features/help/coverage.test.ts`

- [ ] **Step 1: Prueba que falla** (`coverage.test.ts`, lee archivos con `node:fs`):
  - cada archivo de ruta en `app/` figura en `ROUTE_HELP: Record<string, ScreenId[] | null>` de la prueba; `null` solo para `_layout`, `+not-found`, `(auth)/ingresar`, `(tabs)/nuevo`, `configuracion/ayuda/*` y `configuracion/acerca`;
  - cada `ScreenId` de `screenHelp` aparece usado como `'<id>'` junto a `ScreenHelp` en algún archivo de `app/` o `src/features/`.
- [ ] **Step 2:** `npx jest --selectProjects app coverage` → FAIL.
- [ ] **Step 3:** Poner `ScreenHelp` en `action` de cada `Screen` (junto a la acción que ya haya) y de cada `Hero` (con `onHero`; en Inicio, a la izquierda del engranaje). En pantallas con espera o error, también. Las `InfoButton` que estaban en el encabezado (`no-enviados`, `BudgetForm`, `gasto` al editar, `RefundForm` vinculado) se borran y su texto pasa a ser un ítem; las de los campos se quedan.
- [ ] **Step 4:** `npm test` → PASS (ajustar las pruebas que buscaban esas ⓘ, `src/test/info.ts`).
- [ ] **Step 5:** Commit "Cada pantalla tiene su ayuda".

### Task 8: "Cómo funciona" al día

**Files:**
- Modify: `src/i18n/guide.ts`, `src/features/help/guide.test.tsx`

- [ ] **Step 1: Prueba que falla:** ningún párrafo dice `las compras ya cargadas no cambian de resumen`; el tema `tarjetas` contiene "Corregir un cierre mueve las compras que quedan entre la fecha anterior y la nueva, con sus cuotas."
- [ ] **Step 2:** `npx jest --selectProjects app guide` → FAIL.
- [ ] **Step 3:** Corregir esa frase. Revisar cada párrafo contra el código; en particular el tema `tope` ("ámbar desde el 75 %") contra `budgetSummary` y los porcentajes editables. Anotar en el PR cada frase cambiada.
- [ ] **Step 4:** `npm run check` → PASS.
- [ ] **Step 5:** Commit, push y PR "Ayuda por pantalla".

---

## Entrega 3: guía inicial

### Task 9: Las tarjetas

**Files:**
- Create: `src/i18n/tour.ts`, `src/features/help/Tour.tsx`, `src/features/help/tourSeen.ts`, `src/features/help/Tour.test.tsx`
- Modify: `src/i18n/es.ts` (`tour: { next: 'Seguir', skip: 'Saltar', done: 'Listo', again: 'Ver la guía', step: (n, total) => `Paso ${n} de ${total}` }`)

**Interfaces — Produces:**
- `export type TourCard = { id: string; title: string; paragraphs: string[]; only?: Only }` y `export const tour: readonly TourCard[]`, con estos ids y en este orden: `hogar`, `armar` (`admin`), `medios`, `tarjetas`, `cargar`, `alcance`, `fijos`, `reintegros`, `saldos` (`settlement`), `antes`. Qué explica cada una: la tabla del diseño.
- `cardsFor({ admin, settlement }: { admin: boolean; settlement: boolean }): TourCard[]` en `tour.ts`.
- `Tour({ cards, onClose }: { cards: TourCard[]; onClose: () => void })`: una `Sheet` con la tarjeta, puntos de avance (etiqueta `es.tour.step`), `es.tour.next` / `es.tour.done` y `es.tour.skip`; cerrar la hoja es saltar.
- `tourSeen.ts`: `wasTourSeen(userId: string): Promise<boolean>` y `markTourSeen(userId: string): Promise<void>`, clave `hogarly-tour:<userId>`. Si no se puede leer, devuelve `true`.

- [ ] **Step 1: Pruebas que fallan**

```ts
expect(cardsFor({ admin: true, settlement: true })).toHaveLength(10);
expect(cardsFor({ admin: false, settlement: true }).map((c) => c.id)).not.toContain('armar');
expect(cardsFor({ admin: true, settlement: false }).map((c) => c.id)).not.toContain('saldos');
```
  - "Seguir avanza y la última dice Listo"; "Saltar y la cruz llaman `onClose` una vez".
  - "`wasTourSeen` es falso hasta `markTourSeen`, y es por persona".
- [ ] **Step 2:** `npx jest --selectProjects app Tour` → FAIL.
- [ ] **Step 3:** Implementar. Cada tarjeta: 2 o 3 frases, con ejemplo donde ayude (gasto contra fijo).
- [ ] **Step 4:** Mismo comando → PASS.
- [ ] **Step 5:** Commit "Guía inicial: tarjetas y memoria de vista".

### Task 10: Cuándo aparece

**Files:**
- Create: `src/features/help/TourGate.tsx`, `src/features/help/TourGate.test.tsx`
- Modify: `app/(tabs)/index.tsx`, `app/configuracion/index.tsx`, `src/features/household/routing.test.tsx`

**Interfaces — Consumes:** `Tour`, `cardsFor`, `wasTourSeen`, `markTourSeen` (tarea 9).
**Produces:** `TourGate()`: sin props; decide solo si mostrar `Tour`.

- [ ] **Step 1: Pruebas que fallan**
  - "se abre la primera vez y no la segunda" (cerrar, volver a montar).
  - "no se abre hasta saber rol y saldos": con `fetchSettlement` sin resolver, no hay hoja.
  - "con error al leerlos no se abre ni se marca vista".
  - "a quien fue invitado y no administra no le muestra `armar`".
  - Configuración: la fila `es.tour.again` la abre aunque ya esté vista.
- [ ] **Step 2:** `npx jest --selectProjects app TourGate` → FAIL.
- [ ] **Step 3:** `TourGate` usa `useSession`, `useMembers` y `settlementKey`; marca vista al cerrar. Va en la ruta `app/(tabs)/index.tsx`, no en `Home`, para no tocar sus pruebas. `routing.test.tsx` simula `tourSeen` como vista. En Configuración, la fila va en el grupo Ayuda.
- [ ] **Step 4:** `npm run check` → PASS.
- [ ] **Step 5:** Commit, push y PR "Guía inicial". Con el OK del dueño, publicar y probar en los dos celulares: claro, oscuro y letra grande.
