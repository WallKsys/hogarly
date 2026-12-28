import { analysisKey, fetchAnalysisExpenses, fetchHouseholdOpen } from '@/features/analysis/api';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));

function query(result: { data: unknown; error: unknown; count?: number }) {
  const calls: [string, unknown[]][] = [];
  const q: Record<string, unknown> = {
    then: (ok: (r: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(result).then(ok, bad),
  };
  for (const name of ['select', 'in', 'is', 'order', 'range']) q[name] = (...args: unknown[]) => { calls.push([name, args]); return q; };
  return { q, calls };
}

beforeEach(() => jest.clearAllMocks());

test('sin períodos no consulta la base y devuelve vacío', async () => {
  expect(analysisKey('u1', ['cy1', 'cy2'])).toEqual(['expenses', 'analysis', 'u1', 'cy1', 'cy2']);
  expect(await fetchAnalysisExpenses([])).toEqual([]);
  expect(supabase.from).not.toHaveBeenCalled();
});

test('trae gastos vivos de los períodos pedidos con nombre de categoría y partes', async () => {
  const made: Record<string, ReturnType<typeof query>> = {};
  jest.mocked(supabase.from).mockImplementation(((table: string) => {
    const result = table === 'categories'
      ? { data: [{ id: 'c1', name: 'Comida', icon: 'supermercado' }], error: null }
      : {
        data: [{
          cycle_id: 'cy1', category_id: 'c1', amount_minor: 12_000, currency_code: 'ARS', scope: 'common', paid_by_member_id: 'ana',
          transaction_shares: [{ member_id: 'ana', amount_minor: 6_000 }, { member_id: 'beto', amount_minor: 6_000 }],
        }],
        error: null,
      };
    return (made[table] = query(result)).q;
  }) as never);

  const got = await fetchAnalysisExpenses(['cy1', 'cy2']);
  expect(got).toEqual([{
    cycleId: 'cy1',
    categoryId: 'c1',
    categoryName: 'Comida',
    categoryIcon: 'supermercado',
    amountMinor: 12_000,
    currencyCode: 'ARS',
    scope: 'common',
    paidById: 'ana',
    shares: [{ memberId: 'ana', amountMinor: 6_000 }, { memberId: 'beto', amountMinor: 6_000 }],
  }]);
  expect(made.categories!.calls).toContainEqual(['select', ['id, name, icon']]);
  expect(made.transactions!.calls).toEqual(expect.arrayContaining([
    ['in', ['cycle_id', ['cy1', 'cy2']]],
    ['is', ['deleted_at', null]],
  ]));
});

test('pregunta a la base si el hogar es abierto por completo', async () => {
  jest.mocked(supabase.rpc).mockResolvedValue({ data: false, error: null } as never);
  expect(await fetchHouseholdOpen()).toBe(false);
  expect(supabase.rpc).toHaveBeenCalledWith('household_is_open');
});

test('lee todos los movimientos aunque la base devuelva de a partes', async () => {
  const row = (id: number) => ({
    cycle_id: 'cy1', category_id: 'c1', amount_minor: id, currency_code: 'ARS', scope: 'common', paid_by_member_id: 'ana', transaction_shares: [],
  });
  const ranges: unknown[][] = [];
  jest.mocked(supabase.from).mockImplementation(((table: string) => {
    if (table === 'categories') return query({ data: [], error: null }).q;
    const q = query({ data: [], error: null }).q;
    let from = 0;
    q.range = (a: number, b: number) => { ranges.push([a, b]); from = a; return q; };
    // La base corta en 2 por consulta, aunque se le pidan más: hay 5.
    q.then = (ok: (r: unknown) => unknown) => Promise.resolve(
      { data: [1, 2, 3, 4, 5].slice(from, from + 2).map(row), error: null, count: 5 },
    ).then(ok);
    return q;
  }) as never);

  const got = await fetchAnalysisExpenses(['cy1']);
  expect(got.map((e) => e.amountMinor)).toEqual([1, 2, 3, 4, 5]);
  expect(ranges.map((r) => r[0])).toEqual([0, 2, 4]);
});
