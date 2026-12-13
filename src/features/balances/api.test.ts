import { balancesKey, detailKey, fetchBalances, fetchDetail, fetchFormerMembers, fetchPurchaseCategories, fetchTransfers, formerKey, transfersKey } from '@/features/balances/api';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn(), from: jest.fn() } }));

const rpc = jest.mocked(supabase.rpc);
const answer = (data: unknown, error: unknown = null) => rpc.mockResolvedValueOnce({ data, error } as never);

beforeEach(() => rpc.mockReset());

test('las claves empiezan con "balances" y llevan a la persona', () => {
  expect(balancesKey('u1', null)).toEqual(['balances', 'u1', 'pairs', null]);
  expect(detailKey('u1', 'm1', 'm2')).toEqual(['balances', 'u1', 'detail', 'm1', 'm2']);
  expect(transfersKey('u1')).toEqual(['balances', 'u1', 'transfers']);
  expect(formerKey('u1')).toEqual(['balances', 'u1', 'former']);
});

test('fetchBalances de quien llama no manda p_member', async () => {
  answer([{ other_member_id: 'b', owed_minor: 5000 }, { other_member_id: 'c', owed_minor: -300 }]);
  expect(await fetchBalances(null)).toEqual([{ otherId: 'b', owedMinor: 5000 }, { otherId: 'c', owedMinor: -300 }]);
  expect(rpc).toHaveBeenCalledWith('my_balances', {});
});

test('fetchBalances de alguien a su cargo manda p_member', async () => {
  answer([]);
  expect(await fetchBalances('fondo')).toEqual([]);
  expect(rpc).toHaveBeenCalledWith('my_balances', { p_member: 'fondo' });
});

test('fetchDetail pasa los renglones a camelCase y marca los pendientes', async () => {
  answer([
    { kind: 'expense', purchase_id: 'p1', payment_id: null, occurred_on: '2026-12-03', concept: 'Heladera', amount_minor: 1667, installment_number: 2, installment_count: 3, status: 'counted' },
    { kind: 'payment', purchase_id: null, payment_id: 'pay1', occurred_on: '2026-12-04', concept: null, amount_minor: -1000, installment_number: 1, installment_count: 1, status: 'pending' },
  ]);
  expect(await fetchDetail('a', 'b')).toEqual([
    { kind: 'expense', purchaseId: 'p1', paymentId: null, occurredOn: '2026-12-03', concept: 'Heladera', amountMinor: 1667, installmentNumber: 2, installmentCount: 3, pending: false },
    { kind: 'payment', purchaseId: null, paymentId: 'pay1', occurredOn: '2026-12-04', concept: null, amountMinor: -1000, installmentNumber: 1, installmentCount: 1, pending: true },
  ]);
  expect(rpc).toHaveBeenCalledWith('balance_breakdown', { p_member: 'a', p_other: 'b' });
});

test('fetchTransfers devuelve las deudas del hogar', async () => {
  answer([{ debtor_id: 'a', creditor_id: 'b', owed_minor: 700 }]);
  expect(await fetchTransfers()).toEqual([{ debtorId: 'a', creditorId: 'b', owedMinor: 700 }]);
  expect(rpc).toHaveBeenCalledWith('household_transfers');
});

test('un error de la base se lanza tal cual', async () => {
  const error = { message: 'Sin acceso a ese saldo', code: '42501' };
  answer(null, error);
  await expect(fetchBalances('x')).rejects.toBe(error);
  answer(null, error);
  await expect(fetchDetail('a', 'b')).rejects.toBe(error);
  answer(null, error);
  await expect(fetchTransfers()).rejects.toBe(error);
});

test('fetchFormerMembers trae a quienes ya no están, con su responsable', async () => {
  const eq = jest.fn().mockResolvedValue({ data: [{ id: 'x', display_name: 'Dani', guardian_member_id: 'ana' }, { id: 'y', display_name: 'Ex miembro', guardian_member_id: null }], error: null });
  const select = jest.fn(() => ({ eq }));
  jest.mocked(supabase.from).mockReturnValue({ select } as never);
  expect(await fetchFormerMembers()).toEqual([{ id: 'x', name: 'Dani', guardianId: 'ana' }, { id: 'y', name: 'Ex miembro', guardianId: null }]);
  expect(supabase.from).toHaveBeenCalledWith('household_members');
  expect(eq).toHaveBeenCalledWith('status', 'inactive');
});

test('las categorías de las compras que se ven, o nada si no hay ninguna', async () => {
  const inList = jest.fn().mockResolvedValue({ data: [{ purchase_id: 'p1', category_id: 'c1' }, { purchase_id: 'p1', category_id: 'c1' }], error: null });
  const select = jest.fn(() => ({ in: inList }));
  jest.mocked(supabase.from).mockReturnValue({ select } as never);
  expect(await fetchPurchaseCategories(['p1'])).toEqual({ p1: 'c1' });
  expect(inList).toHaveBeenCalledWith('purchase_id', ['p1']);
  jest.mocked(supabase.from).mockClear();
  expect(await fetchPurchaseCategories([])).toEqual({});
  expect(supabase.from).not.toHaveBeenCalled();
});

test('con mucha historia las categorías se piden por tandas, para no pasarse de largo en la consulta', async () => {
  const inList = jest.fn(async (_column: string, ids: string[]) => ({ data: ids.map((id) => ({ purchase_id: id, category_id: `c-${id}` })), error: null }));
  jest.mocked(supabase.from).mockReturnValue({ select: () => ({ in: inList }) } as never);
  const ids = Array.from({ length: 120 }, (_, i) => `p${i}`);
  const found = await fetchPurchaseCategories(ids);
  expect(inList.mock.calls.map((c) => c[1].length)).toEqual([50, 50, 20]);
  expect(Object.keys(found)).toHaveLength(120);
  expect(found.p119).toBe('c-p119');
});
