import { callApi } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import {
  createPurchase, deletePurchase, expenseKey, expensesKey, fetchExpenses, fetchPurchase, moveToNextStatement, updatePurchase,
} from '@/features/expenses/api';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), callApi: jest.fn() }));

/** Un constructor de consultas de supabase que se puede esperar y registra lo que se le pide. */
function query(result: { data: unknown; error: unknown }) {
  const calls: [string, unknown[]][] = [];
  const q: Record<string, unknown> = {
    then: (ok: (r: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(result).then(ok, bad),
  };
  for (const name of ['select', 'eq', 'is', 'in', 'order']) q[name] = (...args: unknown[]) => { calls.push([name, args]); return q; };
  return { q, calls };
}

const tx = (over: Record<string, unknown> = {}) => ({
  id: 't1', purchase_id: 'p1', concept: 'Heladera', category_id: 'c1', payment_method_id: 'm1', amount_minor: 3333,
  purchased_on: '2026-12-03', installment_number: 2, installment_count: 3, scope: 'common', visibility: 'open',
  paid_by_member_id: 'ana', created_by_member_id: 'beto', cycle_id: 'cy1',
  transaction_shares: [{ member_id: 'ana', amount_minor: 1667 }, { member_id: 'beto', amount_minor: 1666 }], ...over,
});

function serve(tables: Record<string, { data: unknown; error: unknown }>) {
  const made: Record<string, ReturnType<typeof query>> = {};
  jest.mocked(supabase.from).mockImplementation(((table: string) => (made[table] = query(tables[table]!)).q) as never);
  return made;
}

beforeEach(() => jest.resetAllMocks());

test('las claves llevan el usuario', () => {
  expect(expensesKey('u1', 'cy1')).toEqual(['expenses', 'u1', 'cy1']);
  expect(expenseKey('u1', 'p1')).toEqual(['expense', 'u1', 'p1']);
});

test('fetchExpenses arma cada gasto con nombres, partes y la versión de su compra', async () => {
  const made = serve({
    transactions: { data: [tx()], error: null },
    purchases: { data: [{ id: 'p1', version: 4, statement_shift: 1 }], error: null },
    categories: { data: [{ id: 'c1', name: 'Hogar' }], error: null },
    payment_methods: { data: [{ id: 'm1', name: 'Visa' }], error: null },
  });
  expect(await fetchExpenses('cy1')).toEqual([{
    id: 't1', purchaseId: 'p1', concept: 'Heladera', categoryId: 'c1', categoryName: 'Hogar', methodId: 'm1', methodName: 'Visa',
    amountMinor: 3333, purchasedOn: '2026-12-03', installmentNumber: 2, installmentCount: 3, scope: 'common', visibility: 'open',
    paidById: 'ana', createdById: 'beto', cycleId: 'cy1',
    shares: [{ memberId: 'ana', amountMinor: 1667 }, { memberId: 'beto', amountMinor: 1666 }], version: 4, shifted: true,
  }]);
  // Del período, sin borrados ni reintegros (los reintegros llegan en otra entrega), lo más nuevo primero.
  expect(made.transactions!.calls).toEqual(expect.arrayContaining([
    ['eq', ['cycle_id', 'cy1']], ['is', ['deleted_at', null]], ['eq', ['is_refund', false]],
  ]));
  expect(made.transactions!.calls.filter(([name]) => name === 'order').map(([, args]) => args[0])).toEqual(['purchased_on', 'created_at']);
});

test('sin gastos no pide nada más', async () => {
  serve({ transactions: { data: [], error: null } });
  expect(await fetchExpenses('cy1')).toEqual([]);
  expect(jest.mocked(supabase.from)).toHaveBeenCalledTimes(1);
});

test('fetchPurchase trae todas las cuotas de una compra, en orden', async () => {
  const made = serve({
    transactions: { data: [tx({ installment_number: 1 }), tx({ id: 't2' })], error: null },
    purchases: { data: [{ id: 'p1', version: 2, statement_shift: 0 }], error: null },
    categories: { data: [{ id: 'c1', name: 'Hogar' }], error: null },
    payment_methods: { data: [{ id: 'm1', name: 'Visa' }], error: null },
  });
  const list = await fetchPurchase('p1');
  expect(list.map((e) => [e.id, e.installmentNumber, e.version])).toEqual([['t1', 1, 2], ['t2', 2, 2]]);
  expect(made.transactions!.calls).toEqual(expect.arrayContaining([['eq', ['purchase_id', 'p1']], ['is', ['deleted_at', null]]]));
  expect(made.transactions!.calls.some(([name, args]) => name === 'order' && args[0] === 'installment_number')).toBe(true);
});

test('un error de la base se lanza', async () => {
  const error = new Error('boom');
  serve({ transactions: { data: null, error } });
  await expect(fetchExpenses('cy1')).rejects.toBe(error);
});

test('crear, editar, borrar y mover pasan por api con la entrada tal cual', async () => {
  jest.mocked(callApi).mockResolvedValue(null as never);
  const input = {
    id: 'p1', purchasedOn: '2026-12-03', methodId: 'm1', categoryId: 'c1', amount: { kind: 'total', minor: 1000 }, split: { scope: 'common' },
  } as const;
  await createPurchase(input);
  await updatePurchase({ purchaseId: 'p1', version: 1, scope: 'this', installmentNumber: 2, changes: { concept: 'x' } });
  await deletePurchase({ purchaseId: 'p1', version: 2, scope: 'all', installmentNumber: 1 });
  await moveToNextStatement({ purchaseId: 'p1', version: 3, shifted: true });
  expect(jest.mocked(callApi).mock.calls.map(([op]) => op)).toEqual(['createPurchase', 'updatePurchase', 'deletePurchase', 'moveToNextStatement']);
  expect(jest.mocked(callApi).mock.calls[0]![1]).toBe(input);
});
