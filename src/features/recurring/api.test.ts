import { callApi } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import {
  confirmOccurrence, deleteRecurring, fetchOccurrence, fetchOccurrences, fetchPendingOccurrences, fetchRecurring, occurrencesKey, recurringKey, saveRecurring, skipOccurrence, syncRecurring,
} from '@/features/recurring/api';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), callApi: jest.fn() }));

function query(result: { data: unknown; error: unknown }) {
  const calls: [string, unknown[]][] = [];
  const q: Record<string, unknown> = {
    then: (ok: (r: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(result).then(ok, bad),
  };
  for (const name of ['select', 'eq', 'in', 'is', 'order']) q[name] = (...args: unknown[]) => { calls.push([name, args]); return q; };
  return { q, calls };
}
function serve(tables: Record<string, { data: unknown; error: unknown }>) {
  const made: Record<string, ReturnType<typeof query>> = {};
  jest.mocked(supabase.from).mockImplementation(((table: string) => (made[table] = query(tables[table]!)).q) as never);
  return made;
}

const row = (over: Record<string, unknown> = {}) => ({
  id: 'r1', concept: 'Alquiler', category_id: 'c1', payment_method_id: 'm1', card_id: 'k1', split_basis: 'percentage', paid_by_member_id: 'ana', created_by_member_id: 'beto',
  estimated_minor: 100000, date_rule: { kind: 'day_of_month', day: 10 }, auto_confirm: true, scope: 'partial', visibility: 'private',
  starts_on: '2026-12-01', ends_on: null, version: 3, recurring_shares: [{ member_id: 'ana', weight: 70 }, { member_id: 'beto', weight: 30 }], ...over,
});
const lookups = {
  categories: { data: [{ id: 'c1', name: 'Hogar' }], error: null },
  payment_methods: { data: [{ id: 'm1', name: 'Visa' }], error: null },
};

beforeEach(() => jest.resetAllMocks());

test('las claves llevan el usuario', () => {
  expect(recurringKey('u1')).toEqual(['recurring', 'u1']);
  expect(occurrencesKey('u1', 'cy1')).toEqual(['occurrences', 'u1', 'cy1']);
});

test('fetchRecurring arma cada fijo con nombres, partes y versión', async () => {
  serve({ recurring_expenses: { data: [row()], error: null }, ...lookups });
  expect(await fetchRecurring()).toEqual([{
    id: 'r1', concept: 'Alquiler', categoryId: 'c1', categoryName: 'Hogar', methodId: 'm1', methodName: 'Visa', cardId: 'k1', paidById: 'ana', createdById: 'beto',
    estimatedMinor: 100000, dateRule: { kind: 'day_of_month', day: 10 }, autoConfirm: true, splitBasis: 'percentage', scope: 'partial', visibility: 'private',
    startsOn: '2026-12-01', endsOn: null, version: 3, shares: [{ memberId: 'ana', weight: 70 }, { memberId: 'beto', weight: 30 }],
  }]);
});

test('fetchOccurrences pide las del período, por fecha esperada', async () => {
  const made = serve({ recurring_occurrences: { data: [{
    id: 'o1', recurring_id: 'r1', cycle_id: 'cy1', expected_on: '2026-12-10', estimated_minor: 100000, status: 'pending', transaction_id: null, currency_code: 'USD',
  }], error: null } });
  expect(await fetchOccurrences('cy1')).toEqual([{
    id: 'o1', recurringId: 'r1', cycleId: 'cy1', expectedOn: '2026-12-10', estimatedMinor: 100000, status: 'pending', transactionId: null, currencyCode: 'USD',
  }]);
  expect(made.recurring_occurrences!.calls).toEqual(expect.arrayContaining([['eq', ['cycle_id', 'cy1']], ['order', ['expected_on', { ascending: false }]]]));
});

test('un error de la base se propaga', async () => {
  serve({ recurring_expenses: { data: null, error: new Error('boom') }, ...lookups });
  await expect(fetchRecurring()).rejects.toThrow('boom');
});

test('fetchRecurring no trae los borrados', async () => {
  const made = serve({ recurring_expenses: { data: [], error: null }, ...lookups });
  await fetchRecurring();
  expect(made.recurring_expenses!.calls).toEqual(expect.arrayContaining([['is', ['deleted_at', null]]]));
});

test('las llamadas van a su operación', async () => {
  await saveRecurring({ id: 'r1' } as never);
  await confirmOccurrence({ occurrenceId: 'o1' });
  await skipOccurrence({ occurrenceId: 'o1' });
  await syncRecurring();
  await deleteRecurring({ id: 'r1', version: 1 });
  expect(jest.mocked(callApi).mock.calls.map(([op]) => op))
    .toEqual(['saveRecurring', 'confirmOccurrence', 'skipOccurrence', 'syncRecurring', 'deleteRecurring']);
});

test('fetchOccurrence devuelve esa ocurrencia o null', async () => {
  const one = { id: 'o1', recurring_id: 'r1', cycle_id: 'cy1', expected_on: '2026-12-10', estimated_minor: 100000, status: 'confirmed', transaction_id: 't1', currency_code: 'ARS' };
  const made = serve({ recurring_occurrences: { data: [one], error: null } });
  expect(await fetchOccurrence('o1')).toEqual({
    id: 'o1', recurringId: 'r1', cycleId: 'cy1', expectedOn: '2026-12-10', estimatedMinor: 100000, status: 'confirmed', transactionId: 't1', currencyCode: 'ARS',
  });
  expect(made.recurring_occurrences!.calls).toEqual(expect.arrayContaining([['eq', ['id', 'o1']]]));
  serve({ recurring_occurrences: { data: [], error: null } });
  expect(await fetchOccurrence('x')).toBeNull();
});

test('fetchPendingOccurrences pide las pendientes de todos los períodos, por fecha esperada', async () => {
  const made = serve({ recurring_occurrences: { data: [], error: null } });
  expect(await fetchPendingOccurrences()).toEqual([]);
  expect(made.recurring_occurrences!.calls).toEqual(expect.arrayContaining([['eq', ['status', 'pending']], ['order', ['expected_on', { ascending: false }]]]));
  expect(made.recurring_occurrences!.calls.some(([, args]) => args[0] === 'cycle_id')).toBe(false);
});

test('lo confirmado trae lo que se pagó; si ese gasto se borró, no', async () => {
  const row = (id: string, deleted: string | null) => ({
    id, recurring_id: 'r1', cycle_id: 'cy1', expected_on: '2026-12-10', estimated_minor: 100000, status: 'confirmed', transaction_id: 't', currency_code: 'ARS',
    transactions: { amount_minor: 125000, currency_code: 'USD', deleted_at: deleted },
  });
  serve({ recurring_occurrences: { data: [row('o1', null), row('o2', '2026-12-11')], error: null } });
  const [paid, gone] = await fetchOccurrences('cy1');
  expect(paid!.paid).toEqual({ amountMinor: 125000, currencyCode: 'USD' });
  expect(gone!.paid).toBeUndefined();
});
