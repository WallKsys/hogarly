import { fireEvent, screen } from '@testing-library/react-native';
import Medio from '../../../app/configuracion/medio/[id]';
import Medios from '../../../app/configuracion/medios';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchPeriodSettings } from '@/features/household/period';
import { fetchMembers } from '@/features/members/api';
import type { Member } from '@/features/members/members';
import { archiveCard, archiveMethod, fetchMethods, saveCard, saveMethod, type Method } from '@/features/payment-methods/api';
import { es } from '@/i18n/es';
import { renderScreen } from '@/test/renderScreen';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/members/api', () => ({ ...jest.requireActual('@/features/members/api'), fetchMembers: jest.fn() }));
jest.mock('@/features/household/period', () => ({ ...jest.requireActual('@/features/household/period'), fetchPeriodSettings: jest.fn() }));
jest.mock('@/features/payment-methods/api', () => ({
  ...jest.requireActual('@/features/payment-methods/api'),
  fetchMethods: jest.fn(), saveMethod: jest.fn(), saveCard: jest.fn(), archiveMethod: jest.fn(), archiveCard: jest.fn(),
}));

jest.mock('@/features/payment-methods/statements', () => ({
  ...jest.requireActual('@/features/payment-methods/statements'),
  fetchStatements: jest.fn(async () => []),
}));

const ana: Member = { id: 'ana', name: 'Ana', kind: 'person', userId: 'u1', role: 'admin', guardianId: null, weight: 1 };
const beto: Member = { ...ana, id: 'beto', name: 'Beto', userId: 'u2', role: 'member' };
const pozo: Member = { ...beto, id: 'pozo', name: 'Pozo', kind: 'fund', userId: null, guardianId: 'ana', weight: 0 };
const visa: Method = {
  id: 'visa', name: 'Visa', payerId: 'ana', splitMode: 'household_rule', assignedId: null, installments: true,
  closing: { kind: 'day_of_month', day: 20 }, due: { kind: 'day_of_month', day: 5 }, hasStatements: true, cards: [],
};
const press = async (name: string) => fireEvent.press(await screen.findByRole('button', { name }));
const choose = async (name: string, index = 0) => {
  const options = await screen.findAllByRole('radio', { name });
  await fireEvent.press(options[index]!);
};
const openMethod = (id: string) => renderScreen(Medios, { 'medio/[id]': Medio }, `/medio/${id}`);
const asRole = (role: 'admin' | 'member') =>
  jest.mocked(fetchMembers).mockResolvedValue({ name: 'Casa', basis: 'equal', members: [{ ...ana, role }, beto, pozo] });

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: 'u1', retry: async () => {} });
  asRole('admin');
  jest.mocked(fetchPeriodSettings).mockResolvedValue({ rule: { kind: 'day_of_month', day: 25 }, today: '2026-12-02', currentEndsOn: '2026-12-24' });
  jest.mocked(fetchMethods).mockResolvedValue([visa]);
  jest.mocked(saveMethod).mockResolvedValue('nuevo');
  jest.mocked(saveCard).mockResolvedValue();
  jest.mocked(archiveMethod).mockResolvedValue();
  jest.mocked(archiveCard).mockResolvedValue();
});

test('la lista muestra quién paga', async () => {
  await renderScreen(Medios);
  expect(await screen.findByText(es.methods.paidBy('Ana'))).toBeTruthy();
});

test('un medio nuevo sin cierre se guarda con lo elegido', async () => {
  await openMethod('nuevo');
  await fireEvent.changeText(await screen.findByLabelText(es.methods.name), 'Débito');
  await choose('Beto');
  await choose(es.methods.askAlways);
  await press(es.settings.save);
  expect(jest.mocked(saveMethod).mock.calls[0]?.[0]).toEqual({
    id: null, name: 'Débito', payerId: 'beto', splitMode: 'ask_always', assignedId: null, installments: false,
    closing: null, due: null, firstClosesOn: null, firstCycleOffset: null,
  });
});

test('con cierre propone la primera fecha y el período', async () => {
  await openMethod('nuevo');
  await fireEvent.changeText(await screen.findByLabelText(es.methods.name), 'Visa 2');
  await choose('Ana');
  await choose(es.methods.withStatement);
  await choose('20', 0);
  await choose('5', 1);
  await choose(es.methods.nextPeriod);
  await press(es.settings.save);
  expect(jest.mocked(saveMethod).mock.calls[0]?.[0]).toMatchObject({
    closing: { kind: 'day_of_month', day: 20 }, due: { kind: 'day_of_month', day: 5 }, firstClosesOn: '2026-12-20', firstCycleOffset: 1,
  });
});

test('elegir "A mano" guarda {"kind":"manual"} y pide la fecha', async () => {
  await openMethod('nuevo');
  await fireEvent.changeText(await screen.findByLabelText(es.methods.name), 'Visa 2');
  await choose('Ana');
  await choose(es.methods.withStatement);
  await choose(es.dateRule.manual, 0);
  await choose(es.dateRule.manual, 1);
  expect(screen.getByRole('button', { name: es.settings.save })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText(es.methods.firstClosing), '17/12/2026');
  await press(es.settings.save);
  expect(jest.mocked(saveMethod).mock.calls[0]?.[0]).toMatchObject({
    closing: { kind: 'manual' }, due: { kind: 'manual' }, firstClosesOn: '2026-12-17', firstCycleOffset: 0,
  });
});

test('si paga quien carga, no hay cierre', async () => {
  await openMethod('nuevo');
  await screen.findByLabelText(es.methods.name);
  expect(screen.queryByRole('radio', { name: es.methods.withStatement })).toBeNull();
});

test('al editar uno con resúmenes no vuelve a pedir el primero', async () => {
  await openMethod('visa');
  await fireEvent.changeText(await screen.findByLabelText(es.methods.name), 'Visa Oro');
  expect(screen.queryByLabelText(es.methods.firstClosing)).toBeNull();
  await press(es.settings.save);
  expect(jest.mocked(saveMethod).mock.calls[0]?.[0]).toMatchObject({ id: 'visa', name: 'Visa Oro', firstClosesOn: null, firstCycleOffset: null });
});

test('agrega una tarjeta y archiva con confirmación', async () => {
  await openMethod('visa');
  await fireEvent.changeText(await screen.findByLabelText(es.methods.cardLabel), 'Adicional');
  await choose('Beto', 1);
  await press(es.methods.addCard);
  expect(jest.mocked(saveCard).mock.calls[0]?.[0]).toEqual({
    id: null, methodId: 'visa', holderId: 'beto', label: 'Adicional', splitMode: null, assignedId: null,
  });
  await press(es.methods.archive);
  expect(archiveMethod).not.toHaveBeenCalled();
  await press(es.methods.confirmArchive);
  expect(jest.mocked(archiveMethod).mock.calls[0]?.[0]).toBe('visa');
});

test('una primera fecha que ya pasó no se guarda', async () => {
  await openMethod('nuevo');
  await fireEvent.changeText(await screen.findByLabelText(es.methods.name), 'Visa 2');
  await choose('Ana');
  await choose(es.methods.withStatement);
  await choose(es.dateRule.manual, 0);
  await fireEvent.changeText(screen.getByLabelText(es.methods.firstClosing), '20/12/2025');
  expect(screen.getByRole('button', { name: es.settings.save })).toBeDisabled();
});

const extra = { id: 'c1', holderId: 'beto', label: 'Extra', splitMode: 'ask_always' as const, assignedId: null };

test('una tarjeta se abre, cambia de titular y conserva su reparto', async () => {
  jest.mocked(fetchMethods).mockResolvedValue([{ ...visa, cards: [extra] }]);
  await openMethod('visa');
  await press('Extra');
  await choose('Ana', 1);
  await fireEvent.changeText(screen.getAllByLabelText(es.methods.cardLabel)[0]!, 'De Ana');
  await press(es.methods.saveCard);
  expect(jest.mocked(saveCard).mock.calls[0]?.[0]).toEqual({
    id: 'c1', methodId: 'visa', holderId: 'ana', label: 'De Ana', splitMode: 'ask_always', assignedId: null,
  });
});

test('una tarjeta se archiva con confirmación', async () => {
  jest.mocked(fetchMethods).mockResolvedValue([{ ...visa, cards: [extra] }]);
  await openMethod('visa');
  await press('Extra');
  await press(es.methods.archiveCard);
  expect(archiveCard).not.toHaveBeenCalled();
  await press(es.methods.confirmArchive);
  expect(jest.mocked(archiveCard).mock.calls[0]?.[0]).toBe('c1');
});

test('un medio repetido se explica y no se pierde lo escrito', async () => {
  jest.mocked(saveMethod).mockRejectedValue({ code: '23505' });
  await openMethod('nuevo');
  await fireEvent.changeText(await screen.findByLabelText(es.methods.name), 'Visa');
  await press(es.settings.save);
  expect(await screen.findByText(es.settings.repeated)).toBeTruthy();
  expect(screen.getByLabelText(es.methods.name).props.value).toBe('Visa');
});

test('un miembro común ve los medios y no los cambia', async () => {
  asRole('member');
  await renderScreen(Medios);
  expect(await screen.findByText('Visa')).toBeTruthy();
  expect(screen.queryByRole('button', { name: es.methods.add })).toBeNull();
});
