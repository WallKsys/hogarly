# Hogarly, fase 4: saldos, pagos, Inicio y Análisis

Diseño corto. Parte del [diseño general](2026-12-02-hogarly-design.md) (secciones 5.2, 5.8, 7, 10 y 12), que sigue mandando: acá solo va el orden, lo que se decidió para construir y el detalle de la primera entrega.

## Intención

Que el hogar vea **quién le debe a quién** y pueda **saldarlo con confirmación**, y que Inicio y Análisis resuman el período. La fase termina cuando los cinco hogares de prueba dan el saldo esperado (sección 12).

## Fuera de alcance

Avisos push (fase 5), importar resúmenes, ingresos. Los reintegros siguen sin ir por la cola sin señal; los pagos tampoco: **registrar, confirmar o rechazar un pago necesita conexión** (decisión mía, igual que los reintegros: hay que ver el saldo real).

## Alternativas consideradas

| Camino | Qué cambia | Resultado |
|---|---|---|
| **A. Por capas de lectura a escritura (elegido)**: Saldos solo lectura → Pagos → Inicio → Análisis | Cada entrega se prueba en el celular y se apoya en la anterior | El saldo se verifica con datos reales antes de poder moverlo |
| B. Saldos y pagos juntos | Una entrega menos | Mezcla cálculo y flujo de estados; un error de cálculo se ve recién al confirmar un pago |
| C. Inicio primero | Lo más visible | Inicio necesita saldo, tope y pagos por confirmar: quedaría hueco |

## Entregas

1. **Saldos (lectura).** Detallada abajo.
2. **Pagos.** Las seis operaciones (`registerPayment`, `updatePayment`, `cancelPayment`, `confirmPayment`, `rejectPayment`, `undoConfirmation`), el estado en `src/domain` (quién puede cada paso, versión para `stale`), "Registrar un pago", pagos por confirmar en Saldos. Se detalla al llegar.
3. **Inicio completo.** Lo primero que el dueño quiere ver al abrir (2026-12-12): *el resumen de cómo vienen los gastos contra el objetivo (el tope), y poder cargar un gasto o reintegro, o buscar uno*. La **búsqueda de gastos y reintegros no está en el diseño general**: se agrega acá. Gasto común, fijos sin confirmar, lo que queda del tope, tu saldo, próximos tres períodos, últimos movimientos, tarjetas de pagos por confirmar. Se detalla al llegar.
4. **Análisis.** `category_totals`, `cycle_totals`, `cycle_summary`; barras por categoría y seis períodos contra el tope; "Común" o "Mis gastos". Se detalla al llegar.

## Entrega 1: Saldos (lectura)

**Qué ve cada persona.** Pestaña **Saldos** (entre "+" y Análisis, que todavía no existe: queda Inicio · Gastos · + · Saldos). Título "Saldo exigible al período actual" con el período entre fechas. Una tarjeta por persona con quien hay saldo distinto de cero: "Beto te debe $X" o "Le debés $X a Ana". Tocar la tarjeta la abre **renglón por renglón**: cada gasto (fecha, concepto, tu parte, quién pagó), reintegros con signo negativo y pagos confirmados restando. Los pagos pendientes se muestran aparte, **sin descontar** (hasta la entrega 2 no hay cómo crearlos, pero los de prueba existen).

**Quién lo ve.** Si el hogar apagó "Dividir gastos y saldos", la pestaña no aparece. Un responsable ve además los saldos de quienes tiene a cargo (sin conexión, fondo, ex miembros), con un selector arriba; los ex miembros se muestran sin concepto de los gastos que él no puede ver.

**"Para saldar todo".** Si todos los miembros son abiertos y no quedó ningún gasto privado guardado (5.2), se muestra además la menor cantidad de transferencias entre todos. Si no, no aparece y cada uno ve solo lo suyo.

**Cómo se hace** (mis llamadas, sección 4 del diseño general):
- SQL, solo sumas de montos ya guardados: `balance_breakdown(p_member, p_other)` devuelve los renglones de un par con las mismas reglas de `my_balances` (período ya empezado, sin borrados, solo pagos confirmados; los pendientes en una columna aparte). `household_transfers()` devuelve las deudas de a pares de todo el hogar y **falla o vuelve vacía si no se cumple la condición de privacidad**.
- TypeScript en `src/domain/transfers.ts`: reduce las deudas a netos por persona y arma la menor cantidad de transferencias (golosa: el mayor deudor paga al mayor acreedor); es la decisión, por eso no está en SQL.
- App: `src/features/balances/` con `api.ts` (lee con `supabase.rpc`), `Saldos` pantalla, detalle de un par. Textos en `es.ts`. Entra en la caché persistida (`balances`, `breakdown`), así se ve el último saldo sin señal con la hora de la última lectura.
- Se refresca al volver a la pestaña y después de cargar, editar o borrar un gasto (invalidar `balances`).

**Listo cuando:** (1) pgTAP: `balance_breakdown` suma igual que `my_balances` en todos los casos de `50_balances`, y no deja ver renglones ajenos ni privados (caso de `60_privacy`); (2) un test por cada uno de los **cinco hogares** con el saldo esperado calculado a mano y escrito en el test; (3) pruebas de pantalla: tarjetas, renglones, selector de responsable, pestaña oculta con saldos apagados, transferencias solo cuando corresponde; (4) prueba en el celular con dos usuarios.

## Lo que queda a quien construye

Nombre exacto de columnas y orden de los renglones, el diseño visual de la tarjeta (estilo final queda para la construcción visual), cómo agrupar el detalle largo, y la forma de la invalidación de caché.

## Decisiones mías para revisar

1. Pagos y confirmaciones solo con conexión (como los reintegros).
2. Saldos se entrega antes que Pagos, de solo lectura.
3. Las transferencias mínimas se calculan en TypeScript con una regla golosa, no en SQL.
4. Los pagos pendientes se muestran aparte y no descuentan, como ya hace `my_balances`.
