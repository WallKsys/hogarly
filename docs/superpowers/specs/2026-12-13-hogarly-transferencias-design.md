# Análisis → Transferencias muestra lo que falta (2026-12-13)

**Por qué:** mostraba lo que generaron los gastos sin descontar pagos, así que el número grande no era el que había que pagar. Aprobado por quien es dueño del hogar.

**Qué se ve**, por cada par (quién paga → a quién):

- **Falta**: lo mismo que Saldos hoy (`household_transfers` si el hogar es abierto; si no, `my_balances` y solo las cuentas propias).
- **Tocaba / saldado** en los períodos elegidos.
- **Por confirmar**: pagos pendientes, que todavía no restan.
- Período a período: tocaba y falta. Lo que falta se asigna **desde lo más nuevo**, o sea que un pago (o lo que va para el otro lado) cubre primero lo más viejo. Lo que no entra en los períodos mostrados va a "Fuera de estos períodos".
- Los períodos que todavía no empezaron no cuentan, como en Saldos.

**Alternativa descartada:** sacar el bloque de Análisis. Se perdía ver de qué período viene la deuda.

**No cambia** la base ni `api`: sale por actualización.

**Piezas:** `pairAccounts` en `src/domain/analysis.ts` (reemplaza `transfersByPeriod`, `transfersByPerson` y `transfersSummary`), `TransferPairRow` en `src/ui/Charts.tsx`, `src/features/analysis/Analysis.tsx` y textos.
