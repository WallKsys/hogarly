import { fetchStatements } from '@/features/payment-methods/statements';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn(), from: jest.fn() } }));

const rpc = supabase.rpc as unknown as jest.Mock;
const from = supabase.from as unknown as jest.Mock;

test('antes de leer, pide que existan los próximos', async () => {
  rpc.mockResolvedValue({ error: null });
  const order = jest.fn(async () => ({ data: [{ id: 's1', closes_on: '2026-12-20', due_on: '2027-01-05', status: 'estimated' }], error: null }));
  from.mockReturnValue({ select: () => ({ eq: () => ({ order }) }) });
  await expect(fetchStatements('visa')).resolves.toEqual([{ id: 's1', closesOn: '2026-12-20', dueOn: '2027-01-05', confirmed: false }]);
  expect(rpc).toHaveBeenCalledWith('prepare_statements', { p_method: 'visa' });
  expect(rpc.mock.invocationCallOrder[0]!).toBeLessThan(order.mock.invocationCallOrder[0]!);
});

test('si no se pueden preparar, no muestra unos de más o de menos', async () => {
  rpc.mockResolvedValue({ error: { code: '42501' } });
  await expect(fetchStatements('visa')).rejects.toMatchObject({ code: '42501' });
});
