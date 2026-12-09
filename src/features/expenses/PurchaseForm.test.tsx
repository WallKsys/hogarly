import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import Carga from '../../../app/carga/index';
import type { Member } from '@/domain/permissions';
import { useSession } from '@/features/auth/SessionProvider';
import { createPurchase, fetchHouseholdInfo } from '@/features/expenses/api';
import { fetchCategories } from '@/features/household/categories';
import { fetchMembers } from '@/features/members/api';
import { fetchMethods, type Method } from '@/features/payment-methods/api';
import { es } from '@/i18n/es';
import { ApiError } from '@/lib/api';
import { renderScreen } from '@/test/renderScreen';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/members/api', () => ({ ...jest.requireActual('@/features/members/api'), fetchMembers: jest.fn() }));
jest.mock('@/features/household/categories', () => ({ ...jest.requireActual('@/features/household/categories'), fetchCategories: jest.fn() }));
jest.mock('@/features/payment-methods/api', () => ({ ...jest.requireActual('@/features/payment-methods/api'), fetchMethods: jest.fn() }));
jest.mock('@/features/expenses/api', () => ({ ...jest.requireActual('@/features/expenses/api'), fetchHouseholdInfo: jest.fn(), createPurchase: jest.fn() }));

const ana: Member = { id: 'ana', name: 'Ana', kind: 'person', userId: 'u1', role: 'admin', guardianId: null, weight: 1 };
const beto: Member = { ...ana, id: 'beto', name: 'Beto', userId: 'u2', role: 'member' };
const cash: Method = {
  id: 'cash', name: 'Efectivo', payerId: null, splitMode: 'household_rule', assignedId: null, installments: false,
  closing: null, due: null, hasStatements: false, cards: [], version: 1,
};
const visa: Method = {
  id: 'visa', name: 'Visa', payerId: 'ana', splitMode: 'household_rule', assignedId: null, installments: true,
  closing: { kind: 'day_of_month', day: 20 }, due: { kind: 'day_of_month', day: 5 }, hasStatements: true, cards: [], version: 1,
};
const suyo: Method = { ...cash, id: 'suyo', name: 'De Beto', splitMode: 'assigned_to_member', assignedId: 'beto' };
const pregunta: Method = { ...cash, id: 'pregunta', name: 'Pregunta', splitMode: 'ask_always' };

const type = async (label: string, text: string) => fireEvent.changeText(await screen.findByLabelText(label), text);
const choose = async (name: string) => fireEvent.press(await screen.findByRole('radio', { name }));
const save = async () => fireEvent.press(await screen.findByRole('button', { name: es.expenses.save }));
const sent = () => jest.mocked(createPurchase).mock.calls[0]?.[0];

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: 'u1', retry: async () => {} });
  jest.mocked(fetchMembers).mockResolvedValue({ name: 'Casa', basis: 'equal', splitVersion: 1, members: [ana, beto] });
  jest.mocked(fetchCategories).mockResolvedValue([{ id: 'comida', name: 'Comida' }, { id: 'casa', name: 'Casa' }]);
  jest.mocked(fetchMethods).mockResolvedValue([cash, visa, suyo, pregunta]);
  jest.mocked(fetchHouseholdInfo).mockResolvedValue({
    currencyCode: 'ARS', exponent: 2, today: '2026-12-03', period: { startsOn: '2026-11-25', endsOn: '2026-12-24' },
  });
  jest.mocked(createPurchase).mockResolvedValue({ purchaseId: 'p', version: 1, countsIn: { startsOn: '2026-11-25', endsOn: '2026-12-24' } });
});

test('una compra común en efectivo: monto, concepto y guardar', async () => {
  await renderScreen(Carga);
  await type(es.expenses.amount, '1.250,50');
  await type(es.expenses.concept, 'Verdulería');
  await save();
  await waitFor(() => expect(createPurchase).toHaveBeenCalledTimes(1));
  expect(sent()).toMatchObject({
    purchasedOn: '2026-12-03', methodId: 'cash', categoryId: 'comida', concept: 'Verdulería',
    amount: { kind: 'total', minor: 125050 }, split: { scope: 'common' },
  });
  expect(sent()?.installments).toBeUndefined();
});

test('el botón espera un monto válido', async () => {
  await renderScreen(Carga);
  const button = await screen.findByRole('button', { name: es.expenses.save });
  expect(button).toBeDisabled();
  await type(es.expenses.amount, '0');
  expect(button).toBeDisabled();
  await type(es.expenses.amount, '10');
  expect(button).toBeEnabled();
});

test('con un medio con cuotas se ven los montos de cada una (33,33 + 33,33 + 33,34)', async () => {
  await renderScreen(Carga);
  await choose('Visa');
  await type(es.expenses.amount, '100');
  await type(es.expenses.installments, '3');
  expect(await screen.findByText(es.expenses.preview(3, '33,33 · 33,33 · 33,34'))).toBeTruthy();
  await save();
  await waitFor(() => expect(createPurchase).toHaveBeenCalled());
  expect(sent()).toMatchObject({ methodId: 'visa', amount: { kind: 'total', minor: 10000 }, installments: { count: 3, first: 1 } });
});

test('un total que no alcanza para un centavo por cuota no deja guardar', async () => {
  await renderScreen(Carga);
  await choose('Visa');
  await type(es.expenses.amount, '0,05');
  await type(es.expenses.installments, '12');
  expect(await screen.findByRole('button', { name: es.expenses.save })).toBeDisabled();
  expect(await screen.findByText(es.errors.reasons.amount_too_small)).toBeTruthy();
});

test('un medio que no permite cuotas no muestra esa fila', async () => {
  await renderScreen(Carga);
  expect(await screen.findByLabelText(es.expenses.amount)).toBeTruthy();
  expect(screen.queryByLabelText(es.expenses.installments)).toBeNull();
});

test('un medio de una persona fija trae a esa persona', async () => {
  await renderScreen(Carga);
  await choose('De Beto');
  await type(es.expenses.amount, '10');
  await save();
  await waitFor(() => expect(createPurchase).toHaveBeenCalled());
  expect(sent()).toMatchObject({ split: { scope: 'personal', memberId: 'beto' } });
});

test('un medio que pregunta no deja guardar hasta elegir el reparto', async () => {
  await renderScreen(Carga);
  await choose('Pregunta');
  await type(es.expenses.amount, '10');
  const button = await screen.findByRole('button', { name: es.expenses.save });
  expect(button).toBeDisabled();
  await choose(es.expenses.common);
  expect(button).toBeEnabled();
});

test('algunas personas: porcentajes que no suman 100 no dejan guardar', async () => {
  await renderScreen(Carga);
  await type(es.expenses.amount, '10');
  await choose(es.expenses.partial);
  await choose(es.split.percentage);
  const button = await screen.findByRole('button', { name: es.expenses.save });
  expect(button).toBeDisabled();
});

test('una fecha futura no deja guardar; ayer sí', async () => {
  await renderScreen(Carga);
  await type(es.expenses.amount, '10');
  await choose(es.expenses.otherDate);
  await type(es.expenses.dateText, '04/12/2026');
  const button = await screen.findByRole('button', { name: es.expenses.save });
  expect(button).toBeDisabled();
  expect(await screen.findByText(es.expenses.futureDate)).toBeTruthy();
  await choose(es.expenses.yesterday);
  expect(button).toBeEnabled();
  await save();
  await waitFor(() => expect(createPurchase).toHaveBeenCalled());
  expect(sent()?.purchasedOn).toBe('2026-12-02');
});

test('una fecha de un período anterior avisa antes de guardar', async () => {
  await renderScreen(Carga);
  await choose(es.expenses.otherDate);
  await type(es.expenses.dateText, '10/11/2026');
  expect(await screen.findByText(es.expenses.pastPeriod)).toBeTruthy();
});

test('al guardar dice en qué período cuenta', async () => {
  await renderScreen(Carga);
  await type(es.expenses.amount, '10');
  await save();
  expect(await screen.findByText(es.expenses.countsIn('25 nov 2026', '24 dic 2026'))).toBeTruthy();
});

test('al reintentar tras un error se manda el mismo id', async () => {
  jest.mocked(createPurchase).mockRejectedValueOnce(new ApiError('unexpected'));
  await renderScreen(Carga);
  await type(es.expenses.amount, '10');
  await save();
  await waitFor(() => expect(createPurchase).toHaveBeenCalledTimes(1));
  await save();
  await waitFor(() => expect(createPurchase).toHaveBeenCalledTimes(2));
  expect(jest.mocked(createPurchase).mock.calls[1]![0].id).toBe(jest.mocked(createPurchase).mock.calls[0]![0].id);
});

test('un medio con pagador muestra quién paga y no pregunta', async () => {
  await renderScreen(Carga);
  await choose('Visa');
  expect(await screen.findByText(es.expenses.paidByMethod('Ana'))).toBeTruthy();
});
