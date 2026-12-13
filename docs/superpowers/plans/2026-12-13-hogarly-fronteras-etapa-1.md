# Fronteras verificadas, etapa 1: ordenar la app. Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Los pasos usan `- [ ]`.

**Goal:** cada capa de la app importa solo de las de abajo, una prueba lo exige y GitHub comprueba cada PR.

**Architecture:** una prueba de Jest lee los `import` del código de producción y los compara con la tabla de capas del diseño. El código que la incumple se mueve, sin cambiar lo que hace.

**Spec:** `docs/superpowers/specs/2026-12-13-hogarly-fronteras-design.md`

## Global Constraints

- Sin dependencias ni scripts nuevos en `package.json`; `app.config.ts` no se toca (huella del APK: `4526e07afa09b67d4bd567c93af763ef38941283`).
- Las pruebas existentes no cambian lo que comprueban: solo rutas de importación.
- Nada de base ni de funciones desplegadas. Publicar y mergear se consultan.
- Commits en español, con `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

- Quien ya tenía sesión abre la app actualizada sin señal: entra, no ve la pantalla de acceso.
- Un gasto que quedó en la cola antes de actualizar se sigue leyendo y enviando: la clave y la forma guardadas no cambian.
- Una prueba que simulaba un módulo por su ruta vieja no queda simulando nada.
- La prueba de capas no pasa en vacío: recorre los archivos y marca una infracción armada.
- En GitHub (UTC, Linux) las pruebas dan lo mismo que en la máquina.

---

### Task 1: Pruebas en GitHub

**Files:**
- Create: `.github/workflows/check.yml`

- [ ] **Step 1:** workflow `Pruebas`: en `pull_request` y en `push` a `main`; `permissions: contents: read`; un trabajo en `ubuntu-latest` con `checkout`, `setup-node` (Node 26, caché de npm), `npm ci`, `npm run db:start`, `npm run check`. `GOOGLE_WEB_CLIENT_ID` y `GOOGLE_SECRET` con el valor `relleno`. Acciones en su versión mayor vigente.
- [ ] **Step 2:** `npm run check` en la máquina. Expected: termina con código 0 (línea de base).
- [ ] **Step 3:** commit. Se comprueba de verdad al abrir el PR.

### Task 2: Prueba de capas y mudanzas

**Files:**
- Create: `architecture.test.ts`
- Move: `src/domain/api/` → `src/contract/`; `src/domain/outbox{,.test}.ts` → `src/offline/`; `src/offline/OutboxProvider{,.test}.tsx` → `src/features/outbox/`; `src/ui/CategoryGrid{,.test}.tsx` → `src/features/household/`; `src/ui/useRefresh.ts` → `src/features/recurring/`
- Modify: `src/features/members/api.ts`, `app/configuracion/perfil.tsx`, los `import` y `jest.mock` que apuntan a lo movido

**Interfaces:**
- Produces: `saveMyProfile(input: Input<'setMyProfile'>): Promise<void>` en `@/features/members/api`; alias `@/contract`.

- [ ] **Step 1:** `architecture.test.ts` con `violations(file: string, source: string): string[]` y la tabla del diseño (`app`, `features`, compartidas `ui|lib|offline|i18n`, `contract` + `zod`, `domain` sin paquetes, `supabase/functions` → servidor, contrato, dominio). Ignora `*.test.ts(x)`, `src/test/` y `supabase/functions/api/test/`. Una carpeta de `src` sin capa es infracción. Casos:
  - `violations('src/ui/x.ts', "import a from '@/features/y';")` tiene 1
  - `violations('src/domain/x.ts', "import { z } from 'zod';")` tiene 1
  - `violations('src/features/a/x.ts', "import b from '../../../app/y';")` tiene 1
  - `violations('app/x.tsx', "import { callApi } from '@/lib/api';")` tiene 1; con `{ errorText }`, 0
  - `violations('app/x.tsx', "import { supabase } from '@/lib/supabase';")` tiene 1
  - el repo: más de 100 archivos recorridos y la lista de infracciones es `[]`
- [ ] **Step 2:** `npx jest --selectProjects app architecture`. Expected: falla solo el caso del repo, y nombra `ui`, `offline`, `domain/api` (zod), `outbox` y `perfil.tsx`.
- [ ] **Step 3:** `git mv` de lo listado y actualizar rutas. `perfil.tsx` llama a `saveMyProfile`.
- [ ] **Step 4:** `npm run check`. Expected: código 0, con la misma cantidad de pruebas más las nuevas.
- [ ] **Step 5:** commit.

### Task 3: Nombre de la sesión guardada

**Files:**
- Create: `src/lib/sessionKey.ts`, `src/lib/sessionKey.test.ts`
- Modify: `src/lib/supabase.ts`, `src/features/auth/SessionProvider.tsx`

**Interfaces:**
- Produces: `sessionStorageKey(url: string): string`. Va en su propio módulo porque las pruebas simulan `@/lib/supabase`.

- [ ] **Step 1:** pruebas: `sessionStorageKey('https://abcdef.supabase.co')` es `'sb-abcdef-auth-token'`; con `createClient` simulado, importar `@/lib/supabase` le pasa `auth.storageKey` `'sb-abcdef-auth-token'` para esa URL.
- [ ] **Step 2:** `npx jest --selectProjects app sessionKey`. Expected: falla (no existe el módulo).
- [ ] **Step 3:** implementar; `supabase.ts` y `storedUserId()` usan la función.
- [ ] **Step 4:** `npx jest --selectProjects app sessionKey SessionProvider`. Expected: pasa.
- [ ] **Step 5:** commit.

### Task 4: Claves de consulta y Realtime

**Files:**
- Create: `src/lib/queryKeys.test.ts`
- Modify: `src/lib/realtime.ts`

- [ ] **Step 1:** la prueba junta los prefijos de `app/` y `src/` (`…Key = (…) => ['x'` y `queryKey: ['x'`) y exige: todos están en algún valor de `TABLE_QUERIES` o en `SIN_AVISO` (con motivo; vacía), y todo valor de `TABLE_QUERIES` es un prefijo que existe.
- [ ] **Step 2:** `npx jest --selectProjects app queryKeys`. Expected: falla con `category-usage`, `used-currencies`, `member-exit-status` sin mapear y `household-summary` de más.
- [ ] **Step 3:** en `TABLE_QUERIES`: `category-usage` en `purchases` y `transactions`; `used-currencies` en `transactions` y `recurring_expenses`; `member-exit-status` en `household_members`, `purchases`, `transactions`, `transaction_shares` y `settlement_payments`; sale `household-summary`.
- [ ] **Step 4:** `npx jest --selectProjects app queryKeys realtime`. Expected: pasa.
- [ ] **Step 5:** commit.

### Task 5: Documentos

**Files:**
- Modify: `README.md` (bloque "Estructura"), `docs/superpowers/specs/2026-12-02-hogarly-design.md` (rutas `src/domain/api`)

- [ ] **Step 1:** README: las 14 carpetas de `src/features` (incluye `analysis` y `notifications`), `contract/` aparte de `domain/`, y una línea con la regla de capas. Diseño original: `src/contract` donde decía `src/domain/api`.
- [ ] **Step 2:** `npm run check`. Expected: código 0.
- [ ] **Step 3:** commit.

## Al terminar

Huella igual a la del APK; subir la rama, abrir el PR y esperar las pruebas de GitHub en verde. Mergear y publicar se consultan.
