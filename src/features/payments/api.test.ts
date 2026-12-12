import { cancelPayment, confirmPayment, fetchPayments, paymentsKey, registerPayment, rejectPayment, undoConfirmation, updatePayment } from '@/features/payments/api';
import { callApi } from '@/lib/api';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), callApi: jest.fn(async () => ({ version: 2 })) }));

const row = {
  id: 'p1', from_member_id: 'b', to_member_id: 'a', amount_minor: 1000, paid_on: '2026-12-03', note: 'transferencia',
  status: 'rejected', version: 3, rejection_note: 'No llegó', resolved_at: '2026-12-04T10:00:00Z',
};

function serve(result: { data: unknown; error: unknown }) {
  const order = jest.fn().mockResolvedValue(result);
  const neq = jest.fn(() => ({ order }));
  const select = jest.fn(() => ({ neq }));
  jest.mocked(supabase.from).mockReturnValue({ select } as never);
  return { select, neq, order };
}

beforeEach(() => jest.clearAllMocks());

test('la clave va bajo "balances": lo que mueve un saldo relee los pagos', () => {
  expect(paymentsKey('u1')).toEqual(['balances', 'u1', 'payments']);
});

test('lee los pagos que se ven, sin los cancelados, lo más nuevo primero', async () => {
  const q = serve({ data: [row], error: null });
  expect(await fetchPayments()).toEqual([{
    id: 'p1', fromId: 'b', toId: 'a', amountMinor: 1000, paidOn: '2026-12-03', note: 'transferencia', status: 'rejected', version: 3,
    rejectionNote: 'No llegó', resolvedAt: '2026-12-04T10:00:00Z',
  }]);
  expect(supabase.from).toHaveBeenCalledWith('settlement_payments');
  expect(q.neq).toHaveBeenCalledWith('status', 'cancelled');
  expect(q.order).toHaveBeenCalledWith('paid_on', { ascending: false });
});

test('un error de la base se lanza', async () => {
  const error = { message: 'x' };
  serve({ data: null, error });
  await expect(fetchPayments()).rejects.toBe(error);
});

test('cada operación llama a api con su nombre', async () => {
  const change = { paymentId: 'p1', version: 1 };
  await registerPayment({ id: 'p1', fromId: 'b', toId: 'a', amount: 1, paidOn: '2026-12-03' });
  await updatePayment({ ...change, amount: 2, paidOn: '2026-12-03' });
  await cancelPayment(change);
  await confirmPayment(change);
  await rejectPayment({ ...change, note: 'no' });
  await undoConfirmation(change);
  expect(jest.mocked(callApi).mock.calls.map((c) => c[0])).toEqual(['registerPayment', 'updatePayment', 'cancelPayment', 'confirmPayment', 'rejectPayment', 'undoConfirmation']);
});
