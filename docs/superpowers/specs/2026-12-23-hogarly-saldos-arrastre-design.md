# Saldos: arrastre, saldo de apertura y saldar directo (2026-12-23)

**Estado:** diseño para revisar. Sin código ni migración todavía.

## Por qué

El 2026-12-23, con datos reales de Cueva3, Saldos mostró "Le debes a Mica 2.766.899,92" bajo la cabecera "Saldos · 2 dic – 1 ene". La cabecera sugiere que el número es del período, pero es el acumulado de todos los períodos (`my_balances` suma todo con `starts_on <= hoy`, menos los pagos confirmados). Eran 2.351.232 de noviembre y 415.668 de diciembre. Nadie podía ver esa separación en la app, y por eso el número "sonaba mal".

Segundo problema: al importar la historia no había dónde poner "lo que se debía antes de empezar a usar la app". Se usó un pago falso ("Saldado hasta noviembre"), que se ve como un pago real y no se puede distinguir de uno verdadero.

## Alcance

Tres cambios, en tres entregas separadas y en este orden:

1. **Arrastre visible** (Saldos y detalle).
2. **Saldo de apertura** explícito, en lugar del pago falso.
3. **Saldar directo** desde Saldos e Inicio.

Fuera de alcance: cambiar cómo se calcula el total (sigue igual), ingresos y repartos nuevos. El total que ve cada persona no cambia en ninguna entrega.

## 1. Arrastre visible

**Regla.** Para cada par (persona, moneda):

- **Este período** = gastos cuyo período (`billing_cycles`) es el actual, más los pagos confirmados con `paid_on` dentro del período actual.
- **Arrastre** = todo lo demás que ya cuenta (períodos anteriores, pagos anteriores y, desde la entrega 2, la apertura).
- **Total** = arrastre + este período = lo que hoy dice Saldos. Invariante que se prueba.

**Base.** Función nueva `my_period_balances(p_member)` que devuelve `other_member_id, currency_code, carry_minor, period_minor`. `balance_breakdown` suma la columna `cycle_starts_on` (los pagos llevan `null`, y se ubican por `paid_on`). Misma regla de acceso que `my_balances`. Un pgTAP prueba `carry + period = owed` de `my_balances` en varios hogares.

**Saldos.**
- La cabecera deja de mostrar solo fechas. Queda el total y debajo: `Arrastre 1.145.819 · Este período 415.668`.
- Cada fila de persona lleva en el detalle las dos cifras en chico. Con arrastre cero se omite.
- Ayuda de la pantalla: una línea que dice que el total incluye lo de períodos anteriores.

**Detalle de un par ("De dónde sale").**
- Los renglones se agrupan por período con un encabezado: `Noviembre · 2 nov – 1 dic · +1.145.819`.
- Arriba, el total y la suma de los subtotales.
- Los pagos pendientes siguen aparte y no suman.

**Casos borde.**
- Período actual sin movimientos: solo se muestra el arrastre.
- Pago hecho en el período actual por una deuda vieja: baja el arrastre y aparece en el período actual como pago.
- Varias monedas: cada una por su lado, como hoy.

## 2. Saldo de apertura

**Qué es.** "Hasta el día X, A le debía N a B". Cuenta en el arrastre. No es un pago: no se confirma ni se rechaza, y se ve con otra etiqueta.

**Base.** Tabla `opening_balances` (`household_id`, `debtor_member_id`, `creditor_member_id`, `amount_minor > 0`, `currency_code`, `as_of date`, `note`, `created_by_member_id`, `created_at`), una por par y moneda (única por hogar, par y moneda, sin importar el orden). Entra en `my_balances`, `balance_breakdown` (`kind = 'opening'`) y `household_transfers`.

**api.** `setOpeningBalance` (crea o reemplaza) y `clearOpeningBalance`. Solo administradores del hogar. Nunca hacia uno mismo.

**Pantalla.** Configuración → "Saldo de apertura": quién le debe a quién, monto, moneda, "a la fecha" y nota. En el detalle del par aparece como renglón propio ("Saldo de apertura al 1/11") dentro del arrastre.

**Importador.** Reemplaza el pago falso: carga la apertura con lo que daba la historia anterior.

**Decisión abierta.** ¿La otra persona tiene que confirmarla? Recomiendo que no, pero que le llegue un aviso y que quede a la vista quién la cargó: es un dato inicial, no una transferencia de dinero.

## 3. Saldar directo

**Qué hay hoy.** El detalle del par ya abre `PaymentForm` con el monto sugerido (la deuda menos lo pendiente de confirmar). El camino desde Saldos o Inicio es: tocar la persona → tocar "Registrar pago". En el bloque "Cómo saldar todo" las transferencias son solo texto.

**Qué cambia.**
- Cada transferencia de "Cómo saldar todo" y cada fila de deuda de Saldos o Inicio lleva un botón **Pagar** (o **Me pagaron** si te deben a ti). Abre `PaymentForm` en una hoja, ya relleno con quién, a quién, moneda y monto sugerido.
- Al guardar: aviso "Pago enviado, falta que X lo confirme" (el mismo estado que hoy) y la fila baja el monto sugerido de ahí en más.
- Pagos parciales: se edita el monto en la hoja, como hoy.
- No hay botón "saldar todo de una": son varias transferencias y cada una se confirma por separado.

**Sin base ni `api` nuevas:** solo la app.

## Entregas

| # | Contenido | Base / `api` | Cómo llega |
|---|---|---|---|
| 1 | Arrastre: función, columna, pantallas, pruebas | Migración + `api` | Migración, `api`, actualización |
| 2 | Apertura: tabla, ops, pantalla, importador | Migración + `api` | Migración, `api`, actualización |
| 3 | Botón Pagar | Ninguna | Solo actualización |

Cada una: prueba que falla primero, luego el código; una revisión final; PR; el dueño aprueba antes de mergear.

## Pruebas

- pgTAP: `carry + period` igual a `my_balances` con pagos, reintegros, cuotas y varias monedas; permisos de `opening_balances` y su lista de columnas cerradas (como `250_closed_permissions`).
- `api`: crear, reemplazar y borrar la apertura; solo administradores; no a uno mismo.
- App: Saldos con y sin arrastre; detalle agrupado por período; el botón Pagar abre el formulario con el monto sugerido.

## Qué no se sabe todavía

- Si el agrupado por período en el detalle queda cómodo con más de 6 o 7 períodos (a probar en el celular).
- Cómo debe llamarse en pantalla: "Arrastre" o "De períodos anteriores".
