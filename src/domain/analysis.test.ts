import {
  accountsByPayer, amountForMode, budgetVariance, categoryAlerts, categoryBreakdown, categoryComparison, currenciesForMode,
  pairAccounts, periodAxisLabels, periodTotals,
  type AnalysisCycle, type AnalysisExpense,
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

// Beto le debe a Ana (o al revés, con `payer: 'beto'`) en el período `cycleId`.
const owes = (cycleId: string, amountMinor: number, payer: 'ana' | 'beto' = 'ana') =>
  exp({ cycleId, paidById: payer, shares: [{ memberId: payer === 'ana' ? 'beto' : 'ana', amountMinor }] });
const debt = (owedMinor: number, debtorId = 'beto', creditorId = 'ana') => ({ debtorId, creditorId, owedMinor });
const all = new Set(['cy1', 'cy2', 'cy3']);
const account = (
  expenses: AnalysisExpense[], balances: ReturnType<typeof debt>[], windowIds: ReadonlySet<string> = all, mine: string | null = null,
) => pairAccounts(cycles, windowIds, expenses, balances, mine);

describe('pairAccounts: lo que falta entre dos personas', () => {
  test('lo pagado cubre primero lo más viejo', () => {
    expect(account([owes('cy1', 200), owes('cy2', 300)], [debt(300)])).toEqual([{
      fromId: 'beto', toId: 'ana', dueMinor: 300, chargedMinor: 500, settledMinor: 200, outsideMinor: 0,
      periods: [
        { cycleId: 'cy1', startsOn: '2026-10-01', endsOn: '2026-10-31', chargedMinor: 200, dueMinor: 0 },
        { cycleId: 'cy2', startsOn: '2026-11-01', endsOn: '2026-11-30', chargedMinor: 300, dueMinor: 300 },
      ],
    }]);
  });

  test('lo que va para el otro lado también cubre lo más viejo, y ese período queda a favor', () => {
    const [got] = account([owes('cy1', 500), owes('cy2', 100, 'beto')], [debt(400)]);
    expect(got).toMatchObject({ dueMinor: 400, chargedMinor: 400, settledMinor: 0, outsideMinor: 0 });
    expect(got!.periods.map((p) => [p.chargedMinor, p.dueMinor])).toEqual([[500, 400], [-100, 0]]);
  });

  test('lo que viene de antes o de después de los períodos elegidos va aparte', () => {
    const [before] = account([owes('cy1', 100), owes('cy3', 300)], [debt(400)], new Set(['cy3']));
    expect(before).toMatchObject({ dueMinor: 400, chargedMinor: 300, settledMinor: 0, outsideMinor: 100 });
    // Lo de diciembre, más nuevo que el rango, se lleva primero lo que falta.
    const [after] = account([owes('cy1', 500), owes('cy3', 300)], [debt(350)], new Set(['cy1']));
    expect(after).toMatchObject({ dueMinor: 350, chargedMinor: 500, settledMinor: 450, outsideMinor: 300 });
  });

  test('todo pagado queda con falta cero', () => {
    const [got] = account([owes('cy1', 200)], []);
    expect(got).toMatchObject({ fromId: 'beto', toId: 'ana', dueMinor: 0, chargedMinor: 200, settledMinor: 200 });
  });

  test('si se pagó de más, da vuelta el par y lo que falta no sale de ningún período', () => {
    const [got] = account([owes('cy1', 500)], [debt(200, 'ana', 'beto')]);
    expect(got).toMatchObject({ fromId: 'ana', toId: 'beto', dueMinor: 200, chargedMinor: -500, settledMinor: 0, outsideMinor: 200 });
    expect(got!.periods.map((p) => [p.chargedMinor, p.dueMinor])).toEqual([[-500, 0]]);
  });

  test('un saldo de la base al revés (negativo) es la deuda inversa', () => {
    expect(account([], [debt(-50, 'ana', 'beto')])[0]).toMatchObject({ fromId: 'beto', toId: 'ana', dueMinor: 50, outsideMinor: 50 });
  });

  test('es de a pares, sin cruzar a terceros, y con `onlyMemberId` quedan solo los suyos', () => {
    const expenses = [owes('cy1', 100), exp({ paidById: 'beto', shares: [{ memberId: 'caro', amountMinor: 100 }] })];
    const balances = [debt(100), debt(100, 'caro', 'beto')];
    const pairs = (mine: string | null) => account(expenses, balances, all, mine).map((a) => [a.fromId, a.toId, a.dueMinor]).sort();
    expect(pairs(null)).toEqual([['beto', 'ana', 100], ['caro', 'beto', 100]]);
    expect(pairs('ana')).toEqual([['beto', 'ana', 100]]);
  });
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
  expect(alerts.map((a) => ({ name: a.categoryName, status: a.status, delta: a.deltaPercent, mult: a.multiple, avg: a.averageMinor }))).toEqual([
    { name: 'Salidas', status: 'high', delta: 250, mult: 3.5, avg: 200_000 },
    { name: 'Servicios', status: 'normal', delta: 5, mult: 1.1, avg: 100_000 },
    { name: 'Comida', status: 'low', delta: -40, mult: 0.6, avg: 300_000 },
  ]);
});

test('periodAxisLabels marca el año al inicio y solo cuando cambia de año', () => {
  const labels = periodAxisLabels([
    { startsOn: '2025-11-01' },
    { startsOn: '2025-12-01' },
    { startsOn: '2026-01-01' },
    { startsOn: '2026-02-25' },
  ]);
  expect(labels).toEqual([
    { monthLabel: 'Nov', yearLabel: '2025', yearChange: false, year: '2025' },
    { monthLabel: 'Dic', yearLabel: null, yearChange: false, year: '2025' },
    { monthLabel: 'Ene', yearLabel: '2026', yearChange: true, year: '2026' },
    { monthLabel: '25 feb', yearLabel: null, yearChange: false, year: '2026' },
  ]);
});

test('accountsByPayer: primero la persona logueada y después por nombre, con lo que falta sumado', () => {
  const names: Record<string, string> = { zoe: 'Zoe', ana: 'Ana', beto: 'Beto' };
  const one = (fromId: string, toId: string, dueMinor: number) => ({
    fromId, toId, dueMinor, chargedMinor: dueMinor, settledMinor: 0, outsideMinor: 0, periods: [],
  });
  const got = accountsByPayer(
    [one('ana', 'zoe', 1), one('zoe', 'beto', 2), one('zoe', 'ana', 3), one('beto', 'ana', 4)], 'zoe', (id) => names[id]!,
  );
  expect(got.map((g) => [g.fromId, g.dueMinor, g.recipients.map((r) => r.toId)])).toEqual([
    ['zoe', 5, ['ana', 'beto']], ['ana', 1, ['zoe']], ['beto', 4, ['ana']],
  ]);
});

test('categoryBreakdown lleva el ícono guardado de cada categoría (barras principales y resto)', () => {
  const expenses = [
    exp({ categoryId: 'c1', categoryName: 'Comida', categoryIcon: 'supermercado', amountMinor: 40_000 }),
    exp({ categoryId: 'c2', categoryName: 'Gatos', amountMinor: 30_000 }),
    ...[3, 4, 5, 6].map((n) => exp({ categoryId: `c${n}`, categoryName: `Otra ${n}`, amountMinor: 1_000 * (10 - n) })),
    exp({ categoryId: 'c7', categoryName: 'Cola', categoryIcon: 'regalo', amountMinor: 100 }),
  ];
  const got = categoryBreakdown(expenses, 'common', 'ana', 'ARS');
  expect(got.top[0]!.categoryIcon).toBe('supermercado');
  expect(got.top[1]!.categoryIcon).toBeNull();
  expect(got.rest[1]!.categoryIcon).toBe('regalo');
});
