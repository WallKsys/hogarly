import { fireEvent, screen } from '@testing-library/react-native';
import Invitaciones from '../../../app/configuracion/invitaciones';
import Salir from '../../../app/configuracion/salir';
import type { Member } from '@/domain/permissions';
import { useSession } from '@/features/auth/SessionProvider';
import { createInvitation, fetchInvitations, leaveHousehold, revokeInvitation } from '@/features/invitations/api';
import { fetchMemberResources, fetchMembers } from '@/features/members/api';
import { es } from '@/i18n/es';
import { ApiError } from '@/lib/api';
import { readBehindInfo } from '@/test/info';
import { renderScreen } from '@/test/renderScreen';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/members/api', () => ({ ...jest.requireActual('@/features/members/api'), fetchMembers: jest.fn(), fetchMemberResources: jest.fn() }));
jest.mock('@/features/invitations/api', () => ({
  ...jest.requireActual('@/features/invitations/api'),
  createInvitation: jest.fn(), fetchInvitations: jest.fn(), leaveHousehold: jest.fn(), revokeInvitation: jest.fn(),
}));

const ana: Member = { id: 'ana', name: 'Ana', kind: 'person', userId: 'u1', role: 'admin', guardianId: null, weight: 1 };
const beto: Member = { id: 'beto', name: 'Beto', kind: 'person', userId: 'u2', role: 'member', guardianId: null, weight: 1 };
const caro: Member = { ...beto, id: 'caro', name: 'Caro', userId: 'u3' };
const abuela: Member = { id: 'abuela', name: 'Abuela', kind: 'person', userId: null, role: 'member', guardianId: 'ana', weight: 1 };
const household = (members: Member[]) => jest.mocked(fetchMembers).mockResolvedValue({ name: 'Casa', basis: 'equal', splitVersion: 1, members });
const press = async (name: string) => fireEvent.press(await screen.findByRole('button', { name }));

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: 'u1', retry: async () => {} });
  household([ana, abuela]);
  jest.mocked(fetchMemberResources).mockResolvedValue([]);
  jest.mocked(fetchInvitations).mockResolvedValue([]);
  for (const write of [createInvitation, leaveHousehold, revokeInvitation]) jest.mocked(write as () => Promise<void>).mockResolvedValue();
});

test('cómo llega la invitación y quién está en la lista se explican detrás de la i', async () => {
  await renderScreen(Invitaciones);
  await readBehindInfo(es.info.invitations, es.invitations.help);
  await readBehindInfo(es.info.claim, es.invitations.claimHelp);
});

test('invita con rol y perfil a reclamar', async () => {
  await renderScreen(Invitaciones);
  await fireEvent.changeText(await screen.findByLabelText(es.invitations.email), 'dani@example.test');
  await fireEvent.press(screen.getByRole('radio', { name: es.members.admin }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Abuela' }));
  await press(es.invitations.send);
  expect(jest.mocked(createInvitation).mock.calls[0]?.[0]).toEqual({ email: 'dani@example.test', role: 'admin', memberId: 'abuela' });
});

test('un email repetido se explica y no se pierde lo escrito', async () => {
  jest.mocked(createInvitation).mockRejectedValue(new ApiError('already_exists'));
  await renderScreen(Invitaciones);
  await fireEvent.changeText(await screen.findByLabelText(es.invitations.email), 'dani@example.test');
  await press(es.invitations.send);
  expect(await screen.findByText(es.invitations.repeated)).toBeTruthy();
  expect(screen.getByLabelText(es.invitations.email).props.value).toBe('dani@example.test');
});

test('una pendiente se puede anular', async () => {
  jest.mocked(fetchInvitations).mockResolvedValue([{ id: 'i1', email: 'dani@example.test', status: 'pending', date: '2026-12-09' }]);
  await renderScreen(Invitaciones);
  await press(es.invitations.revoke('dani@example.test'));
  expect(jest.mocked(revokeInvitation).mock.calls[0]?.[0]).toBe('i1');
});

test('el historial muestra en qué quedó cada una', async () => {
  jest.mocked(fetchInvitations).mockResolvedValue([
    { id: 'i1', email: 'dani@example.test', status: 'pending', date: '2026-12-09' },
    { id: 'i2', email: 'eva@example.test', status: 'accepted', date: '2026-12-02' },
    { id: 'i3', email: 'fede@example.test', status: 'revoked', date: '2026-12-01' },
    { id: 'i4', email: 'gabi@example.test', status: 'expired', date: '2026-11-30' },
  ]);
  await renderScreen(Invitaciones);
  expect(await screen.findByText(es.invitations.status.pending('9 dic 2026'))).toBeTruthy();
  expect(screen.getByText(es.invitations.history)).toBeTruthy();
  expect(screen.getByText(es.invitations.status.accepted('2 dic 2026'))).toBeTruthy();
  expect(screen.getByText(es.invitations.status.revoked('1 dic 2026'))).toBeTruthy();
  expect(screen.getByText(es.invitations.status.expired('30 nov 2026'))).toBeTruthy();
  expect(screen.queryByRole('button', { name: es.invitations.revoke('eva@example.test') })).toBeNull();
});

test('sin ninguna pasada no hay historial', async () => {
  await renderScreen(Invitaciones);
  await screen.findByLabelText(es.invitations.email);
  expect(screen.queryByText(es.invitations.history)).toBeNull();
});

test('el único registrado borra el hogar solo si escribe su nombre', async () => {
  await renderScreen(Salir);
  expect(await screen.findByText(es.leave.deletesHousehold('Casa'))).toBeTruthy();
  expect(screen.getByText(es.leave.alsoDeletes('Abuela'))).toBeTruthy();
  expect(screen.getByRole('button', { name: es.leave.deleteAndLeave })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText(es.leave.typeName), 'Casa');
  await press(es.leave.deleteAndLeave);
  expect(jest.mocked(leaveHousehold).mock.calls[0]?.[0]).toEqual({ confirmName: 'Casa', successors: [], archive: false });
});

test('con un solo registrado más, ya viene elegido como administrador', async () => {
  household([ana, beto]);
  await renderScreen(Salir);
  expect(await screen.findByText(es.leave.willAdminister('Beto'))).toBeTruthy();
  await press(es.leave.leave);
  expect(jest.mocked(leaveHousehold).mock.calls[0]?.[0]).toEqual({ successors: ['beto'], archive: true });
});

test('con varios, hay que elegir al menos uno', async () => {
  household([ana, beto, caro]);
  await renderScreen(Salir);
  expect(await screen.findByRole('button', { name: es.leave.leave })).toBeDisabled();
  await fireEvent.press(screen.getByRole('checkbox', { name: 'Caro' }));
  await press(es.leave.leave);
  expect(jest.mocked(leaveHousehold).mock.calls[0]?.[0]).toEqual({ successors: ['caro'], archive: true });
});

test('si ya hay otro administrador, no pide sucesor', async () => {
  household([ana, { ...beto, role: 'admin' }]);
  await renderScreen(Salir);
  await press(es.leave.leave);
  expect(jest.mocked(leaveHousehold).mock.calls[0]?.[0]).toEqual({ successors: [], archive: true });
});

test('con alguien a cargo, explica qué falta', async () => {
  household([ana, beto, abuela]);
  await renderScreen(Salir);
  expect(await screen.findByText(es.members.blockers.has_wards)).toBeTruthy();
  expect(screen.queryByRole('button', { name: es.leave.leave })).toBeNull();
});

test('quien no administra ve cómo queda el reparto y sale sin mandarlo', async () => {
  jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: 'u3', retry: async () => {} });
  jest.mocked(fetchMembers).mockResolvedValue({
    name: 'Casa', basis: 'percentage', splitVersion: 1,
    members: [{ ...ana, weight: 50 }, { ...beto, weight: 30 }, { ...caro, weight: 20 }],
  });
  await renderScreen(Salir);
  expect(await screen.findByText(es.leave.shareGoesTo)).toBeTruthy();
  expect(screen.getByText('Ana: 62,5 %')).toBeTruthy();
  await press(es.leave.leave);
  expect(jest.mocked(leaveHousehold).mock.calls[0]?.[0]).toEqual({ successors: [], archive: true });
});

test('si no puede salir por una regla, dice cuál', async () => {
  jest.mocked(leaveHousehold).mockRejectedValue(new ApiError('rule', { reason: 'needs_admin' }));
  household([ana, { ...beto, role: 'admin' }]);
  await renderScreen(Salir);
  await press(es.leave.leave);
  expect(await screen.findByText(es.errors.reasons.needs_admin)).toBeTruthy();
});
