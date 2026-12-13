// Cálculos puros de Análisis: total por categoría (5 y "más") y últimos seis períodos contra el tope.
// "Común" suma los gastos comunes; "Mis gastos" suma mi parte de lo personal y de "algunas personas".

export type AnalysisMode = 'common' | 'mine';

export type AnalysisExpense = {
  cycleId: string;
  categoryId: string;
  categoryName: string;
  amountMinor: number;
  currencyCode: string;
  scope: 'common' | 'partial' | 'personal';
  shares: { memberId: string; amountMinor: number }[];
};

export type AnalysisCycle = {
  id: string;
  seq: number;
  startsOn: string;
  endsOn: string;
};

export type CategoryBar = {
  categoryId: string;
  categoryName: string;
  amountMinor: number;
  percent: number;
};

export type CategoryBreakdown = {
  /** Total neto del período en esa moneda (incluye reintegros). */
  netTotalMinor: number;
  /** Hasta `top` categorías más grandes, de mayor a menor. */
  top: CategoryBar[];
  /** El resto de las categorías (se muestran agrupadas en "Más" y se pueden desplegar). */
  rest: CategoryBar[];
  /** Suma de `rest`. */
  restMinor: number;
  /** Porcentaje de `rest` sobre la suma de categorías positivas. */
  restPercent: number;
};

export type PeriodBar = {
  cycleId: string;
  startsOn: string;
  endsOn: string;
  amountMinor: number;
  /** 0..1 relativo a `maxMinor`. */
  ratio: number;
  overBudget: boolean;
};

export type PeriodHistory = {
  items: PeriodBar[];
  maxMinor: number;
  /** Posición de la línea del tope (0..1), o `null` si no aplica. */
  budgetRatio: number | null;
};

/** Cuánto cuenta un gasto en el modo elegido (los reintegros restan). */
export function amountForMode(expense: AnalysisExpense, mode: AnalysisMode, myMemberId: string | null): number {
  if (mode === 'common') return expense.scope === 'common' ? expense.amountMinor : 0;
  if (expense.scope === 'common' || myMemberId === null) return 0;
  return expense.shares.reduce((sum, s) => (s.memberId === myMemberId ? sum + s.amountMinor : sum), 0);
}

/** Monedas con movimientos en ese modo (con la del hogar primero si aparece). */
export function currenciesForMode(
  expenses: AnalysisExpense[], mode: AnalysisMode, myMemberId: string | null, defaultCurrency: string,
): string[] {
  const seen = new Set<string>();
  for (const e of expenses) {
    if (amountForMode(e, mode, myMemberId) !== 0) seen.add(e.currencyCode);
  }
  if (seen.size === 0) return [defaultCurrency];
  const list = [...seen].sort();
  if (seen.has(defaultCurrency)) return [defaultCurrency, ...list.filter((c) => c !== defaultCurrency)];
  return list;
}

/** Barras por categoría en una moneda: hasta `top` (5) más grandes y el resto agrupado. */
export function categoryBreakdown(
  expenses: AnalysisExpense[], mode: AnalysisMode, myMemberId: string | null, currencyCode: string, topCount = 5,
): CategoryBreakdown {
  const byCategory = new Map<string, { categoryId: string; categoryName: string; amountMinor: number }>();
  let netTotalMinor = 0;
  for (const e of expenses) {
    if (e.currencyCode !== currencyCode) continue;
    const amount = amountForMode(e, mode, myMemberId);
    if (amount === 0) continue;
    netTotalMinor += amount;
    const prev = byCategory.get(e.categoryId);
    if (prev) prev.amountMinor += amount;
    else byCategory.set(e.categoryId, { categoryId: e.categoryId, categoryName: e.categoryName, amountMinor: amount });
  }
  const positive = [...byCategory.values()]
    .filter((c) => c.amountMinor > 0)
    .sort((a, b) => b.amountMinor - a.amountMinor || a.categoryName.localeCompare(b.categoryName));
  const positiveSum = positive.reduce((sum, c) => sum + c.amountMinor, 0);
  const toBar = (c: { categoryId: string; categoryName: string; amountMinor: number }): CategoryBar => ({
    ...c,
    percent: positiveSum > 0 ? Math.round((c.amountMinor / positiveSum) * 100) : 0,
  });
  const top = positive.slice(0, topCount).map(toBar);
  const rest = positive.slice(topCount).map(toBar);
  const restMinor = rest.reduce((sum, c) => sum + c.amountMinor, 0);
  const restPercent = positiveSum > 0 && restMinor > 0 ? Math.round((restMinor / positiveSum) * 100) : 0;
  return { netTotalMinor, top, rest, restMinor, restPercent };
}

/** Últimos `count` (6) períodos en orden cronológico, comparados contra el tope si corresponde. */
export function periodHistory(
  cycles: AnalysisCycle[], expenses: AnalysisExpense[], mode: AnalysisMode, myMemberId: string | null,
  currencyCode: string, budgetMinor: number | null, count = 6,
): PeriodHistory {
  const recent = cycles.slice(-count);
  const byCycle = new Map<string, number>();
  for (const e of expenses) {
    if (e.currencyCode !== currencyCode) continue;
    const amount = amountForMode(e, mode, myMemberId);
    if (amount === 0) continue;
    byCycle.set(e.cycleId, (byCycle.get(e.cycleId) ?? 0) + amount);
  }
  const raw = recent.map((c) => ({
    cycleId: c.id,
    startsOn: c.startsOn,
    endsOn: c.endsOn,
    amountMinor: byCycle.get(c.id) ?? 0,
  }));
  const maxMinor = Math.max(0, budgetMinor ?? 0, ...raw.map((r) => Math.max(0, r.amountMinor)));
  const items: PeriodBar[] = raw.map((r) => ({
    ...r,
    ratio: maxMinor > 0 ? Math.max(0, r.amountMinor) / maxMinor : 0,
    overBudget: budgetMinor !== null && r.amountMinor >= budgetMinor,
  }));
  const budgetRatio = budgetMinor !== null && maxMinor > 0 ? budgetMinor / maxMinor : null;
  return { items, maxMinor, budgetRatio };
}
