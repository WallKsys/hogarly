# Hogarly: varias monedas en un hogar

Diseño. Parte del acuerdo anotado en `2026-12-12-hogarly-rediseno-design.md` ("Lo que sigue: monedas") y lo reemplaza. También reemplaza la regla "una moneda por hogar, fija" de `2026-12-02-hogarly-design.md`.

## Para qué

Hay hogares que gastan en más de una moneda: viajes, suscripciones en dólares, quien cobra en una y gasta en otra. Hoy la moneda es una sola y no se puede cambiar, así que esos gastos se cargan convertidos a mano o no se cargan. La app tiene que servir en cualquier país.

**Se logra si** cada monto se guarda en la moneda en que ocurrió, los totales nunca mezclan monedas, y quien usa una sola no nota ningún paso más.

**No se busca:** convertir, mostrar cotizaciones, desglosar impuestos o recargos de un cobro, ni un "total general" en una moneda. **Sería un fracaso** que cargar un gasto común en la moneda del hogar pida un toque más que hoy.

## Enfoques

| Enfoque | Qué gana | Qué cuesta | |
|---|---|---|---|
| A. Cada monto en su moneda; si se cobró en otra, se corrige el gasto | Pocas reglas, sin datos dobles | No queda el monto original | **Elegido** |
| B. Además, un campo "me cobraron en la moneda del hogar" | Conserva los dos | Reglas nuevas en saldos, reintegros y pagos ya hechos | Descartado |
| C. Convertir todo a la moneda del hogar con una cotización | Un solo total | Cotizaciones, fuentes y saldos que cambian solos | Descartado en el acuerdo previo |

## Las reglas

1. Gastos, reintegros, fijos, pagos y el tope tienen cada uno su moneda, entre las que la app ya admite (con sus decimales).
2. El hogar tiene una **predeterminada que solo sugiere**. La cambian los administradores en Configuración. Cambiarla no toca nada cargado.
3. Una compra tiene una sola moneda, en todas sus cuotas.
4. **Nada suma monedas distintas** ni compensa una con otra.
5. Quién puede cargar, editar, pagar, confirmar o ver no cambia: la moneda no agrega permisos.
6. Lo ya cargado toma la moneda que el hogar tiene al hacer el cambio, y ningún saldo se mueve.

## Situaciones

| Situación | Qué pasa |
|---|---|
| Gasto común en USD | La deuda aparece en USD; la de ARS no se mueve |
| Yo debo ARS y la otra persona me debe USD | Dos líneas, sin compensar |
| Pago en USD | Baja solo la deuda en USD |
| Saldé una deuda en USD transfiriendo pesos | Se registra el pago en USD y los pesos se anotan en la nota |
| Cargué USD y la tarjeta cobró en pesos | Edito moneda y monto: la deuda pasa de USD a ARS |
| La tarjeta cobró en pesos, con impuestos | Se carga el total cobrado. Quien quiera ver el impuesto aparte lo carga como otro gasto, con el mismo reparto. Si después lo recupera, es un reintegro |
| Lo mismo, cuando ya se había pagado en USD | Queda saldo a favor en USD y deuda en ARS; la app avisa antes de guardar |
| Compra en cuotas | El cambio de moneda es para todas; después se puede ajustar el monto de cada cuota |
| Reintegro de una compra | Usa la moneda de la compra, no se elige |
| Compra que tiene reintegros | No se le puede cambiar la moneda; primero se borran |
| Reintegro suelto | Elige moneda como un gasto |
| Fijo en USD que este mes cobraron en pesos | Al confirmarlo se cambia la moneda, solo para esa vez |
| Cambio la predeterminada | Gastos, fijos y tope conservan la suya |
| Gasto en cola de una app sin actualizar | Toma la predeterminada |
| "20,50" en una moneda sin decimales | No deja guardar |

## Pantallas

**Cargar.** La moneda va junto al monto. Viene la predeterminada. Al tocarla: primero la predeterminada y las ya usadas, después el resto, con buscador por código o nombre. Funciona sin señal.

```
  Monto   [ARS ▾]   12.500
```

**Saldos.** El bloque de arriba tiene una línea por moneda, cada una con su sentido. La predeterminada va primero.

```
  Te deben        ARS 1.096,00
  Debés           USD    20,00
```

**Detalle con una persona.** Una sección por moneda, con su total, sus pagos pendientes, su "De dónde sale" y su botón de pago. El pago queda en la moneda de la sección y no se cambia al editarlo (se cancela y se vuelve a registrar).

**Para saldar todo.** Las transferencias se calculan por separado en cada moneda.

**Gastos, detalle, fijos, buscador de reintegros y no enviados.** Cada importe con su código, como hoy.

**Editar un gasto.** Permite corregir moneda y monto, siempre juntos y para todas las cuotas. Si el gasto es compartido, al guardar un cambio de moneda pide confirmación: "Si ya se habían saldado en USD, va a quedar un saldo a favor en USD y una deuda en ARS".

**Fijos.** Cada fijo tiene su moneda. Cambiarla alcanza a lo pendiente, no a lo ya confirmado. La confirmación automática usa la del fijo. Si al confirmar a mano se elige otra, no se ofrece actualizar el estimado.

**Configuración.** Los administradores eligen la moneda predeterminada.

## El tope

Guarda su moneda desde ahora y suma solo los gastos en esa moneda. Su pantalla llega con Inicio, donde los gastos en otras monedas se muestran aparte.

## Restricciones

- Sin conversiones, sin servicios externos, sin librerías nuevas y sin APK nuevo.
- Una app sin actualizar sigue funcionando mientras el hogar use una sola moneda y no cambie la predeterminada. **Antes de cualquiera de las dos cosas, todos los celulares tienen que estar actualizados:** la versión vieja mezclaría los saldos.
- Los montos siguen siendo enteros en la unidad mínima de su moneda.

## Listo cuando

1. Después del cambio, todos los saldos son idénticos a los de antes (probado contra datos cargados antes de migrar).
2. En cada moneda, los saldos del hogar suman cero.
3. La tabla de situaciones tiene una prueba por fila.
4. Los cinco hogares de prueba corren con una segunda moneda.
5. Cargar un gasto de hoy en la moneda del hogar sigue siendo monto, categoría y Guardar.
6. En el celular: un gasto en USD, verlo en Saldos, pagarlo y corregir uno a ARS.

## Mis decisiones, para revisar

1. **Dos entregas.** Primera: la base, la API y los totales separados por moneda, sin forma de elegirla todavía; en el celular no cambia nada y se comprueba que los saldos son los mismos. Segunda: elegir y corregir la moneda.
2. El aviso al cambiar de moneda sale en todo gasto compartido, sin averiguar si hubo un pago.
3. La lista de monedas muestra código y nombre en español, escritos en la app.
4. No se puede cambiar la moneda de una compra con reintegros.
5. La moneda de un pago no se edita.

## Lo que queda a quien construye

Columnas y migración, cómo devuelven la moneda las funciones de saldos, la forma del selector, la versión de la caché guardada y cómo partir los archivos.

## Entrega 2: elegir y corregir (aprobado el 2026-12-12)

- **El selector.** El código junto al monto se toca y abre una hoja con buscador (código o nombre, sin acentos): primero la predeterminada, después las ya usadas, después el resto. Las usadas salen de lo que quien mira puede ver, y quedan guardadas para funcionar sin señal.
- **Dónde se elige:** cargar, reintegro suelto, alta y edición de fijos, confirmar un fijo y editar un gasto. **Dónde no:** reintegro de una compra y pagos.
- **Lo nuevo** se guarda en la moneda que se vio en pantalla, aunque la predeterminada cambie mientras tanto.
- **En lo que ya existe**, cambiar de moneda vacía el monto (volver a la anterior lo repone): así un número en pesos no queda guardado como dólares.
- **Editar un gasto:** en cuotas, solo editando todas; con reintegros no se puede, y la pantalla dice por qué. Si el gasto es compartido, pide confirmación.
- **Fijos:** lo confirmado o salteado conserva su moneda; lo pendiente sigue al fijo.
- **Configuración → El hogar → Moneda predeterminada**, para administradores.
