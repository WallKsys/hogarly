import {
  amountForMode, categoryBreakdown, currenciesForMode, periodHistory,
  type AnalysisCycle, type AnalysisExpense,
} from '@/domain/analysis';

const exp = (over: Partial<AnalysisExpense> = {}): AnalysisExpense => ({
  cycleId: 'cy1', categoryId: 'c1', categoryName: 'Comida', amountMinor: 10_000, currencyCode: 'ARS',
  scope: 'common', shares: [{ memberId: 'ana', amountMinor: 5_000 }, { memberId: 'beto', amountMinor: 5_000 }],
  ...over,
});

describe('amountForMode', () => {
  test('en común cuenta solo lo común y no lo personal ni parcial', () => {
    expect(amountForMode(exp({ scope: 'common', amountMinor: 10_000 }), 'common', 'ana')).toBe(10_000);
    expect(amountForMode(exp({ scope: 'personal', amountMinor: 4_000 }), 'common', 'ana')).toBe(0);
    expect(amountForMode(exp({ scope: 'partial', amountMinor: 6_000 }), 'common', 'ana')).toBe(0);
  });

  test('en mis gastos suma mi parte de personal y algunas personas, nunca lo común', () => {
    expect(amountForMode(exp({ scope: 'common', amountMinor: 10_000 }), 'mine', 'ana')).toBe(0);
    expect(amountForMode(exp({ scope: 'personal', amountMinor: 4_000, shares: [{ memberId: 'ana', amountMinor: 4_000 }] }), 'mine', 'ana')).toBe(4_000);
    expect(amountForMode(exp({ scope: 'partial', amountMinor: 6_000, shares: [{ memberId: 'ana', amountMinor: 2_000 }, { memberId: 'beto', amountMinor: 4_000 }] }), 'mine', 'ana')).toBe(2_000);
    expect(amountForMode(exp({ scope: 'partial', amountMinor: -1_000, shares: [{ memberId: 'ana', amountMinor: -500 }] }), 'mine', 'ana')).toBe(-500);
  });
});

test('currenciesForMode lista monedas con gastos en ese modo y prioriza la del hogar', () => {
  const list = [
    exp({ currencyCode: 'USD', amountMinor: 2_000 }),
    exp({ currencyCode: 'ARS', amountMinor: 5_000 }),
    exp({ currencyCode: 'BRL', scope: 'personal', shares: [{ memberId: 'ana', amountMinor: 1_000 }] }),
  ];
  expect(currenciesForMode(list, 'common', 'ana', 'ARS')).toEqual(['ARS', 'USD']);
  expect(currenciesForMode(list, 'mine', 'ana', 'ARS')).toEqual(['BRL']);
  expect(currenciesForMode([], 'common', 'ana', 'ARS')).toEqual(['ARS']);
});

describe('categoryBreakdown', () => {
  test('ordena de mayor a menor, muestra 5 y agrupa el resto en "más"', () => {
    const expenses = [
      exp({ categoryId: 'c1', categoryName: 'Comida', amountMinor: 50_000 }),
      exp({ categoryId: 'c2', categoryName: 'Casa', amountMinor: 40_000 }),
      exp({ categoryId: 'c3', categoryName: 'Servicios', amountMinor: 30_000 }),
      exp({ categoryId: 'c4', categoryName: 'Transporte', amountMinor: 20_000 }),
      exp({ categoryId: 'c5', categoryName: 'Salud', amountMinor: 10_000 }),
      exp({ categoryId: 'c6', categoryName: 'Salidas', amountMinor: 6_000 }),
      exp({ categoryId: 'c7', categoryName: 'Ropa', amountMinor: 4_000 }),
      exp({ categoryId: 'c1', categoryName: 'Comida', amountMinor: -10_000 }), // reintegro
    ];
    const got = categoryBreakdown(expenses, 'common', 'ana', 'ARS');
    expect(got.netTotalMinor).toBe(150_000);
    expect(got.top.map((c) => [c.categoryName, c.amountMinor])).toEqual([
      ['Casa', 40_000],
      ['Comida', 40_000],
      ['Servicios', 30_000],
      ['Transporte', 20_000],
      ['Salud', 10_000],
    ]);
    expect(got.rest.map((c) => [c.categoryName, c.amountMinor])).toEqual([
      ['Salidas', 6_000],
      ['Ropa', 4_000],
    ]);
    expect(got.restMinor).toBe(10_000);
    expect(got.restPercent).toBe(7);
  });

  test('filtra por moneda y excluye categorías que quedaron en cero o negativo', () => {
    const expenses = [
      exp({ categoryId: 'c1', categoryName: 'Comida', amountMinor: 10_000, currencyCode: 'ARS' }),
      exp({ categoryId: 'c1', categoryName: 'Comida', amountMinor: -10_000, currencyCode: 'ARS' }),
      exp({ categoryId: 'c2', categoryName: 'Viajes', amountMinor: 5_000, currencyCode: 'USD' }),
    ];
    const ars = categoryBreakdown(expenses, 'common', 'ana', 'ARS');
    expect(ars.netTotalMinor).toBe(0);
    expect(ars.top).toEqual([]);
    const usd = categoryBreakdown(expenses, 'common', 'ana', 'USD');
    expect(usd.top).toEqual([{ categoryId: 'c2', categoryName: 'Viajes', amountMinor: 5_000, percent: 100 }]);
  });
});

describe('periodHistory', () => {
  const cycles: AnalysisCycle[] = Array.from({ length: 7 }, (_, i) => ({
    id: `cy${i}`, seq: i, startsOn: `2026-0${i + 1}-01`, endsOn: `2026-0${i + 1}-28`,
  }));

  test('toma los últimos 6 períodos, compara contra el tope y marca los que llegan o se pasan', () => {
    const expenses = [
      exp({ cycleId: 'cy0', amountMinor: 99_000 }), // fuera de los últimos 6
      exp({ cycleId: 'cy2', amountMinor: 50_000 }),
      exp({ cycleId: 'cy5', amountMinor: 100_000 }),
      exp({ cycleId: 'cy6', amountMinor: 120_000 }),
    ];
    const got = periodHistory(cycles, expenses, 'common', 'ana', 'ARS', 100_000);
    expect(got.items.map((i) => i.cycleId)).toEqual(['cy1', 'cy2', 'cy3', 'cy4', 'cy5', 'cy6']);
    expect(got.maxMinor).toBe(120_000);
    expect(got.budgetRatio).toBeCloseTo(100_000 / 120_000);
    expect(got.items.map((i) => [i.amountMinor, i.overBudget])).toEqual([
      [0, false],
      [50_000, false],
      [0, false],
      [0, false],
      [100_000, true],
      [120_000, true],
    ]);
  });

  test('sin tope budgetRatio es null y nada marca overBudget', () => {
    const got = periodHistory(cycles.slice(0, 2), [exp({ cycleId: 'cy1', amountMinor: 80_000 })], 'mine', 'ana', 'ARS', null);
    expect(got.budgetRatio).toBeNull();
    expect(got.items.every((i) => !i.overBudget)).toBe(true);
  });
});
