import { supabase } from '@/lib/supabase';
import { acceptInvitation, leaveHousehold } from '@/features/invitations/api';
import { fetchMyHouseholdId } from '@/features/household/api';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('@/features/household/api', () => ({ fetchMyHouseholdId: jest.fn() }));

const rpc = supabase.rpc as unknown as jest.Mock;
beforeEach(() => jest.resetAllMocks());

test('si ya había entrado y se perdió la respuesta, entra a su hogar', async () => {
  rpc.mockResolvedValue({ data: null, error: { code: '23505' } });
  jest.mocked(fetchMyHouseholdId).mockResolvedValue('h1');
  await expect(acceptInvitation('i1')).resolves.toBe('h1');
});

test('otro error se lanza', async () => {
  rpc.mockResolvedValue({ data: null, error: { code: 'P0002' } });
  await expect(acceptInvitation('i1')).rejects.toMatchObject({ code: 'P0002' });
});

const leave = () => leaveHousehold({ confirmName: 'Casa', successors: [], archive: false });

test('si ya había salido y se perdió la respuesta, salió', async () => {
  rpc.mockResolvedValue({ error: { code: '28000' } });
  jest.mocked(fetchMyHouseholdId).mockResolvedValue(null);
  await expect(leave()).resolves.toBeUndefined();
});

test('si sigue en el hogar, el error se lanza', async () => {
  rpc.mockResolvedValue({ error: { code: '28000' } });
  jest.mocked(fetchMyHouseholdId).mockResolvedValue('h1');
  await expect(leave()).rejects.toMatchObject({ code: '28000' });
});
