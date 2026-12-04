import { fetchStatements } from '@/features/payment-methods/statements';
import { ApiError, callApi } from '@/lib/api';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), callApi: jest.fn() }));

const from = supabase.from as unknown as jest.Mock;
beforeEach(() => jest.clearAllMocks());

test('antes de leer, pide que existan los próximos', async () => {
  jest.mocked(callApi).mockResolvedValue(null);
  const order = jest.fn(async () => ({ data: [{ id: 's1', closes_on: '2026-12-20', due_on: '2027-01-05', status: 'estimated', version: 3 }], error: null }));
  from.mockReturnValue({ select: () => ({ eq: () => ({ order }) }) });
  await expect(fetchStatements('visa')).resolves.toEqual([{ id: 's1', closesOn: '2026-12-20', dueOn: '2027-01-05', confirmed: false, version: 3 }]);
  expect(callApi).toHaveBeenCalledWith('prepareStatements', { methodId: 'visa' });
  expect(jest.mocked(callApi).mock.invocationCallOrder[0]!).toBeLessThan(order.mock.invocationCallOrder[0]!);
});

test('si no se pueden preparar, no muestra unos de más o de menos', async () => {
  jest.mocked(callApi).mockRejectedValue(new ApiError('no_permission'));
  await expect(fetchStatements('visa')).rejects.toMatchObject({ key: 'no_permission' });
  expect(from).not.toHaveBeenCalled();
});
