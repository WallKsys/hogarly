// Cómo viene el período contra el tope. Cuenta solo el gasto común, en la moneda del tope; nunca suma dos monedas.

export type Budget = { amountMinor: number; currencyCode: string; thresholds: number[] };
export type Spending = { amountMinor: number; currencyCode: string; scope: 'common' | 'partial' | 'personal' };
export type BudgetSummary = {
  currencyCode: string;
  spentMinor: number;
  committedMinor: number;
  /** Tope − gastado − fijos, nunca negativo. */
  leftMinor: number;
  /** Lo que ya se pasó, o 0. */
  overMinor: number;
  /** Lo que se va a pasar con los fijos si todavía no se pasó, o 0. */
  willOverMinor: number;
  /** De 0 a 1; juntas no pasan de 1. */
  spentShare: number;
  committedShare: number;
  tone: 'ok' | 'warn' | 'over';
  /** El gasto común en otras monedas, por código. */
  others: { currencyCode: string; spentMinor: number }[];
};

export const DEFAULT_THRESHOLDS = [75, 90, 100];

/**
 * Los porcentajes de aviso escritos a mano ("75, 90, 100"), ordenados. `null` si no son de 1 a 5
 * números distintos entre 1 y 200, que es lo que la base acepta.
 */
export function parseThresholds(text: string): number[] | null {
  if (!/^[\d\s,.;%-]*$/.test(text)) return null;
  const values = (text.match(/\d+/g) ?? []).map(Number);
  if (values.length < 1 || values.length > 5 || new Set(values).size !== values.length) return null;
  return values.every((v) => v >= 1 && v <= 200) ? values.sort((a, b) => a - b) : null;
}

export function budgetSummary({ budget, homeCurrency, spent, pending }: {
  budget: Budget | null; homeCurrency: string; spent: Spending[]; pending: Spending[];
}): BudgetSummary {
  const currencyCode = budget?.currencyCode ?? homeCurrency;
  const totals = new Map<string, number>();
  for (const s of spent.filter((s) => s.scope === 'common')) totals.set(s.currencyCode, (totals.get(s.currencyCode) ?? 0) + s.amountMinor);
  const spentMinor = totals.get(currencyCode) ?? 0;
  const others = [...totals]
    .filter(([code, total]) => code !== currencyCode && total !== 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, total]) => ({ currencyCode: code, spentMinor: total }));
  const none = { currencyCode, spentMinor, committedMinor: 0, leftMinor: 0, overMinor: 0, willOverMinor: 0, spentShare: 0, committedShare: 0, others };
  if (budget === null) return { ...none, tone: 'ok' };

  const total = budget.amountMinor;
  const committedMinor = pending.filter((p) => p.scope === 'common' && p.currencyCode === currencyCode)
    .reduce((sum, p) => sum + p.amountMinor, 0);
  const overMinor = Math.max(spentMinor - total, 0);
  const spentShare = Math.min(Math.max(spentMinor / total, 0), 1);
  return {
    ...none,
    committedMinor,
    leftMinor: Math.max(total - spentMinor - committedMinor, 0),
    overMinor,
    willOverMinor: overMinor > 0 ? 0 : Math.max(spentMinor + committedMinor - total, 0),
    spentShare,
    committedShare: Math.min(committedMinor / total, 1 - spentShare),
    // Con enteros: 75 % justo ya es aviso.
    tone: spentMinor >= total ? 'over' : spentMinor * 100 >= total * Math.min(...budget.thresholds) ? 'warn' : 'ok',
  };
}
