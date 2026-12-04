# Sacar del hogar en un paso: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** que quien sale del hogar (por su cuenta o porque lo saca un administrador) deje su parte del reparto a los que quedan en la misma operación, y cerrar los detalles de la app que la revisión final de la fase 3a dejó para acá.

**Architecture:** la regla de cómo se reparte la parte de quien sale vive en `src/domain/exitSplit.ts` y la usan la función (para decidir) y la app (para mostrar la propuesta). `deactivateMember` y `leaveHousehold` reciben un reparto opcional que solo puede mandar un administrador; sin él, la función aplica el proporcional. Reparto y salida van en la misma transacción. Una migración hace que sumarse o salir también cambie la versión del reparto.

**Tech Stack:** Expo / React Native (TypeScript, TanStack Query, Jest), Edge Function `api` (Deno, postgres.js), Supabase Postgres (pgTAP).

**Spec:** `docs/superpowers/specs/2026-12-02-hogarly-design.md` §5.1 (Salida) y §5.3 (Reparto, cambio b55ee76: "Quien sale deja su parte a los que quedan, en el mismo paso"), con `docs/superpowers/specs/2026-12-03-hogarly-ajuste-d.md`. Pendientes de origen: `.superpowers/sdd/2026-12-03-hogarly-fase-3a/final-review-report.md` (M4, M5, M6; "a new member doesn't bump `split_version`"; ruling sobre pesos de partes iguales distintos de 0 y 1).

## Global Constraints

- Valen todas las de las fases 1 a 3a. Migraciones nuevas, nunca se edita una aplicada (000011 a 000018 están en el remoto). `db push` y despliegue al remoto, solo con el visto bueno del dueño.
- `src/domain` no importa nada de red, base, React ni Deno, y no lee el reloj. Sus imports llevan la extensión `.ts` (Deno también lo carga).
- Ninguna operación recibe el usuario ni el hogar por parámetro.
- Claves de error y respuesta HTTP como en `src/domain/errors.ts` y `supabase/functions/api/errors.ts`. `rule` lleva `reason`. Ningún texto de la app mira un código de PostgreSQL.
- Reparto en la app: centésimas en porcentajes (3333 = 33,33 %), 1 o 0 en partes iguales. En la base: `split_weight` 0 a 100 en porcentajes, 1 o 0 en partes iguales (`toWeight`/`fromWeight` de `src/domain/split.ts`).
- Redondeo (§5.3): los centésimos sobrantes van a quien tenga mayor resto; si empatan, por orden de id (comparación de texto del uuid, ascendente).
- El fondo común no tiene parte: nunca entra en un reparto.
- Bloqueo: la salida ya bloquea el hogar (`lockedCaller`). El hogar se bloquea antes que las filas de miembros.
- Textos de la app en español rioplatense, en `src/i18n/es.ts`.
- `npm run check` corre app, función y pgTAP; tiene que pasar al final de cada tarea.

## Review Focus

1. **Nadie más tenía parte:** sale la única persona con porcentaje (o la única que participaba en partes iguales). La parte se divide en partes iguales entre las personas que quedan, sin el fondo, y suma exactamente 100 (tarea 1, y tarea 3 de punta a punta).
2. **El reparto cambió mientras se confirmaba:** un administrador manda el reparto con la versión que vio y otro guardó antes. Recibe `stale`, no sale nadie y la pantalla muestra la propuesta nueva con "Alguien lo cambió mientras lo editabas" (tareas 3 y 4).
3. **Falla otra cosa de la salida** (por ejemplo `has_resources` o `guardian_invalid`): el reparto queda como estaba, porque va en la misma transacción (tarea 3).
4. **Un miembro sin rol de administrador manda un reparto** (app vieja o llamada armada): `no_permission`, y no sale (tarea 3).
5. **Alguien se suma mientras un administrador tiene Reparto abierto:** al guardar recibe `stale` con la lista nueva, y no "Así no se puede guardar" (tareas 2 y 4).

## Archivos

| Ruta | Qué cambia |
|---|---|
| `src/domain/exitSplit.ts` (nuevo) | `proposeExitSplit`, `exitTakesShare` |
| `src/domain/split.ts` | `isEqualValues` |
| `src/domain/permissions.ts`, `errors.ts` | Sin `has_share` |
| `src/domain/api/members.ts` | `split` opcional en `deactivateMember` y `leaveHousehold`; `setHouseholdSplit` devuelve `{ version }` |
| `supabase/migrations/20261204000019_split_version_on_join_and_exit.sql` (nuevo) | La versión sube al sumarse o salir alguien |
| `supabase/functions/api/ops/members.ts`, `household.ts` | El reparto en la salida; pesos 0/1; la versión nueva |
| `src/ui/SplitEditor.tsx` | Sin selector de forma cuando no se puede cambiar |
| `src/features/members/ExitSplit.tsx` (nuevo) | La propuesta en la confirmación: editable o solo a la vista |
| `app/configuracion/miembro/[id].tsx`, `salir.tsx`, `reparto.tsx` | La salida con reparto; M4, M5, M6 |
| `src/lib/api.ts`, `src/i18n/es.ts` | Textos por motivo de `rule` |
| `docs/entornos.md` | Pruebas del celular |

---

### Task 1: La regla, en el dominio

**Files:**
- Create: `src/domain/exitSplit.ts`, `src/domain/exitSplit.test.ts`
- Modify: `src/domain/split.ts`, `src/domain/split.test.ts`

**Interfaces:**
- Produces:
  - `type SharePerson = { id: string; weight: number }`: una persona activa con su peso como en la base.
  - `exitTakesShare(basis: SplitBasis, people: SharePerson[], leaverId: string): boolean`: true si la salida cambia el reparto. Con porcentajes, si quien sale tiene peso > 0. En partes iguales, si participa y nadie más lo hace.
  - `proposeExitSplit(basis: SplitBasis, people: SharePerson[], leaverId: string): SplitValue[]`: los valores, en unidades de la app, de cada persona que queda y en el orden de `people`, sin quien sale. `SplitValue` viene de `splitChange.ts`. Si nadie queda, devuelve `[]`.
  - `isEqualValues(values: number[]): boolean` en `split.ts`: cada valor es 0 o 1.

- [ ] **Step 1: Tests de `proposeExitSplit` y `exitTakesShare`** (`exitSplit.test.ts`). Los ids son `'a'`, `'b'`, `'c'`, `'d'`, y los pesos están en unidades de la base:
  - Porcentajes, `a 50, b 30, c 20`, sale `c` → `[{a, 6250}, {b, 3750}]`.
  - Porcentajes, `a 0.02, b 0.01, c 99.97`, sale `c` → `[{a, 6667}, {b, 3333}]` (mayor resto).
  - Porcentajes, `a 0.01, b 0.01, c 0.01, d 99.97`, sale `d` → `[{a, 3334}, {b, 3333}, {c, 3333}]` (empate: por id).
  - El mismo caso con `people` en orden `c, b, a`: `a` sigue recibiendo 3334 y el resultado sale en el orden de `people`.
  - Porcentajes, `a 0, b 0, c 100`, sale `c` → `[{a, 5000}, {b, 5000}]`.
  - Porcentajes, `a 70, b 30, c 0`, sale `c` → `[{a, 7000}, {b, 3000}]` sin cambios, y `exitTakesShare` da false.
  - Porcentajes, `a 0, b 100`, sale `b` → `[{a, 10000}]`.
  - Partes iguales, `a 1, b 0, c 1`, sale `c` → `[{a, 1}, {b, 0}]`, y `exitTakesShare` da false.
  - Partes iguales, `a 0, b 0, c 1`, sale `c` → `[{a, 1}, {b, 1}]`, y `exitTakesShare` da true.
  - Para cada caso con porcentajes, la suma es 10000.
- [ ] **Step 2: Tests de `isEqualValues`:** `[0,1,1]` true, `[]` true, `[0,2]` false, `[0.5]` false.
- [ ] **Step 3: Correr y ver que fallan:** `npx jest src/domain`.
- [ ] **Step 4: Implementar.** Porcentajes: el total que queda (10000) se reparte en proporción a los valores de los que quedan (`fromWeight`). Si suman 0, va en partes iguales. Piso de cada uno; los centésimos que faltan, de a uno, a los de mayor resto, y si empatan, por id ascendente. Partes iguales: sin cambios, salvo que nadie más participe; entonces todos en 1.
- [ ] **Step 5: Correr y ver que pasan:** `npm run check`.
- [ ] **Step 6: Commit** `feat: cómo se reparte la parte de quien sale`

### Task 2: La versión del reparto al sumarse o salir, y pesos de partes iguales

**Files:**
- Create: `supabase/migrations/20261204000019_split_version_on_join_and_exit.sql`, `supabase/tests/255_split_version_members.test.sql`
- Modify: `supabase/functions/api/ops/members.ts` (`setHouseholdSplit`), `supabase/functions/api/ops/household.ts` (`createHousehold`), `src/domain/api/members.ts` (salida de `setHouseholdSplit`), `src/features/members/api.ts`, y sus tests (`members.test.ts`, `household.test.ts`)

**Interfaces:**
- Consumes: `isEqualValues` (tarea 1).
- Produces:
  - `setHouseholdSplit` devuelve `{ version: number }`, la `split_version` después de guardar. El contrato pasa a `output: z.strictObject({ version: z.int().min(1) })`.
  - `setHouseholdSplit(s): Promise<{ version: number }>` en `src/features/members/api.ts`.

- [ ] **Step 1: pgTAP `255`.** Con `tests.seed_home()`, la `split_version` sube una vez con cada uno de estos casos:
  - insertar una persona activa;
  - insertar el fondo;
  - pasar a alguien a `status = 'inactive'` sin cambiar su peso;
  - volver a activar el fondo.

  No sube al cambiar solo `display_name`.
- [ ] **Step 2: Tests de la función:**
  - `setHouseholdSplit` en partes iguales con un valor 2 da `bad_input` y no cambia nada;
  - `createHousehold` en partes iguales con `myWeight: 2` da `bad_input`;
  - `setHouseholdSplit` devuelve `{ version }` igual a la que queda en la base.
  - Caso de la Review Focus 5: con la versión leída, se suma alguien (`addUnconnectedMember`) y después `setHouseholdSplit` con la versión vieja da `stale`, no `members_mismatch`.
- [ ] **Step 3: Correr y ver que fallan:** `npm run test:api -- members household` y `npm run db:test` (o el script de pgTAP de `package.json`).
- [ ] **Step 4: Migración.** Un trigger `after insert or update of status on public.household_members` que llama a `private.bump_split_version()`. En el update, solo `when (old.status is distinct from new.status)`. Revocar la ejecución como en 000014. En la función: `isEqualValues` antes de `planSplitChange` cuando `basis = 'equal'` (`bad_input`), lo mismo en `createHousehold`, y `returning split_version` en `setHouseholdSplit`. La versión se lee después de escribir los pesos, porque cada peso la sube.
- [ ] **Step 5: Aplicar en local y correr:** `npx supabase migration up` (local) y después `npm run check`.
- [ ] **Step 6: Commit** `fix: sumarse o salir cambia la versión del reparto; partes iguales solo 0 o 1`

### Task 3: La salida con reparto, en la función

**Files:**
- Modify: `src/domain/permissions.ts` (+ test), `src/domain/errors.ts`, `src/i18n/es.ts` (`es.members.blockers.has_share` sale), `src/domain/api/members.ts`, `supabase/functions/api/ops/members.ts`, `supabase/functions/api/ops/members.test.ts`, `supabase/functions/api/ops/members.commit.test.ts` (si hace falta un caso con commit real), `src/features/members/api.ts`, `src/features/invitations/api.ts` (`leaveHousehold`)

**Interfaces:**
- Consumes: `proposeExitSplit`, `exitTakesShare` (tarea 1); `planSplitChange` (`splitChange.ts`).
- Produces:
  - `const exitSplit = z.strictObject({ values: z.array(z.strictObject({ memberId: z.guid(), value: z.int().min(0).max(10_000) })), version: z.int().min(1) })`, en el contrato.
  - `ExitBlocker` queda en `'last_admin' | 'has_wards'`; `'has_share'` sale de `exitBlockers` y de `RuleReason` (una parte ya no frena la salida).
  - `deactivateMember.input` y `leaveHousehold.input` suman `split: exitSplit.optional()`. Los valores son de las personas activas que quedan, cada una una vez. La forma del reparto no cambia.

- [ ] **Step 1: Tests** (`members.test.ts`). En un `beforeEach` nuevo, porcentajes `Ana 50, Beto 30, Caro 20, Abuela 0`, Abuela a cargo de Ana y sin medios de Caro:
  - Ana saca a Caro sin `split` → sale, y queda `Ana 62.5, Beto 37.5, Abuela 0`.
  - Ana saca a Caro con `split` `Ana 6000, Beto 4000, Abuela 0` y la versión actual → queda así.
  - Con `split` y una versión vieja → `stale`, Caro sigue activa y los pesos no cambian.
  - Con `split` que suma 9000 → `rule` / `split_total` con `remaining: 1000`.
  - Con `split` que incluye a Caro o no incluye a Abuela → `rule` / `members_mismatch`.
  - Con `split` y `archive: false`, siendo Caro dueña de un medio → `rule` / `has_resources`, y los pesos no cambian (Review Focus 3).
  - Caro sale por su cuenta (`leaveHousehold`) sin `split` → proporcional, como el primer caso.
  - Caro manda `split` en `leaveHousehold` → `no_permission`, y sigue activa (Review Focus 4).
  - Ana, administradora, sale con sucesores y `split` → queda el reparto que mandó.
  - Partes iguales con solo Caro en 1 → Ana saca a Caro y todos los que quedan pasan a 1. El fondo queda en 0.
  - Porcentajes `Ana 0, Beto 0, Caro 100` → sacar a Caro deja `Ana 33.34, Beto 33.33, Abuela 33.33` (Review Focus 1: empate por id).

  Además, reemplazar las aserciones de `has_share` por las nuevas: Beto con 30 % ya no está frenado, ni en `exitBlockers` (`permissions.test.ts`) ni en la función.
- [ ] **Step 2: Correr y ver que fallan:** `npm run test:api -- members`.
- [ ] **Step 3: Implementar.** En `exit()`, después de los bloqueos y los controles de responsable y recursos, y antes de `leave()`:
  - si llegó `split`: quien llama tiene que ser administrador (si no, `no_permission`). La `split_version` del hogar tiene que ser `split.version` (si no, `stale`). Después, `planSplitChange(idsQueQuedan, basis, split.values)` (si falla, `rule`), con `isEqualValues` en partes iguales;
  - si no llegó y `exitTakesShare`: `proposeExitSplit`;
  - los pesos se escriben con `toWeight`, y después corre `leave()`.

  Todo va en la transacción en curso. La comprobación de que suma la hace la base al confirmar (diferida). Pasar `caller` y `split` a `exit()`. El rol de administrador se toma al empezar, antes de los sucesores.
- [ ] **Step 4: Correr:** `npm run check`.
- [ ] **Step 5: Commit** `feat: quien sale deja su parte en la misma operación`

### Task 4: La app

**Files:**
- Create: `src/features/members/ExitSplit.tsx`, `src/features/members/ExitSplit.test.tsx`
- Modify: `src/ui/SplitEditor.tsx` (+ test), `app/configuracion/miembro/[id].tsx`, `app/configuracion/salir.tsx`, `app/configuracion/reparto.tsx`, `src/lib/api.ts`, `src/i18n/es.ts`, y los tests de pantallas que existan (`src/features/members/miembros.test.tsx` u otros que las monten)

**Interfaces:**
- Consumes: `proposeExitSplit`, `exitTakesShare` (tarea 1), `setHouseholdSplit` → `{ version }` (tarea 2), `split` en `deactivateMember` y `leaveHousehold` (tarea 3), `useOpenedVersion` (`src/ui/useOpenedVersion.ts`).
- Produces:
  - `SplitEditor`: `onBasisChange` pasa a ser opcional. Sin él no se muestra el selector de forma.
  - `ExitSplit({ household, leaverId, editable, onChange })`: muestra la propuesta solo si `exitTakesShare`; si no, no muestra nada y `onChange(null)`.
    - Editable: `SplitEditor` sin selector de forma, que arranca con `proposeExitSplit`.
    - No editable: una línea por persona, "Nombre: 62,5 %" (en partes iguales, "Nombre: participa"), bajo `es.leave.shareGoesTo`.
    - `onChange(split | null)` entrega `{ values, version: household.splitVersion }` cuando suma y es editable, o `null` si no corresponde mandar nada.
    - Si `household.splitVersion` cambia (llega el aviso), vuelve a la propuesta nueva y muestra `es.errors.stale`, con `key={household.splitVersion}` y `useOpenedVersion`.
  - `errorText(error)`: si es `rule` y `es.errors.reasons[reason]` existe, ese texto; si no, `es.errors.rule`.

- [ ] **Step 1: Tests:**
  - `ExitSplit` con `Ana 50, Beto 30, Caro 20` sacando a Caro:
    - editable: muestra 62,5 y 37,5, y `onChange` recibe `{ values: [{Ana, 6250}, {Beto, 3750}, ...], version }`;
    - no editable: muestra las líneas y `onChange(null)`;
    - con Caro en 0, no muestra nada;
    - editable, si llega otra `splitVersion` con `Ana 40, Beto 40, Caro 20`, vuelve a la propuesta nueva (50 y 50) y muestra `es.errors.stale` (Review Focus 2).
  - Pantalla de miembro (M4): cambiar solo el nombre manda `{ id, name }`; no cambiar nada no llama a `updateMember` y vuelve.
  - Salir (M6): un error `rule` con `reason: 'needs_admin'` muestra su texto, no `es.settings.failed`.
  - Reparto (M5): después de guardar, la relectura con la versión devuelta no muestra `es.errors.stale`. Una versión que llega por el aviso sí lo muestra.
  - `errorText`: `rule` con `reason: 'split_total'` da el texto del motivo; con un motivo sin texto, `es.errors.rule`.
- [ ] **Step 2: Correr y ver que fallan:** `npm test`.
- [ ] **Step 3: Implementar:**
  - **Miembro:** `Exit` monta `ExitSplit` editable y manda `split` cuando no es `null`; el botón se apaga mientras el reparto editable no sume. `MemberForm` manda solo lo que cambió, comparando con `member` como `perfil.tsx`.
  - **Salir:** `ExitSplit` editable si `me.role === 'admin'`, solo a la vista si no; `errorText(leave.error)` en las dos ramas (también en `DeleteHousehold`).
  - **Reparto:** `useOpenedVersion` y `saved(version)` con lo que devuelve `setHouseholdSplit`, antes de `router.back()`.
  - **Textos en `es.errors.reasons`, uno por motivo:** `split_total`, `members_mismatch`, `last_admin`, `has_wards`, `has_resources`, `guardian_invalid`, `name_mismatch`, `successor_invalid`, `needs_admin`, `archived`. Por ejemplo, `members_mismatch`: "Cambió quiénes están en el hogar. Volvé a abrir la pantalla.". Mantener el texto propio de `crossed_statement`.
  - **Nuevo `es.leave.shareGoesTo`:** "Tu parte del reparto pasa a los que quedan:". Para quien saca a otro: "Su parte del reparto pasa a los que quedan. Podés cambiar los números:".
- [ ] **Step 4: Correr:** `npm run check`.
- [ ] **Step 5: Commit** `feat: sacar del hogar en un paso, en la app`

### Task 5: Remoto, APK y prueba en los celulares (con el dueño)

**Files:**
- Modify: `docs/entornos.md`

- [ ] **Step 1:** `npx supabase db push --remote --dry-run`. Tiene que listar solo `20261204000019_split_version_on_join_and_exit.sql`.
- [ ] **Step 2: Con el visto bueno del dueño:**
  - `npx supabase db push --remote --yes`;
  - `npx supabase functions deploy api --remote --yes`;
  - el dueño corre `npm run api:smoke:remote`.

  La función nueva cambia la respuesta de `setHouseholdSplit`, así que el APK viejo da "No pudimos guardar" al guardar Reparto, aunque guarda. Avisarlo e instalar el APK nuevo en los dos celulares enseguida.
- [ ] **Step 3: APK:** `JAVA_HOME=~/.sdkman/candidates/java/21.0.5-tem ANDROID_HOME=/opt/homebrew/share/android-commandlinetools npx eas-cli build --local -p android -e preview --non-interactive --output ~/Downloads/hogarly-apk/hogarly-sacar-en-un-paso.apk`.
- [ ] **Step 4: Pruebas para el dueño, en español y paso a paso** (A administra; B y C, o B y alguien sin la app):
  1. Porcentajes A 50, B 30, sin la app 20. A saca al de 20: la confirmación muestra A 62,5 y B 37,5, y sale en un paso.
  2. Lo mismo, cambiando los números a 60/40 antes de confirmar: queda 60/40.
  3. B sale por su cuenta: ve "Tu parte del reparto pasa a los que quedan" sin poder cambiarla, y sale.
  4. A tiene la confirmación abierta mientras, en el otro celular con la cuenta de A, cambia el reparto. La confirmación muestra "Alguien lo cambió…" con la propuesta nueva.
  5. Reparto: guardar y volver a abrir no muestra "Alguien lo cambió".
  6. Pantalla de un miembro: guardar sin cambios no da error.
- [ ] **Step 5:** Anotar los resultados en `docs/entornos.md` ("Prueba de sacar en un paso") y hacer commit `docs: prueba de sacar en un paso`.
