# Hogarly, fase 3b, entrega 4: cola sin señal — Plan de implementación

> **Para quien lo ejecute:** modo nativo (`superpowers:executing-plans`), todo inline, sin subagentes. **Parar y avisar al dueño solo al terminar la entrega**, no por tarea. Los pasos usan casillas `- [ ]`.

**Goal:** Poder cargar compras nuevas (con cuotas) sin señal: quedan guardados en el celular, se envían solos en orden cuando vuelve la señal y llegan una sola vez; lo que la base rechaza queda en "No enviados" con el motivo, sin frenar a los demás.

**Architecture:** Sin migración. Los reintegros quedan fuera de esta entrega (decisión del dueño, 2026-12-12): sin señal avisan que necesitan conexión. En `api`, `createPurchase` acepta `offline: true` y entonces no rechazan medios, tarjetas ni categorías **archivados** (el spec lo pide). En la app, una cola por persona (`src/offline/`) guardada en `AsyncStorage` (ya es dependencia nativa: no hace falta recompilar nada nativo, y es una lista chica; el spec proponía `expo-sqlite` y dejó la elección para este plan). Todo gasto nuevo pasa por la cola: se guarda con su id, se intenta enviar al instante y, si no hay señal, queda esperando. Para que el formulario funcione sin señal, las cinco lecturas que usa se guardan en el celular (caché persistente de TanStack Query) y la sesión guardada alcanza para abrir la app sin señal. Las reglas de la cola son funciones puras en `src/domain/outbox.ts`.

**Tech Stack:** el de la entrega 1, más `@tanstack/react-query-persist-client` y `@tanstack/query-async-storage-persister` (JS puro, misma versión menor que `@tanstack/react-query`).

**Spec:** `docs/superpowers/specs/2026-12-02-hogarly-design.md` (sección 8, "Sin señal") y `docs/superpowers/specs/2026-12-03-hogarly-ajuste-d.md` (id del celular, validación de la entrada, cambios incompatibles = otra operación). Planes anteriores: `docs/superpowers/plans/2026-12-09-hogarly-fase-3b.md` (entrega 1, de donde sale todo lo que se reutiliza), `...-entrega-2.md`, `...-entrega-3.md`.

## Global Constraints

- Las de la entrega 1 (agnóstico, plata en unidad mínima, sin fechas futuras con la zona del hogar, id generado por el celular, textos en `src/i18n/es.ts`, imports con `.ts` en `src/domain`).
- **Solo compras nuevas** (`createPurchase`, con sus cuotas); lo demás necesita conexión, también los reintegros (el spec los incluía; el dueño los dejó afuera).
- **Se envía la intención, no los montos repartidos** (la entrada de siempre); la fecha elegida se conserva. Reenviar el mismo id no duplica (ya lo garantiza `api`).
- **En orden**, uno por vez. Un rechazo definitivo pasa a "No enviados" con su motivo y **no frena** a los demás; la falta de señal **sí frena** el resto sin marcar nada como rechazado.
- **Archivados mientras tanto:** con `offline: true` se aceptan medio, tarjeta y categoría archivados; siguen siendo `not_found` los que no existen o son de otro hogar.
- **Cerrar sesión con gastos sin enviar** pide confirmación y después borra la cola y los datos guardados de lectura. Si cerrar la sesión falla, no se borra nada.
- **Una cola por persona:** su clave lleva el id de usuario; quien entra después en el mismo celular no la ve ni la envía.
- **Cambio de contrato compatible:** el campo nuevo es opcional; las apps viejas siguen funcionando.
- Rama: `fase-3b-cola`. Commits en español con `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Comandos y avisos del Docker: los de la entrega 1.

## Review Focus

1. **Reenvío:** respuesta perdida, app cerrada a mitad del envío o dos disparadores a la vez (abrir la app + temporizador) → el gasto llega **una sola vez**. — Tareas 3 y 4.
2. **Rechazado en el medio de la cola** no frena a los siguientes y mantiene el orden; **sin señal en el medio** frena el resto y no marca nada como rechazado. — Tareas 1 y 4.
3. **Archivado mientras tanto** se acepta; un medio inexistente o de otro hogar sigue rechazándose. — Tarea 2.
4. **"Hoy" sin señal** con la lectura guardada de ayer: la fecha "Hoy" es la de hoy en la zona del hogar, no la guardada. — Tarea 5.
5. **Sesión y datos locales:** cerrar sesión con pendientes pide confirmación y borra todo; otra persona en el mismo celular no ve ni envía la cola ajena; una cola con formato desconocido no rompe la app. — Tareas 1, 7 y 8.

## Estructura de archivos

- `src/domain/outbox.ts` (nuevo): tipos y reglas puras de la cola. `src/domain/api/purchases.ts`: campo `offline` en `createPurchase`.
- `supabase/functions/api/ops/purchases.ts`: archivados aceptados con `offline`.
- `src/lib/api.ts`: marca "sin señal" en los errores y su texto (`es.errors.noSignal`).
- `src/offline/storage.ts`, `store.ts`, `OutboxProvider.tsx`, `persist.ts` (nuevos): guardado, envío en orden, contexto de React, caché de lectura.
- `src/features/expenses/` (`PurchaseForm`, `Saved`, `DateChoice`, `api`): la compra usa la cola y el reintegro no cambia; `src/features/outbox/` (nuevo): banner y pantalla "No enviados"; `app/no-enviados.tsx` (nuevo).
- `src/features/auth/SignOutButton.tsx`, `SessionProvider.tsx`: confirmación y borrado; abrir sin señal.

---

### Task 1: Dominio — `outbox.ts` y el campo `offline`

**Files:** Create `src/domain/outbox.ts`, `src/domain/outbox.test.ts`; Modify `src/domain/api/purchases.ts` (+ `purchases.test.ts`).

**Interfaces:**
- Produces (contrato): `createPurchase` acepta `offline: z.boolean().optional()`; nada más cambia.
- Produces (`outbox.ts`): `type OutboxItem = { id: string; queuedAt: string; attempts: number; offline: boolean; status: 'waiting' | 'rejected'; rejection?: { key: ErrorKey; reason?: string } } & { op: 'createPurchase'; input: Input<'createPurchase'> }` (el campo `op` deja lugar a otras operaciones más adelante); `type SendFailure = { key: ErrorKey; noSignal: boolean; reason?: string }`; `MAX_ATTEMPTS = 3`;
  `enqueue(items, entry: { op, input }, now: string): OutboxItem[]` (id = `input.id`; si ya está, no hace nada); `nextWaiting(items): OutboxItem | undefined` (el primero en espera, en orden); `classify(failure: SendFailure, attempts: number): 'stop' | 'reject'`; `markOffline(items, id)`, `markAttempt(items, id)`, `markRejected(items, id, rejection)`, `remove(items, id)` (sirve para enviado y descartado), `retry(items, id)` (rechazado → en espera, intentos en 0, misma posición); `counts(items): { waiting: number; rejected: number }`; `parseStored(raw: unknown): OutboxItem[]`.

- [ ] **Step 1: Pruebas (fallan)** en `outbox.test.ts`: (a) `enqueue` agrega al final con `status: 'waiting'`, `attempts: 0`, `offline: false`, y reenviar el mismo id no duplica; (b) `nextWaiting` salta los rechazados y respeta el orden; (c) `classify`: `noSignal` → `stop`; `unauthenticated` → `stop`; `unexpected` → `stop` con 0 y 1 intentos y `reject` con `MAX_ATTEMPTS - 1`; `no_permission`, `not_found`, `bad_input`, `no_household`, `rule` → `reject`; (d) `markRejected` guarda `rejection` y no cambia el orden ni toca a los demás; `retry` vuelve a esperar en el mismo lugar; `remove` saca solo ese; `counts` cuenta los dos estados; (e) `parseStored`: una lista válida vuelve igual; algo que no es lista (`null`, `'x'`, `{}`) da `[]`; un ítem con `op` desconocido se descarta; un ítem cuya `input` ya no cumple `contract[op].input` queda `rejected` con `{ key: 'bad_input' }` en vez de perderse. En `purchases.test.ts`: `offline: true` pasa y `offline: 'si'` no en `createPurchase`.
- [ ] **Step 2: Correr y ver que fallan:** `npx jest --selectProjects app src/domain`.
- [ ] **Step 3: Implementar** lo de Interfaces (funciones puras, sin mutar; `parseStored` valida con `contract[op].input.safeParse`).
- [ ] **Step 4: Correr** `npx jest --selectProjects app src/domain` y `npm run typecheck`: pasan.
- [ ] **Step 5: Commit** `feat: reglas de la cola de gastos sin señal`.

### Task 2: `api` — archivados aceptados con `offline`

**Files:** Modify `supabase/functions/api/ops/purchases.ts` (los tres puntos donde hoy se lanza `rule('archived')` para medio, tarjeta y categoría en `createPurchase`; **no** en `createRefund` ni en `updatePurchase`), `supabase/functions/api/ops/purchases.test.ts`.

**Interfaces:** Consumes el campo `offline` de la Tarea 1. Produces: con `input.offline === true`, esos chequeos no lanzan; la existencia y la pertenencia al hogar se siguen chequeando.

- [ ] **Step 1: Pruebas (fallan):** (a) `createPurchase` con medio archivado → `rule(archived)`; con `offline: true` → crea la compra; lo mismo con categoría archivada y con tarjeta archivada; (b) `createRefund` con `offline: true` no pasa el contrato (campo desconocido); (c) con `offline: true`, un medio de otro hogar o inexistente → `not_found`; (d) reenviar el mismo id con `offline: true` devuelve lo mismo y deja **una** sola compra.
- [ ] **Step 2: Correr y ver que fallan:** `npm run test:api -- purchases`.
- [ ] **Step 3: Implementar:** una constante local `lenient = input.offline === true` y `if (!lenient && x.archived) throw rule('archived')` en los tres puntos.
- [ ] **Step 4: Correr** `npm run test:api`: pasa entero.
- [ ] **Step 5: Commit** `feat: la cola acepta medios, tarjetas y categorías archivados mientras tanto`.

### Task 3: App — "sin señal" en `callApi`, guardado y envío en orden

**Files:** Modify `src/lib/api.ts` (+ `api.test.ts`); Create `src/offline/storage.ts`, `src/offline/store.ts`, `src/offline/store.test.ts`.

**Interfaces:**
- Produces (`api.ts`): `isNoSignal(error: unknown): boolean`. `callApi` lanza `new ApiError('unexpected', { noSignal: true })` cuando no hubo respuesta HTTP (`FunctionsFetchError` o excepción); un 5xx con respuesta sigue siendo `unexpected` sin la marca. `errorText` devuelve `es.errors.noSignal` cuando `isNoSignal(error)`.
- Produces (`storage.ts`): `loadOutbox(userId): Promise<OutboxItem[]>` (usa `parseStored`), `saveOutbox(userId, items): Promise<void>`, `clearOutbox(userId): Promise<void>`; clave `hogarly-outbox:<userId>`.
- Produces (`store.ts`): `type SubmitResult = { kind: 'sent'; output: unknown } | { kind: 'queued' } | { kind: 'rejected'; error: ApiError }`; `createOutboxStore({ userId, send, now }: { userId: string; send: (item: OutboxItem) => Promise<unknown>; now: () => string })` devuelve `{ load(): Promise<void>; getItems(): OutboxItem[]; subscribe(listener: () => void): () => void; submit(entry: { op; input }): Promise<SubmitResult>; flush(): Promise<void>; retry(id): Promise<void>; discard(id): Promise<void>; clear(): Promise<void> }`.
- Reglas de `store`: cada cambio se guarda **antes** de seguir; `flush` es de un solo vuelo (una segunda llamada espera a la primera y no envía en paralelo); envía el primero en espera; éxito → `remove`; fallo → `classify`: `stop` corta el recorrido (si fue sin señal y todavía no era `offline`, `markOffline`; si no fue sin señal, `markAttempt`), `reject` → `markRejected` y **sigue** con el siguiente. Un ítem con `offline: true` se envía con ese campo en la entrada. `submit` encola, hace `flush` y mira su propio ítem: enviado → `sent` (con la salida); sigue en espera → `queued` (y queda `offline: true`); rechazado en ese mismo recorrido y sin haber estado nunca en espera sin señal → se saca de la cola y devuelve `rejected` (el error se ve en el formulario); si ya estaba `offline`, queda en la cola.

- [ ] **Step 1: Pruebas (fallan).** `api.test.ts`: sin respuesta → `isNoSignal` verdadero; 500 con cuerpo no reconocido → `unexpected` y `isNoSignal` falso; un error de dominio no tiene la marca; `errorText` de un error sin señal da `es.errors.noSignal`. `store.test.ts` (con `jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'))` y `send` simulado): (a) con señal, `submit` devuelve `sent` y la cola queda vacía; (b) sin señal, `submit` devuelve `queued`, el ítem queda guardado (otro `createOutboxStore` del mismo usuario lo ve tras `load`) y un `flush` posterior con señal lo envía una vez; (c) tres ítems A, B, C con B rechazado (`rule`): A y C se envían, B queda `rejected` con su motivo, y el orden de envío fue A, B, C; (d) tres ítems con la señal cortada en B: A se envía, B y C siguen en espera, nada `rejected`; (e) dos `flush` a la vez envían cada ítem una sola vez (`send` llamado una vez por id); (f) `unexpected` con respuesta: se reintenta y al tercer intento queda `rejected`; (g) un ítem enviado con `offline: true` en la entrada solo si antes falló sin señal; (h) `submit` con rechazo inmediato devuelve `rejected` y no deja nada en la cola; (i) `retry` de un rechazado lo envía en el próximo `flush`; `discard` lo saca; (j) la cola de otra persona no se ve ni se envía.
- [ ] **Step 2: Correr y ver que fallan:** `npx jest --selectProjects app src/lib src/offline`.
- [ ] **Step 3: Implementar** lo de Interfaces. `now` se inyecta para las pruebas; el guardado usa las funciones de `storage.ts`.
- [ ] **Step 4: Correr** esas pruebas y `npm run typecheck`: pasan.
- [ ] **Step 5: Commit** `feat: cola de gastos sin señal, guardada en el celular y enviada en orden`.

### Task 4: App — `OutboxProvider`: cuándo se envía

**Files:** Create `src/offline/OutboxProvider.tsx`, `src/offline/OutboxProvider.test.tsx`; Modify `app/_layout.tsx` (el proveedor va dentro de `SessionProvider`).

**Interfaces:**
- Consumes: `createOutboxStore` (Tarea 3), `useSession`, `callApi`.
- Produces: `OutboxProvider`; `useOutbox(): { items: OutboxItem[]; waiting: number; rejected: number; submit(entry): Promise<SubmitResult>; flush(): Promise<void>; retry(id): Promise<void>; discard(id): Promise<void>; wipe(): Promise<void> }`. El `send` del proveedor llama `callApi(item.op, input)` y, si algo se envió, `queryClient.invalidateQueries()`.
- Cuándo envía: al tener sesión (después de `load`); al volver la app a primer plano; cada 30 segundos mientras haya algo en espera; y al llamar `flush()` (botón "Reintentar"). Sin sesión no hay store.

- [ ] **Step 1: Pruebas (fallan):** (a) con una cola guardada y sesión, al montar se envía; (b) al pasar `AppState` a `active` se envía lo que esté en espera; (c) con algo en espera, a los 30 s (timers falsos) se vuelve a intentar, y sin nada en espera no hay temporizador; (d) al cambiar de usuario el contexto muestra la cola del nuevo, no la anterior; (e) `useOutbox().waiting` y `.rejected` se actualizan al enviar.
- [ ] **Step 2: Correr y ver que fallan.**
- [ ] **Step 3: Implementar** con `useSyncExternalStore` sobre `subscribe`/`getItems`.
- [ ] **Step 4: Correr** `npm test` completo y `npm run typecheck`: pasan.
- [ ] **Step 5: Commit** `feat: la cola se envía al abrir, al volver y cada 30 segundos`.

### Task 5: App — los formularios usan la cola y la fecha "Hoy" sin señal

**Files:** Modify `src/features/expenses/PurchaseForm.tsx`, `Saved.tsx`, `DateChoice.tsx`, `api.ts` (`fetchHouseholdInfo` y `HouseholdInfo`), `src/i18n/es.ts`; tests: `PurchaseForm.test.tsx` y fixtures que usan `HouseholdInfo`.

**Interfaces:**
- `HouseholdInfo` suma `timeZone: string` (columna `time_zone` de `households`). `useDateChoice(info: HouseholdInfo, now: Date = new Date())`: "hoy" = el mayor entre `info.today` y `todayIn(info.timeZone, now)`; ayer y la validación de futuro salen de ese "hoy".
- `Saved` suma una variante: `SavedOffline({ onDone })` con `es.outbox.savedOffline` ("Guardado en el celular. Se envía solo cuando haya señal.") y el botón de siempre.
- La carga de una compra llama `useOutbox().submit({ op: 'createPurchase', input })` en lugar de `createPurchase`; `RefundForm` no cambia y sigue llamando a `createRefund` directo: `sent` → `Saved` como hoy; `queued` → `SavedOffline`; `rejected` → el error en el formulario (`errorText`), que sigue editable con el mismo id.

- [ ] **Step 1: Pruebas (fallan):** (a) con señal, guardar muestra "Guardado." y "Cuenta en …" como antes (se ajustan las pruebas existentes al nuevo camino, sin cambiar lo que se ve); (b) sin señal, guardar muestra `es.outbox.savedOffline` y la cola tiene el gasto con su id; (c) un rechazo inmediato (`rule`) muestra el motivo, deja guardar de nuevo y no deja nada en la cola; (d) un reintegro sin señal muestra `es.errors.noSignal` ("No hay señal. Los reintegros necesitan conexión.") y no deja nada en la cola; (e) `useDateChoice` con `info.today = '2026-12-10'`, zona `America/Argentina/Buenos_Aires` y `now` = 2026-12-12 15:00 UTC → "Hoy" es `2026-12-12`, "Ayer" `2026-12-11`, y `2026-12-13` es futura; con `info.today` mayor que el calculado gana `info.today`.
- [ ] **Step 2: Correr y ver que fallan.**
- [ ] **Step 3: Implementar** lo de Interfaces; textos nuevos en `es.outbox`.
- [ ] **Step 4: Correr** `npm test` y `npm run typecheck`: pasan.
- [ ] **Step 5: Commit** `feat: cargar una compra pasa por la cola`.

### Task 6: App — "No enviados" y el aviso en Gastos

**Files:** Create `src/features/outbox/OutboxBanner.tsx`, `src/features/outbox/NoEnviados.tsx`, `src/features/outbox/outbox.test.tsx`, `app/no-enviados.tsx`; Modify `app/(tabs)/gastos.tsx` y `app/(tabs)/index.tsx` (el aviso arriba), `src/i18n/es.ts`.

**Interfaces:** Consumes `useOutbox`. Produces: `OutboxBanner()` (nada si no hay pendientes; "N esperando señal" y, si hay rechazados, "N no se pudieron enviar", ambos llevan a `/no-enviados`); `NoEnviados()`: una fila por ítem con concepto (o "Sin concepto"), monto y fecha, y su estado: "Esperando señal" o el motivo (`errorText(new ApiError(key, { reason }))`); en los rechazados, "Reintentar" y "Descartar" (el segundo pregunta primero); arriba "Enviar ahora" (`flush`); sin ítems, un texto de "no hay nada sin enviar".

- [ ] **Step 1: Pruebas (fallan):** (a) sin pendientes no hay aviso; con 2 en espera dice "2 esperando señal"; con 1 rechazado, el aviso lo dice aparte; (b) la pantalla muestra monto, fecha y estado de cada uno; un rechazado por `future_date` muestra su texto (`es.errors.reasons.future_date`); (c) "Reintentar" vuelve el ítem a espera y llama `flush`; (d) "Descartar" pregunta y recién ahí lo saca; (e) "Enviar ahora" llama `flush`.
- [ ] **Step 2: Correr y ver que fallan.**
- [ ] **Step 3: Implementar.** Corregir un rechazado es cargarlo de nuevo viendo sus datos en la fila (decisión (b) abajo).
- [ ] **Step 4: Correr** `npm test` y `npm run typecheck`: pasan.
- [ ] **Step 5: Commit** `feat: pantalla de gastos no enviados y aviso en Gastos e Inicio`.

### Task 7: App — cerrar sesión con pendientes

**Files:** Modify `src/features/auth/SignOutButton.tsx` (+ su prueba), `src/i18n/es.ts`.

**Interfaces:** Consumes `useOutbox().waiting/rejected/wipe`. Con `waiting + rejected > 0`, tocar "Cerrar sesión" muestra `es.outbox.signOutAsk(n)` ("Tenés N gastos sin enviar. Si cerrás sesión se pierden.") con "Cerrar sesión y perderlos" y "Volver"; sin pendientes cierra directo como hoy. El orden es: `signOut()` y **después** `wipe()` (borra la cola de ese usuario y la lectura guardada, Tarea 8); si `signOut()` falla, no se borra nada y sale el texto de siempre.

- [ ] **Step 1: Pruebas (fallan):** (a) sin pendientes, un toque cierra y no pregunta; (b) con 2 pendientes pregunta con el número, "Volver" no cierra ni borra; (c) confirmar llama `signOut` y después `wipe`; (d) si `signOut` falla, `wipe` no se llama y se ve `es.home.signOutFailed`.
- [ ] **Step 2: Correr y ver que fallan.**
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Correr** `npm test`: pasa.
- [ ] **Step 5: Commit** `feat: cerrar sesión con gastos sin enviar pide confirmación y borra lo local`.

### Task 8: App — la lectura que usa el formulario queda guardada

**Files:** Create `src/offline/persist.ts`, `src/offline/persist.test.ts`; Modify `app/_layout.tsx` (`PersistQueryClientProvider` en lugar de `QueryClientProvider`; `gcTime` de 7 días en los valores por defecto; al pasar a `signed-out`, además de `queryClient.clear()`, `persister.removeClient()`), `src/offline/OutboxProvider.tsx` (`wipe` también quita la lectura guardada); `package.json` (las dos librerías).

**Interfaces:** Produces `persister` (`createAsyncStoragePersister`, clave `hogarly-cache`), `PERSISTED_KEYS = ['my-household', 'members', 'payment-methods', 'categories', 'household-info']`, `shouldPersist(query): boolean` (solo esas claves y solo con `status === 'success'`), `CACHE_MAX_AGE = 7 días`, `CACHE_VERSION = 'v1'` (es el `buster`).

- [ ] **Step 1: Pruebas (fallan):** (a) `shouldPersist` acepta las cinco claves y rechaza `expenses`, `settlement`, `recurring`, `invitations` y las que fallaron; (b) lo guardado y restaurado en un `QueryClient` nuevo vuelve con los mismos datos de esas cinco; (c) tras `wipe`, el almacenamiento no tiene `hogarly-cache`; (d) al pasar a `signed-out` se borra también.
- [ ] **Step 2: Correr y ver que fallan.**
- [ ] **Step 3: Implementar** (`npm install @tanstack/react-query-persist-client @tanstack/query-async-storage-persister`, misma versión menor que `react-query`).
- [ ] **Step 4: Correr** `npm test` y `npm run typecheck`: pasan.
- [ ] **Step 5: Commit** `feat: el formulario de gastos funciona sin señal con la lectura guardada`.

### Task 9: App — abrir sin señal con la sesión guardada

**Files:** Modify `src/features/auth/SessionProvider.tsx` (+ `SessionProvider.test.tsx`).

**Interfaces:** Hoy, sin red y con el token vencido (pasada la hora), `retry` deja `status: 'offline'` y la app muestra "No pudimos conectarnos". Cambia: si falla la renovación por falta de red y **hay una sesión guardada** (`AsyncStorage`, clave `sb-<ref>-auth-token` con `ref` = el primer tramo del host de `EXPO_PUBLIC_SUPABASE_URL`; se lee `user.id`), el estado es `signed-in` con ese `userId`; el cliente de Supabase sigue renovando el token solo en cuanto vuelve la señal, y mientras tanto las llamadas fallan sin señal o con `unauthenticated` y la cola espera. `offline` queda solo para cuando no hay sesión guardada que leer.

- [ ] **Step 1: Pruebas (fallan):** (a) `getSession` con `AuthRetryableFetchError` y sesión guardada → `signed-in` con su `userId`; (b) lo mismo sin nada guardado o con JSON roto → `offline` como hoy; (c) sin sesión y sin error → `signed-out` como hoy; (d) un `signed-out` real (cierre de sesión) no usa lo guardado.
- [ ] **Step 2: Correr y ver que fallan.**
- [ ] **Step 3: Implementar** con una función chica `storedUserId(): Promise<string | null>` en el mismo archivo.
- [ ] **Step 4: Correr** `npm test` y `npm run typecheck`: pasan.
- [ ] **Step 5: Commit** `feat: la app abre sin señal con la sesión guardada`.

### Task 10: Revisión final, pasos del dueño y PR

- [ ] **Step 1: Revisión final, una sola, con modelo intermedio** (`/code-review medium` sobre el diff contra `main`); arreglar lo importante con prueba que falle primero y volver a correr `npm test`, `npm run test:api`, `npm run db:test`, `npm run typecheck`.
- [ ] **Step 2: Documentar** en `docs/entornos.md` la sección "Fase 3b, entrega 4 (cola sin señal): cómo probarla" con la tabla (≈10 filas): (1) modo avión, cargar un gasto común en efectivo → "Guardado en el celular", aviso en Gastos; (2) volver la señal → llega **una sola vez** y aparece en Movimientos; (3) sin señal, dos gastos (uno en cuotas con tarjeta) → llegan en orden; un reintegro sin señal avisa que necesita conexión y no queda en la cola; (4) cerrar la app del todo, abrirla en modo avión → entra y deja cargar; (5) "Hoy" es el de hoy aunque la lectura guardada sea de ayer (abrir sin señal otro día); (6) desde el otro celular, archivar un medio mientras A está sin señal; A carga con ese medio; al volver la señal se acepta; (7) un rechazo: poner el reloj del celular un día adelante, cargar "Hoy" sin señal, volver el reloj y la señal → queda en "No enviados" con su motivo, y "Descartar" lo saca; (8) cerrar sesión con pendientes pide confirmación, "Volver" no borra, confirmar sí; (9) entrar con otra cuenta en el mismo celular no muestra lo de la anterior; (10) los dos celulares con señal: cargar en A aparece en B (Realtime). No hay migración: solo `npx supabase functions deploy api --remote --yes`.
- [ ] **Step 3: Pasos del dueño** (en español, con "Tu turno:", qué pegar y qué se verá): si el remoto está pausado, restaurarlo; yo subo `api` (con su OK para `--yes`); yo compilo el APK y lo copio con un nombre **nuevo** a `~/Downloads/hogarly-apk/`; él lo instala y prueba la tabla.
- [ ] **Step 4: Commit** `docs: cómo probar la entrega 4 de la fase 3b`, subir la rama y abrir el PR; **no mergear sin el OK del dueño** y sus resultados.

---

## Auto-revisión

- **Cobertura del spec (sección 8):** solo compras nuevas con cuotas (5, 6); los reintegros quedan afuera por pedido del dueño (5); id del celular y reenvío sin duplicar (3, 4); se envía la intención y se conserva la fecha (3, 5); en orden y rechazo a "No enviados" sin frenar (1, 3, 6); archivados aceptados (2); cerrar sesión con confirmación y borrado (7, 8). Del ajuste D: la entrada se valida y un formato viejo no rompe (1); el campo nuevo es opcional (1, 2). Ya existentes: `api` calcula con `src/domain` (sin cálculo duplicado).
- **Decisiones mías para revisar:** (a) `AsyncStorage` en vez de `expo-sqlite`: una lista chica que ya cabe en una dependencia nativa que la app tiene, sin recompilar nada nativo. (b) "Corregir" un rechazado es **cargarlo de nuevo viendo sus datos**, no un formulario precargado (precargar el reparto y las cuotas es un trabajo aparte; queda para la construcción visual). (c) El campo `offline` del contrato es lo que deja aceptar archivados; se marca solo cuando el primer intento no tuvo señal, así un gasto cargado con señal sigue rechazando archivados. (d) Para que sirva en la calle, el formulario funciona **al abrir la app del todo sin señal**: se guardan 7 días cinco lecturas (hogar, miembros, medios, categorías, moneda y período) y la sesión guardada alcanza para entrar aunque el token ya venció. Si preferís algo más chico, las Tareas 8 y 9 se pueden sacar y la cola funciona igual con la app ya abierta. (e) Un rechazo mientras mirás el formulario se muestra ahí y no pasa a "No enviados". (f) Un error del servidor sin motivo (`unexpected`) se reintenta tres veces y después queda en "No enviados". (g) **Los reintegros no se cargan sin señal** (el spec los incluía; el dueño los sacó el 2026-12-12): la pantalla avisa que necesitan conexión. Si se retoman, hace falta guardar las compras recientes para vincularlas. (h) Si te sacan del hogar con gastos en la cola, se rechazan con `no_household`. (i) No se detecta la conexión (sin librería nueva nativa): se reintenta al abrir, al volver a la app, cada 30 segundos mientras haya pendientes y con "Enviar ahora". (j) "Hoy" sin señal usa el reloj del celular en la zona del hogar; un reloj mal puesto produce un rechazo `future_date` que se ve en "No enviados".
