// Cálculos puros de Análisis: torta por categoría, comparativa período a período por categoría,
// totales, promedio, mes de mayor gasto, diferencia contra el tope (verde/rojo) y transferencias
// entre personas por período.
import { pairTransfers, type Debt } from '@/domain/transfers';

export type AnalysisMode = 'common' | 'mine';

export type AnalysisExpense = {
  cycleId: string;
  categoryId: string;
  categoryName: string;
  /** El ícono guardado de la categoría (puede faltar o ser uno viejo). */
  categoryIcon?: string | null;
  amountMinor: number;
  currencyCode: string;
  scope: 'common' | 'partial' | 'personal';
  paidById: string;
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
  categoryIcon: string | null;
  amountMinor: number;
  percent: number;
};

export type CategoryBreakdown = {
  /** Total neto del período en esa moneda (incluye reintegros). */
  netTotalMinor: number;
  /** Suma de categorías positivas (base de los porcentajes). */
  positiveTotalMinor: number;
  /** Hasta `top` categorías más grandes, de mayor a menor. */
  top: CategoryBar[];
  /** El resto de las categorías (se muestran agrupadas en "Más" y se pueden desplegar). */
  rest: CategoryBar[];
  /** Suma de `rest`. */
  restMinor: number;
  /** Porcentaje de `rest` sobre la suma de categorías positivas. */
  restPercent: number;
};

export type PeriodTotalItem = {
  cycleId: string;
  startsOn: string;
  endsOn: string;
  amountMinor: number;
  /** 0..1 relativo al máximo del rango. */
  ratio: number;
  /** % que representa este período sobre el total del rango. */
  percentOfTotal: number;
};

export type PeriodTotals = {
  items: PeriodTotalItem[];
  totalMinor: number;
  averageMinor: number;
  averageRatio: number;
  maxMinor: number;
  highest: PeriodTotalItem | null;
};

export type BudgetVarianceItem = {
  cycleId: string;
  startsOn: string;
  endsOn: string;
  spentMinor: number;
  /** Positivo = se pasó (o llegó) al tope; negativo = faltó para llegar. */
  diffMinor: number;
  /** Porcentaje absoluto de la diferencia respecto al tope. */
  diffPercent: number;
  over: boolean;
  /** 0..1 relativo a la mayor diferencia del rango. */
  ratio: number;
};

export type StackedSegment = {
  key: string;
  name: string;
  colorIndex: number;
  amountMinor: number;
  /** Fracción del máximo de período (0..1) para dibujar la barra apilada. */
  ratioOfMax: number;
};

export type StackedPeriodRow = {
  cycleId: string;
  startsOn: string;
  endsOn: string;
  totalMinor: number;
  percentOfRange: number;
  segments: StackedSegment[];
};

export type SingleCategoryPeriod = {
  cycleId: string;
  startsOn: string;
  endsOn: string;
  amountMinor: number;
  ratio: number;
  /** % que representó esta categoría sobre el total de ese período. */
  percentOfPeriod: number;
};

export type CategoryComparison = {
  /** Categorías con gasto positivo en el rango, de mayor a menor. */
  categories: { categoryId: string; categoryName: string; totalMinor: number; colorIndex: number }[];
  /** Filas apiladas por período (top 5 + "Otras"). */
  stacked: StackedPeriodRow[];
  /** Leyenda de las barras apiladas (top 5 y opcionalmente "Otras"). */
  legend: { key: string; name: string; colorIndex: number; totalMinor: number; percentOfRange: number }[];
  /** Serie período a período de una categoría puntual (si se eligió una). */
  single: SingleCategoryPeriod[];
};

export type CategoryAlertItem = {
  categoryId: string;
  categoryName: string;
  currentMinor: number;
  averageMinor: number;
  percentOfPeriod: number;
  /** % de desvío respecto al promedio habitual (+150 = 150 % arriba, -20 = 20 % abajo). */
  deltaPercent: number | null;
  /** Múltiplo respecto al promedio (ej. 3.5 para 3,5×). */
  multiple: number | null;
  status: 'high' | 'low' | 'normal';
  currentRatio: number;
  averageRatio: number;
};

export type PeriodAxisLabel = {
  monthLabel: string;
  yearLabel: string | null;
  yearChange: boolean;
  year: string;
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

/** Barras / torta por categoría en una moneda: hasta `top` (5) más grandes y el resto agrupado. */
export function categoryBreakdown(
  expenses: AnalysisExpense[], mode: AnalysisMode, myMemberId: string | null, currencyCode: string, topCount = 5,
): CategoryBreakdown {
  const byCategory = new Map<string, { categoryId: string; categoryName: string; categoryIcon: string | null; amountMinor: number }>();
  let netTotalMinor = 0;
  for (const e of expenses) {
    if (e.currencyCode !== currencyCode) continue;
    const amount = amountForMode(e, mode, myMemberId);
    if (amount === 0) continue;
    netTotalMinor += amount;
    const prev = byCategory.get(e.categoryId);
    if (prev) prev.amountMinor += amount;
    else byCategory.set(e.categoryId, { categoryId: e.categoryId, categoryName: e.categoryName, categoryIcon: e.categoryIcon ?? null, amountMinor: amount });
  }
  const positive = [...byCategory.values()]
    .filter((c) => c.amountMinor > 0)
    .sort((a, b) => b.amountMinor - a.amountMinor || a.categoryName.localeCompare(b.categoryName));
  const positiveTotalMinor = positive.reduce((sum, c) => sum + c.amountMinor, 0);
  const toBar = (c: { categoryId: string; categoryName: string; categoryIcon: string | null; amountMinor: number }): CategoryBar => ({
    ...c,
    percent: positiveTotalMinor > 0 ? Math.round((c.amountMinor / positiveTotalMinor) * 100) : 0,
  });
  const top = positive.slice(0, topCount).map(toBar);
  const rest = positive.slice(topCount).map(toBar);
  const restMinor = rest.reduce((sum, c) => sum + c.amountMinor, 0);
  const restPercent = positiveTotalMinor > 0 && restMinor > 0 ? Math.round((restMinor / positiveTotalMinor) * 100) : 0;
  return { netTotalMinor, positiveTotalMinor, top, rest, restMinor, restPercent };
}

/** Totales por período, promedio del rango y período de mayor gasto. */
export function periodTotals(
  cycles: AnalysisCycle[], expenses: AnalysisExpense[], mode: AnalysisMode, myMemberId: string | null, currencyCode: string,
): PeriodTotals {
  const byCycle = new Map<string, number>();
  for (const e of expenses) {
    if (e.currencyCode !== currencyCode) continue;
    const amount = amountForMode(e, mode, myMemberId);
    if (amount === 0) continue;
    byCycle.set(e.cycleId, (byCycle.get(e.cycleId) ?? 0) + amount);
  }
  const raw = cycles.map((c) => ({
    cycleId: c.id,
    startsOn: c.startsOn,
    endsOn: c.endsOn,
    amountMinor: byCycle.get(c.id) ?? 0,
  }));
  const totalMinor = raw.reduce((sum, r) => sum + r.amountMinor, 0);
  const positiveSum = raw.reduce((sum, r) => sum + Math.max(0, r.amountMinor), 0);
  const averageMinor = raw.length > 0 ? Math.round(totalMinor / raw.length) : 0;
  const maxMinor = Math.max(0, ...raw.map((r) => Math.max(0, r.amountMinor)));
  const items: PeriodTotalItem[] = raw.map((r) => ({
    ...r,
    ratio: maxMinor > 0 ? Math.max(0, r.amountMinor) / maxMinor : 0,
    percentOfTotal: positiveSum > 0 && r.amountMinor > 0 ? Math.round((r.amountMinor / positiveSum) * 100) : 0,
  }));
  let highest: PeriodTotalItem | null = null;
  for (const item of items) {
    if (item.amountMinor > 0 && (highest === null || item.amountMinor > highest.amountMinor)) highest = item;
  }
  const averageRatio = maxMinor > 0 ? Math.max(0, averageMinor) / maxMinor : 0;
  return { items, totalMinor, averageMinor, averageRatio, maxMinor, highest };
}

/** Cuánto faltó para llegar al tope (verde) o cuánto se pasó (rojo) en cada período. */
export function budgetVariance(
  cycles: AnalysisCycle[], expenses: AnalysisExpense[], mode: AnalysisMode, myMemberId: string | null,
  currencyCode: string, budgetMinor: number,
): BudgetVarianceItem[] {
  const byCycle = new Map<string, number>();
  for (const e of expenses) {
    if (e.currencyCode !== currencyCode) continue;
    const amount = amountForMode(e, mode, myMemberId);
    if (amount === 0) continue;
    byCycle.set(e.cycleId, (byCycle.get(e.cycleId) ?? 0) + amount);
  }
  const raw = cycles.map((c) => {
    const spentMinor = byCycle.get(c.id) ?? 0;
    const diffMinor = spentMinor - budgetMinor;
    return {
      cycleId: c.id,
      startsOn: c.startsOn,
      endsOn: c.endsOn,
      spentMinor,
      diffMinor,
      diffPercent: budgetMinor > 0 ? Math.round((Math.abs(diffMinor) / budgetMinor) * 100) : 0,
      over: spentMinor >= budgetMinor,
    };
  });
  const maxAbs = Math.max(1, ...raw.map((r) => Math.abs(r.diffMinor)));
  return raw.map((r) => ({ ...r, ratio: Math.abs(r.diffMinor) / maxAbs }));
}

/** Comparativa período a período por categoría: apilada (top 5 + Otras) o serie de una categoría puntual. */
export function categoryComparison(
  cycles: AnalysisCycle[], expenses: AnalysisExpense[], mode: AnalysisMode, myMemberId: string | null,
  currencyCode: string, selectedCategoryId: string | null, otherLabel: string, topCount = 5,
): CategoryComparison {
  const catTotals = new Map<string, { categoryId: string; categoryName: string; totalMinor: number }>();
  const perCycleCat = new Map<string, Map<string, number>>();
  const perCycleTotal = new Map<string, number>();

  for (const e of expenses) {
    if (e.currencyCode !== currencyCode) continue;
    const amount = amountForMode(e, mode, myMemberId);
    if (amount === 0) continue;
    const prevCat = catTotals.get(e.categoryId);
    if (prevCat) prevCat.totalMinor += amount;
    else catTotals.set(e.categoryId, { categoryId: e.categoryId, categoryName: e.categoryName, totalMinor: amount });

    let byCat = perCycleCat.get(e.cycleId);
    if (!byCat) perCycleCat.set(e.cycleId, (byCat = new Map()));
    byCat.set(e.categoryId, (byCat.get(e.categoryId) ?? 0) + amount);
    perCycleTotal.set(e.cycleId, (perCycleTotal.get(e.cycleId) ?? 0) + amount);
  }

  const sortedCats = [...catTotals.values()]
    .filter((c) => c.totalMinor > 0)
    .sort((a, b) => b.totalMinor - a.totalMinor || a.categoryName.localeCompare(b.categoryName));
  const categories = sortedCats.map((c, i) => ({ ...c, colorIndex: Math.min(i, topCount) }));
  const topIds = new Set(categories.slice(0, topCount).map((c) => c.categoryId));
  const colorOf = new Map(categories.map((c) => [c.categoryId, c.colorIndex]));
  const rangeTotal = categories.reduce((sum, c) => sum + c.totalMinor, 0);

  const legend: CategoryComparison['legend'] = categories.slice(0, topCount).map((c) => ({
    key: c.categoryId,
    name: c.categoryName,
    colorIndex: c.colorIndex,
    totalMinor: c.totalMinor,
    percentOfRange: rangeTotal > 0 ? Math.round((c.totalMinor / rangeTotal) * 100) : 0,
  }));
  const restTotal = categories.slice(topCount).reduce((sum, c) => sum + c.totalMinor, 0);
  if (restTotal > 0) {
    legend.push({
      key: '__other__',
      name: otherLabel,
      colorIndex: topCount,
      totalMinor: restTotal,
      percentOfRange: rangeTotal > 0 ? Math.round((restTotal / rangeTotal) * 100) : 0,
    });
  }

  const maxCycleTotal = Math.max(0, ...cycles.map((c) => Math.max(0, perCycleTotal.get(c.id) ?? 0)));
  const stacked: StackedPeriodRow[] = cycles.map((c) => {
    const byCat = perCycleCat.get(c.id) ?? new Map<string, number>();
    const cycleTotal = Math.max(0, perCycleTotal.get(c.id) ?? 0);
    const segments: StackedSegment[] = [];
    for (const cat of categories.slice(0, topCount)) {
      const amt = Math.max(0, byCat.get(cat.categoryId) ?? 0);
      if (amt > 0) {
        segments.push({
          key: cat.categoryId,
          name: cat.categoryName,
          colorIndex: colorOf.get(cat.categoryId) ?? 0,
          amountMinor: amt,
          ratioOfMax: maxCycleTotal > 0 ? amt / maxCycleTotal : 0,
        });
      }
    }
    let otherAmt = 0;
    for (const [catId, amt] of byCat) {
      if (!topIds.has(catId) && amt > 0) otherAmt += amt;
    }
    if (otherAmt > 0) {
      segments.push({
        key: '__other__',
        name: otherLabel,
        colorIndex: topCount,
        amountMinor: otherAmt,
        ratioOfMax: maxCycleTotal > 0 ? otherAmt / maxCycleTotal : 0,
      });
    }
    return {
      cycleId: c.id,
      startsOn: c.startsOn,
      endsOn: c.endsOn,
      totalMinor: cycleTotal,
      percentOfRange: rangeTotal > 0 && cycleTotal > 0 ? Math.round((cycleTotal / rangeTotal) * 100) : 0,
      segments,
    };
  });

  let single: SingleCategoryPeriod[] = [];
  if (selectedCategoryId !== null) {
    const raw = cycles.map((c) => {
      const amountMinor = Math.max(0, perCycleCat.get(c.id)?.get(selectedCategoryId) ?? 0);
      const periodTotal = Math.max(0, perCycleTotal.get(c.id) ?? 0);
      return {
        cycleId: c.id,
        startsOn: c.startsOn,
        endsOn: c.endsOn,
        amountMinor,
        percentOfPeriod: periodTotal > 0 && amountMinor > 0 ? Math.round((amountMinor / periodTotal) * 100) : 0,
      };
    });
    const maxSingle = Math.max(0, ...raw.map((r) => r.amountMinor));
    single = raw.map((r) => ({ ...r, ratio: maxSingle > 0 ? r.amountMinor / maxSingle : 0 }));
  }

  return { categories, stacked, legend, single };
}

export type PairPeriod = {
  cycleId: string;
  startsOn: string;
  endsOn: string;
  /** Lo que generaron los gastos del período; negativo si ese período quedó a favor de quien paga. */
  chargedMinor: number;
  /** Lo que de eso todavía se debe. */
  dueMinor: number;
};

export type PairAccount = {
  fromId: string;
  toId: string;
  /** Lo que se debe hoy, igual que en Saldos. */
  dueMinor: number;
  chargedMinor: number;
  settledMinor: number;
  /** Parte de `dueMinor` que no sale de los períodos elegidos. */
  outsideMinor: number;
  /** De más viejo a más nuevo; solo los períodos con movimiento entre los dos. */
  periods: PairPeriod[];
};

/**
 * Las cuentas de a pares. `balances` es lo que se debe hoy (de la base, como Saldos) y manda sobre
 * el total. Lo que falta se reparte desde el período más nuevo: así lo pagado, y lo que va para el
 * otro lado, cubre primero lo más viejo. `started` son los períodos ya empezados, en orden, desde el
 * primero elegido hasta hoy; `windowIds`, los que se muestran.
 */
export function pairAccounts(
  started: AnalysisCycle[], windowIds: ReadonlySet<string>, expenses: AnalysisExpense[], balances: readonly Debt[],
  onlyMemberId: string | null = null,
): PairAccount[] {
  const debtsByCycle = new Map<string, Debt[]>();
  for (const e of expenses) {
    let list = debtsByCycle.get(e.cycleId);
    if (!list) debtsByCycle.set(e.cycleId, (list = []));
    for (const s of e.shares) {
      if (s.memberId !== e.paidById && s.amountMinor !== 0) {
        list.push({ debtorId: s.memberId, creditorId: e.paidById, owedMinor: s.amountMinor });
      }
    }
  }

  // Todo en positivo es "a le debe a b", con a < b.
  const pairs = new Map<string, { a: string; b: string; balance: number; charges: Map<string, number> }>();
  const pairOf = (fromId: string, toId: string) => {
    const [a, b] = fromId < toId ? [fromId, toId] : [toId, fromId];
    let pair = pairs.get(`${a}>${b}`);
    if (!pair) pairs.set(`${a}>${b}`, (pair = { a, b, balance: 0, charges: new Map() }));
    return { pair, sign: fromId === a ? 1 : -1 };
  };
  for (const c of started) {
    for (const t of pairTransfers(debtsByCycle.get(c.id) ?? [])) {
      const { pair, sign } = pairOf(t.fromId, t.toId);
      pair.charges.set(c.id, sign * t.amountMinor);
    }
  }
  for (const d of balances) {
    const { pair, sign } = pairOf(d.debtorId, d.creditorId);
    pair.balance += sign * d.owedMinor;
  }

  const accounts: PairAccount[] = [];
  for (const { a, b, balance, charges } of pairs.values()) {
    if (onlyMemberId !== null && a !== onlyMemberId && b !== onlyMemberId) continue;
    const windowSum = started.reduce((sum, c) => sum + (windowIds.has(c.id) ? charges.get(c.id) ?? 0 : 0), 0);
    const sign = (balance !== 0 ? balance : windowSum) < 0 ? -1 : 1;
    const dueMinor = Math.abs(balance);
    let left = dueMinor;
    let outsideMinor = 0;
    const periods: PairPeriod[] = [];
    for (const c of [...started].reverse()) {
      const chargedMinor = sign * (charges.get(c.id) ?? 0);
      const take = Math.min(Math.max(chargedMinor, 0), left);
      left -= take;
      if (!windowIds.has(c.id)) outsideMinor += take;
      else if (chargedMinor !== 0) periods.unshift({ cycleId: c.id, startsOn: c.startsOn, endsOn: c.endsOn, chargedMinor, dueMinor: take });
    }
    outsideMinor += left;
    if (periods.length === 0 && dueMinor === 0) continue;
    const chargedMinor = periods.reduce((sum, p) => sum + p.chargedMinor, 0);
    accounts.push({
      fromId: sign > 0 ? a : b,
      toId: sign > 0 ? b : a,
      dueMinor,
      chargedMinor,
      settledMinor: Math.max(0, chargedMinor - (dueMinor - outsideMinor)),
      outsideMinor,
      periods,
    });
  }
  return accounts;
}

/**
 * Compara cada categoría del período elegido contra su promedio en el resto del rango.
 * Las categorías que se dispararon (>= +20 % sobre su promedio) aparecen primero para despertar alerta.
 */
export function categoryAlerts(
  cycles: AnalysisCycle[], selectedCycleId: string, expenses: AnalysisExpense[],
  mode: AnalysisMode, myMemberId: string | null, currencyCode: string,
): CategoryAlertItem[] {
  const otherCycles = cycles.filter((c) => c.id !== selectedCycleId);
  const baselineCount = otherCycles.length > 0 ? otherCycles.length : Math.max(1, cycles.length);
  const currentByCat = new Map<string, { name: string; amount: number }>();
  const baselineByCat = new Map<string, { name: string; amount: number }>();
  let currentTotal = 0;

  for (const e of expenses) {
    if (e.currencyCode !== currencyCode) continue;
    const amount = amountForMode(e, mode, myMemberId);
    if (amount === 0) continue;
    if (e.cycleId === selectedCycleId) {
      currentTotal += amount;
      const prev = currentByCat.get(e.categoryId);
      if (prev) prev.amount += amount;
      else currentByCat.set(e.categoryId, { name: e.categoryName, amount });
    }
    if (otherCycles.length === 0 || e.cycleId !== selectedCycleId) {
      const prev = baselineByCat.get(e.categoryId);
      if (prev) prev.amount += amount;
      else baselineByCat.set(e.categoryId, { name: e.categoryName, amount });
    }
  }

  const positiveCurrentTotal = [...currentByCat.values()].reduce((s, c) => s + Math.max(0, c.amount), 0);
  const items: CategoryAlertItem[] = [];
  for (const [categoryId, { name, amount }] of currentByCat) {
    if (amount <= 0) continue;
    const baseSum = Math.max(0, baselineByCat.get(categoryId)?.amount ?? 0);
    const averageMinor = Math.round(baseSum / baselineCount);
    const deltaPercent = averageMinor > 0 ? Math.round(((amount - averageMinor) / averageMinor) * 100) : null;
    const multiple = averageMinor > 0 ? Math.round((amount / averageMinor) * 10) / 10 : null;
    const status: CategoryAlertItem['status'] =
      deltaPercent === null ? 'normal'
      : deltaPercent >= 25 ? 'high'
      : deltaPercent <= -20 ? 'low'
      : 'normal';
    const maxVal = Math.max(amount, averageMinor, 1);
    items.push({
      categoryId,
      categoryName: name,
      currentMinor: amount,
      averageMinor,
      percentOfPeriod: positiveCurrentTotal > 0 ? Math.round((amount / positiveCurrentTotal) * 100) : (currentTotal > 0 ? Math.round((amount / currentTotal) * 100) : 0),
      deltaPercent,
      multiple,
      status,
      currentRatio: amount / maxVal,
      averageRatio: averageMinor / maxVal,
    });
  }

  return items.sort((a, b) => {
    const rank = (s: CategoryAlertItem['status']) => (s === 'high' ? 0 : s === 'normal' ? 1 : 2);
    const byRank = rank(a.status) - rank(b.status);
    if (byRank !== 0) return byRank;
    if (a.status === 'high') {
      return (b.deltaPercent ?? 0) - (a.deltaPercent ?? 0) || b.currentMinor - a.currentMinor;
    }
    return b.currentMinor - a.currentMinor;
  });
}

const MONTHS_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'] as const;

/** Etiquetas cortas para ejes de períodos: mes y, solo en el primero y al cambiar, el año. */
export function periodAxisLabels(cycles: { startsOn: string }[]): PeriodAxisLabel[] {
  let prevYear: string | null = null;
  return cycles.map((c, idx) => {
    const year = c.startsOn.slice(0, 4);
    const monthIdx = Number(c.startsOn.slice(5, 7)) - 1;
    const day = Number(c.startsOn.slice(8, 10));
    const mon = MONTHS_SHORT[monthIdx] ?? c.startsOn.slice(5, 7);
    const monthLabel = day === 1 ? mon : `${day} ${mon.toLowerCase()}`;
    const yearChange = idx > 0 && year !== prevYear;
    const yearLabel = idx === 0 || yearChange ? year : null;
    prevYear = year;
    return { monthLabel, yearLabel, yearChange, year };
  });
}

/** Las cuentas agrupadas por quien paga: primero la persona logueada y después por nombre, igual que a quién. */
export function accountsByPayer(accounts: PairAccount[], myMemberId: string | null, nameOf: (id: string) => string) {
  const byAlpha = (a: string, b: string) => nameOf(a).localeCompare(nameOf(b), 'es', { sensitivity: 'base' });
  return [...new Set(accounts.map((a) => a.fromId))]
    .sort((a, b) => Number(b === myMemberId) - Number(a === myMemberId) || byAlpha(a, b))
    .map((fromId) => {
      const recipients = accounts.filter((a) => a.fromId === fromId).sort((a, b) => byAlpha(a.toId, b.toId));
      return { fromId, dueMinor: recipients.reduce((sum, a) => sum + a.dueMinor, 0), recipients };
    });
}
