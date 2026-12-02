# Hogarly, fase 2: configuración — Plan de implementación

> **Estado: borrador para revisar. No se programa hasta que el dueño lo apruebe y responda las decisiones abiertas.**

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que un hogar se configure entero desde la app: miembros, invitaciones, fondo, reparto, período, categorías, medios, tarjetas y resúmenes.

**Architecture:** Cada cambio es una función SQL que verifica sesión, pertenencia y rol; la app lee bajo RLS. Los resúmenes se crean a demanda, igual que los períodos. Las reglas de fecha y de resumen se prueban con los mismos casos en SQL y en TypeScript.

**Tech Stack:** el de la fase 1. Sin librerías nuevas.

**Spec:** [diseño](../specs/2026-12-02-hogarly-design.md), secciones 5.1 a 5.5, 7, 10 y 12 · [esquema SQL](../specs/2026-12-02-hogarly-schema.sql) · [fase 1](2026-12-02-hogarly-fase-1.md)

## Decisiones tomadas

1. **Varios hogares por persona**, desde ahora (tarea 1). A la espera de aprobación.
2. **Invitación sin enlace:** se ve al entrar con el email invitado.
3. **Solo administradores** crean y editan medios y tarjetas. Que también sean los únicos que confirman fechas, a la espera de aprobación.
4. **Al irse**, se listan sus recursos y se archivan al confirmar.
5. **Saldo cero para salir por su cuenta**, y cuotas futuras según el diseño 5.1. En esta fase no hay gastos: el control se agrega en la fase 3 (cuotas) y la 4 (saldos), con `create or replace` de `deactivate_member`.

## Global Constraints

- Valen todas las de la fase 1.
- Migraciones nuevas; las dos aplicadas en remoto no se editan. `db push` al remoto, solo con el visto bueno del dueño.
- El usuario sale siempre de `auth.uid()`. El hogar llega por parámetro o sale del objeto, y toda función verifica que quien llama sea miembro activo **de ese** hogar.
- Errores: sin sesión o sin hogar `28000`; sin permiso `42501`; no existe o es de otro hogar `P0002`; dato inválido `22023`; regla del hogar `23514`; ya existe `23505`.
- Las funciones que crean períodos o resúmenes se llaman en una instrucción propia.

## Review Focus

1. **Una persona en dos hogares** ve o escribe en el equivocado, o un administrador de uno actúa como tal en el otro: se rechaza (todas).
2. **Un administrador se quita el rol o se va y el hogar queda sin ninguno**, también con dos administradores a la vez: se rechaza (tarea 3).
3. **Alguien acepta con un email distinto del invitado**, o una invitación vencida, anulada o usada: se rechaza y no revela el hogar (tarea 4).
4. **Un id de miembro, medio o categoría de otro hogar**: `P0002`, sin confirmar que existe (todas).
5. **Corregir un cierre hasta cruzarse con el vecino**: se rechaza el cruce y ningún período se queda sin orden (tarea 7).

## Archivos

| Ruta | Responsabilidad |
|---|---|
| `supabase/migrations/202612030000{00..06}_*.sql` | Una por tarea con SQL, en orden |
| `supabase/tests/1{00,10,20,30,40,50}_*.test.sql` | pgTAP por tarea |
| `supabase/tests/190_five_households.test.sql` | Los cinco hogares del diseño |
| `shared-cases/statements.json`, `src/domain/statement.ts` | Fechas de resumen |
| `src/features/{members,payment-methods,household}/` | API, hooks y componentes |
| `app/configuracion/` | `index`, `perfil`, `miembros`, `reparto`, `invitaciones`, `periodo`, `categorias`, `medios`, `medio/[id]` |

---

### Task 1: Varios hogares

**Interfaces — Produces:**

```sql
private.my_household_ids() returns uuid[];  private.my_member_ids() returns uuid[]
private.my_member_id(p_household uuid);     private.is_admin(p_household uuid)
private.household_is_open(p_household uuid)
public.my_balances(p_household uuid, p_member uuid default null)
public.create_household(p_id uuid, …los demás igual) returns uuid   -- mismo id y mismo creador: devuelve el hogar
```

Se eliminan las versiones sin hogar. El índice único pasa a `(household_id, user_id)` entre activos.

- [ ] **Step 1: Pruebas que fallan:** Ana es administradora en el hogar 1 y miembro común en el 2. Ve los dos y ninguno de un tercero; no crea categorías en el 2 (`42501`); sus saldos no se mezclan; sus privados del 1 no los ve nadie del 2; al salir del 1 conserva el 2. Dos veces en el mismo hogar `23505`. `create_household` repetido con el mismo id devuelve el mismo hogar; con el id de otro `23505`.
- [ ] **Step 2:** `npm run db:test`. Expected: FAIL. La prueba "un hogar por usuario" y la de segundo hogar `23505` se reemplazan por las nuevas; las demás no se tocan.
- [ ] **Step 3:** Implementar en una migración nueva. Las 21 políticas se recrean con `household_id = any ((select private.my_household_ids())::uuid[])`.
- [ ] **Step 4:** App: `useMyHouseholds` devuelve la lista; el elegido se guarda por usuario en el celular y, si ya no es suyo, se pide elegir. Pruebas: uno entra directo; dos muestra el selector; un error es `retry`; cambiar de hogar no muestra datos del anterior; doble toque en "Crear hogar" manda el mismo id.
- [ ] **Step 5:** `npm run db:reset && npm run db:types && npm run check`. Expected: pasa. Commit: `feat: varios hogares`.

### Task 2: Perfil y base común

**Interfaces — Produces:**

```sql
private.require_member(p_household uuid) returns uuid   -- 28000 sin sesión; 42501 si no es miembro
private.require_admin(p_household uuid) returns uuid    -- además 42501
public.set_my_profile(p_household uuid, p_display_name text, p_visibility public.visibility, p_notifications boolean) returns void
```

- [ ] **Step 1: Pruebas que fallan:** cambia solo mi fila; nombre vacío `23514`; sin sesión `28000`; pasar a privado no toca gastos ya guardados; anon `42501`.
- [ ] **Step 2:** `npm run db:test`. Expected: FAIL, no existe la función.
- [ ] **Step 3:** Implementar. Ampliar la lista cerrada de la prueba 90 con las funciones de `public` que puede ejecutar `authenticated`.
- [ ] **Step 4:** Pantallas `configuracion/index` (filas con flecha) y `perfil`; acceso desde Inicio. Prueba: guardar llama a `set_my_profile` y un error deja lo escrito.
- [ ] **Step 5:** `npm run db:reset && npm run db:types && npm run check`. Expected: pasa. Commit: `feat: perfil`.

### Task 3: Miembros y reparto

**Interfaces — Consumes:** `require_member`, `require_admin`. **Produces:**

```sql
public.add_unconnected_member(p_household uuid, p_display_name text, p_guardian uuid) returns uuid
public.update_member(p_member uuid, p_display_name text, p_role public.member_role, p_guardian uuid) returns void
public.set_household_split(p_household uuid, p_basis public.split_basis, p_weights jsonb) returns void  -- [{"member_id":…,"weight":…}], todos los activos
public.deactivate_member(p_member uuid, p_guardian uuid, p_archive boolean) returns void   -- p_archive: confirma archivar sus recursos
public.enable_fund(p_household uuid, p_display_name text, p_guardian uuid) returns uuid                 -- crea o reactiva
```

`set_household_split` no está en el diseño: hace falta porque cambiar de a un miembro nunca suma 100.

- [ ] **Step 1: Pruebas que fallan:**
  - El nuevo sin conexión entra con 0 en porcentajes y con 1 en partes iguales.
  - Responsable: registrado, activo y del mismo hogar; si no, `23514` (o `P0002` si es de otro).
  - Quitar el rol al último administrador, o desactivarlo: `23514`. Con dos, el segundo intento falla.
  - `set_household_split` 70/20 `23514`; 70/30 pasa; falta un activo `22023`; miembro ajeno `P0002`.
  - `deactivate_member`: con gente a cargo `23514`; con parte en porcentajes `23514`; con medios o tarjetas activos y sin `p_archive`, `23514`, y con él se archivan; uno mismo puede salir y un administrador puede sacar a otro; bien hecho, pierde el acceso en el momento.
  - Fondo: no tiene parte; uno por hogar; un miembro común no lo crea `42501`.
- [ ] **Step 2:** `npm run db:test`. Expected: FAIL.
- [ ] **Step 3:** Implementar. Bloquear la fila del hogar antes de contar administradores.
- [ ] **Step 4:** Pantallas `miembros` y `reparto` (reusa `SplitEditor`). Pruebas: el último administrador no muestra "Quitar rol"; 60/30 no deja guardar.
- [ ] **Step 5:** `npm run check`. Expected: pasa. Commit: `feat: miembros y reparto`.

### Task 4: Invitaciones

**Interfaces — Produces:**

```sql
public.create_invitation(p_household uuid, p_email text, p_role public.member_role, p_member uuid) returns uuid   -- p_member: perfil a reclamar o null
public.revoke_invitation(p_invitation uuid) returns void
public.preview_invitation() returns table (id uuid, household_name text, invited_by text)       -- las de mi email
public.accept_invitation(p_invitation uuid) returns uuid                                        -- household_id
```

El email sale de `auth.users`, con `email_confirmed_at` no nulo; nunca de un parámetro.

- [ ] **Step 1: Pruebas que fallan:**
  - Email normalizado; segunda pendiente `23505`, pero si la anterior venció se anula y se crea otra.
  - Reclamar un perfil: conserva su id y su historial, pierde el responsable y toma la visibilidad inicial del hogar. Uno ya conectado, inactivo o el fondo: `23514`.
  - Aceptar: otro email, vencida, anulada o usada, todas `P0002`. Si ya es miembro de ese hogar `23505`; tener otro hogar no impide. Dos aceptaciones seguidas: una sola entra.
  - `preview_invitation` no devuelve nada a otro email.
- [ ] **Step 2:** `npm run db:test`. Expected: FAIL.
- [ ] **Step 3:** Implementar, bloqueando la invitación con `for update`.
- [ ] **Step 4:** `nextRoute` suma `'invited'` entre `splash` y `onboarding`: sin hogar y con invitación. Quien ya tiene uno la ve en Inicio. Un error al consultarlas es `retry`, nunca `onboarding`. Pantallas `invitaciones` y "Te invitaron a…" (Entrar / Crear el mío).
- [ ] **Step 5:** `npm run check`. Expected: pasa. Commit: `feat: invitaciones`.

### Task 5: Período y categorías

**Interfaces — Produces:** `public.set_period_rule(p_household uuid, p_rule jsonb) returns void`. Las categorías se escriben directo: el permiso ya existe.

- [ ] **Step 1: Pruebas que fallan:** el período en curso no cambia; los futuros conservan `id` y `seq`, sin huecos; el primero nuevo dura entre 15 y 49 días; los pasados no se tocan; regla manual `23514`; miembro común `42501`. Categorías: duplicada sin distinguir mayúsculas `23505`; archivar libera el nombre.
- [ ] **Step 2:** `npm run db:test`. Expected: FAIL.
- [ ] **Step 3:** Implementar, recalculando los futuros en orden con el hogar bloqueado.
- [ ] **Step 4:** Pantallas `periodo` (muestra el empalme antes de guardar) y `categorias`.
- [ ] **Step 5:** `npm run check`. Expected: pasa. Commit: `feat: período y categorías`.

### Task 6: Medios y tarjetas

**Interfaces — Produces:**

```sql
public.save_payment_method(p_household uuid, p_id uuid, p_name text, p_payer uuid, p_split_mode public.split_mode,
  p_assigned uuid, p_installments boolean, p_closing_rule jsonb, p_due_rule jsonb,
  p_first_closes_on date, p_first_cycle_offset smallint) returns uuid     -- p_id null = nuevo
public.save_card(p_id uuid, p_method uuid, p_holder uuid, p_label text,
  p_split_mode public.split_mode, p_assigned uuid) returns uuid
public.archive_payment_method(p_id uuid) returns void                     -- archiva también sus tarjetas
```

- [ ] **Step 1: Pruebas que fallan:** un cierre sin vencimiento `23514`; pagador inactivo o ajeno se rechaza; asignado sin `assigned_to_member` `23514`; con cierre crea el primer resumen en el período elegido; editar no toca resúmenes confirmados; archivar no borra; efectivo no puede tener cierre.
- [ ] **Step 2:** `npm run db:test`. Expected: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Pantallas `medios` y `medio/[id]`: filas Paga, Reparto, Cuotas, Cierre y Vencimiento; `DateRulePicker` suma la opción "A mano". Prueba: elegir "A mano" guarda `{"kind":"manual"}`.
- [ ] **Step 5:** `npm run check`. Expected: pasa. Commit: `feat: medios y tarjetas`.

### Task 7: Resúmenes

**Interfaces — Produces:**

```sql
private.ensure_statement(p_method uuid, p_date date) returns uuid   -- el primero que cierra ese día o después
public.set_statement_dates(p_statement uuid, p_closes_on date, p_due_on date) returns void   -- queda confirmado
public.confirm_statement(p_statement uuid) returns void
```

```ts
export function nextStatement(closing: DateRule | Manual, due: DateRule | Manual, lastClosesOn: LocalDate, lastDueOn: LocalDate):
  { closesOn: LocalDate; dueOn: LocalDate };
```

- [ ] **Step 1:** `shared-cases/statements.json`: jueves de la primera semana con vencimiento miércoles de la segunda; vencimiento que pasa al mes siguiente; día 31 en febrero; a mano (un mes después); diciembre a enero. El generador suma este archivo.
- [ ] **Step 2: Pruebas que fallan:** hacia adelante y hacia atrás, un resumen por período y en orden; llamarla dos veces no crea otro; corregir un cierre más allá del vecino `23514`; vencimiento no posterior al cierre `23514`; confirma un administrador, y otro `42501`.
- [ ] **Step 3:** `npm test && npm run db:test`. Expected: FAIL.
- [ ] **Step 4:** Implementar. Mover consumos al corregir un cierre queda para la fase 3, que es cuando existen: se extiende con `create or replace`.
- [ ] **Step 5:** En `medio/[id]`, próximos tres resúmenes con "Estimado" o "Confirmado" y fila para corregir.
- [ ] **Step 6:** `npm run check`. Expected: pasa. Commit: `feat: resúmenes`.

### Task 8: Los cinco hogares

- [ ] **Step 1:** `190_five_households.test.sql` arma los cinco de la sección 6 usando **solo** funciones públicas, con `tests.as_user`. Comprueba reparto, responsables, fondo, pagador y primer resumen de cada uno. Un hogar de una persona se arma sin dividir nada.
- [ ] **Step 2:** `npm run db:test`. Expected: pasa; si alguno exige una función propia, parar: el diseño falló.
- [ ] **Step 3:** `supabase/seed.sql` con los mismos cinco, solo local. `db push` no incluye datos de ejemplo.
- [ ] **Step 4:** `npm run check` y revisión final. Commit: `test: los cinco hogares`.

### Task 9: Prueba en los celulares

- [ ] **Step 0:** Avisar que, al aplicar, la app de la fase 1 instalada deja de crear hogares: hay que instalar la nueva.
- [ ] **Step 1:** Mostrar `npx supabase db push --remote --dry-run` y, **con el visto bueno del dueño**, aplicar.
- [ ] **Step 2 [Vos]:** Un celular invita al otro y arman el hogar real juntos. Anotar en `docs/entornos.md`: invitar y entrar, reclamar un perfil, un medio con cierre comparado con un resumen real del banco, cambiar el reparto.
- [ ] **Step 3:** Commit: `docs: prueba de la fase 2`; PR con el visto bueno.
