# Hogarly, fase 3b, entrega 2: reintegros — Plan de implementación

> **Para quien lo ejecute:** modo nativo (`superpowers:executing-plans`), todo inline, sin subagentes. **Parar y avisar al dueño solo al terminar la entrega** (lo pidió el 2026-12-09), no por tarea. Los pasos usan casillas `- [ ]`.

**Goal:** Poder cargar un reintegro (con o sin compra original), verlo en la lista y el detalle, editarlo y borrarlo, y que borrar una compra con reintegros pregunte si borrarlos también.

**Architecture:** No hay migración: las columnas `is_refund` y `refund_of_purchase_id`, los checks de signo (`amount_minor < 0`, partes todas negativas, `installment_count = 1`) y los permisos de `hogarly_api` ya existen (tablas iniciales y 000020). Un reintegro es una fila de `purchases` propia, con una sola fila de `transactions` negativa. Se suma una operación `createRefund` en `api`, un parámetro `refunds` en `deletePurchase`, el signo en `updatePurchase`, y en la app un modo "Reintegro" en la carga y los vínculos en lista y detalle.

**Tech Stack:** el de la entrega 1.

**Spec:** `docs/superpowers/specs/2026-12-02-hogarly-design.md` (5.6, 5.8, 9) y `docs/superpowers/specs/2026-12-03-hogarly-ajuste-d.md`. Plan de la entrega 1: `docs/superpowers/plans/2026-12-09-hogarly-fase-3b.md` (todo lo que se reutiliza está ahí).

## Global Constraints

- Las de la entrega 1 (agnóstico, plata en unidad mínima, mayor resto con empate por id, sin fechas futuras, id generado por el celular, borrado lógico, `version`/`stale`, textos en `src/i18n/es.ts`, imports con `.ts` en `src/domain`).
- **Signo:** en la base, el monto y todas las partes de un reintegro son negativos. En la API y en pantalla el monto se escribe **positivo**; el signo lo pone `api`. Las listas lo muestran negativo.
- **Reintegro vinculado** (con `refundOf`): copia categoría, `scope` y visibilidad de la compra original, y reparte con el **peso de cada persona en la compra completa** (suma de sus partes en todas las cuotas no borradas). No se pide categoría ni reparto. **Sin vincular:** se pide categoría y reparto como en una compra.
- **Se asocia a la compra completa** y **cuenta en el período en que se acredita** (la fecha del reintegro, con el resumen del medio si lo tiene), no en el de la original. Sin cuotas.
- `paid_by_member_id` es **quien recibió** el reintegro: el pagador del medio; si no tiene, `paidById` o quien carga.
- La suma de reintegros que supera el total de la compra **avisa y no bloquea**. Lo calcula la app (función pura).
- Un reintegro no se vincula a otro reintegro, ni a una compra borrada del todo, ni a una que quien llama no ve (`not_found`).
- Quien puede editar/borrar un reintegro: igual que un gasto (`canEditExpense`).
- Rama: `fase-3b-reintegros`. Commits en español con `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Comandos y avisos del Docker: los de la entrega 1.

## Review Focus

1. **Signo:** el monto y todas las partes salen negativos y suman exacto (10,00 entre 3 personas: −3,34, −3,33, −3,33); editar el monto de un reintegro no lo vuelve positivo. — Tareas 2 y 3.
2. **Reenvío del mismo id** no duplica el reintegro. — Tarea 2.
3. **Original privada:** quien no la ve no puede vincular (`not_found`); el reintegro hereda lo privado. — Tarea 2.
4. **Original en cuotas:** el reparto usa el peso de la compra completa, también si alguna cuota se borró. — Tarea 2.
5. **Borrar la compra con reintegros:** `refunds: 'delete'` borra solo los que quien llama puede editar, y solo si la compra queda sin cuotas; sin la opción no toca nada. — Tarea 3.

## Estructura de archivos

| Archivo | Responsabilidad |
|---|---|
| `src/domain/refund.ts` (+test) | `refundExceeds` (puro) |
| `src/domain/errors.ts`, `src/i18n/es.ts` | + `refund_invalid` |
| `src/domain/api/purchases.ts` (+test) | + `createRefund`, + `refunds` en `deletePurchase` |
| `supabase/functions/api/ops/purchases.ts` (+test), `ops/index.ts` | `createRefund`, signo en `updatePurchase`, `refunds` en `deletePurchase` |
| `supabase/functions/api/ops/fiveHouseholds.test.ts` | un reintegro por hogar de ejemplo |
| `src/features/expenses/api.ts` (+test) | `Expense.isRefund/refundOfId`, lectura de reintegros, `createRefund` |
| `src/features/expenses/PurchaseForm.tsx` (+test) | modo "Reintegro" |
| `src/features/expenses/ExpenseList.tsx`, `ExpenseDetail.tsx`, `EditPurchase.tsx` (+test) | vínculos, aviso, borrar con reintegros |
| `app/carga/index.tsx` | acepta `?refundOf=<id>` |
| `src/lib/realtime.ts` | + clave `refunds` |

---

### Task 1: Dominio y contrato — `refundExceeds`, `createRefund`, `refunds` al borrar

**Files:**
- Create: `src/domain/refund.ts`, `src/domain/refund.test.ts`
- Modify: `src/domain/api/purchases.ts`, `src/domain/api/purchases.test.ts`, `src/domain/errors.ts`, `src/i18n/es.ts`

**Interfaces:**
- Produces: `refundExceeds(originalTotal: number, refunds: number[], newRefund: number): boolean` (todo en positivo; `true` si `sum(refunds) + newRefund > originalTotal`); RuleReason `refund_invalid` con su texto ("Ese reintegro no se puede vincular a esa compra."); contrato `createRefund` (abajo) y `deletePurchase.input.refunds?: 'keep' | 'delete'`.

```ts
createRefund: {
  input: z.strictObject({
    id: z.guid(), purchasedOn: localDate, methodId: z.guid(), cardId: z.guid().nullable().optional(),
    concept: concept.optional(), paidById: z.guid().optional(),
    amount: z.int().positive(),                 // positivo; api lo guarda negativo
    refundOf: z.guid().optional(),
    categoryId: z.guid().optional(), split: split.optional(),
  }).refine((v) => v.refundOf ? v.categoryId === undefined && v.split === undefined : v.categoryId !== undefined && v.split !== undefined),
  output: z.strictObject({ purchaseId: z.guid(), version, countsIn: z.strictObject({ startsOn: localDate, endsOn: localDate }) }),
},
```

- [ ] **Step 1: Pruebas (fallan).** `refund.test.ts`: `refundExceeds(10000, [3000, 4000], 3000)` es `false` (justo 100 %), `(10000, [3000, 4000], 3001)` es `true`, sin reintegros previos y `newRefund` mayor es `true`. `purchases.test.ts`: `createRefund` acepta vinculado sin categoría ni reparto y sin vincular con ambos; rechaza vinculado con `categoryId` o con `split`, y sin vincular sin `categoryId` o sin `split`; rechaza `amount` 0 o negativo; `deletePurchase` acepta `refunds: 'delete'` y rechaza otros valores.
- [ ] **Step 2: Correr y ver que fallan:** `npm test -- src/domain` → FAIL.
- [ ] **Step 3: Implementar** `refundExceeds` en `src/domain/refund.ts`, el contrato en `purchases.ts`, la razón y su texto.
- [ ] **Step 4: Correr** `npm test -- src/domain` y `npm run typecheck`. Falta `createRefund` en el registro de `api` (lo cierra la Tarea 2): dejar un stub que lance `not_found`, como se hizo en la entrega 1.
- [ ] **Step 5: Commit** `feat: contrato de reintegros y su regla de aviso`.

### Task 2: `api` — `createRefund`

**Files:**
- Modify: `supabase/functions/api/ops/purchases.ts`, `ops/index.ts`, `ops/purchases.test.ts`, `ops/fiveHouseholds.test.ts`

**Interfaces:**
- Consumes: `placeInstallments`, `planSplit`, `splitMoney`, `splitByWeights`, `visibilityFor`, `savedResult`, `householdToday`, `writeShares` (entrega 1).
- Produces: `createRefund(ctx, input): Promise<Out<'createRefund'>>`.

- [ ] **Step 1: Pruebas (fallan)** en `purchases.test.ts`, bloque `describe('createRefund')`, con los medios y personas que ya arma el archivo: (a) sin vincular, común en efectivo: una fila `is_refund`, monto −1000, partes negativas que suman −1000, `countsIn` el período de hoy; (b) 10,00 entre tres en partes iguales: −334, −333, −333 (mayor resto, empate por id); (c) vinculado a una compra común: copia categoría, `scope` y `visibility`, y `refund_of_purchase_id` queda guardado; (d) vinculado a una compra en 3 cuotas con partes 50/30/20: las partes del reintegro salen 50/30/20 sobre el monto; con una cuota borrada, el peso sigue siendo el de las cuotas no borradas; (e) vinculado a una compra **privada** (Ana con Beto): vuelve privado, Caro no lo ve, y Caro intentando vincularlo recibe `not_found`; (f) vincular a otro reintegro o a una compra de otro hogar o inexistente es `rule(refund_invalid)` / `not_found` respectivamente; (g) fecha de mañana es `rule(future_date)`; (h) medio de resumen: cuenta en el resumen de la fecha del reintegro, no en el de la original; (i) reenviar el mismo id no duplica y devuelve lo mismo; (j) medio, categoría o tarjeta archivados es `rule(archived)`; pagador: el del medio, o `paidById`, o quien carga, con las mismas reglas que `createPurchase`. En `fiveHouseholds.test.ts`: un reintegro en el hogar de roommates con partes negativas que suman lo del reintegro.
- [ ] **Step 2: Correr y ver que fallan:** `npm run db:start` (si no corre) y `npm run test:api -- purchases` → FAIL.
- [ ] **Step 3: Implementar `createRefund(ctx, input)`** en `ops/purchases.ts` y registrarla en `ops/index.ts` (reemplaza el stub). Mismo orden que `createPurchase`: lock por id, `savedResult`, fecha, medio/categoría/tarjeta/pagador. Con `refundOf`: leer la compra y sus cuotas **como quien llama** (la RLS decide), `not_found` si no la ve o no tiene cuotas vivas, `refund_invalid` si alguna de sus filas es reintegro; plan de reparto = `splitByWeights` sobre `sum(abs(partes))` por persona de las cuotas vivas, con `scope`/`visibility` copiados; categoría copiada. Sin `refundOf`: `planSplit` y `splitMoney(-amount, …)`. Una fila de `purchases` (sin cuotas: `installment_count` 1) y una de `transactions` con `is_refund`, `refund_of_purchase_id`, `amount_minor` negativo; sin `returning`. Extraer lo común con `createPurchase` en funciones chicas si evita copiar; sin reescribir lo que ya anda.
- [ ] **Step 4: Correr** `npm run test:api` entero y `npm run typecheck` → verde.
- [ ] **Step 5: Commit** `feat: createRefund en api`.

### Task 3: `api` — signo al editar y borrar con reintegros

**Files:**
- Modify: `supabase/functions/api/ops/purchases.ts`, `ops/purchases.test.ts`

- [ ] **Step 1: Pruebas (fallan):** (a) `updatePurchase` con `amount.minor` 2000 sobre un reintegro deja `amount_minor` −2000 y las partes negativas que suman −2000, con el peso de cada una; (b) `updatePurchase` con `split` sobre un reintegro deja partes negativas; (c) `deletePurchase` con `refunds: 'delete'` sobre una compra de una sola cuota con dos reintegros vinculados: borra los tres; sin `refunds` o con `'keep'` solo borra la compra; (d) con `scope: 'this'` en una compra de 3 cuotas y `refunds: 'delete'`: no toca los reintegros (la compra sigue con cuotas vivas); (e) si uno de los reintegros lo cargó otra persona y quien borra no puede editarlo (miembro común), ese queda y los demás se borran; (f) quien no ve un reintegro privado no lo borra aunque exista (la RLS lo oculta).
- [ ] **Step 2: Correr y ver que fallan:** `npm run test:api -- purchases`.
- [ ] **Step 3: Implementar.** En `updatePurchase`, si la compra es un reintegro (`is_refund` en sus filas) el monto nuevo se aplica con signo negativo, tanto a `amount_minor` como al calcular partes (`splitByWeights`/`splitMoney` ya aceptan negativos). En `deletePurchase`, con `refunds: 'delete'` y si tras borrar no queda ninguna cuota viva, borrar (lógico, con quien y cuándo) los reintegros vivos con `refund_of_purchase_id` = la compra **que quien llama puede editar** (`canEditExpense`); los demás no se tocan.
- [ ] **Step 4: Correr** `npm run test:api`, `npm run db:test` (nada cambia en la base, es la confirmación de que sigue verde) y `npm run typecheck`.
- [ ] **Step 5: Commit** `feat: editar reintegros con su signo y borrar compras con sus reintegros`.

### Task 4: App — lectura y llamadas de reintegros

**Files:**
- Modify: `src/features/expenses/api.ts`, `api.test.ts`, `src/lib/realtime.ts`, `realtime.test.ts`

**Interfaces:**
- Produces: `Expense` suma `isRefund: boolean` y `refundOfId: string | null`; `fetchExpenses` **incluye** reintegros; `refundsKey(userId, purchaseId)` y `fetchRefundsOf(purchaseId): Promise<Expense[]>` (reintegros no borrados vinculados a esa compra); `linkableKey(userId, query)` y `fetchLinkable(query: string): Promise<Expense[]>` (compras no borradas ni reintegros, una fila por compra —la cuota inicial—, las 20 más recientes que quien llama ve; con `query` no vacío, solo las que lo contienen en el concepto o en el nombre de la categoría, sin distinguir mayúsculas, de **cualquier fecha**); `createRefund(input)` por `callApi`. `TABLE_QUERIES` de `purchases`, `transactions` y `transaction_shares` suma `'refunds'` y `'linkable'`.

- [ ] **Step 1: Pruebas (fallan)** en `api.test.ts`: la fila de reintegro se lee con `isRefund` y monto negativo; `fetchExpenses` ya no filtra `is_refund`; `fetchRefundsOf` filtra por `refund_of_purchase_id` y `deleted_at`; `fetchLinkable('')` pide `is_refund = false`, orden por fecha descendente y límite 20; `fetchLinkable('verd')` filtra por concepto o por las categorías cuyo nombre lo contiene, también con límite 20 y sin límite de fechas; un texto con `%`, `,` o `(` se escapa y no rompe el filtro; `createRefund` llama a `callApi('createRefund', …)`. En `realtime.test.ts`: un aviso de `transactions` relee `refunds` y `linkable`.
- [ ] **Step 2: Correr y ver que fallan:** `npm test -- src/features/expenses src/lib/realtime`.
- [ ] **Step 3: Implementar** (reutilizando `load`).
- [ ] **Step 4: Correr** `npm test` y `npm run typecheck`.
- [ ] **Step 5: Commit** `feat: lectura y llamadas de reintegros en la app`.

### Task 5: App — modo "Reintegro" en la carga

**Files:**
- Modify: `src/features/expenses/PurchaseForm.tsx`, `PurchaseForm.test.tsx`, `app/carga/index.tsx`, `src/i18n/es.ts`

**Interfaces:**
- Consumes: `refundExceeds` (Tarea 1), `createRefund`, `fetchLinkable`, `fetchRefundsOf`, `fetchPurchase` (Tarea 4).
- Produces: `PurchaseForm({ onDone, refundOf?: string })`; la ruta `/carga?refundOf=<id>` abre directo en modo Reintegro vinculado.

- [ ] **Step 1: Pruebas (fallan)** en `PurchaseForm.test.tsx`, bloque `describe('reintegro')`: (a) un selector "Nuevo gasto / Reintegro" arriba; buscar "verd" muestra solo las compras que coinciden (incluida una de hace meses) y elegir una la vincula; sin coincidencias, "No encontramos esa compra"; en Reintegro desaparecen cuotas y "Cuenta en…" sigue; (b) sin vincular: pide categoría y reparto, y manda `createRefund` con `amount` positivo, `categoryId` y `split` (y sin `refundOf`); (c) vinculando una compra de la lista: ya no pide categoría ni reparto, muestra "Copia categoría y reparto de la compra", manda `refundOf` sin `categoryId` ni `split`, y propone medio y quien recibe de la original; (d) con `?refundOf=` abre vinculado y sin selector de modo; (e) el aviso "Con este reintegro superás lo que costó la compra" aparece cuando `refundExceeds` da verdadero (sumando los reintegros ya cargados) y **no** deshabilita Guardar; (f) el botón espera un monto válido y una fecha no futura; (g) reintentar manda el mismo `id`.
- [ ] **Step 2: Correr y ver que fallan:** `npm test -- src/features/expenses/PurchaseForm`.
- [ ] **Step 3: Implementar.** El formulario crece con un `mode`; extraer a un componente aparte (`RefundForm.tsx`) lo que no se comparte (vincular, aviso) en vez de llenar `PurchaseForm` de condicionales; reutilizar `SplitChoice`, campos y chips. El texto de "Pagó" pasa a "Lo recibió" en este modo. Para vincular hay un campo "Buscar la compra" (concepto o categoría) con "Sin compra original" como primera opción y debajo los resultados de `fetchLinkable`: sin escribir, las 20 más recientes; escribiendo, las que coinciden aunque sean viejas, con una demora de 300 ms entre teclas. Cada resultado muestra concepto, monto, fecha y categoría; si no hay coincidencias dice "No encontramos esa compra".
- [ ] **Step 4: Correr** `npm test` y `npm run typecheck`.
- [ ] **Step 5: Commit** `feat: carga de reintegros`.

### Task 6: App — lista, detalle, edición y borrado con reintegros

**Files:**
- Modify: `src/features/expenses/ExpenseList.tsx`, `ExpenseDetail.tsx`, `EditPurchase.tsx`, `expenses.test.tsx`, `src/i18n/es.ts`

- [ ] **Step 1: Pruebas (fallan)** en `expenses.test.tsx`: (a) la lista muestra un reintegro con monto negativo y la etiqueta "Reintegro"; (b) el detalle de una compra con reintegros los lista (concepto, fecha, monto) con el total reintegrado, y avisa si superan lo que costó; (c) el detalle de un reintegro vinculado muestra "De la compra …" y al tocarlo abre esa compra; si la original no se ve, el texto no es tocable; (d) el detalle de una compra tiene "Registrar reintegro" y abre `/carga?refundOf=<id>`; no aparece en un reintegro; (e) borrar una compra con reintegros (compra entera) muestra cuántos son y pregunta "¿Borrar también los reintegros?" con dos botones ("Sí, borrarlos también" / "No, dejarlos"), y manda `refunds: 'delete'` o `'keep'`; sin reintegros no pregunta, y si solo se borra una cuota (`scope` que deja cuotas vivas) tampoco; (f) editar un reintegro muestra el monto positivo, no muestra "Cuotas" ni "El total/Cada cuota", y manda el monto positivo.
- [ ] **Step 2: Correr y ver que fallan:** `npm test -- src/features/expenses/expenses`.
- [ ] **Step 3: Implementar** con `fetchRefundsOf`/`fetchPurchase` (la lectura de la original puede devolver vacío si no se ve: tratarlo como "no visible").
- [ ] **Step 4: Correr** `npm test` y `npm run typecheck`.
- [ ] **Step 5: Commit** `feat: reintegros en lista, detalle, edición y borrado`.

### Task 7: Revisión final, pasos del dueño y PR

- [ ] **Step 1: Revisión final, una sola, con modelo intermedio** (`/code-review medium` sobre el diff contra `main`); arreglar lo importante con prueba que falle primero y volver a correr `npm test`, `npm run test:api`, `npm run db:test`, `npm run typecheck`.
- [ ] **Step 2: Documentar** en `docs/entornos.md` la sección "Fase 3b, entrega 2: cómo probarla" con la tabla de pruebas (10 filas aprox.): reintegro sin vincular común; vinculado desde el detalle (verifica que copia categoría y reparto); reintegro de una compra en cuotas; aviso al superar lo que costó (no bloquea); reintegro de una compra privada (el que no participa no lo ve); editar el monto de un reintegro; borrar una compra con reintegros eligiendo "borrarlos también" y otra eligiendo "dejarlos"; que cuenta en el período de la fecha del reintegro; los dos celulares a la vez (Realtime); fecha de mañana no deja. No hay migración nueva: solo subir `api` y un APK.
- [ ] **Step 3: Pasos del dueño** (en español, con "Tu turno:", qué pegar y qué se verá, qué no pegar): si el remoto está pausado, restaurarlo; yo subo `api` (`npx supabase functions deploy api --remote --yes`, con su OK); yo compilo el APK y lo copio con un nombre **nuevo** a `~/Downloads/hogarly-apk/`; él lo instala y prueba la tabla.
- [ ] **Step 4: Commit** `docs: cómo probar la entrega 2 de la fase 3b`, subir la rama y abrir el PR; **no mergear sin el OK del dueño** y sus resultados.

---

## Entregas 3 y 4

Siguen como esquema en el plan de la entrega 1 (`docs/superpowers/plans/2026-12-09-hogarly-fase-3b.md`); se detallan al terminar la anterior.

## Auto-revisión

- **Cobertura del spec (5.6):** categoría siempre y original opcional (Tareas 1, 2, 5); vinculado copia categoría, reparto y visibilidad (2); se asocia a la compra completa y cuenta en el período en que se acredita (2); aviso sin bloquear al superar el original (1, 5, 6); borrar con reintegros pregunta (3, 6); montos y partes negativos (2, 3); sin fechas futuras (2). Los saldos con signo negativo son de la fase 4.
- **Decisiones mías para revisar:** (a) el vinculado **no** deja cambiar categoría ni reparto al cargarlo (se copian); después se pueden editar como cualquier gasto; (b) el reparto del vinculado usa el peso de cada persona en la compra completa, no de la cuota; (c) al borrar la compra con "borrarlos también", solo se borran los reintegros que quien llama puede editar y los demás quedan, sin error; (d) para vincular, sin escribir se ven las 20 compras más recientes y escribiendo se busca por concepto o categoría en cualquier fecha (pedido del dueño: los reintegros tardan y hay compras en el medio); no se busca por monto ni por fecha; (e) el aviso de "supera el original" lo calcula la app, no `api` (cuando exista la cola sin señal, igual avisa al cargar); (f) un reintegro puede moverse al próximo resumen como cualquier compra con resúmenes.
