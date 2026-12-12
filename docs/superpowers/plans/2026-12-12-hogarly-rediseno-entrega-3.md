# Hogarly: rediseño, entrega 3 (el resto) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que Gastos, Saldos, detalles, pagos, configuración, ingreso y alta del hogar tengan la disposición del rediseño, y que ninguna pantalla quede con la anterior.

**Architecture:** Primero las piezas de lista (tarjeta que agrupa filas, fila con importe, inicial, período con flechas, bloque con número, calendario); después pantalla por pantalla. Solo cambia cómo se muestra: consultas, permisos y lo que se manda a `api` quedan igual.

**Tech Stack:** Expo SDK 58, expo-router, TanStack Query, Jest + Testing Library v14 (`fireEvent` se espera).

**Spec:** `docs/superpowers/specs/2026-12-12-hogarly-rediseno-design.md` (tabla "Las demás").

## Global Constraints

- No se tocan `package.json`, `app.config.ts`, `assets/`, `supabase/` ni `src/domain/`. Sin librerías nuevas: llega por `eas update` y la huella sigue siendo `32e2c381a7ea56551e32f442b82d587669e4e8a9`.
- Se mandan a `api` los mismos datos que hoy. Quién ve qué queda igual para todas las personas.
- Todo lo que hoy se puede hacer, se sigue pudiendo hacer.
- Colores solo en `src/ui/theme.ts`; `Text`/`TextInput` nativos solo en `src/ui/`; las pantallas interiores llevan `<Screen back`.
- Toque mínimo 48; con letra grande las filas pasan a dos renglones y nada se corta.
- Filas y grillas de borde a borde, sin celdas huérfanas ni márgenes sobrantes (el dueño lo mira).
- Textos y commits en español.

## Review Focus

1. Saldos con deudas cruzadas que suman cero (debo 10 a Ana, Beto me debe 10): no puede decir "Están a mano" habiendo tarjetas abajo. → Task 5.
2. Quien confirma un pago que cobró otra persona no puede leer "Lo recibí". → Task 6.
3. Mirando los saldos de alguien a cargo, el bloque habla de esa persona, no de "vos". → Task 5.
4. Sin señal y sin categorías guardadas, Gastos se ve igual, con iniciales en lugar de íconos. → Task 2.
5. Un reintegro, un gasto privado y una cuota 2/3 en la lista agrupada conservan signo y etiquetas, y se agrupan por la fecha de compra. → Task 2.

---

### Task 1: Piezas de lista

**Files:**
- Modify: `src/ui/controls.tsx`, `src/ui/Hero.tsx`
- Create: `src/ui/PeriodSwitcher.tsx`
- Test: `src/ui/list.test.tsx`

**Interfaces (Produces):**
- `Group({ title?: string; children })`: título (rol header) y una tarjeta con las filas separadas por línea. Las `Row`/`InfoRow` de adentro pierden su tarjeta propia.
- `Row` e `InfoRow` suman `amount?: string` (a la derecha, cifras de ancho fijo) y `positive?: boolean` (color `positive`).
- `Circle({ children })`: círculo de 40 con fondo `soft`. `Initial({ name })`: `Circle` con la primera letra.
- `Empty({ children })`: tarjeta con el texto al medio, para los vacíos.
- `PeriodSwitcher({ label: string; onPrevious?: () => void; onNext?: () => void })`: flechas a los lados (`accessibilityLabel` `es.expenses.previousPeriod` / `nextPeriod`), apagadas si no viene la función.
- `Hero` suma `figure?: string` (40, cifras de ancho fijo) y `back?: boolean` (flecha como la de `Screen`).

- [ ] **Step 1: Write the failing tests** (`src/ui/list.test.tsx`)
  - `'una fila con importe muestra etiqueta, detalle e importe'`: `getByText` de los tres; con letra grande la fila tiene `flexWrap: 'wrap'` y sin `height`.
  - `'dentro de un grupo las filas no dibujan su propia tarjeta'`: la `Row` dentro de `Group` no tiene `borderRadius` 18; fuera, sí.
  - `'sin período anterior la flecha queda apagada'`: `previousPeriod` disabled, `nextPeriod` llama a `onNext`.
  - `'el bloque muestra el número y vuelve'`: `figure` visible y botón `es.nav.back`.
- [ ] **Step 2: Run** `npx jest src/ui/list --selectProjects app` → FAIL.
- [ ] **Step 3: Implement** las piezas.
- [ ] **Step 4: Run** → PASS; `npm run typecheck`.
- [ ] **Step 5: Commit** `feat: piezas de lista del rediseño`.

### Task 2: Gastos, movimientos

**Files:**
- Create: `src/features/expenses/groupByDay.ts`
- Modify: `src/features/expenses/ExpenseList.tsx`, `app/(tabs)/gastos.tsx`, `src/i18n/es.ts`
- Test: `src/features/expenses/groupByDay.test.ts`, `src/features/expenses/expenses.test.tsx`

**Interfaces:**
- Consumes: Task 1 (`Group`, `Row amount`, `Circle`, `PeriodSwitcher`, `Empty`), `CategoryMark`, `Segmented`.
- Produces: `groupByDay<T extends { purchasedOn: LocalDate }>(items: T[], today: LocalDate): { title: string; items: T[] }[]` — conserva el orden recibido; `title` = `es.expenses.today` ("Hoy"), `es.expenses.yesterday` ("Ayer") o `formatDate`.

La fila: círculo con el ícono de la categoría (de la consulta `categories`; si falta, `categoryIcon({ name: categoryName })` o la inicial), concepto o categoría, detalle con cuota, "Reintegro" y "Privado", importe a la derecha. El selector Movimientos/Fijos pasa a `Segmented`.

- [ ] **Step 1: Write the failing tests**
  - `groupByDay`: `['2026-12-03','2026-12-02','2026-11-28']` con hoy `2026-12-03` → títulos `['Hoy','Ayer','28 nov 2026']`; dos del mismo día quedan juntos y en orden.
  - `'los movimientos se agrupan por día, con el importe aparte'`: header "Hoy"; `getByText('ARS 33,33')`; detalle contiene `2/3`.
  - `'un reintegro y un gasto privado conservan signo y etiqueta'`: `ARS -5,00`, `es.expenses.refund`, `es.expenses.private`.
  - `'sin categorías guardadas la lista se ve igual'`: `fetchCategories` rechaza → "Heladera" visible.
- [ ] **Step 2: Run** `npx jest src/features/expenses --selectProjects app` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx jest src --selectProjects app` → PASS; `npm run typecheck`.
- [ ] **Step 5: Commit** `feat: movimientos agrupados por día`.

### Task 3: Gastos, fijos

**Files:**
- Modify: `src/features/recurring/RecurringList.tsx`
- Test: `src/features/recurring/recurring.test.tsx`

Cada pendiente es una tarjeta (`Card`) con ícono, nombre, fecha esperada, importe y adentro "Confirmar" y "Saltear" (la pregunta de saltear, en la misma tarjeta). Lo confirmado o salteado y "Todos los fijos" van en un `Group` cada uno, con ícono e importe. "Nuevo fijo" queda al final.

- [ ] **Step 1: Write the failing test** `'cada pendiente trae su importe aparte y sus acciones'`: `getByText('ARS 1.000,00')`, botones `es.recurring.confirm` y `es.recurring.skip`; headers `es.recurring.toConfirm` y `es.recurring.all`.
- [ ] **Step 2: Run** `npx jest src/features/recurring --selectProjects app` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: fijos en tarjetas`.

### Task 4: Detalle de un gasto

**Files:**
- Modify: `src/features/expenses/ExpenseDetail.tsx`, `src/i18n/es.ts`
- Test: `src/features/expenses/expenses.test.tsx`, `src/features/expenses/refundLink.test.tsx`

De arriba abajo: `BigFigure` (concepto o categoría, importe de la cuota elegida); pastillas de cuota; `Group` con filas Categoría (con ícono), Medio, Fecha, "Cargado por", "Pagó", "Privado" si corresponde; `Group` `es.expenses.split` con una fila por persona (inicial, nombre, parte); reintegros en `Group` con total; acciones: "Editar" principal, el resto texto. Borrar y sus preguntas, igual que hoy.

- [ ] **Step 1: Write the failing test** `'el detalle muestra el monto grande y los datos en filas'`: `getByText('ARS 33,33')`; filas `es.expenses.category`, `es.expenses.method`, `es.expenses.createdByLabel` ("Cargado por"); en Reparto, "Ana" con "ARS 16,67". Ajustar las pruebas que buscan `createdBy('Ana')` y `/Ana ARS 16,67/`.
- [ ] **Step 2: Run** `npx jest src/features/expenses --selectProjects app` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx jest src --selectProjects app` → PASS.
- [ ] **Step 5: Commit** `feat: detalle de gasto con el monto grande`.

### Task 5: Saldos

**Files:**
- Create: `src/features/balances/net.ts`
- Modify: `src/features/balances/Saldos.tsx`, `app/(tabs)/saldos.tsx`, `src/features/payments/PaymentsSection.tsx`, `src/i18n/es.ts`
- Test: `src/features/balances/net.test.ts`, `src/features/balances/Saldos.test.tsx`

**Interfaces (Produces):** `netHeading(pairs: { owedMinor: number }[], subjectName: string | null): { title: string; minor: number | null }` — `subjectName` `null` = quien mira. `owedMinor` positivo es lo que la persona mirada debe.

| Caso | Quien mira | Alguien a cargo |
|---|---|---|
| Suma a favor | "Te deben" | "A {nombre} le deben" |
| Suma en contra | "Debés" | "{nombre} debe" |
| Sin deudas | "Están a mano" | "{nombre} está a mano" |
| Suma cero con deudas | "En total quedás en cero" | "En total {nombre} queda en cero" |

`Saldos` pasa a armar su `Screen hero={<Hero title figure caption />}` (caption: `es.balances.title` y el período). Debajo: aviso de sin enviar, pagos en tarjetas, pastillas "Saldos de", una fila por persona (inicial; conserva como nombre accesible la frase de hoy; importe a la derecha, `positive` si le deben) y "Para saldar todo" en un `Group`. Cargando o sin señal se ve con el título "Saldos".

- [ ] **Step 1: Write the failing tests**
  - `netHeading`: los cuatro casos de la tabla, con y sin nombre; el cero con deudas usa `[{owedMinor: 1000}, {owedMinor: -1000}]` y `minor: null`.
  - `'el bloque muestra el neto de lo que veo'` y `'mirando a alguien a cargo, el bloque habla de esa persona'`.
- [ ] **Step 2: Run** `npx jest src/features/balances --selectProjects app` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx jest src --selectProjects app` → PASS; `npm run typecheck`.
- [ ] **Step 5: Commit** `feat: Saldos con el neto arriba`.

### Task 6: Detalle con una persona y pagos

**Files:**
- Modify: `src/features/balances/PairDetail.tsx`, `app/saldos/[otherId].tsx`, `src/features/payments/PaymentCard.tsx`, `src/features/payments/PaymentForm.tsx`, `src/i18n/es.ts`
- Test: `src/features/balances/PairDetail.test.tsx`, `src/features/payments/PaymentsSection.test.tsx`, `PaymentForm.test.tsx`

`PairDetail` arma su `Screen back hero={<Hero back …/>}` con la frase de hoy como título y el saldo como número. Debajo: botón de pago (o el formulario), pagos pendientes, `Group` `es.balances.sources` ("De dónde sale") con importe a la derecha, rechazados. `PaymentCard` es una tarjeta con sus acciones adentro. `PaymentForm` usa `AmountField` con la moneda.

Textos: si quien mira es quien cobra (`payment.toId === meId`), "Lo recibí" y "No lo recibí"; si confirma otra persona, "{nombre} lo recibió" y "{nombre} no lo recibió". `es.payments.confirm` y `reject` pasan a ser funciones `(name: string | null)`.

- [ ] **Step 1: Write the failing tests**
  - `'quien cobra confirma con "Lo recibí"'` y `'quien confirma por otro lee "{nombre} lo recibió"'`.
  - `'el detalle muestra el saldo arriba y de dónde sale'`: figura, header "De dónde sale", botón volver.
- [ ] **Step 2: Run** `npx jest src/features/balances src/features/payments --selectProjects app` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx jest src --selectProjects app` → PASS; `npm run typecheck`.
- [ ] **Step 5: Commit** `feat: detalle de saldo y pagos en tarjetas`.

### Task 7: Configuración

**Files:**
- Modify: `app/configuracion/index.tsx`, `miembros.tsx`, `medios.tsx`, `categorias.tsx`, `invitaciones.tsx`, `medio/[id]/index.tsx`, `src/features/payment-methods/StatementList.tsx`, `src/i18n/es.ts`
- Test: `src/features/household/settings.test.tsx`

Índice en dos grupos con ícono por fila: "Tu cuenta" (Mi perfil, Salir del hogar) y "El hogar" (Miembros, Reparto, Invitaciones, Período, Medios de pago, Categorías); debajo cerrar sesión y versión. Cada lista (miembros con inicial, medios con ícono de tarjeta o billete, categorías con su ícono, invitaciones, resúmenes, tarjetas) va en un `Group`. Los formularios de alta quedan debajo, dentro de una `Card`. Lo que ve cada rol no cambia.

- [ ] **Step 1: Write the failing test** `'la configuración se ve en dos grupos'`: headers "Tu cuenta" y "El hogar"; con un miembro común no están Reparto, Invitaciones ni Período (las pruebas de rol existentes siguen).
- [ ] **Step 2: Run** `npx jest src/features/household --selectProjects app` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx jest src --selectProjects app` → PASS.
- [ ] **Step 5: Commit** `feat: configuración agrupada`.

### Task 8: Fechas de resúmenes con calendario

**Files:**
- Create: `src/ui/CalendarRow.tsx`
- Modify: `src/features/payment-methods/EditStatement.tsx`, `MethodForm.tsx`, `src/i18n/es.ts`
- Test: `src/features/payment-methods/EditStatement.test.tsx`, `methods.test.tsx`, `statements.test.tsx`

**Interfaces (Produces):** `CalendarRow({ label: string; value: LocalDate | null; onChange: (date: LocalDate) => void; minimum?: LocalDate; error?: string })`: fila con la fecha (o "Elegir") que abre el calendario del sistema (`toDate`/`fromDate`; en las pruebas, `pickDay`). Sin máximo: estas fechas pueden ser futuras.

`EditStatement` usa dos (cierre y vencimiento; las reglas de hoy siguen: confirmar solo sin cambios, vencimiento posterior al cierre). El "primer cierre a mano" de `MethodForm` usa uno con `minimum: today`. Las reglas "día 25" o "último viernes" no cambian.

- [ ] **Step 1: Write the failing tests** (adaptar las que escriben la fecha a `openRow` + `pickDay`)
  - `'las fechas del resumen se eligen en el calendario y se mandan igual'`: `setStatementDates` recibe `{ closesOn: '2026-12-22', dueOn: '2027-01-06' }` con id y versión.
  - `'el primer cierre no deja elegir días pasados'`: el calendario recibe `minimumDate` de hoy.
- [ ] **Step 2: Run** `npx jest src/features/payment-methods --selectProjects app` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx jest src --selectProjects app` → PASS; `npm run typecheck`.
- [ ] **Step 5: Commit** `feat: fechas de resúmenes con calendario`.

### Task 9: Inicio, ingreso, alta, invitación y estados

**Files:**
- Modify: `app/(tabs)/index.tsx`, `app/(auth)/ingresar.tsx`, `app/(onboarding)/miembros.tsx`, `src/features/invitations/Invited.tsx`, `src/features/outbox/NoEnviados.tsx`, `src/ui/QueryStatus.tsx`, y los vacíos de Gastos, Fijos, Saldos y detalle
- Test: `src/features/invitations/screens.test.tsx`, `src/features/outbox/outbox.test.tsx`

Sin cambios de pasos ni de textos. Inicio: miembros en un `Group` con inicial. Ingreso: nombre, frase y botón dentro de una tarjeta al medio. Alta: cada persona agregada en su `Card`. Invitación y cada gasto sin enviar, en su `Card` con los botones adentro. Cargando, sin señal y vacíos usan `Empty`.

- [ ] **Step 1: Write the failing test** `'cada gasto sin enviar es una tarjeta con sus acciones'`: el concepto, el importe aparte y "Reintentar"/"Descartar" del rechazado.
- [ ] **Step 2: Run** `npx jest src/features/outbox --selectProjects app` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx jest src --selectProjects app` → PASS.
- [ ] **Step 5: Commit** `feat: ingreso, alta y estados con las piezas nuevas`.

### Task 10: Cómo probarla y cierre

**Files:** Modify: `docs/entornos.md`

- [ ] **Step 1:** Agregar "Rediseño, entrega 3: cómo probarla": Gastos por día; reintegro y privado en la lista; fijos pendientes; detalle con cuotas; Saldos con el neto, mirando a alguien a cargo; detalle con una persona y pago; confirmar "Lo recibí"; Configuración con administrador y con miembro; fecha de un resumen; salir y volver a entrar; sin señal; letra al máximo; claro y oscuro.
- [ ] **Step 2:** `npm run check` → PASS. `git diff main --stat` no lista `package.json`, `app.config.ts`, `assets/`, `supabase/` ni `src/domain/`.
- [ ] **Step 3: Commit** `docs: cómo probar la entrega 3`; revisión final de la rama; push y PR.
- [ ] **Step 4:** Con el OK del dueño, publicar con `eas update` y, con su celular enchufado, revisar cada pantalla por capturas (solo navegar; borrar las capturas). Mergear solo con su OK.
