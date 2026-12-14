import { callApi } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import {
  createPurchase, createRefund, deletePurchase, expenseKey, expensesKey, fetchExpenses, fetchHouseholdInfo, fetchLinkable, fetchPurchase, fetchRefundsOf,
  hasSearchFilter, linkableKey, moveToNextStatement, refundsKey, searchExpenses, searchExpensesKey, updatePurchase,
} from '@/features/expenses/api';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), callApi: jest.fn() }));

/** Un constructor de consultas de supabase que se puede esperar y registra lo que se le pide. */
function query(result: { data: unknown; error: unknown }) {
  const calls: [string, unknown[]][] = [];
  const q: Record<string, unknown> = {
    then: (ok: (r: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(result).then(ok, bad),
  };
  for (const name of ['select', 'eq', 'gte', 'lte', 'is', 'in', 'order', 'or', 'ilike', 'limit', 'range', 'single']) q[name] = (...args: unknown[]) => { calls.push([name, args]); return q; };
  return { q, calls };
}

const tx = (over: Record<string, unknown> = {}) => ({
  id: 't1', purchase_id: 'p1', concept: 'Heladera', category_id: 'c1', payment_method_id: 'm1', amount_minor: 3333,
  purchased_on: '2026-12-03', installment_number: 2, installment_count: 3, scope: 'common', visibility: 'open',
  paid_by_member_id: 'ana', created_by_member_id: 'beto', cycle_id: 'cy1', is_refund: false, refund_of_purchase_id: null,
  purchases: { version: 2, statement_shift: 0 },
  transaction_shares: [{ member_id: 'ana', amount_minor: 1667 }, { member_id: 'beto', amount_minor: 1666 }], ...over,
});

function serve(tables: Record<string, { data: unknown; error: unknown }>) {
  const made: Record<string, ReturnType<typeof query>> = {};
  jest.mocked(supabase.from).mockImplementation(((table: string) => {
    const next = query(tables[table]!);
    next.calls.unshift(...(made[table]?.calls ?? []));
    return (made[table] = next).q;
  }) as never);
  return made;
}

beforeEach(() => jest.resetAllMocks());

test('las claves llevan el usuario', () => {
  expect(expensesKey('u1', 'cy1')).toEqual(['expenses', 'u1', 'cy1']);
  expect(expenseKey('u1', 'p1')).toEqual(['expense', 'u1', 'p1']);
});

test('fetchExpenses arma cada gasto con nombres, partes y la versión de su compra', async () => {
  const made = serve({
    transactions: { data: [tx({ purchases: { version: 4, statement_shift: 1 } })], error: null },
    categories: { data: [{ id: 'c1', name: 'Hogar' }], error: null },
    payment_methods: { data: [{ id: 'm1', name: 'Visa' }], error: null },
  });
  expect(await fetchExpenses('cy1')).toEqual([{
    id: 't1', purchaseId: 'p1', concept: 'Heladera', categoryId: 'c1', categoryName: 'Hogar', methodId: 'm1', methodName: 'Visa',
    amountMinor: 3333, purchasedOn: '2026-12-03', installmentNumber: 2, installmentCount: 3, scope: 'common', visibility: 'open',
    paidById: 'ana', createdById: 'beto', cycleId: 'cy1',
    shares: [{ memberId: 'ana', amountMinor: 1667 }, { memberId: 'beto', amountMinor: 1666 }], version: 4, shifted: true,
    isRefund: false, refundOfId: null,
  }]);
  // La compra viene en la misma consulta: con muchos gastos, la lista de ids no entraba en la dirección.
  expect(supabase.from).not.toHaveBeenCalledWith('purchases');
  expect(String(made.transactions!.calls.find(([name]) => name === 'select')![1][0]))
    .toContain('purchases!transactions_household_id_purchase_id_fkey(version, statement_shift)');
  // Del período, sin borrados, lo más nuevo primero. Los reintegros también están (con monto negativo).
  expect(made.transactions!.calls).toEqual(expect.arrayContaining([['eq', ['cycle_id', 'cy1']], ['is', ['deleted_at', null]]]));
  expect(made.transactions!.calls.some(([, args]) => args[0] === 'is_refund')).toBe(false);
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

test('las claves de reintegros y de la búsqueda llevan el usuario', () => {
  expect(refundsKey('u1', 'p1')).toEqual(['refunds', 'u1', 'p1']);
  expect(linkableKey('u1', 'verd')).toEqual(['linkable', 'u1', 'verd']);
});

const refundTx = (over: Record<string, unknown> = {}) => tx({
  id: 'r1', purchase_id: 'p9', amount_minor: -500, is_refund: true, refund_of_purchase_id: 'p1', purchases: { version: 1, statement_shift: 0 }, installment_number: 1, installment_count: 1,
  transaction_shares: [{ member_id: 'ana', amount_minor: -500 }], ...over,
});
const tables = (rows: unknown[]) => ({
  transactions: { data: rows, error: null },
  categories: { data: [{ id: 'c1', name: 'Hogar' }], error: null },
  payment_methods: { data: [{ id: 'm1', name: 'Visa' }], error: null },
});

test('un reintegro se lee con su signo y de qué compra es', async () => {
  serve(tables([refundTx()]));
  const [row] = await fetchExpenses('cy1');
  expect(row).toMatchObject({ id: 'r1', amountMinor: -500, isRefund: true, refundOfId: 'p1' });
});

test('fetchRefundsOf trae los reintegros vivos de una compra', async () => {
  const made = serve(tables([refundTx()]));
  expect((await fetchRefundsOf('p1')).map((e) => e.id)).toEqual(['r1']);
  expect(made.transactions!.calls).toEqual(expect.arrayContaining([['eq', ['refund_of_purchase_id', 'p1']], ['is', ['deleted_at', null]]]));
});

describe('fetchLinkable', () => {
  test('sin texto: las compras más recientes, sin reintegros ni borradas, una fila por compra y 20 como mucho', async () => {
    const rows = Array.from({ length: 25 }, (_, i) => tx({ id: `t${i}`, purchase_id: `p${i}`, installment_number: 1 }));
    rows.splice(1, 0, tx({ id: 'dup', purchase_id: 'p0', installment_number: 2 }));
    const made = serve(tables(rows));
    const list = await fetchLinkable('');
    expect(list).toHaveLength(20);
    expect(new Set(list.map((e) => e.purchaseId)).size).toBe(20);
    expect(list[0]!.id).toBe('t0');
    expect(made.transactions!.calls).toEqual(expect.arrayContaining([['eq', ['is_refund', false]], ['is', ['deleted_at', null]]]));
    expect(made.transactions!.calls.filter(([name]) => name === 'or')).toEqual([]);
  });

  test('con texto: por concepto o por el nombre de la categoría, de cualquier fecha', async () => {
    jest.mocked(supabase.from).mockImplementation(((table: string) => {
      const result = table === 'categories' ? { data: [{ id: 'c1', name: 'Verdulería' }], error: null } : tables([tx()])[table as 'transactions']!;
      return (made[table] = query(result)).q;
    }) as never);
    const made: Record<string, ReturnType<typeof query>> = {};
    const list = await fetchLinkable('  verd ');
    expect(list.map((e) => e.id)).toEqual(['t1']);
    const or = made.transactions!.calls.find(([name]) => name === 'or')![1][0] as string;
    expect(or).toBe('concept.ilike."%verd%",category_id.in.(c1)');
    expect(made.transactions!.calls.some(([name, args]) => name === 'ilike' || (name === 'gte' && args))).toBe(false);
  });

  test('un texto con comodines o comas no rompe el filtro', async () => {
    const made: Record<string, ReturnType<typeof query>> = {};
    jest.mocked(supabase.from).mockImplementation(((table: string) => {
      const result = table === 'categories' ? { data: [], error: null } : tables([])[table as 'transactions']!;
      return (made[table] = query(result)).q;
    }) as never);
    await fetchLinkable('50%_off, "x"');
    const or = made.transactions!.calls.find(([name]) => name === 'or')![1][0] as string;
    expect(or).toBe('concept.ilike."%50\\\\%\\\\_off, \\"x\\"%"');
  });
});

describe('searchExpenses', () => {
  const empty = { text: '  ', categoryId: null, methodId: null, from: null, to: null };

  test('sin filtros no consulta la base y devuelve vacío', async () => {
    expect(hasSearchFilter(empty)).toBe(false);
    expect(await searchExpenses(empty)).toEqual([]);
    expect(supabase.from).not.toHaveBeenCalled();
  });

  test('con texto sin categoría elegida busca por concepto o nombre de categoría', async () => {
    const made: Record<string, ReturnType<typeof query>> = {};
    jest.mocked(supabase.from).mockImplementation(((table: string) => {
      const result = table === 'categories' ? { data: [{ id: 'c1', name: 'Verdulería' }], error: null } : tables([tx()])[table as 'transactions']!;
      const next = query(result);
      next.calls.unshift(...(made[table]?.calls ?? []));
      return (made[table] = next).q;
    }) as never);
    const list = await searchExpenses({ ...empty, text: ' verd ' });
    expect(list.map((e) => e.id)).toEqual(['t1']);
    expect(made.transactions!.calls).toEqual(expect.arrayContaining([
      ['is', ['deleted_at', null]],
      ['or', ['concept.ilike."%verd%",category_id.in.(c1)']],
    ]));
  });

  test('con categoría, medio, fechas y texto aplica todos los filtros (y el texto va solo al concepto)', async () => {
    const made = serve(tables([tx()]));
    const filters = { text: 'pizza', categoryId: 'c1', methodId: 'm1', from: '2026-12-01', to: '2026-12-31' };
    expect(searchExpensesKey('u1', filters)).toEqual(['search-expenses', 'u1', 'pizza', 'c1', 'm1', '2026-12-01', '2026-12-31']);
    const list = await searchExpenses(filters);
    expect(list.map((e) => e.id)).toEqual(['t1']);
    expect(made.transactions!.calls).toEqual(expect.arrayContaining([
      ['is', ['deleted_at', null]],
      ['or', ['concept.ilike."%pizza%"']],
      ['eq', ['category_id', 'c1']],
      ['eq', ['payment_method_id', 'm1']],
      ['gte', ['purchased_on', '2026-12-01']],
      ['lte', ['purchased_on', '2026-12-31']],
    ]));
  });
});

test('en la búsqueda, una compra en cuotas es un solo resultado: la primera', async () => {
  const cuota = (n: number) => tx({ id: `t${n}`, installment_number: n });
  const made = serve({
    transactions: { data: [cuota(1), cuota(2), cuota(3), tx({ id: 'o1', purchase_id: 'p2', installment_number: null, installment_count: 1 })], error: null },
    categories: { data: [], error: null }, payment_methods: { data: [], error: null },
  });
  await searchExpenses({ text: '', categoryId: 'c1', methodId: null, from: null, to: null });
  // La segunda consulta trae solo una fila por compra.
  expect(made.transactions!.calls.filter(([name]) => name === 'in')).toEqual([['in', ['id', ['t1', 'o1']]]]);
});

test('createRefund pasa por api con la entrada tal cual', async () => {
  jest.mocked(callApi).mockResolvedValue(null as never);
  const input = { id: 'r1', purchasedOn: '2026-12-03', methodId: 'm1', amount: 500, refundOf: 'p1' } as const;
  await createRefund(input);
  expect(jest.mocked(callApi).mock.calls[0]).toEqual(['createRefund', input]);
});

test('el hogar, con su nombre y el período de hoy que da api (aunque no estuviera guardado)', async () => {
  jest.mocked(callApi).mockResolvedValue({ startsOn: '2026-12-01', endsOn: '2026-12-31', today: '2026-12-03' });
  serve({ households: { data: { name: 'Casa', currency_code: 'ARS', currency_exponent: 2, time_zone: 'America/Argentina/Buenos_Aires' }, error: null } });
  await expect(fetchHouseholdInfo()).resolves.toEqual({
    name: 'Casa', currencyCode: 'ARS', exponent: 2, timeZone: 'America/Argentina/Buenos_Aires', today: '2026-12-03',
    period: { startsOn: '2026-12-01', endsOn: '2026-12-31' },
  });
  expect(callApi).toHaveBeenCalledWith('currentPeriod', {});
});
