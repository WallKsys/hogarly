import { callApi } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { budgetKey, dueStatementsKey, fetchBudget, fetchDueStatements, fetchUpcoming, saveBudget, upcomingKey } from '@/features/home/api';
import { TABLE_QUERIES } from '@/lib/realtime';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), callApi: jest.fn() }));

function serve(data: unknown, error: unknown = null) {
  const calls: [string, unknown[]][] = [];
  const q: Record<string, unknown> = {
    then: (ok: (r: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve({ data, error }).then(ok, bad),
  };
  for (const name of ['select', 'eq', 'in', 'is', 'lte', 'order', 'maybeSingle']) q[name] = (...args: unknown[]) => { calls.push([name, args]); return q; };
  jest.mocked(supabase.from).mockReturnValue(q as never);
  return calls;
}

beforeEach(() => jest.resetAllMocks());

test('las claves llevan el usuario y empiezan con lo que se relee al cambiar', () => {
  expect(budgetKey('u1')).toEqual(['budget', 'u1']);
  expect(upcomingKey('u1', ['cy2'])).toEqual(['expenses', 'u1', 'upcoming', ['cy2']]);
  expect(dueStatementsKey('u1', '2026-12-03')).toEqual(['statements', 'due', 'u1', '2026-12-03']);
  // Si otro celular cambia el tope, se relee.
  expect(TABLE_QUERIES.budget_configs).toEqual(['budget']);
});

test('el tope, con su moneda y sus umbrales, o null si no hay', async () => {
  serve({ amount_minor: 1000, currency_code: 'USD', thresholds: [75, 90, 100] });
  expect(await fetchBudget()).toEqual({ amountMinor: 1000, currencyCode: 'USD', thresholds: [75, 90, 100] });
  expect(supabase.from).toHaveBeenCalledWith('budget_configs');
  serve(null);
  expect(await fetchBudget()).toBeNull();
});

test('guardar el tope va a setBudget', async () => {
  await saveBudget({ amountMinor: 1000, currencyCode: 'ARS', thresholds: [75] });
  expect(callApi).toHaveBeenCalledWith('setBudget', { amountMinor: 1000, currencyCode: 'ARS', thresholds: [75] });
});

test('lo que viene: solo lo común y vivo de esos períodos', async () => {
  const calls = serve([{ cycle_id: 'cy2', amount_minor: 500, currency_code: 'ARS', scope: 'common' }]);
  expect(await fetchUpcoming(['cy2', 'cy3'])).toEqual([{ cycleId: 'cy2', amountMinor: 500, currencyCode: 'ARS', scope: 'common' }]);
  expect(calls).toEqual(expect.arrayContaining([['eq', ['scope', 'common']], ['in', ['cycle_id', ['cy2', 'cy3']]], ['is', ['deleted_at', null]]]));
});

test('sin períodos siguientes no se pregunta nada', async () => {
  expect(await fetchUpcoming([])).toEqual([]);
  expect(supabase.from).not.toHaveBeenCalled();
});

test('resúmenes por confirmar: estimados con el cierre ya llegado, el más reciente de cada medio', async () => {
  const calls = serve([
    { id: 's3', payment_method_id: 'visa', closes_on: '2026-12-02' },
    { id: 's2', payment_method_id: 'master', closes_on: '2026-11-20' },
    { id: 's1', payment_method_id: 'visa', closes_on: '2026-11-02' },
  ]);
  expect(await fetchDueStatements('2026-12-03')).toEqual([
    { id: 's3', methodId: 'visa', closesOn: '2026-12-02' }, { id: 's2', methodId: 'master', closesOn: '2026-11-20' },
  ]);
  expect(calls).toEqual(expect.arrayContaining([
    ['eq', ['status', 'estimated']], ['lte', ['closes_on', '2026-12-03']], ['order', ['closes_on', { ascending: false }]],
  ]));
});

test('un error de la base se propaga', async () => {
  serve(null, new Error('boom'));
  await expect(fetchBudget()).rejects.toThrow('boom');
  await expect(fetchUpcoming(['cy2'])).rejects.toThrow('boom');
  await expect(fetchDueStatements('2026-12-03')).rejects.toThrow('boom');
});
