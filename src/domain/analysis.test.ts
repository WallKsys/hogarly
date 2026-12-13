import {
  amountForMode, budgetVariance, categoryAlerts, categoryBreakdown, categoryComparison, currenciesForMode, periodTotals,
  transfersByPeriod, transfersSummary, type AnalysisCycle, type AnalysisExpense,
} from '@/domain/analysis';

const exp = (over: Partial<AnalysisExpense> = {}): AnalysisExpense => ({
  cycleId: 'cy1', categoryId: 'c1', categoryName: 'Comida', amountMinor: 10_000, currencyCode: 'ARS',
  scope: 'common', paidById: 'ana',
  shares: [{ memberId: 'ana', amountMinor: 5_000 }, { memberId: 'beto', amountMinor: 5_000 }],
  ...over,
});

const cycles: AnalysisCycle[] = [
  { id: 'cy1', seq: 1, startsOn: '2026-10-01', endsOn: '2026-10-31' },
  { id: 'cy2', seq: 2, startsOn: '2026-11-01', endsOn: '2026-11-30' },
  { id: 'cy3', seq: 3, startsOn: '2026-12-01', endsOn: '2026-12-31' },
];

describe('amountForMode y currenciesForMode', () => {
  test('en común cuenta solo lo común; en mis gastos suma personal y parcial de quien consulta', () => {
    expect(amountForMode(exp({ scope: 'common', amountMinor: 10_000 }), 'common', 'ana')).toBe(10_000);
    expect(amountForMode(exp({ scope: 'personal', amountMinor: 4_000 }), 'common', 'ana')).toBe(0);
    expect(amountForMode(exp({ scope: 'common', amountMinor: 10_000 }), 'mine', 'ana')).toBe(0);
    expect(amountForMode(exp({ scope: 'partial', amountMinor: 6_000, shares: [{ memberId: 'ana', amountMinor: 2_000 }, { memberId: 'beto', amountMinor: 4_000 }] }), 'mine', 'ana')).toBe(2_000);
  });

  test('currenciesForMode prioriza la moneda del hogar', () => {
    const list = [exp({ currencyCode: 'USD' }), exp({ currencyCode: 'ARS' })];
    expect(currenciesForMode(list, 'common', 'ana', 'ARS')).toEqual(['ARS', 'USD']);
    expect(currenciesForMode([], 'common', 'ana', 'ARS')).toEqual(['ARS']);
  });
});

test('categoryBreakdown ordena, toma 5 y agrupa el resto con sus porcentajes', () => {
  const expenses = [
    exp({ categoryId: 'c1', categoryName: 'Comida', amountMinor: 40_000 }),
    exp({ categoryId: 'c2', categoryName: 'Casa', amountMinor: 30_000 }),
    exp({ categoryId: 'c3', categoryName: 'Servicios', amountMinor: 20_000 }),
    exp({ categoryId: 'c4', categoryName: 'Transporte', amountMinor: 10_000 }),
    exp({ categoryId: 'c5', categoryName: 'Salud', amountMinor: 5_000 }),
    exp({ categoryId: 'c6', categoryName: 'Salidas', amountMinor: 3_000 }),
    exp({ categoryId: 'c7', categoryName: 'Ropa', amountMinor: 2_000 }),
  ];
  const got = categoryBreakdown(expenses, 'common', 'ana', 'ARS');
  expect(got.netTotalMinor).toBe(110_000);
  expect(got.top).toHaveLength(5);
  expect(got.rest).toHaveLength(2);
  expect(got.restMinor).toBe(5_000);
  expect(got.restPercent).toBe(5);
});

test('periodTotals calcula total, promedio, mayor gasto y % sobre el total', () => {
  const expenses = [
    exp({ cycleId: 'cy1', amountMinor: 50_000 }),
    exp({ cycleId: 'cy2', amountMinor: 100_000 }),
    exp({ cycleId: 'cy3', amountMinor: 50_000 }),
  ];
  const got = periodTotals(cycles, expenses, 'common', 'ana', 'ARS');
  expect(got.totalMinor).toBe(200_000);
  expect(got.averageMinor).toBe(66_667);
  expect(got.highest).toMatchObject({ cycleId: 'cy2', amountMinor: 100_000, percentOfTotal: 50 });
  expect(got.items.map((i) => i.percentOfTotal)).toEqual([25, 50, 25]);
});

test('budgetVariance marca en verde lo que faltó y en rojo lo que llegó o pasó el tope', () => {
  const expenses = [
    exp({ cycleId: 'cy1', amountMinor: 75_000 }),  // faltaron 25.000 (25 %)
    exp({ cycleId: 'cy2', amountMinor: 100_000 }), // en el tope (0 %, over = true)
    exp({ cycleId: 'cy3', amountMinor: 150_000 }), // se pasó 50.000 (50 %, over = true)
  ];
  const got = budgetVariance(cycles, expenses, 'common', 'ana', 'ARS', 100_000);
  expect(got.map((g) => ({ id: g.cycleId, diff: g.diffMinor, pct: g.diffPercent, over: g.over }))).toEqual([
    { id: 'cy1', diff: -25_000, pct: 25, over: false },
    { id: 'cy2', diff: 0, pct: 0, over: true },
    { id: 'cy3', diff: 50_000, pct: 50, over: true },
  ]);
  expect(got[2]!.ratio).toBe(1);
  expect(got[0]!.ratio).toBe(0.5);
});

test('categoryComparison arma barras apiladas y serie por categoría puntual con % del período', () => {
  const expenses = [
    exp({ cycleId: 'cy1', categoryId: 'c1', categoryName: 'Comida', amountMinor: 60_000 }),
    exp({ cycleId: 'cy1', categoryId: 'c2', categoryName: 'Casa', amountMinor: 40_000 }),
    exp({ cycleId: 'cy2', categoryId: 'c1', categoryName: 'Comida', amountMinor: 25_000 }),
    exp({ cycleId: 'cy2', categoryId: 'c2', categoryName: 'Casa', amountMinor: 75_000 }),
  ];
  const got = categoryComparison(cycles.slice(0, 2), expenses, 'common', 'ana', 'ARS', 'c1', 'Otras');
  expect(got.stacked[0]!.segments.map((s) => [s.name, s.amountMinor])).toEqual([['Casa', 40_000], ['Comida', 60_000]]);
  expect(got.single.map((s) => [s.cycleId, s.amountMinor, s.percentOfPeriod])).toEqual([
    ['cy1', 60_000, 60],
    ['cy2', 25_000, 25],
  ]);
});

test('transfersByPeriod calcula cuánto le tuvo que pasar cada usuario a otro por período', () => {
  const expenses = [
    // En cy1: Ana paga 10.000 (50/50) -> Beto le pasa 5.000 a Ana.
    exp({ cycleId: 'cy1', paidById: 'ana', amountMinor: 10_000, shares: [{ memberId: 'ana', amountMinor: 5_000 }, { memberId: 'beto', amountMinor: 5_000 }] }),
    // En cy2: Ana paga 10.000 y Beto paga 10.000 (50/50) -> a mano, sin transferencias.
    exp({ cycleId: 'cy2', paidById: 'ana', amountMinor: 10_000, shares: [{ memberId: 'ana', amountMinor: 5_000 }, { memberId: 'beto', amountMinor: 5_000 }] }),
    exp({ cycleId: 'cy2', paidById: 'beto', amountMinor: 10_000, shares: [{ memberId: 'ana', amountMinor: 5_000 }, { memberId: 'beto', amountMinor: 5_000 }] }),
  ];
  const got = transfersByPeriod(cycles.slice(0, 2), expenses, 'ARS');
  expect(got[0]).toMatchObject({
    cycleId: 'cy1',
    totalMovedMinor: 5_000,
    transfers: [{ fromId: 'beto', toId: 'ana', amountMinor: 5_000, percentOfPeriod: 100, ratio: 1 }],
  });
  expect(got[1]).toMatchObject({ cycleId: 'cy2', totalMovedMinor: 0, transfers: [] });
  expect(transfersSummary(got)).toEqual([
    { fromId: 'beto', toId: 'ana', amountMinor: 5_000, percentOfTotal: 100, ratio: 1 },
  ]);
});

test('categoryAlerts detecta categorías que se dispararon respecto a su promedio y las ordena primero', () => {
  const expenses = [
    // Salidas venía en 200.000 (cy1 y cy2) y en cy3 saltó a 700.000 (+250 %) -> alerta roja primero!
    exp({ cycleId: 'cy1', categoryId: 'c1', categoryName: 'Salidas', amountMinor: 200_000 }),
    exp({ cycleId: 'cy2', categoryId: 'c1', categoryName: 'Salidas', amountMinor: 200_000 }),
    exp({ cycleId: 'cy3', categoryId: 'c1', categoryName: 'Salidas', amountMinor: 700_000 }),
    // Comida venía en 300.000 y en cy3 bajó a 180.000 (-40 %) -> verde (low)
    exp({ cycleId: 'cy1', categoryId: 'c2', categoryName: 'Comida', amountMinor: 300_000 }),
    exp({ cycleId: 'cy2', categoryId: 'c2', categoryName: 'Comida', amountMinor: 300_000 }),
    exp({ cycleId: 'cy3', categoryId: 'c2', categoryName: 'Comida', amountMinor: 180_000 }),
    // Servicios venía en 100.000 y sigue en 105.000 (+5 %) -> normal
    exp({ cycleId: 'cy1', categoryId: 'c3', categoryName: 'Servicios', amountMinor: 100_000 }),
    exp({ cycleId: 'cy2', categoryId: 'c3', categoryName: 'Servicios', amountMinor: 100_000 }),
    exp({ cycleId: 'cy3', categoryId: 'c3', categoryName: 'Servicios', amountMinor: 105_000 }),
  ];
  const alerts = categoryAlerts(cycles, 'cy3', expenses, 'common', 'ana', 'ARS');
  expect(alerts.map((a) => ({ name: a.categoryName, status: a.status, delta: a.deltaPercent, avg: a.averageMinor }))).toEqual([
    { name: 'Salidas', status: 'high', delta: 250, avg: 200_000 },
    { name: 'Servicios', status: 'normal', delta: 5, avg: 100_000 },
    { name: 'Comida', status: 'low', delta: -40, avg: 300_000 },
  ]);
});
