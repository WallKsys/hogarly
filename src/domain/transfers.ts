// Para saldar todo con la menor cantidad de transferencias. Las deudas de a pares vienen de la base
// (`household_transfers`); acá se decide cómo se pagan: cada persona queda con un neto y el mayor
// deudor le paga al mayor acreedor.

/** `debtorId` le debe `owedMinor` a `creditorId`. Un monto negativo es la deuda inversa. */
export type Debt = { debtorId: string; creditorId: string; owedMinor: number };
export type Transfer = { fromId: string; toId: string; amountMinor: number };

const byAmountThenId = (a: [string, number], b: [string, number]) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);

/**
 * De a pares, como Saldos: solo se resta lo que va y viene entre las mismas dos personas, sin cruzar
 * a terceros. De mayor a menor.
 */
export function pairTransfers(debts: readonly Debt[]): Transfer[] {
  const net = new Map<string, { a: string; b: string; owed: number }>();
  for (const d of debts) {
    const [a, b] = d.debtorId < d.creditorId ? [d.debtorId, d.creditorId] : [d.creditorId, d.debtorId];
    const key = `${a}>${b}`;
    const pair = net.get(key) ?? { a, b, owed: 0 };
    pair.owed += d.debtorId === a ? d.owedMinor : -d.owedMinor;
    net.set(key, pair);
  }
  return [...net.values()]
    .filter((p) => p.owed !== 0)
    .map((p) => (p.owed > 0 ? { fromId: p.a, toId: p.b, amountMinor: p.owed } : { fromId: p.b, toId: p.a, amountMinor: -p.owed }))
    .sort((x, y) => y.amountMinor - x.amountMinor || x.fromId.localeCompare(y.fromId) || x.toId.localeCompare(y.toId));
}

export function minimalTransfers(debts: readonly Debt[]): Transfer[] {
  const net = new Map<string, number>();
  for (const d of debts) {
    net.set(d.creditorId, (net.get(d.creditorId) ?? 0) + d.owedMinor);
    net.set(d.debtorId, (net.get(d.debtorId) ?? 0) - d.owedMinor);
  }
  const owing = [...net].filter(([, v]) => v < 0).map(([id, v]): [string, number] => [id, -v]).sort(byAmountThenId);
  const owed = [...net].filter(([, v]) => v > 0).sort(byAmountThenId);

  const transfers: Transfer[] = [];
  while (owing.length > 0 && owed.length > 0) {
    const [debtor, debtorLeft] = owing[0]!;
    const [creditor, creditorLeft] = owed[0]!;
    const amountMinor = Math.min(debtorLeft, creditorLeft);
    transfers.push({ fromId: debtor, toId: creditor, amountMinor });
    owing[0] = [debtor, debtorLeft - amountMinor];
    owed[0] = [creditor, creditorLeft - amountMinor];
    if (owing[0][1] === 0) owing.shift();
    if (owed[0]![1] === 0) owed.shift();
    owing.sort(byAmountThenId);
    owed.sort(byAmountThenId);
  }
  return transfers;
}
