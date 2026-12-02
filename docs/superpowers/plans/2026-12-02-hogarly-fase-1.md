# Hogarly, fase 1: base — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dejar el repo, la base y la app Android funcionando hasta que una persona entra con Google y crea su hogar, sin ver nada de otro hogar.

**Architecture:** App Expo que lee de Supabase bajo RLS y escribe por funciones SQL. El esquema aprobado es la primera migración; `create_household` es la primera función. Las reglas de fecha existen en SQL y en TypeScript y se prueban con los mismos casos.

**Tech Stack:** Expo 58, Expo Router, TypeScript estricto, Supabase (CLI 3.5.0), pgTAP, Jest (`jest-expo`), TanStack Query, `@react-native-google-signin/google-signin`.

**Spec:** [diseño](../specs/2026-12-02-hogarly-design.md) · [esquema SQL](../specs/2026-12-02-hogarly-schema.sql) · [controles del esquema](2026-12-02-schema-checks.sql)

## Global Constraints

- Solo Android en el MVP; nada exclusivo de Android, para sumar iPhone después.
- Ingreso solo con Google. Sin contraseñas ni códigos.
- Ningún porcentaje, medio, categoría o fecha en el código de lógica. Los textos y valores iniciales van en `src/i18n/es.ts`.
- Textos en español (trato de vos), solo en `src/i18n/es.ts`.
- Montos en enteros de la unidad mínima. Porcentajes en centésimas enteras (33,33 % = 3333).
- TypeScript `strict`. Expo se instala con `npx expo install` para que elija versiones compatibles. Node 26 es válido para Expo 58.
- Una migración aplicada en remoto no se edita. Esquema solo por migraciones, nunca desde el panel.
- Toda función nueva en `public` hace `revoke ... from public, anon` y da permiso solo a `authenticated`.
- Cada commit termina con la línea de atribución de la sesión que lo haga.

## Review Focus

1. **Función nueva ejecutable sin sesión**, porque Supabase da permisos por defecto: ninguna función de `public` la puede ejecutar `anon` (tarea 4).
2. **Sin red al abrir la app:** a quien ya tiene hogar no se lo manda a "crear hogar"; ve un reintento (tarea 7).
3. **Doble toque o reintento en "Crear hogar":** queda un solo hogar y la persona entra a él (tareas 4 y 7).
4. **Coma o punto decimal en porcentajes:** "33,33" y "33.33" valen lo mismo; "33,333" se rechaza (tarea 5).
5. **De noche en Argentina el servidor ya está en el día siguiente:** el primer período usa la fecha del hogar (tarea 4).

## Archivos

| Ruta | Responsabilidad |
|---|---|
| `supabase/migrations/20261202000000_initial_schema.sql` | El esquema aprobado |
| `supabase/migrations/20261202000100_create_household.sql` | Primera función |
| `supabase/tests/*.test.sql` | pgTAP, un archivo por tema |
| `shared-cases/date-rules.json` | Casos de fecha para SQL y TypeScript |
| `scripts/build-shared-cases.mjs` | Genera la prueba SQL desde el JSON |
| `src/domain/dateRule.ts`, `src/domain/split.ts` | Cálculo puro |
| `src/lib/supabase.ts`, `src/lib/database.types.ts` | Cliente y tipos generados |
| `src/features/auth/`, `src/features/household/` | API, hooks y componentes de cada área |
| `src/i18n/es.ts` | Textos y valores iniciales |
| `app/` | Rutas, sin lógica |

---

### Task 1: Repo y GitHub

**Files:**
- Delete: `src/Main.java`
- Modify: `.gitignore`, `hogarly.iml`
- Create: `README.md`

**Interfaces:**
- Produces: rama `main` con el primer commit, rama `fase-1` para el resto, remoto `origin` privado en `github.com/WallKsys/hogarly`.

- [ ] **Step 1:** Sacar del índice la plantilla sin borrar la configuración del IDE: `git rm -r --cached .idea hogarly.iml src/Main.java`, y borrar del disco solo `src/Main.java`. El índice es lo único que existe de la plantilla; no hay commits que perder.
- [ ] **Step 2:** Reemplazar `.gitignore` por: `node_modules/`, `.expo/`, `dist/`, `android/`, `ios/`, `.env*` (con `!.env.example`), `supabase/.temp/`, `supabase/.branches/`, `.superpowers/`, `.idea/`, `*.iml`, `out/`, `.DS_Store`, `*.keystore`, `*.jks`, `google-services.json`.
- [ ] **Step 3:** Pasar `hogarly.iml` a módulo web (en disco, sin versionar): `<module type="WEB_MODULE" version="4">` con `excludeFolder` para `node_modules`, `.expo` y `android`, sin `inheritedJdk`.
- [ ] **Step 4:** `README.md`: qué es Hogarly en un párrafo y enlaces al diseño y a este plan.
- [ ] **Step 5:** Verificar. Run: `git add .gitignore README.md docs && git status --short`. Expected: solo `.gitignore`, `README.md` y `docs/`; nada de `.idea`, `.superpowers` ni `Main.java`.
- [ ] **Step 6:** Commit en `main`: `docs: diseño y plan de Hogarly`.
- [ ] **Step 7:** Comprobar que no exista `WallKsys/hogarly` (`gh repo view WallKsys/hogarly` debe fallar) y crear: `gh repo create WallKsys/hogarly --private --source . --remote origin --push`. Expected: `gh repo view --json visibility -q .visibility` → `PRIVATE`.
- [ ] **Step 8:** `git switch -c fase-1`.

### Task 2: Proyecto Expo

**Files:**
- Create: `package.json`, `app.config.ts`, `tsconfig.json`, `jest.config.js`, `app/_layout.tsx`, `app/index.tsx`, `src/i18n/es.ts`, `.env.example`
- Test: `src/i18n/es.test.ts`

**Interfaces:**
- Produces: `npm run typecheck`, `npm test`, `npm run check` (los dos anteriores más las pruebas de base desde la tarea 3); alias `@/` → `src/`; `es` (objeto de textos con `as const`); variables `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`.

- [ ] **Step 1:** Generar con `npx create-expo-app@5.0.0 --template blank-typescript` en una carpeta temporal y copiar al repo sin pisar `.gitignore`, `README.md` ni `docs/`.
- [ ] **Step 2:** `npx expo install expo-router expo-dev-client expo-linking expo-constants expo-localization react-native-safe-area-context react-native-screens @react-native-async-storage/async-storage`; `npm i @supabase/supabase-js @tanstack/react-query`; `npx expo install --dev jest-expo jest @types/jest @testing-library/react-native`.
- [ ] **Step 3:** `app.config.ts`: nombre `Hogarly`, slug `hogarly`, scheme `hogarly`, `android.package` `com.hogarly.app`, `userInterfaceStyle: 'automatic'`, plugin `expo-router`. `tsconfig.json` extiende `expo/tsconfig.base` con `strict` y `noUncheckedIndexedAccess`.
- [ ] **Step 4:** Prueba que falla:

```ts
import { es } from '@/i18n/es';

test('los valores iniciales del hogar son datos, no lógica', () => {
  expect(es.defaults.cashMethodName).toBe('Efectivo');
  expect(es.defaults.categories.length).toBeGreaterThanOrEqual(5);
  expect(new Set(es.defaults.categories).size).toBe(es.defaults.categories.length);
});
```

- [ ] **Step 5:** Run: `npm test`. Expected: FAIL, no encuentra `@/i18n/es`.
- [ ] **Step 6:** Crear `src/i18n/es.ts` con `es.defaults` (categorías: Comida, Casa, Servicios, Transporte, Salud, Salidas, Ropa, Otros) y las rutas mínimas (`app/index.tsx` muestra `es.appName`).
- [ ] **Step 7:** Run: `npm test && npm run typecheck && npx expo-doctor`. Expected: todo pasa.
- [ ] **Step 8:** Commit: `feat: proyecto Expo`.

### Task 3: Supabase local y esquema

**Files:**
- Create: `supabase/config.toml`, `supabase/migrations/20261202000000_initial_schema.sql`, `supabase/tests/00_helpers.test.sql`, `supabase/tests/{10_date_rules,20_cycles,30_integrity,40_split,50_balances,60_privacy,70_permissions,80_member_exit}.test.sql`
- Modify: `package.json`

**Interfaces:**
- Produces: `npm run db:reset`, `npm run db:test`, `npm run db:types` (escribe `src/lib/database.types.ts`); en pruebas SQL `tests.as_user(uuid)`, `tests.as_anon()`, `tests.as_owner()`. El archivo de ayudas se confirma (`commit`) y lleva `plan(1)`, porque el corredor exige un plan por archivo. `as_user` fija `role authenticated` y `request.jwt.claims` con ese `sub`.

- [ ] **Step 1:** `npm i -D supabase@3.5.0`, `npx supabase init`, y en `config.toml`: `project_id = "hogarly"`, registro por email deshabilitado (`auth.email.enable_signup = false`).
- [ ] **Step 2:** Escribir las pruebas portando **cada** `pg_temp.ok(...)` de `2026-12-02-schema-checks.sql` a pgTAP con el mismo texto y los mismos valores: errores con `throws_ok` y el mismo SQLSTATE, resto con `ok`/`is`. Cada archivo arma sus datos dentro de `begin ... rollback`. Donde el original usa `test.uid`, usar `tests.as_user`. Son 65.
- [ ] **Step 3:** Run: `npx supabase start && npm run db:test`. Expected: FAIL, no existe `public.households`.
- [ ] **Step 4:** Copiar el esquema a la migración, sin `begin;`/`commit;` ni la línea "Todavía NO es una migración". Agregar al final, para que lo que se cree después no quede abierto:

```sql
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema private revoke execute on functions from public;
```

- [ ] **Step 5:** Run: `npm run db:reset && npm run db:test`. Expected: 66 pruebas (65 + la de ayudas), 0 fallas. **Si algo difiere del PostgreSQL de prueba, parar e informar**: es la primera vez que corre en Supabase real.
- [ ] **Step 6:** `npm run db:types && npm run typecheck`. Expected: pasa.
- [ ] **Step 7:** Commit: `feat: esquema inicial con pruebas`.

### Task 4: `create_household`

**Files:**
- Create: `supabase/migrations/20261202000100_create_household.sql`
- Test: `supabase/tests/90_create_household.test.sql`

**Interfaces:**
- Consumes: `private.ensure_cycle_for_date(uuid, date)`, `private.household_today(uuid)`, `tests.as_user(uuid)`.
- Produces:

```sql
public.create_household(
  p_name text, p_currency_code text, p_currency_exponent smallint, p_time_zone text,
  p_period_rule jsonb, p_default_visibility public.visibility, p_split_basis public.split_basis,
  p_display_name text, p_my_weight numeric,
  p_unconnected jsonb,      -- [{"display_name":"Abuela","split_weight":0}]
  p_categories text[], p_cash_name text
) returns uuid              -- household_id. SECURITY DEFINER, search_path = ''
```

Errores: sin sesión `28000`; ya tiene hogar `23505`; zona horaria inexistente `22023`; regla inválida o reparto que no cierra `23514`.

- [ ] **Step 1: Pruebas que fallan**
  - Con `as_user(U1)`, partes iguales y Abuela con 0: devuelve un id; hay 2 miembros; U1 es `admin` y toma la visibilidad inicial del hogar; Abuela no tiene `user_id` y su responsable es U1; hay tantas categorías como se pasaron; existe "Efectivo" con `payer_member_id` nulo, `ask_always` y sin cuotas.
  - El único período contiene `private.household_today(id)`. Repetirlo con `Pacific/Kiritimati` y con `Etc/GMT+12`, que siempre están en días distintos, y regla `day_of_month` igual al día de hoy en Kiritimati: los dos `starts_on` difieren.
  - Porcentajes 70 (yo) y 30 (Abuela): se acepta. 70 y 20: `23514` al cerrar (`set constraints all immediate`).
  - Segunda llamada del mismo usuario: `23505`, y sigue habiendo un solo hogar suyo.
  - Zona `Marte/Olimpo`: `22023`. Regla `{"kind":"manual"}`: `23514`. `as_anon()`: `42501`.
  - U2 crea otro hogar: no ve hogar, miembros ni categorías de U1, y al revés.
  - Ninguna función de `public` la ejecuta `anon`:

```sql
select is_empty($$
  select p.oid::regprocedure::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and has_function_privilege('anon', p.oid, 'execute')
$$, 'anon no ejecuta ninguna función de public');
```

- [ ] **Step 2:** Run: `npm run db:test`. Expected: FAIL, no existe `create_household`.
- [ ] **Step 3:** Implementar. El usuario sale de `auth.uid()`, nunca de un parámetro. La zona se valida contra `pg_timezone_names`. `revoke ... from public, anon` y `grant execute ... to authenticated`.
- [ ] **Step 4:** Run: `npm run db:reset && npm run db:test && npm run db:types`. Expected: todo pasa.
- [ ] **Step 5:** Commit: `feat: crear hogar`.

### Task 5: Fechas y reparto en TypeScript

**Files:**
- Create: `shared-cases/date-rules.json`, `scripts/build-shared-cases.mjs`, `src/domain/dateRule.ts`, `src/domain/split.ts`
- Test: `src/domain/dateRule.test.ts`, `src/domain/split.test.ts`, `supabase/tests/15_shared_date_rules.test.sql` (generado)

**Interfaces:**
- Produces:

```ts
export type DateRule =
  | { kind: 'day_of_month'; day: number }
  | { kind: 'week_of_month'; week: '1' | '2' | '3' | '4' | 'last'; weekday: 1|2|3|4|5|6|7 };
export type LocalDate = string;                       // 'YYYY-MM-DD'
export function resolveDateRule(rule: DateRule, inMonthOf: LocalDate): LocalDate;
export function nextOccurrence(rule: DateRule, after: LocalDate): LocalDate;
export function lastOccurrence(rule: DateRule, onOrBefore: LocalDate): LocalDate;
export function todayIn(timeZone: string, now?: Date): LocalDate;

export type SplitBasis = 'equal' | 'percentage';
export function parsePercent(text: string): number | null;   // centésimas; null si es inválido
export function checkSplit(basis: SplitBasis, values: number[]):
  { ok: true } | { ok: false; remaining: number };            // centésimas; negativo = sobra
```

- [ ] **Step 1:** `date-rules.json`: casos `{ fn, rule, date, expected }` con los de `2026-12-02-schema-checks.sql` (jueves de la primera semana: 2026-12-03, 2027-01-07, 2027-02-04, 2027-05-06; día 31 en febrero; último viernes de diciembre 2026; vencimientos 2026-12-09 y 2027-01-06), más uno de `lastOccurrence` anterior al día de la regla y uno que cruza de año.
- [ ] **Step 2:** `build-shared-cases.mjs` genera la prueba pgTAP; con `--check` sale con error si el archivo generado no coincide con el JSON. Sumar `--check` a `npm run check`.
- [ ] **Step 3: Pruebas que fallan**

```ts
test.each(cases)('$fn $date', ({ fn, rule, date, expected }) =>
  expect(fns[fn](rule, date)).toBe(expected));

test('de noche en Argentina sigue siendo hoy', () =>
  expect(todayIn('America/Argentina/Buenos_Aires', new Date('2026-12-03T01:30:00Z'))).toBe('2026-12-02'));

test.each([['33,33', 3333], ['33.33', 3333], ['60', 6000], ['0', 0], ['100', 10000],
  ['33,333', null], ['-5', null], ['101', null], ['', null], ['abc', null]])('%s', (text, n) =>
  expect(parsePercent(text)).toBe(n));

test.each([
  ['percentage', [6000, 4000], { ok: true }],
  ['percentage', [3333, 3333, 3333], { ok: false, remaining: 1 }],
  ['percentage', [6000, 5000], { ok: false, remaining: -1000 }],
  ['equal', [1, 1, 0], { ok: true }],
  ['equal', [0, 0], { ok: false, remaining: 0 }],
] as const)('%s %j', (basis, values, out) => expect(checkSplit(basis, [...values])).toEqual(out));
```

- [ ] **Step 4:** Run: `npm test`. Expected: FAIL, módulos inexistentes.
- [ ] **Step 5:** Implementar con aritmética de fechas en UTC, sin `Date` local.
- [ ] **Step 6:** Run: `npm run check`. Expected: pasa en TypeScript y en SQL.
- [ ] **Step 7:** Commit: `feat: reglas de fecha y reparto compartidas`.

### Task 6: Ingreso con Google

**Files:**
- Create: `src/lib/supabase.ts`, `src/features/auth/{api.ts,SessionProvider.tsx}`, `app/(auth)/ingresar.tsx`
- Modify: `app.config.ts`, `supabase/config.toml`
- Test: `src/features/auth/api.test.ts`

**Interfaces:**
- Produces:

```ts
export type SignInResult = 'signed-in' | 'cancelled';
export function signInWithGoogle(): Promise<SignInResult>;    // lanza AuthError
export function signOut(): Promise<void>;                     // cierra también la sesión de Google
export function useSession(): { status: 'loading' | 'signed-out' | 'signed-in'; userId: string | null };
```

- [ ] **Step 1:** `npx expo install @react-native-google-signin/google-signin`, con su plugin en `app.config.ts`. En `config.toml`, `[auth.external.google]` habilitado con `client_id = "env(GOOGLE_WEB_CLIENT_ID)"` y `secret = "env(GOOGLE_SECRET)"`; los valores van en `.env`, sin versionar.
- [ ] **Step 2: Pruebas que fallan** (Google y Supabase simulados): con `idToken` llama `signInWithIdToken({ provider: 'google', token })` y devuelve `'signed-in'`; si la persona cancela devuelve `'cancelled'` y no llama a Supabase; sin `idToken` lanza `AuthError`; un error de Supabase lanza `AuthError`; `signOut` cierra Supabase aunque Google falle.
- [ ] **Step 3:** Run: `npm test -- auth`. Expected: FAIL.
- [ ] **Step 4:** Implementar. Sesión en AsyncStorage, con renovación automática solo con la app en primer plano. La pantalla: nombre, una frase, "Entrar con Google"; el botón se deshabilita mientras trabaja y el error se muestra con reintento.
- [ ] **Step 5:** Run: `npm run check`. Expected: pasa.
- [ ] **Step 6:** Commit: `feat: ingreso con Google`.

### Task 7: Crear el hogar desde la app

**Files:**
- Create: `src/features/household/{api.ts,useMyHousehold.ts,nextRoute.ts,onboarding.ts}`, `src/ui/{DateRulePicker,SplitEditor}.tsx`, `app/(onboarding)/{hogar,periodo,miembros}.tsx`, `app/(tabs)/{_layout,index}.tsx`
- Modify: `app/_layout.tsx`, `src/i18n/es.ts`
- Test: `nextRoute.test.ts`, `onboarding.test.ts`, `api.test.ts` (en `src/features/household/`), `src/ui/SplitEditor.test.tsx`

**Interfaces:**
- Consumes: `useSession`, `checkSplit`, `parsePercent`, `nextOccurrence`, `todayIn`, RPC `create_household`.
- Produces:

```ts
type Membership = { status: 'loading' | 'error' } | { status: 'ready'; householdId: string | null };
export function nextRoute(session: 'loading' | 'signed-out' | 'signed-in', m: Membership):
  'splash' | 'sign-in' | 'retry' | 'onboarding' | 'home';

export type Draft = {
  name: string; currencyCode: string; timeZone: string; periodRule: DateRule;
  visibility: 'open' | 'private'; displayName: string; basis: SplitBasis;
  myValue: number; unconnected: { displayName: string; value: number }[];
};
export function draftErrors(d: Draft): Partial<Record<'name' | 'displayName' | 'members' | 'split', string>>;
export function toRpcParams(d: Draft): CreateHouseholdParams;   // tipo generado del RPC
export function createHousehold(d: Draft): Promise<string>;     // householdId
```

- [ ] **Step 1: Pruebas que fallan**
  - `nextRoute`: sin sesión → `sign-in`; sesión y `loading` → `splash`; sesión y **`error` → `retry`, nunca `onboarding`**; `householdId: null` → `onboarding`; con id → `home`.
  - `draftErrors`: nombre vacío o de más de 60; nombre propio de más de 40; nombres de miembros repetidos; porcentajes 70 + 20 → error en `split` con "Falta 10 %"; 70 + 30 → sin errores; una persona sola en partes iguales → sin errores.
  - `toRpcParams`: porcentajes 3333 → `33.33`; en partes iguales, 1 o 0; exponente según la moneda (ARS 2, CLP 0, KWD 3) con `Intl.NumberFormat(...).resolvedOptions().maximumFractionDigits`; categorías y "Efectivo" salen de `es.defaults`.
  - `createHousehold`: ante `23505` no falla; consulta el hogar propio y devuelve su id. Otro error se lanza.
  - `SplitEditor`: con 60 y 30 muestra "Falta 10 %" y deshabilita continuar; con 60 y 40, lo habilita.
- [ ] **Step 2:** Run: `npm test -- household SplitEditor`. Expected: FAIL.
- [ ] **Step 3:** Implementar los tres pasos: 1) nombre, tu nombre, moneda (inicial: la del celular) y privacidad inicial; 2) inicio del período con `DateRulePicker` (día del mes, o Semana Primera/Segunda/Tercera/Cuarta/Última y día), con los próximos tres inicios; 3) miembros sin conexión y reparto, con la aclaración de que los demás registrados se invitan después. La zona horaria sale del celular. Pastillas para elegir, filas con flecha para abrir.
- [ ] **Step 4:** Inicio provisorio: nombre del hogar, período en curso, miembros y "Cerrar sesión". `app/_layout.tsx` aplica `nextRoute`.
- [ ] **Step 5:** Run: `npm run check`. Expected: pasa.
- [ ] **Step 6:** Commit: `feat: crear hogar desde la app`.

### Task 8: Prueba en un celular real

**Files:**
- Create: `eas.json`, `docs/entornos.md`

**Interfaces:**
- Consumes: todo lo anterior. Los pasos **[Vos]** necesitan sus cuentas: quien ejecuta se detiene y los pide.

- [ ] **Step 1 [Vos]:** Crear el proyecto remoto de prueba en Supabase y una cuenta de Expo; `! npx supabase login` y `! npx eas-cli login`.
- [ ] **Step 2:** `eas.json` con un perfil `development` (`developmentClient: true`, Android APK, distribución interna). `npx eas-cli credentials` para obtener la huella SHA-1.
- [ ] **Step 3 [Vos]:** En Google Cloud, pantalla de consentimiento con los dos emails como testers, cliente OAuth web y cliente Android (`com.hogarly.app` + SHA-1). Cargar el cliente web en Supabase (proveedor Google, con registro por email apagado) y en `.env`.
- [ ] **Step 4:** Mostrar las migraciones pendientes (`npx supabase db push --dry-run`) y, **con el visto bueno del dueño del repo**, aplicarlas con `npx supabase db push`.
- [ ] **Step 5:** Verificar y anotar en `docs/entornos.md`: límites y pausas del plan gratuito, disponibilidad de pg_cron y costo del ingreso con Google, cada uno con su enlace y fecha.
- [ ] **Step 6:** `npx eas-cli build --profile development --platform android` e instalar en dos celulares.
- [ ] **Step 7:** Lista de aceptación, con resultado anotado: dos cuentas entran; cada una crea su hogar; ninguna ve el otro; cerrar y reabrir mantiene la sesión; cancelar el ingreso no rompe; en modo avión se ve "reintentar" y no "crear hogar"; doble toque en "Crear" deja un solo hogar.
- [ ] **Step 8:** Commit: `docs: entornos y prueba de la fase 1`; pedir revisión y, con el visto bueno, abrir el PR de `fase-1` a `main`.
