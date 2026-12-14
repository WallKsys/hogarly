import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import Miembro from '../../../app/configuracion/miembro/[id]';
import Miembros from '../../../app/configuracion/miembros';
import Reparto from '../../../app/configuracion/reparto';
import type { Member } from '@/domain/permissions';
import { useSession } from '@/features/auth/SessionProvider';
import {
  addUnconnectedMember, deactivateMember, enableFund, fetchMemberResources, fetchMembers, setHouseholdSplit, updateMember,
} from '@/features/members/api';
import { fetchSettlement, setSettlement } from '@/features/household/settlement';
import { es } from '@/i18n/es';
import { ApiError } from '@/lib/api';
import { readBehindInfo } from '@/test/info';
import { renderScreen } from '@/test/renderScreen';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/members/api', () => ({
  ...jest.requireActual('@/features/members/api'),
  fetchMembers: jest.fn(), addUnconnectedMember: jest.fn(), updateMember: jest.fn(), setHouseholdSplit: jest.fn(),
  deactivateMember: jest.fn(), enableFund: jest.fn(), fetchMemberResources: jest.fn(),
}));

jest.mock('@/features/household/settlement', () => ({
  ...jest.requireActual('@/features/household/settlement'), fetchSettlement: jest.fn(), setSettlement: jest.fn(),
}));

const ana: Member = { id: 'ana', name: 'Ana', kind: 'person', userId: 'u1', role: 'admin', guardianId: null, weight: 60 };
const beto: Member = { id: 'beto', name: 'Beto', kind: 'person', userId: 'u2', role: 'member', guardianId: null, weight: 40 };
const abuela: Member = { id: 'abuela', name: 'Abuela', kind: 'person', userId: null, role: 'member', guardianId: 'ana', weight: 0 };
const household = (members: Member[], basis: 'equal' | 'percentage' = 'percentage') =>
  jest.mocked(fetchMembers).mockResolvedValue({ name: 'Casa', basis, splitVersion: 1, members });
const asUser = (userId: string) => jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId, retry: async () => {} });
const press = async (name: string) => fireEvent.press(await screen.findByRole('button', { name }));
const openMember = (id: string) => renderScreen(Miembros, { 'miembro/[id]': Miembro }, `/miembro/${id}`);

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  asUser('u1');
  household([ana, beto, abuela]);
  jest.mocked(fetchMemberResources).mockResolvedValue([]);
  jest.mocked(fetchSettlement).mockResolvedValue(true);
  jest.mocked(setHouseholdSplit).mockResolvedValue({ version: 2 });
  for (const write of [setSettlement, addUnconnectedMember, updateMember, deactivateMember, enableFund]) {
    jest.mocked(write as () => Promise<void>).mockResolvedValue();
  }
});

test('la lista muestra roles y responsables, y se agrega a alguien sin la app', async () => {
  await renderScreen(Miembros);
  expect(await screen.findByText(es.members.guardedBy('Ana'))).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText(es.members.newName), 'Nene');
  await press(es.onboarding.addMember);
  expect(jest.mocked(addUnconnectedMember).mock.calls[0]?.[0]).toEqual({ name: 'Nene', guardianId: 'ana' });
});

test('un miembro común ve la lista y no puede cambiarla', async () => {
  asUser('u2');
  await renderScreen(Miembros);
  expect(await screen.findByText('Abuela')).toBeTruthy();
  expect(screen.queryByRole('button', { name: es.onboarding.addMember })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Abuela' })).toBeNull();
});

test('el último administrador no muestra "Quitar rol"', async () => {
  await openMember('ana');
  expect(await screen.findByLabelText(es.onboarding.memberName)).toBeTruthy();
  expect(screen.queryByRole('button', { name: es.members.dropAdmin })).toBeNull();
});

test('con dos administradores sí, y lo manda', async () => {
  household([ana, { ...beto, role: 'admin' }]);
  await openMember('beto');
  await press(es.members.dropAdmin);
  expect(jest.mocked(updateMember).mock.calls[0]?.[0]).toEqual({ id: 'beto', role: 'member' });
});

test('tener parte en el reparto no impide sacar a alguien', async () => {
  await openMember('beto');
  expect(await screen.findByRole('button', { name: es.members.remove })).toBeTruthy();
});

test('antes de sacar a alguien muestra lo que se archiva y pide confirmar', async () => {
  jest.mocked(fetchMemberResources).mockResolvedValue([{ id: 'p1', name: 'Banco', usedBy: ['Ana'] }]);
  household([{ ...ana, weight: 100 }, { ...beto, weight: 0 }]);
  await openMember('beto');
  await press(es.members.remove);
  expect(await screen.findByText(/Banco/)).toBeTruthy();
  expect(screen.getByText(es.members.usedBy('Ana'))).toBeTruthy();
  expect(deactivateMember).not.toHaveBeenCalled();
  await press(es.members.confirmRemove);
  expect(jest.mocked(deactivateMember).mock.calls[0]?.[0]).toEqual({ id: 'beto', guardianId: 'ana', archive: true });
});

test('si no se pudieron leer sus recursos, no deja confirmar', async () => {
  jest.mocked(fetchMemberResources).mockRejectedValue(new Error('Network request failed'));
  household([{ ...ana, weight: 100 }, { ...beto, weight: 0 }]);
  await openMember('beto');
  await press(es.members.remove);
  expect(await screen.findByRole('button', { name: es.offline.retry })).toBeTruthy();
  expect(screen.queryByRole('button', { name: es.members.confirmRemove })).toBeNull();
});

test('Reparto: que lo cargado no cambia está detrás de la i', async () => {
  household([ana, beto]);
  await renderScreen(Reparto);
  await readBehindInfo(es.info.split, es.settings.splitHelp);
});

test('el reparto no se guarda con 60/30 y sí con 60/40', async () => {
  household([ana, beto]);
  await renderScreen(Reparto);
  await fireEvent.changeText(await screen.findByLabelText('Beto %'), '30');
  expect(screen.getByRole('button', { name: es.settings.save })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText('Beto %'), '40');
  await press(es.settings.save);
  expect(jest.mocked(setHouseholdSplit).mock.calls[0]?.[0]).toEqual({
    basis: 'percentage', values: [{ memberId: 'ana', value: 6000 }, { memberId: 'beto', value: 4000 }], version: 1,
  });
});

test('si alguien cambió el reparto, lo dice, muestra los valores nuevos y guarda con su versión', async () => {
  jest.mocked(fetchMembers).mockResolvedValue({ name: 'Casa', basis: 'percentage', splitVersion: 7, members: [ana, beto] });
  jest.mocked(setHouseholdSplit).mockRejectedValueOnce(new ApiError('stale'));
  await renderScreen(Reparto);
  await screen.findByLabelText('Beto %');
  // Mientras tanto, otro celular lo pasó a 50/50.
  jest.mocked(fetchMembers).mockResolvedValue({
    name: 'Casa', basis: 'percentage', splitVersion: 8, members: [{ ...ana, weight: 50 }, { ...beto, weight: 50 }],
  });
  await press(es.settings.save);
  expect(jest.mocked(setHouseholdSplit).mock.calls[0]?.[0]).toMatchObject({ version: 7 });
  expect(await screen.findByText(es.errors.stale)).toBeTruthy();
  expect(await screen.findAllByDisplayValue('50')).toHaveLength(2);
  expect(screen.getByLabelText('Beto %').props.value).toBe('50');
  await press(es.settings.save);
  expect(jest.mocked(setHouseholdSplit).mock.calls[1]?.[0]).toEqual({
    basis: 'percentage', values: [{ memberId: 'ana', value: 5000 }, { memberId: 'beto', value: 5000 }], version: 8,
  });
});

test('editar manda solo lo que corresponde: el responsable, solo de alguien sin la app', async () => {
  await openMember('abuela');
  await fireEvent.changeText(await screen.findByLabelText(es.onboarding.memberName), 'Abu');
  await press(es.settings.save);
  expect(jest.mocked(updateMember).mock.calls[0]?.[0]).toEqual({ id: 'abuela', name: 'Abu' });
});

test('un registrado se guarda sin responsable', async () => {
  await openMember('beto');
  await fireEvent.changeText(await screen.findByLabelText(es.onboarding.memberName), 'Betito');
  await press(es.settings.save);
  expect(jest.mocked(updateMember).mock.calls[0]?.[0]).toEqual({ id: 'beto', name: 'Betito' });
});

test('guardar sin cambios no manda nada', async () => {
  await openMember('abuela');
  await press(es.settings.save);
  expect(updateMember).not.toHaveBeenCalled();
});

test('sacar a alguien con parte manda el reparto editado en el mismo paso', async () => {
  household([{ ...ana, weight: 50 }, { ...beto, weight: 30 }, { ...abuela, weight: 20 }]);
  await openMember('abuela');
  await press(es.members.remove);
  expect(await screen.findByText(es.members.shareGoesTo)).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Ana %'), '60');
  expect(screen.getByRole('button', { name: es.members.confirmRemove })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText('Beto %'), '40');
  await press(es.members.confirmRemove);
  expect(jest.mocked(deactivateMember).mock.calls[0]?.[0]).toEqual({
    id: 'abuela', guardianId: 'ana', archive: true,
    split: { values: [{ memberId: 'ana', value: 6000 }, { memberId: 'beto', value: 4000 }], version: 1 },
  });
});

test('guardar el reparto no avisa por el cambio propio', async () => {
  household([ana, beto]);
  await renderScreen(Reparto);
  await screen.findByLabelText('Beto %');
  jest.mocked(fetchMembers).mockResolvedValue({ name: 'Casa', basis: 'percentage', splitVersion: 2, members: [ana, beto] });
  // Mientras algo más se sigue releyendo, la pantalla queda a la vista con la versión nueva.
  jest.mocked(fetchSettlement).mockReturnValue(new Promise(() => {}));
  const before = jest.mocked(fetchMembers).mock.calls.length;
  await press(es.settings.save);
  await waitFor(() => expect(jest.mocked(fetchMembers).mock.calls.length).toBeGreaterThan(before));
  await act(async () => { await jest.advanceTimersByTimeAsync(100); });
  expect(screen.queryByText(es.errors.stale)).toBeNull();
});

test('una persona sola no elige reparto, pero puede apagar los saldos', async () => {
  household([{ ...ana, weight: 1 }], 'equal');
  await renderScreen(Reparto);
  expect(await screen.findByText(es.split.alone)).toBeTruthy();
  await fireEvent.press(await screen.findByRole('radio', { name: es.settings.off }));
  expect(jest.mocked(setSettlement).mock.calls[0]?.[0]).toBe(false);
});

test('si falla apagar los saldos, se avisa', async () => {
  jest.mocked(setSettlement).mockRejectedValue(new Error('Network request failed'));
  await renderScreen(Reparto);
  await fireEvent.press(await screen.findByRole('radio', { name: es.settings.off }));
  expect(await screen.findByText(es.settings.failed)).toBeTruthy();
});

test('un miembro repetido se explica, y si falla se relee la lista', async () => {
  jest.mocked(addUnconnectedMember).mockRejectedValue(new ApiError('already_exists'));
  await renderScreen(Miembros);
  await fireEvent.changeText(await screen.findByLabelText(es.members.newName), 'Abuela');
  const before = jest.mocked(fetchMembers).mock.calls.length;
  await press(es.onboarding.addMember);
  expect(await screen.findByText(es.errors.already_exists)).toBeTruthy();
  expect(screen.getByLabelText(es.members.newName).props.value).toBe('Abuela');
  expect(jest.mocked(fetchMembers).mock.calls.length).toBeGreaterThan(before);
});

test('guardar sin haber tocado el nombre no pisa el que otro cambió mientras tanto', async () => {
  await openMember('beto');
  await screen.findByLabelText(es.onboarding.memberName);
  // Otro celular le cambia el nombre; la pantalla se relee por el cambio de rol propio.
  household([ana, { ...beto, name: 'Roberto' }, abuela]);
  await press(es.members.makeAdmin);
  await screen.findAllByText('Roberto');
  await press(es.settings.save);
  expect(jest.mocked(updateMember).mock.calls.map((c) => c[0])).toEqual([{ id: 'beto', role: 'admin' }]);
});

test('si el cambio propio llega antes que la respuesta del guardado, no se avisa', async () => {
  household([ana, beto]);
  jest.mocked(setHouseholdSplit).mockReturnValue(new Promise(() => {}));
  await renderScreen(Reparto);
  await screen.findByLabelText('Beto %');
  await press(es.settings.save);
  jest.mocked(fetchMembers).mockResolvedValue({ name: 'Casa', basis: 'percentage', splitVersion: 2, members: [ana, beto] });
  const before = jest.mocked(fetchMembers).mock.calls.length;
  await fireEvent.press(await screen.findByRole('radio', { name: es.settings.off }));
  await waitFor(() => expect(jest.mocked(fetchMembers).mock.calls.length).toBeGreaterThan(before));
  await act(async () => { await jest.advanceTimersByTimeAsync(100); });
  expect(screen.queryByText(es.errors.stale)).toBeNull();
});

test('un miembro que ya no está lo dice y deja volver', async () => {
  await openMember('no-esta');
  expect(await screen.findByText(es.members.unavailable)).toBeTruthy();
  expect(screen.getAllByRole('button', { name: es.nav.back })).toHaveLength(2);
});
