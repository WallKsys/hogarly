# Importar la planilla a un hogar de prueba — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** cargar agosto–noviembre 2026 de "Copia de GASTOS2026" en un hogar de prueba (segunda cuenta) por `api` y emitir un informe de diferencias contra los totales de la planilla.

**Architecture:** scripts Node sueltos en `scripts/importar-planilla/` (sin dependencias nuevas, sin tocar `package.json`), cuatro pasos que se corren a mano: `extraer` → `preparar-hogar` → `cargar` → `informe`. Los datos de la planilla viven fuera del repo, en `~/hogarly-import/`. Los pasos hablan con `api` igual que `scripts/api-smoke-lib.mjs` (sesión por enlace mágico de administración, `POST {url}/functions/v1/api`).

**Tech Stack:** Node (módulos ESM `.mjs`), `node --test` para las pruebas de la lógica pura; contrato de `src/contract/*`.

**Spec:** `docs/superpowers/specs/2026-12-13-hogarly-importar-planilla-design.md`

## Global Constraints

- No agregar scripts ni dependencias a `package.json` (cambia la huella de `eas update`): correr con `node scripts/importar-planilla/<paso>.mjs`.
- Nada de la planilla ni de las claves entra al repo: datos en `~/hogarly-import/`; claves por entorno (`SMOKE_URL`, `SMOKE_ANON_KEY`, `SMOKE_SERVICE_KEY`) o pedidas sin eco, nunca impresas.
- Solo el hogar de prueba: el script crea una cuenta nueva y se niega a correr si el hogar guardado en `ids.json` no es el que creó.
- Meses: agosto a noviembre de 2026. Sin ingresos, sueldos, `AMBAR SUELDO` ni diciembre.
- Fecha de compra: día 15 del mes (`--dia`, por defecto 15). Moneda ARS, exponente 2 (importes en centavos).
- Lo que no se pueda clasificar va a `sin-clasificar.csv`; nunca se descarta ni se adivina.
- Ids de compra deterministas por fila: reintentar no duplica.

## Review Focus

- Importes con formato `$1,234.56`, `-$…`, `\-$…` (la exportación escapa el signo) y celdas vacías: se leen bien o van a `sin-clasificar`.
- Un reintegro (importe negativo) entra como `createRefund`, no como compra negativa.
- La misma cuota ("Rodo 08/15") en dos meses seguidos forma una sola compra; un concepto repetido con otro total ("Rodo 08/18") no se mezcla.
- Una fila cuyo primer pago cae en un mes distinto del que dice la planilla (`countsIn`) se informa, no se acepta en silencio.
- Correr `cargar` dos veces no duplica nada.

---

### Task 0: Exportar la planilla (paso manual del dueño)

Se le dice al dueño en español, exacto: en Drive abrir "Copia de GASTOS2026"; para cada pestaña **G-M, G-W, VISA, MASTER, Tabla Mensual de Gastos, Comparativa** → Archivo → Descargar → Valores separados por comas (.csv) → guardar como `~/hogarly-import/planilla/<pestaña>.csv` (`G-M.csv`, `G-W.csv`, …). Verás un archivo por pestaña.

- [ ] **Step 1:** Mirar las cabeceras reales de cada CSV (qué fila tiene los meses, cómo salen las celdas combinadas, de qué mes es el bloque `*` de `G-M`, qué significan las filas "TOTAL") y anotarlas en un comentario al inicio de `parse.mjs`. Todo lo que se asuma en las tareas siguientes sale de esto.

### Task 1: Lectura de celdas (lógica pura)

**Files:**
- Create: `scripts/importar-planilla/parse.mjs`
- Test: `scripts/importar-planilla/parse.test.mjs`

**Interfaces:**
- Produces: `parseCsv(text: string): string[][]`; `parseMoney(cell: string): number | null` (centavos; `null` si vacío o no numérico); `parseCuota(concept: string): { base: string; n: number; total: number } | null`; `monthBlocks(headerRow: string[], width: number): { month: number; col: number }[]` (mes 1–12 y columna inicial de cada bloque).

- [ ] **Step 1: Write the failing tests** con estos casos exactos: `parseMoney('$1,234.56') === 123456`; `parseMoney('-$3,000,000.00') === -300000000`; `parseMoney('\\-$275,561.05') === -27556105`; `parseMoney('') === null`; `parseMoney('Canto') === null`; `parseCuota('Rodo 08/15')` → `{base:'Rodo', n:8, total:15}`; `parseCuota('HIPER RODO 09/18')` → `{base:'HIPER RODO', n:9, total:18}`; `parseCuota('Rodo 08/18 Air...')` → `{base:'Rodo', n:8, total:18}` (se descarta lo que sigue a n/total); `parseCuota('Verduleria') === null`; `monthBlocks` con cabecera de bloques de 3 columnas devuelve ENERO→{month:1,col:3}.
- [ ] **Step 2:** `node --test scripts/importar-planilla/` → FAIL (módulo inexistente).
- [ ] **Step 3: Implement** las cuatro funciones; `parseCsv` maneja comillas y comas dentro de comillas; meses por nombre en mayúsculas sin acentos.
- [ ] **Step 4:** mismo comando → PASS.
- [ ] **Step 5: Commit** `git add scripts/importar-planilla && git commit -m "Importación: lectura de importes, cuotas y bloques de meses"`.

### Task 2: Extracción a CSV normalizado

**Files:**
- Create: `scripts/importar-planilla/extraer.mjs`, `scripts/importar-planilla/extraer.test.mjs`

**Interfaces:**
- Consumes: Task 1.
- Produces: `extract(sheets: Record<string,string[][]>, opts: {months:number[]}): { rows: Row[]; unclassified: Unclassified[]; control: Control }` con `Row = { key: string; month: number; sheet: 'G-M'|'G-W'|'VISA'|'MASTER'; concept: string; category: string; amountMinor: number; payer: 'Mica'|'Walter'|null; method: 'VISA'|'MASTER'|'Efectivo'; cuota: {base,n,total}|null }`, `Unclassified = { sheet, month, rowIndex, cells: string[], reason: string }`, `Control = Record<string, number>` (totales de la planilla por `mes|categoría` y por `mes|tarjeta`, leídos de `Tabla Mensual`, `Comparativa` y las filas TOTAL de VISA/MASTER). `key = "${sheet}:${month}:${rowIndex}"`. El CLI lee `~/hogarly-import/planilla/*.csv`, escribe `movimientos.csv`, `sin-clasificar.csv` y `control.json` en `~/hogarly-import/` e imprime cuántas filas hay por mes y hoja.

- [ ] **Step 1: Write the failing test** con una hoja `G-M` mínima de dos meses (una fila con importe, concepto y categoría; una sin categoría; una con importe negativo) y una `VISA` con "Rodo 08/15" en dos meses: `rows` tiene las filas válidas con `key` estable, la sin categoría está en `unclassified` con `reason: 'sin categoría'`, la negativa tiene `amountMinor < 0`, y los meses fuera de `opts.months` no aparecen.
- [ ] **Step 2:** correr → FAIL.
- [ ] **Step 3: Implement** `extract` y el CLI; el pagador de `G-M`/`G-W` sale de la hoja; el medio de `VISA`/`MASTER` de la hoja; los gastos sueltos de `G-M`/`G-W` van a Efectivo (decisión a confirmar con el dueño al ver `movimientos.csv`).
- [ ] **Step 4:** correr → PASS; correr el CLI con los CSV reales y mostrar al dueño el resumen y `sin-clasificar.csv`. **No seguir hasta que revise.**
- [ ] **Step 5: Commit** `Importación: extracción de la planilla a CSV`.

### Task 3: Cuenta y hogar de prueba

**Files:**
- Create: `scripts/importar-planilla/sesion.mjs` (crear cuenta por administración, sesión, `callApi(bearer, op, input)`; mismo mecanismo que `scripts/api-smoke-lib.mjs`, sin importar de él), `scripts/importar-planilla/preparar-hogar.mjs`

**Interfaces:**
- Produces: `openSession(env): Promise<{ bearer: string; userId: string; email: string }>`; `callApi(bearer, url, anonKey, op, input): Promise<{status, json}>`; `preparar-hogar.mjs` escribe `~/hogarly-import/ids.json` = `{ url, email, householdId, members: {Mica, Walter}, methods: {VISA, MASTER, Efectivo}, cards: {...}, categories: Record<string,string> }`.

- [ ] **Step 1:** Implementar `sesion.mjs` y probar `callApi(…,'currentPeriod',{})` contra el local (`npm run db:start` y `npm run api:serve`): devuelve 403 `no_household` con la cuenta nueva.
- [ ] **Step 2:** `preparar-hogar.mjs`: `createHousehold` (ARS, 2, `America/Argentina/Buenos_Aires`, `day_of_month` 1, `splitBasis: 'equal'`, `unconnected` con la segunda persona, `categories` = categorías distintas de `movimientos.csv`, `cashName: 'Efectivo'`), después `savePaymentMethod` para VISA y MASTER (`installments: true`, con cierre y vencimiento: preguntar al dueño los días reales y `firstClosesOn`; no inventarlos) y `saveCard` si la planilla distingue tarjetas. Si `ids.json` ya existe, aborta (no crea un segundo hogar).
- [ ] **Step 3:** Correr en local y mostrar los ids; releer con `currentPeriod` → 200.
- [ ] **Step 4: Commit** `Importación: cuenta y hogar de prueba`.

### Task 4: Carga

**Files:**
- Create: `scripts/importar-planilla/cargar.mjs`, `scripts/importar-planilla/cargar.test.mjs`

**Interfaces:**
- Consumes: `Row` (Task 2), `ids.json` (Task 3), `callApi`.
- Produces: `purchaseId(key: string): string` (GUID determinista, p. ej. SHA-1 del `key` con formato UUID); `groupCuotas(rows: Row[]): Group[]` con `Group = { id, rows: Row[], first: number, count: number }` (filas con igual `method` + `cuota.base` + `cuota.total` y cuotas consecutivas en meses consecutivos); `toInput(group, ids, day): CreatePurchaseInput` según `src/contract/purchases.ts` (`amount: {kind:'perInstallment', minor}`, `installments: {count, first}`, `split: {scope:'common'}`, `purchasedOn: AAAA-MM-<day>` del mes de la primera cuota). Los negativos van por `createRefund` (leer su contrato en `src/contract/purchases.ts`). CLI: `--seco` imprime qué haría y no escribe.

- [ ] **Step 1: Write the failing tests:** `purchaseId` es estable y distinto por key; `groupCuotas` junta "Rodo 08/15" (agosto) y "Rodo 09/15" (septiembre) en un grupo `first:8,count:15`, y NO junta "Rodo 08/15" con "Rodo 08/18"; una fila sin cuota es un grupo `count:1`; `toInput` pone `purchasedOn` el día 15 del mes de la primera cuota.
- [ ] **Step 2:** correr → FAIL.
- [ ] **Step 3: Implement** y el CLI: para cada grupo llama a `createPurchase`; compara `countsIn` del resultado con el mes esperado; si no coincide, registra la fila en `desalineadas.csv` (no la reintenta con otro día sin que el dueño lo pida). Las filas de un mes que no está en `countsIn` no se mueven con `shiftStatement` sin confirmación.
- [ ] **Step 4:** correr tests → PASS; `--seco` con los datos reales y mostrar el resumen al dueño. **No cargar hasta que apruebe.**
- [ ] **Step 5:** Cargar en local, correr `cargar` otra vez y comprobar que no cambia nada (mismos conteos, sin duplicados).
- [ ] **Step 6: Commit** `Importación: carga por api con ids deterministas`.

### Task 5: Informe de diferencias

**Files:**
- Create: `scripts/importar-planilla/informe.mjs`, `scripts/importar-planilla/informe.test.mjs`

**Interfaces:**
- Consumes: `control.json` (Task 2), la sesión de Task 3.
- Produces: `compare(app: Record<string,number>, control: Record<string,number>): { key: string; app: number; planilla: number; diff: number }[]` (todas las claves de ambos lados; faltante = 0) y `informe.md` en `~/hogarly-import/` con tablas mes × categoría y mes × tarjeta (app, planilla, diferencia) y las filas de `sin-clasificar.csv` y `desalineadas.csv` al final. El CLI lee las transacciones del hogar por la API de datos con la sesión (RLS), suma por mes de resumen/período, categoría y medio.

- [ ] **Step 1: Write the failing test:** `compare({'8|Comida':100},{'8|Comida':100,'8|Auto':50})` devuelve la diferencia 0 para Comida y `{key:'8|Auto', app:0, planilla:50, diff:-50}`.
- [ ] **Step 2:** correr → FAIL. **Step 3:** implementar y el CLI. **Step 4:** PASS.
- [ ] **Step 5:** Correr contra el hogar local cargado; mostrar el informe al dueño y explicar cada diferencia (regla de la app, dato de la planilla o error del script) antes de afirmar que cierra.
- [ ] **Step 6: Commit** `Importación: informe de diferencias contra la planilla`.

### Task 6: Remoto

- [ ] **Step 1:** Con `SMOKE_URL` y claves del remoto (el dueño las pega sin eco, como en `api:smoke:remote`), repetir `preparar-hogar` → `cargar --seco` → `cargar` → `informe` contra el proyecto remoto, para que el hogar de prueba quede disponible desde el APK con la segunda cuenta. Entregar al dueño el email de la cuenta y cómo entrar (enlace mágico generado por administración), en español, paso a paso.
- [ ] **Step 2:** Anotar en la memoria del proyecto el resultado y las diferencias abiertas.

---

## Self-review

- Cobertura del diseño: hogar aparte y cuenta propia (T3, T6), extracción con lista aparte (T2), cuotas con `first` (T4), id determinista y `--seco` (T4), informe por mes/categoría/tarjeta (T5), sin tocar `package.json` ni el repo con datos (Global Constraints).
- Consistencia: `Row`, `Group`, `ids.json` y `purchaseId` se nombran igual en todas las tareas.
- Qué queda abierto a propósito (se resuelve mirando los CSV reales en T0/T2): formato exacto de las cabeceras, qué es el bloque `*` de `G-M`, qué medio llevan los gastos sueltos, y cierre y vencimiento reales de VISA y MASTER (T3, se le preguntan al dueño).
