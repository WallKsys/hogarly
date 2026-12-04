import { acceptInvitation, createInvitation, fetchInvitations, leaveHousehold, revokeInvitation } from '@/features/invitations/api';
import { ApiError, callApi } from '@/lib/api';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), callApi: jest.fn() }));

beforeEach(() => jest.resetAllMocks());

test('entrar devuelve el hogar que responde api', async () => {
  jest.mocked(callApi).mockResolvedValue({ householdId: 'h1' });
  await expect(acceptInvitation('i1')).resolves.toBe('h1');
  expect(callApi).toHaveBeenCalledWith('acceptInvitation', { invitationId: 'i1' });
});

test('un error de api se lanza tal cual, sin mirar códigos de la base', async () => {
  const error = new ApiError('not_found');
  jest.mocked(callApi).mockRejectedValue(error);
  await expect(acceptInvitation('i1')).rejects.toBe(error);
  await expect(leaveHousehold({ successors: [], archive: true })).rejects.toBe(error);
});

test('la lista viene con el estado que calculó api: la app no mira el reloj', async () => {
  const list = [{ id: 'i1', email: 'dani@example.test', status: 'expired' as const, date: '2026-12-01' }];
  jest.mocked(callApi).mockResolvedValue(list);
  await expect(fetchInvitations()).resolves.toBe(list);
  expect(callApi).toHaveBeenCalledWith('invitations', {});
});

test('invitar, anular y salir pasan por api', async () => {
  jest.mocked(callApi).mockResolvedValue(null);
  await createInvitation({ email: 'dani@example.test', role: 'member', memberId: null });
  await revokeInvitation('i1');
  await leaveHousehold({ confirmName: 'Casa', successors: [], archive: false });
  expect(jest.mocked(callApi).mock.calls).toEqual([
    ['createInvitation', { email: 'dani@example.test', role: 'member', memberId: null }],
    ['revokeInvitation', { id: 'i1' }],
    ['leaveHousehold', { confirmName: 'Casa', successors: [], archive: false }],
  ]);
});
