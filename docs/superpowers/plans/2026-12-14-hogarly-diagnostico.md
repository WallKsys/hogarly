# Diagnóstico y arreglos chicos — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enterarse de los fallos de la app y de los avisos, y cerrar tres arreglos chicos.

**Architecture:** La app manda sus errores por `api` (operación `reportError`), que llama a una función de la base que aplica tope y vencimiento. El envío se inyecta desde `app/_layout.tsx`, así `src/ui` no depende del cliente de Supabase.

**Tech Stack:** Expo Router, TanStack Query, Edge Functions (Deno), Postgres, Jest, pgTAP.

**Spec:** `docs/superpowers/specs/2026-12-14-hogarly-diagnostico-design.md`

## Global Constraints

- Rama `diagnostico`, un solo PR; se mergea solo con el OK del dueño.
- Sin dependencias nuevas y sin tocar `package.json` (cambiaría la huella y `eas update` no llegaría).
- Mensaje ≤ 500, detalle ≤ 4000, pantalla ≤ 100, versión ≤ 60; 20 por persona y día; 90 días.
- Comentarios, pruebas y commits en español. `architecture.test.ts` en verde.
- Los commits terminan con `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Informar un error falla (sin señal, `api` vieja): no se ve nada y no genera otro informe. (Tarea 5)
2. Una pantalla que falla en cada dibujo: un solo informe, no una ráfaga. (Tarea 5)
3. Se lanza algo que no es un `Error` (texto, `undefined`): se informa igual, sin romper. (Tarea 5)
4. Enlace a `gasto/[id]` sin sesión: se ve el ingreso. (Tarea 2)
5. `send-notifications` responde 401 (secreto mal puesto): queda en el registro. (Tarea 1)

---

### Task 1: El pedido de avisos se espera y sus fallos quedan

**Files:**
- Modify: `supabase/functions/api/notifying.ts`, `supabase/functions/api/index.ts:22-31`, `supabase/functions/api/deno-env.d.ts`
- Test: `supabase/functions/api/notifying.test.ts`

**Interfaces:**
- Produces: `sendTrigger(baseUrl: string, secret: string, send?: typeof fetch): Promise<void>` — nunca rechaza.

- [ ] **Step 1: Pruebas que fallan**

```ts
const logged = () => jest.spyOn(console, 'error').mockImplementation(() => {});

test('pide el envío con el secreto', async () => {
  const send = jest.fn(async () => new Response('{}'));
  await sendTrigger('https://x.test', 's', send);
  expect(send).toHaveBeenCalledWith('https://x.test/functions/v1/send-notifications',
    expect.objectContaining({ method: 'POST', body: JSON.stringify({ checkStatements: false }),
      headers: { Authorization: 'Bearer s', 'Content-Type': 'application/json' } }));
});

test.each([
  ['una respuesta 401', async () => new Response('', { status: 401 })],
  ['un corte', async () => { throw new Error('red'); }],
])('%s queda en el registro y no rompe', async (_que, send) => {
  const log = logged();
  await expect(sendTrigger('https://x.test', 's', send)).resolves.toBeUndefined();
  expect(log).toHaveBeenCalledTimes(1);
});
```

- [ ] **Step 2:** `npx jest --selectProjects api notifying` → FAIL (`sendTrigger` no existe).
- [ ] **Step 3:** Implementar `sendTrigger` con `console.error('api: no salió el pedido de avisos', …)`. En `index.ts`, `triggerNotifications` pasa la promesa a `EdgeRuntime.waitUntil` (declarar `EdgeRuntime` en `deno-env.d.ts`).
- [ ] **Step 4:** Misma orden → PASS. `npm run typecheck` limpio.
- [ ] **Step 5:** Commit «Avisos: el pedido de envío se espera y sus fallos quedan registrados».

### Task 2: Las pantallas de detalle, solo con hogar

**Files:**
- Modify: `app/_layout.tsx` (el `<Stack.Protected guard={route === 'home'}>`)
- Test: `src/features/household/routing.test.tsx`

- [ ] **Step 1: Pruebas que fallan**
  - «un enlace a un gasto sin sesión muestra el ingreso»: en `open()` sumar la ruta `gasto/[id]` (una pantalla con el texto `detalle`) y abrir con `initialUrl: '/gasto/x'` y sesión cerrada; `expect(screen.queryByText('detalle')).toBeNull()`.
  - «toda pantalla suelta está protegida»: recorrer `app/` (sin `_layout`, sin carpetas entre paréntesis ni `configuracion/`) y comprobar que el fuente de `app/_layout.tsx` tiene `name="<ruta sin .tsx>"` para cada una.
- [ ] **Step 2:** `npx jest --selectProjects app routing` → FAIL en las dos.
- [ ] **Step 3:** Sumar dentro del guard de `home`: `buscar`, `carga/index`, `fijo/[id]`, `fijo/confirmar/[id]`, `gasto/[id]`, `no-enviados`, `saldos/[otherId]`. `(tabs)` sigue primero.
- [ ] **Step 4:** Misma orden → PASS.
- [ ] **Step 5:** Commit «Las pantallas de detalle solo existen con sesión y hogar».

### Task 3: Los gastos llegan con su compra

**Files:**
- Modify: `src/features/expenses/api.ts` (`COLUMNS`, `load`, `ExpenseRow`)
- Test: `src/features/expenses/api.test.ts` (nuevo)

**Interfaces:**
- Produces: sin cambios en `Expense` ni en las funciones exportadas.

- [ ] **Step 1: Prueba que falla** — «version y shifted salen de la compra embebida, sin consultar `purchases`»: simular `supabase.from` para que `transactions` devuelva una fila con `purchases: { version: 3, statement_shift: 1 }`; `fetchExpenses('c')` da `version: 3`, `shifted: true`, y `from` nunca se llamó con `'purchases'`.
- [ ] **Step 2:** `npx jest --selectProjects app expenses/api` → FAIL.
- [ ] **Step 3:** Sumar a `COLUMNS` `purchases!transactions_household_id_purchase_id_fkey(version, statement_shift)` (el nombre del vínculo hace falta: hay dos hacia `purchases`) y sacar la consulta aparte.
- [ ] **Step 4:** Misma orden y `npm test` → PASS. Comprobar el nombre del vínculo contra la base local: `npm run db:start` y un `GET /rest/v1/transactions?select=id,purchases!transactions_household_id_purchase_id_fkey(version)` con la clave anon → 200 o 401, nunca `PGRST200`/`PGRST201`.
- [ ] **Step 5:** Commit «Gastos: la compra viene en la misma consulta».

### Task 4: `reportError` en la base y en `api`, y una línea por llamada

**Files:**
- Create: `supabase/migrations/20261227000036_client_errors.sql`, `supabase/tests/330_client_errors.test.sql`, `src/contract/diagnostics.ts`, `supabase/functions/api/ops/diagnostics.ts`, `supabase/functions/api/ops/diagnostics.test.ts`, `supabase/functions/api/callLog.ts`, `supabase/functions/api/callLog.test.ts`
- Modify: `src/contract/index.ts`, `supabase/functions/api/ops/index.ts`, `supabase/functions/api/index.ts`, `supabase/tests/250_closed_permissions.test.sql`

**Interfaces:**
- Produces: operación `reportError`, entrada estricta `{ message: string(1..500), stack: string(0..4000), screen: string(1..100), appVersion: string(0..60) }`, salida `null`.
- Produces: `private.log_client_error(p_message text, p_stack text, p_screen text, p_app_version text) returns void`, `security definer`, `search_path = ''`, ejecutable solo por `hogarly_api`.
- Produces: `callLine(op: string, ms: number, result: 'ok' | ErrorKey): string` → JSON `{"op","ms","result"}`.

- [ ] **Step 1: Pruebas que fallan**
  - pgTAP: como `hogarly_api` con identidad, una llamada guarda una fila con `user_id = auth.uid()`; la número 21 del día no suma; una fila de hace 91 días desaparece al llamar; `authenticated` no puede ejecutar la función (`42501`).
  - `diagnostics.test.ts`: `reportError` devuelve `null`; un mensaje de 501 caracteres y un campo de más son `bad_input`.
  - `callLog.test.ts`: `expect(JSON.parse(callLine('createPurchase', 12, 'ok'))).toEqual({ op: 'createPurchase', ms: 12, result: 'ok' })`.
  - `250`: sumar `'private.log_client_error(p_message text, p_stack text, p_screen text, p_app_version text) api'` a la lista de funciones.
- [ ] **Step 2:** `npm run db:test` y `npm run test:api` → FAIL.
- [ ] **Step 3:** Migración: tabla `private.client_errors` (`id` identidad, `user_id uuid not null`, `message`, `stack`, `screen`, `app_version`, `created_at timestamptz default now()`, índice `(user_id, created_at)`); la función borra lo de más de 90 días, cuenta lo de las últimas 24 h de `auth.uid()` e inserta si hay menos de 20. Sin permisos sobre la tabla. La op solo llama a la función. `index.ts` mide y escribe `callLine` en éxito y error (`op` = `'desconocida'` si el cuerpo no se pudo leer).
- [ ] **Step 4:** `npm run db:reset`, `npm run db:test`, `npm run test:api`, `npm run typecheck` → PASS.
- [ ] **Step 5:** Commit «api: registro de errores de la app y una línea por llamada».

### Task 5: La app informa lo que se rompe

**Files:**
- Create: `src/lib/errorReport.ts`, `src/lib/errorReport.test.ts`
- Modify: `src/ui/Crashed.tsx`, `src/features/household/problems.test.tsx`, `app/_layout.tsx`

**Interfaces:**
- Consumes: `callApi('reportError', input)` (Tarea 4).
- Produces: `setErrorSender(send: (input: Input<'reportError'>) => Promise<unknown>): void`, `reportError(error: unknown, screen: string): void`, `installGlobalReporter(): void`, `resetReports(): void` (para las pruebas).

- [ ] **Step 1: Pruebas que fallan** (`errorReport.test.ts`)
  - manda mensaje, detalle, pantalla y versión; recorta a 500 y 4000.
  - `'texto'` y `undefined` se informan con un mensaje no vacío.
  - el mismo mensaje en la misma pantalla se manda una vez; no más de 5 distintos por apertura.
  - si el envío rechaza o lanza, `reportError` no lanza y no vuelve a llamar.
  - sin `setErrorSender` no hace nada.
  - `installGlobalReporter` llama al manejador que había (`ErrorUtils.getGlobalHandler`) después de informar, con pantalla `global`.
  - en `problems.test.tsx`: la pantalla rota informa con pantalla `rota`; el `ErrorBoundary` de la raíz, con `raiz`.
- [ ] **Step 2:** `npx jest --selectProjects app errorReport problems` → FAIL.
- [ ] **Step 3:** Versión = `Constants.expoConfig.version` + `Updates.updateId` (8 caracteres) o `apk`. `guardScreen` recibe también `route` y el `Guard` informa en `componentDidCatch` con `route.name`; `Crashed` informa en un efecto cuando recibe `error`. En `app/_layout.tsx`, a nivel de módulo: `setErrorSender((input) => callApi('reportError', input))` e `installGlobalReporter()`.
- [ ] **Step 4:** `npm run check` → PASS.
- [ ] **Step 5:** Commit «La app informa lo que se rompe».

### Task 6: Publicar

**Files:**
- Modify: `docs/entornos.md`

- [ ] **Step 1:** Documentar la consulta y commitear:

```sql
select created_at, screen, app_version, message, stack from private.client_errors order by created_at desc limit 50;
```

- [ ] **Step 2:** Una revisión final de la rama, PR y CI en verde.
- [ ] **Step 3:** Con el OK del dueño: `npx supabase db push --remote --dry-run`, `npx supabase db push --remote --yes`, `npx supabase functions deploy api --remote --yes`, y `eas update` con los pasos de `docs/entornos.md` (comparando la huella con `hogarly-1.0.0.apk`).
- [ ] **Step 4:** El dueño prueba en el celular (lista de gastos, abrir un gasto, cargar uno). Mergear solo con su OK.
