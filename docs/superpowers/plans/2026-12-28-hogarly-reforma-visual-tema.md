# Reforma visual, rama 1: tema, componentes y pagador a la derecha

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Paleta nueva clara y oscura, componentes de fila más suaves y la fila de gasto con el pagador bajo el monto (opción B), sin tocar todavía los íconos.

**Architecture:** Todo el color sale de `src/ui/theme.ts`; las pantallas no cambian de interfaz. `Row` gana un texto opcional bajo el importe. Un módulo nuevo `expenseLine.ts` arma el renglón de detalle y la nota del pagador, y lo usan la lista, la búsqueda y Inicio (hoy lo repiten dos veces).

**Tech Stack:** Expo / React Native, Jest + Testing Library, TypeScript.

**Spec:** `docs/superpowers/specs/2026-12-28-hogarly-reforma-visual-design.md` (rama 1 de 3). Boceto: https://claude.ai/artifact/VZcJajuocSxZUyL8NzXvqf

## Global Constraints

- No tocar `scripts` de `package.json` ni sumar dependencias (la huella de `runtimeVersion` incluye ambos). Por eso **no hay degradé** en el `Hero`: pedía `expo-linear-gradient`, un módulo nativo. Se queda el color sólido.
- Los colores solo viven en `src/ui/theme.ts` (hay un test que lee el código y falla si aparece un `#hex`, `rgb(` o `'white'` en otro archivo).
- Todo texto nativo pasa por `src/ui` (otro test lo revisa).
- En modo claro ni el fondo ni las tarjetas pueden ser casi blancos: **ningún canal de `bg` ni de `card` pasa de 235** (test existente de `theme.test.ts`, nacido de una queja del dueño: "el blanco quema los ojos"). El boceto usaba `#f3f5f3` y `#fff`; en la app se queda más suave.
- Todo texto sobre su fondo, contraste ≥ 4,5 (`colors.test.ts`), en ambos modos.
- Los textos nuevos van en `src/i18n/es.ts`.
- Antes de publicar: `npx expo-updates fingerprint:generate --platform android` tiene que dar el `assets/fingerprint` del APK instalado.
- Rama: `reforma-visual-tema`, desde `main`.

## Review Focus

1. Un gasto cuyo pagador todavía no cargó (miembros sin leer): la fila no muestra nota, y no dice "ex miembro" a quien sigue en el hogar (hoy ya se evita).
2. Un pagador que salió del hogar: la nota dice `pagó Ex miembro` (el texto de `es.balances.exMember`).
3. Un reintegro: la nota dice `cobró X` (quien recibe el dinero), no `pagó X`.
4. Letra grande del sistema (`fontScale > 1.3`): el importe y la nota bajan de renglón sin cortarse.
5. Gasto sin concepto: el título ya es la categoría y no se repite en el detalle.

---

### Task 1: Paleta nueva

**Files:**
- Modify: `src/ui/theme.ts` (objetos `palettes.light` y `palettes.dark`)
- Modify: `app/(tabs)/_layout.tsx` (opciones de la barra)
- Test: `src/ui/colors.test.ts`, `src/ui/theme.test.ts` (existentes; no se editan)

**Interfaces:**
- Produces: la misma forma `Palette`, sin campos nuevos.

- [ ] **Step 1: Cambiar los valores de `palettes.light`:** `bg '#dde5e1'`, `card '#e7ebe8'`, `soft '#cfdcd5'`, `line '#c2cec8'`; el resto como está (`accent '#175740'` ya pasa contraste). Verificar a mano que ningún canal de `bg` ni `card` pase de 235.
- [ ] **Step 2: Cambiar los de `palettes.dark`:** `bg '#0e1311'`, `card '#18201d'`, `soft '#1f382e'`, `line '#26302c'`, `muted '#8d9d95'`, `hero '#14483a'`; el resto igual.
- [ ] **Step 3: Barra de pestañas:** en `app/(tabs)/_layout.tsx`, `tabBarStyle` sin línea superior (`borderTopWidth: 0`, `elevation: 8`) y `tabBarLabelStyle: { fontSize: 11, fontWeight: '600' }`.
- [ ] **Step 4: Correr** `npx jest --selectProjects app src/ui/colors.test.ts src/ui/theme.test.ts`. Esperado: PASS. Si falla un contraste, oscurecer el color del par que falla en `theme.ts` hasta que pase (no tocar el test).
- [ ] **Step 5: Commit**

```bash
git add src/ui/theme.ts "app/(tabs)/_layout.tsx"
git commit -m "Paleta nueva clara y oscura"
```

### Task 2: `Row` con nota bajo el importe

**Files:**
- Modify: `src/ui/controls.tsx` (`RowContent`, `RowBody`, estilos `circle`, `group`, `card`, `row`)
- Test: `src/ui/controls.test.tsx`

**Interfaces:**
- Produces: `RowContent` suma `note?: string` (texto chico, gris, alineado a la derecha bajo `amount`). Lo reciben `Row` e `InfoRow` por su `...content`.

- [ ] **Step 1: Test** en `controls.test.tsx`: `test('una fila con importe y nota muestra la nota bajo el importe')`: renderizar `<Row label="Gasto" amount="ARS 10,00" note="pagó Ana" onPress={() => {}} />`; esperar que `getByText('ARS 10,00')` y `getByText('pagó Ana')` existan; y que sin `note` no haya un texto extra (`queryByText('pagó Ana')` nulo en otra fila sin nota).
- [ ] **Step 2: Correrlo y ver que falla** (`npx jest --selectProjects app src/ui/controls.test.tsx -t "nota bajo"`): FAIL por TypeScript/texto ausente.
- [ ] **Step 3: Implementar en `RowBody`:** si hay `amount`, envolverlo con la nota en un `View` (`styles.amountBox` con `marginLeft: 'auto'`, `alignItems: 'flex-end'`, `flexShrink: 0`); el texto de la nota usa un estilo `note` (`fontSize: 12`, `color: c.muted`). Sin `note`, el dibujo queda igual que hoy.
- [ ] **Step 4: Estilos más suaves:** `circle` pasa a `borderRadius: 14` (cuadrado redondeado) y `group`/`card`/`row` a `borderRadius: 20` con `shadowOpacity: 0.05`. No tocar el `testID="circulo"`.
- [ ] **Step 5: Correr** `npx jest --selectProjects app src/ui`. Esperado: PASS.
- [ ] **Step 6: Commit** `git commit -am "Row admite una nota bajo el importe; formas más suaves"`.

### Task 3: El renglón de detalle y la nota del pagador

**Files:**
- Create: `src/features/expenses/expenseLine.ts`
- Create: `src/features/expenses/expenseLine.test.ts`
- Modify: `src/i18n/es.ts` (bloque `expenses`, junto a `paidBy: 'Pagó'`)

**Interfaces:**
- Produces:
  - `expenseDetail(e: Expense): string` → `[categoría si hay concepto, es.expenses[e.scope], Reintegro si es reintegro, Privado si es privado]` unidos con ` · `.
  - `payerNote(e: Expense, payerName: string | null): string | undefined` → `undefined` si `payerName === null`; si no, `es.expenses.paidNote(name)` o, en reintegros, `es.expenses.refundNote(name)`.
- Textos nuevos: `es.expenses.paidNote: (name: string) => \`pagó ${name}\`` y `es.expenses.refundNote: (name: string) => \`cobró ${name}\``.

- [ ] **Step 1: Tests** (`expenseLine.test.ts`), con un gasto base armado a mano: 
  - `expenseDetail` con concepto, `scope 'shared'`: `'Casa · Común'`; sin concepto (`concept: null`): `'Común'` (la categoría no se repite); reintegro privado: `'Casa · Común · Reintegro · Privado'`.
  - `payerNote(e, 'Ana')` → `'pagó Ana'`; `payerNote(refund, 'Ana')` → `'cobró Ana'`; `payerNote(e, null)` → `undefined`.
  - Usar los nombres de alcance reales de `es.expenses` (`Común`, `Personal`, `Algunas personas`).
- [ ] **Step 2: Correr y ver fallar:** `npx jest --selectProjects app src/features/expenses/expenseLine.test.ts`. FAIL (módulo no existe).
- [ ] **Step 3: Implementar** `expenseLine.ts` y las dos cadenas de `es.ts`. Tipo `Expense` de `@/features/expenses/api`.
- [ ] **Step 4: Correr de nuevo.** PASS.
- [ ] **Step 5: Commit** `git add src/features/expenses src/i18n/es.ts && git commit -m "Renglón de detalle y nota del pagador de un gasto"`.

### Task 4: Usar el nuevo formato en lista, búsqueda e Inicio

**Files:**
- Modify: `src/features/expenses/ExpenseRow.tsx` (nueva prop `note?: string`, pasada a `Row`)
- Modify: `src/features/expenses/ExpenseList.tsx:45-56`, `src/features/expenses/SearchExpenses.tsx:~100-110`, `src/features/home/Home.tsx:~171`
- Test: `src/features/expenses/expenses.test.tsx`, `src/features/home/Home.test.tsx`, `src/features/expenses/SearchExpenses.test.tsx`

**Interfaces:**
- Consumes: `expenseDetail(e)`, `payerNote(e, payerName)` de Task 3; `Row` con `note` de Task 2.
- Produces: `ExpenseRow({ expense, category, detail, note? })`.

- [ ] **Step 1: Actualizar los tests que ya fallarán** (primero, para verlos rojos):
  - `expenses.test.tsx` ~119: `'Casa · Común · Reintegro · Privado'` y, aparte, `getByText('cobró Ana')`.
  - ~129-133: `'Casa · Común'` + `'pagó Ana'`; el sin concepto: `'Algunas personas'` + `'pagó Beto'`; `'Casa · Personal'` + `'pagó Ana'`. Renombrar el test: "cada gasto dice categoría y alcance, y a la derecha quién pagó".
  - `Home.test.tsx` 196-198: el detalle pasa a `hoy · Común` etc. y el pagador a `pagó Beto`/`pagó Ana`; ajustar a lo que arme `${día} · ${expenseDetail}`.
  - `SearchExpenses.test.tsx`: cualquier expectativa del detalle en el mismo formato.
- [ ] **Step 2: Correr** `npx jest --selectProjects app src/features/expenses src/features/home`. Esperado: FAIL en esos tests.
- [ ] **Step 3: `ExpenseRow`** recibe `note` y la pasa a `Row`.
- [ ] **Step 4: `ExpenseList` y `SearchExpenses`:** borrar el armado de `detail` repetido; usar `detail={expenseDetail(e)}` y `note={payerNote(e, payerOf(e))}`. `payerOf` queda igual (devuelve `null` mientras no hay miembros, y `es.balances.exMember` para quien ya no está).
- [ ] **Step 5: `Home`:** `detail={\`${dayOf(e.purchasedOn)} · ${expenseDetail(e)}\`}` y `note={payerNote(e, nameOf(e.paidById))}`.
- [ ] **Step 6: Correr** el comando del Step 2. PASS.
- [ ] **Step 7: Agregar test de Review Focus 1 y 2** en `expenses.test.tsx`: sin miembros leídos no aparece ninguna nota `pagó …`; un `paidById` desconocido muestra `pagó ${es.balances.exMember}`.
- [ ] **Step 8: Commit** `git commit -am "El pagador va bajo el importe en lista, búsqueda e Inicio"`.

### Task 5: Cierre de la rama

**Files:**
- Modify: `docs/superpowers/specs/2026-12-28-hogarly-reforma-visual-design.md`

- [ ] **Step 1: Letra grande (Review Focus 4):** agregar en `controls.test.tsx` un test que mockee `fontScale: 1.5` (como hacen los tests existentes de `useLargeFont`, si los hay; si no, `jest.spyOn(Dimensions, 'get')`/`useWindowDimensions`) y compruebe que importe y nota siguen en pantalla.
- [ ] **Step 2: Correr todo:** `npm run typecheck && npm test`. Esperado: sin errores.
- [ ] **Step 3: Actualizar el diseño** en dos puntos: el `Hero` queda sin degradé (por la dependencia nativa), y el modo claro respeta el límite de 235 (fondo `#dde5e1`, tarjetas `#e7ebe8`); en reintegros la nota dice `cobró X`. Anotar que la rama 1 está lista.
- [ ] **Step 4: Verificar huella:** `npx expo-updates fingerprint:generate --platform android` y comparar con `assets/fingerprint` del APK. Esperado: igual (si no, parar y avisar al dueño antes de publicar).
- [ ] **Step 5: Mirarlo en el celular** (modo claro y oscuro): Inicio, Gastos, una fila de reintegro y una de gasto privado.
- [ ] **Step 6: Commit y PR** `git commit -am "Diseño: ajustes de la rama 1"`; abrir el PR de `reforma-visual-tema` a `main`.

## Autorevisión

- Cobertura del diseño: paleta (T1), forma de tarjetas y filas (T2), fila B (T3-T4), pestañas (T1). Quedan para las ramas 2 y 3: íconos, selector, pantallas rehechas. El degradé del `Hero` sale del alcance por la restricción de la huella.
- Consistencia de nombres: `expenseDetail`, `payerNote`, `note`, `paidNote`, `refundNote` iguales en T2-T4.
- Pendiente de tu decisión: el modo claro no puede ser tan blanco como el boceto sin relajar el test de 235. Está así a propósito; cambiarlo es editar ese límite y dos colores.
