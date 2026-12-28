# Importar la planilla de gastos a un hogar de prueba (diseño corto)

## Intención
Solo para uso personal del dueño, en esta primera versión: cargar en un hogar de prueba aparte los movimientos de agosto a noviembre de 2026 de su planilla "Copia de GASTOS2026" y comparar, mes por mes y categoría por categoría, los totales de la app contra los de la planilla. Sirve para ver si las reglas de la app (cuotas, reparto, resumen) reproducen los números que hoy se llevan a mano. No es una función de la app ni se publica.

## Metas / no metas / antimetas
- Meta: un informe de diferencias por mes, categoría y tarjeta.
- No metas: ingresos y sueldos (fuera del MVP), diciembre (a medias), la hoja `AMBAR SUELDO`, meses anteriores a agosto, hacerlo reutilizable.
- Antimeta: tocar el hogar real, o que el informe cierre "a la fuerza" (cargar totales en vez de movimientos).

## Restricciones encontradas
- Una persona pertenece a un solo hogar (índice único en `household_members`): el hogar de prueba necesita una **segunda cuenta**; la del hogar real no se toca.
- Los borrados son lógicos: por eso la prueba va aparte.
- La planilla trae mes, no día. Cada movimiento lleva una fecha fija dentro de su mes (propuesta: día 15) y el informe compara por mes.
- Fuentes: `G-M` y `G-W` (precio, concepto, categoría por mes; gastos sueltos de Mica y de Walter), `VISA` y `MASTER` (cuota del mes con concepto tipo "Rodo 08/15"). Control: `Tabla Mensual de Gastos`, `Comparativa`, `Both`.

## Enfoques
1. **Script de un solo uso que carga por `api` (elegido)**: extrae a un CSV normalizado que se revisa, carga con las operaciones reales (`createPurchase`, con `first_installment` para cuotas en curso) y emite el informe. Prueba las reglas de verdad.
2. SQL directo: rápido, pero se saltea las reglas; el informe no probaría nada. Descartado.
3. Cargar solo totales por mes: cierra siempre y no prueba nada. Descartado.

## Diseño (mis decisiones, a corregir)
1. **Hogar de prueba:** segunda cuenta de Auth (descartable, vía API de administración como el smoke), un hogar con las dos personas, las tarjetas VISA y MASTER y las categorías de la planilla, creados por `api`.
2. **Extracción** (script Node en `scripts/`, fuera de `src` y de las capas): lee la planilla exportada (xlsx descargado a una carpeta ajena al repo; la planilla no se versiona) y escribe `movimientos.csv` con: mes, concepto, categoría, importe, medio, quién, cuota n/total. Lo que no se pueda clasificar queda en una lista aparte para que el dueño decida; nada se descarta en silencio.
3. **Cuotas:** las filas de VISA/MASTER con el mismo concepto base y total se agrupan en una compra con `first` = primera cuota vista en la ventana; el mes de esa cuota fija la fecha de compra para que caiga en el resumen del mes.
4. **Carga:** `createPurchase` con id determinista por fila (reintentar no duplica); el medio de pago decide el resumen.
5. **Informe:** tabla mes × categoría y mes × tarjeta con app, planilla y diferencia; las diferencias se explican una a una (regla de la app, dato de la planilla, o error del script) antes de dar nada por bueno.
6. Verificación: el script corre primero con `--seco` (sin escribir) y muestra qué haría.

## Queda para el implementador
Formato exacto de las celdas (importes con `$`, negativos como reintegros, filas vacías), mapeo de categorías de la planilla a las del hogar, y qué hacer con filas sin concepto. Todo lo que no cierre se lista, no se adivina.
