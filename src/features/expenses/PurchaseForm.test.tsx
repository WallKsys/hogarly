import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import Carga from '../../../app/carga/index';
import type { Member } from '@/domain/permissions';
import { useSession } from '@/features/auth/SessionProvider';
import {
  createPurchase, createRefund, fetchHouseholdInfo, fetchLinkable, fetchPurchase, fetchRefundsOf, type Expense,
} from '@/features/expenses/api';
import { fetchCategories, saveCategory } from '@/features/household/categories';
import { fetchMembers } from '@/features/members/api';
import { fetchMethods, type Method } from '@/features/payment-methods/api';
import { es } from '@/i18n/es';
import { formatDate } from '@/i18n/format';
import { ApiError } from '@/lib/api';
import { openRow, pick, pickDay } from '@/test/form';
import { readInScreenHelp } from '@/test/info';
import { renderScreen } from '@/test/renderScreen';
import { fromDate } from '@/ui/calendarDate';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/members/api', () => ({ ...jest.requireActual('@/features/members/api'), fetchMembers: jest.fn() }));
jest.mock('@/features/household/categories', () => ({ ...jest.requireActual('@/features/household/categories'), fetchCategories: jest.fn(), saveCategory: jest.fn() }));
jest.mock('@/features/payment-methods/api', () => ({ ...jest.requireActual('@/features/payment-methods/api'), fetchMethods: jest.fn() }));
jest.mock('@/features/expenses/api', () => ({ ...jest.requireActual('@/features/expenses/api'), fetchHouseholdInfo: jest.fn(), createPurchase: jest.fn(),
  createRefund: jest.fn(), fetchLinkable: jest.fn(), fetchPurchase: jest.fn(), fetchRefundsOf: jest.fn(),
}));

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

const original = (over: Partial<Expense>): Expense => ({
  currencyCode: 'ARS',
  id: 't', purchaseId: 'p1', concept: 'Verdulería', categoryId: 'casa', categoryName: 'Casa', methodId: 'suyo', methodName: 'De Beto',
  amountMinor: 10000, purchasedOn: '2026-12-02', installmentNumber: 1, installmentCount: 1, scope: 'common', visibility: 'open',
  paidById: 'beto', createdById: 'ana', cycleId: 'cy1', shares: [], version: 1, shifted: false, isRefund: false, refundOfId: null, ...over,
});
const verduleria = original({});
const vieja = original({ id: 'v', purchaseId: 'p2', concept: 'Verdulería de verano', purchasedOn: '2026-06-01' });
const reciente = original({ id: 'r', purchaseId: 'p3', concept: 'Heladera', categoryName: 'Hogar' });

const type = async (label: string, text: string) => fireEvent.changeText(await screen.findByLabelText(label), text);
const choose = async (name: string | RegExp) => fireEvent.press(await screen.findByRole('radio', { name }));
const press = async (name: string) => fireEvent.press(await screen.findByRole('button', { name }));
/** El botón de guardar dice qué guarda. */
const SAVE = new RegExp(`^(${es.expenses.saveExpense}|${es.expenses.saveRefund})$`);
const save = async () => fireEvent.press(await screen.findByRole('button', { name: SAVE }));
const writeConcept = async (text: string) => { await press(es.expenses.addConcept); await type(es.expenses.concept, text); };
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
  jest.mocked(createRefund).mockResolvedValue({ purchaseId: 'r', version: 1, countsIn: { startsOn: '2026-11-25', endsOn: '2026-12-24' } });
  jest.mocked(fetchLinkable).mockImplementation(async (text) => (text === 'verd' ? [verduleria, vieja] : [reciente]));
  jest.mocked(fetchPurchase).mockResolvedValue([verduleria]);
  jest.mocked(fetchRefundsOf).mockResolvedValue([]);
});

test('una compra común en efectivo: monto, concepto y guardar', async () => {
  await renderScreen(Carga);
  await type(es.expenses.amount, '1.250,50');
  await writeConcept('Verdulería');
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
  const button = await screen.findByRole('button', { name: SAVE });
  expect(button).toBeDisabled();
  await type(es.expenses.amount, '0');
  expect(button).toBeDisabled();
  await type(es.expenses.amount, '10');
  expect(button).toBeEnabled();
});

test('con un medio con cuotas se ven los montos de cada una (33,33 + 33,33 + 33,34)', async () => {
  await renderScreen(Carga);
  await pick(es.expenses.paidWith, 'Visa');
  await type(es.expenses.amount, '100');
  await openRow(es.expenses.installments);
  await type(es.expenses.installments, '3');
  expect(await screen.findByText(es.expenses.preview(3, '33,33 · 33,33 · 33,34'))).toBeTruthy();
  await save();
  await waitFor(() => expect(createPurchase).toHaveBeenCalled());
  expect(sent()).toMatchObject({ methodId: 'visa', amount: { kind: 'total', minor: 10000 }, installments: { count: 3, first: 1 } });
});

test('si se empieza por una cuota del medio, la fila lo dice', async () => {
  await renderScreen(Carga);
  await pick(es.expenses.paidWith, 'Visa');
  await type(es.expenses.amount, '100');
  await openRow(es.expenses.installments);
  await type(es.expenses.installments, '6');
  await type(es.expenses.firstInstallment, '3');
  expect(await screen.findByRole('button', { name: `${es.expenses.installments}: ${es.expenses.installmentsFrom(6, 3)}` })).toBeTruthy();
});

test('un total que no alcanza para un centavo por cuota no deja guardar', async () => {
  await renderScreen(Carga);
  await pick(es.expenses.paidWith, 'Visa');
  await type(es.expenses.amount, '0,05');
  await openRow(es.expenses.installments);
  await type(es.expenses.installments, '12');
  expect(await screen.findByRole('button', { name: SAVE })).toBeDisabled();
  expect(await screen.findByText(es.errors.reasons.amount_too_small)).toBeTruthy();
});

test('un medio que no permite cuotas no muestra esa fila', async () => {
  await renderScreen(Carga);
  expect(await screen.findByLabelText(es.expenses.amount)).toBeTruthy();
  expect(screen.queryByRole('button', { name: new RegExp(`^${es.expenses.installments}:`) })).toBeNull();
});

test('un medio de una persona fija trae a esa persona', async () => {
  await renderScreen(Carga);
  await pick(es.expenses.paidWith, 'De Beto');
  await type(es.expenses.amount, '10');
  await save();
  await waitFor(() => expect(createPurchase).toHaveBeenCalled());
  expect(sent()).toMatchObject({ split: { scope: 'personal', memberId: 'beto' } });
});

test('un medio que pregunta no deja guardar hasta elegir el reparto', async () => {
  await renderScreen(Carga);
  await pick(es.expenses.paidWith, 'Pregunta');
  await type(es.expenses.amount, '10');
  const button = await screen.findByRole('button', { name: SAVE });
  expect(button).toBeDisabled();
  await pick(es.expenses.split, es.expenses.common);
  expect(button).toBeEnabled();
});

test('algunas personas: porcentajes que no suman 100 no dejan guardar', async () => {
  await renderScreen(Carga);
  await type(es.expenses.amount, '10');
  await pick(es.expenses.split, es.expenses.partial);
  await choose(es.split.percentage);
  const button = await screen.findByRole('button', { name: SAVE });
  expect(button).toBeDisabled();
});

test('el calendario no deja elegir días futuros; ayer se guarda', async () => {
  await renderScreen(Carga);
  await type(es.expenses.amount, '10');
  await pick(es.expenses.date, es.expenses.otherDate);
  expect(fromDate(screen.getByTestId('calendario').props.maximumDate)).toBe('2026-12-03');
  await fireEvent(screen.getByTestId('calendario'), 'dismiss');
  await pick(es.expenses.date, es.expenses.yesterday);
  await save();
  await waitFor(() => expect(createPurchase).toHaveBeenCalled());
  expect(sent()?.purchasedOn).toBe('2026-12-02');
});

test('una fecha de un período anterior avisa antes de guardar', async () => {
  await renderScreen(Carga);
  await pickDay('2026-11-10');
  expect(await screen.findByText(es.expenses.pastPeriod)).toBeTruthy();
});

test('al guardar vuelve solo, con un aviso que se va', async () => {
  await renderScreen(Carga);
  await type(es.expenses.amount, '10');
  await save();
  expect(await screen.findByText(es.expenses.saved)).toBeTruthy();
  expect(screen).toHavePathname('/');
  expect(screen.queryByRole('button', { name: es.expenses.done })).toBeNull();
  await act(async () => { await jest.advanceTimersByTimeAsync(5000); });
  expect(screen.queryByText(es.expenses.saved)).toBeNull();
});

test('si se sale mientras guarda, avisa igual y no retrocede otra pantalla más', async () => {
  let answer: () => void = () => {};
  jest.mocked(createPurchase).mockReturnValue(new Promise((resolve) => {
    answer = () => resolve({ purchaseId: 'p', version: 1, countsIn: { startsOn: '2026-11-25', endsOn: '2026-12-24' } });
  }));
  await renderScreen(() => null, { carga: Carga });
  await act(async () => router.push('/carga'));
  await type(es.expenses.amount, '10');
  await save();
  await press(es.nav.back);
  await act(async () => answer());
  expect(await screen.findByText(es.expenses.saved)).toBeTruthy();
  expect(screen).toHavePathname('/pantalla');
});

test('si cuenta en otro período, el aviso lo dice', async () => {
  jest.mocked(createPurchase).mockResolvedValue({ purchaseId: 'p', version: 1, countsIn: { startsOn: '2026-12-25', endsOn: '2027-01-24' } });
  await renderScreen(Carga);
  await type(es.expenses.amount, '10');
  await save();
  expect(await screen.findByText(es.expenses.savedIn(formatDate('2026-12-25'), formatDate('2027-01-24')))).toBeTruthy();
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
  await pick(es.expenses.paidWith, 'Visa');
  expect(await screen.findByText(es.expenses.paidByMethod('Ana'))).toBeTruthy();
});

const outsideScroll = (element: ReturnType<typeof screen.getByRole>) => {
  let node: typeof element | null = element;
  while (node && node.type !== 'RCTScrollView') node = node.parent;
  return node === null;
};
const inFooter = (name: string) => outsideScroll(screen.getByRole('button', { name }));
const row = (label: string, value: string) => screen.queryByRole('button', { name: `${label}: ${value}` });

test('el error al guardar se lee junto a Guardar, sin desplazar', async () => {
  jest.mocked(createPurchase).mockRejectedValueOnce(new ApiError('unexpected'));
  await renderScreen(Carga);
  await type(es.expenses.amount, '10');
  await save();
  expect(outsideScroll(await screen.findByText(es.errors.unexpected))).toBe(true);
});

test('tocar el medio ya elegido no saca la tarjeta adicional', async () => {
  const conTarjeta: Method = { ...visa, cards: [{ id: 'ad', holderId: 'beto', label: null, splitMode: null, assignedId: null, version: 1 }] };
  jest.mocked(fetchMethods).mockResolvedValue([cash, conTarjeta]);
  await renderScreen(Carga);
  await pick(es.expenses.paidWith, 'Visa');
  await choose('Beto');
  await openRow(es.expenses.paidWith);
  await choose('Visa');
  await press(es.nav.close);
  expect(row(es.expenses.paidWith, 'Visa · Beto')).toBeTruthy();
});

const conGatos = [{ id: 'comida', name: 'Comida' }, { id: 'casa', name: 'Casa' }, { id: 'gatos', name: 'Gatos' }];
const newCategory = async (name: string) => {
  await press(es.categories.new);
  await type(es.categories.name, name);
  await press(es.categories.add);
};

test('crear una categoría desde la carga la deja elegida, y el gasto va con ella', async () => {
  jest.mocked(saveCategory).mockResolvedValue('gatos');
  jest.mocked(fetchCategories).mockResolvedValueOnce(conGatos.slice(0, 2)).mockResolvedValue(conGatos);
  await renderScreen(Carga);
  await type(es.expenses.amount, '10');
  await newCategory('Gatos');
  expect(await screen.findByRole('radio', { name: 'Gatos' })).toBeChecked();
  expect(screen.queryByTestId('hoja')).toBeNull();
  expect(jest.mocked(saveCategory).mock.calls[0]?.[0]).toEqual({ id: null, name: 'Gatos' });
  await save();
  await waitFor(() => expect(createPurchase).toHaveBeenCalled());
  expect(sent()).toMatchObject({ categoryId: 'gatos', amount: { kind: 'total', minor: 1000 } });
});

test('si la lista no se puede releer, la categoría creada igual queda elegida', async () => {
  jest.mocked(saveCategory).mockResolvedValue('gatos');
  jest.mocked(fetchCategories).mockResolvedValueOnce(conGatos.slice(0, 2)).mockRejectedValue(new Error('sin señal'));
  await renderScreen(Carga);
  await screen.findByRole('radio', { name: 'Casa' });
  await newCategory('Gatos');
  expect(await screen.findByRole('radio', { name: 'Gatos' })).toBeChecked();
});

test('un nombre repetido se avisa en la hoja, que queda abierta', async () => {
  jest.mocked(saveCategory).mockRejectedValue(new ApiError('already_exists'));
  await renderScreen(Carga);
  await newCategory('Casa');
  expect(await screen.findByText(es.categories.repeated)).toBeTruthy();
  expect(screen.getByTestId('hoja')).toBeTruthy();
});

test('quien no administra el hogar no ve "Nueva"', async () => {
  jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: 'u2', retry: async () => {} });
  await renderScreen(Carga);
  await screen.findByRole('radio', { name: 'Casa' });
  expect(screen.queryByRole('button', { name: es.categories.new })).toBeNull();
});

test('un gasto común de hoy: monto, categoría y Guardar', async () => {
  await renderScreen(Carga);
  await type(es.expenses.amount, '10');
  await choose('Casa');
  expect(row(es.expenses.date, es.expenses.today)).toBeTruthy();
  expect(inFooter(es.expenses.saveExpense)).toBe(true);
  await save();
  await waitFor(() => expect(createPurchase).toHaveBeenCalled());
  expect(sent()).toEqual({
    id: expect.any(String), purchasedOn: '2026-12-03', methodId: 'cash', categoryId: 'casa', paidById: 'ana',
    amount: { kind: 'total', minor: 1000 }, split: { scope: 'common' }, currencyCode: 'ARS',
  });
});

test('cambiar de medio no arrastra cuotas ni pagador del anterior', async () => {
  await renderScreen(Carga);
  await type(es.expenses.amount, '10');
  await pick(es.expenses.paidBy, 'Beto');
  await pick(es.expenses.paidWith, 'Visa');
  await openRow(es.expenses.installments);
  await type(es.expenses.installments, '3');
  await press(es.expenses.done);
  expect(row(es.expenses.installments, es.expenses.installmentCount(3))).toBeTruthy();
  await pick(es.expenses.paidWith, 'Efectivo');
  expect(row(es.expenses.paidBy, 'Ana')).toBeTruthy();
  await pick(es.expenses.paidWith, 'Visa');
  expect(row(es.expenses.installments, es.expenses.noInstallments)).toBeTruthy();
  await pick(es.expenses.paidWith, 'Efectivo');
  await save();
  await waitFor(() => expect(createPurchase).toHaveBeenCalled());
  expect(sent()).toMatchObject({ methodId: 'cash', paidById: 'ana' });
  expect(sent()).not.toHaveProperty('installments');
});

test('la tarjeta adicional se elige en la hoja de medios y se manda', async () => {
  const conTarjeta: Method = { ...visa, cards: [{ id: 'ad', holderId: 'beto', label: null, splitMode: null, assignedId: null, version: 1 }] };
  jest.mocked(fetchMethods).mockResolvedValue([cash, conTarjeta]);
  await renderScreen(Carga);
  await type(es.expenses.amount, '10');
  await pick(es.expenses.paidWith, 'Visa');
  await choose('Beto');
  expect(row(es.expenses.paidWith, 'Visa · Beto')).toBeTruthy();
  await save();
  await waitFor(() => expect(createPurchase).toHaveBeenCalled());
  expect(sent()).toMatchObject({ methodId: 'visa', cardId: 'ad' });
});

test('las cuotas inválidas se avisan en la fila y Guardar queda apagado', async () => {
  await renderScreen(Carga);
  await type(es.expenses.amount, '10');
  await pick(es.expenses.paidWith, 'Visa');
  await openRow(es.expenses.installments);
  await type(es.expenses.installments, '121');
  await press(es.expenses.done);
  expect(screen.getByText(es.expenses.installmentsInvalid)).toBeTruthy();
  expect(screen.getByRole('button', { name: SAVE })).toBeDisabled();
});

test('un medio que pregunta muestra "Elegir" en Reparto', async () => {
  await renderScreen(Carga);
  await pick(es.expenses.paidWith, 'Pregunta');
  expect(row(es.expenses.split, es.expenses.choose)).toBeTruthy();
  expect(screen.getByText(es.expenses.chooseSplit)).toBeTruthy();
});

test('algo mal en el reparto se lee en la fila con la hoja cerrada', async () => {
  await renderScreen(Carga);
  await pick(es.expenses.split, es.expenses.partial);
  await choose(es.split.percentage);
  await press(es.expenses.done);
  expect(screen.getByRole('alert')).toHaveTextContent(es.split.invalid);
});

const noSignal = () => new ApiError('unexpected', { noSignal: true });
const stored = async () => JSON.parse((await AsyncStorage.getItem('hogarly-outbox:u1')) ?? '[]') as { id: string; status: string }[];

test('arriba van la flecha y el selector, sin título repetido ni "Cancelar"', async () => {
  await renderScreen(Carga);
  expect(await screen.findByRole('radio', { name: es.expenses.kindExpense })).toBeChecked();
  expect(screen.getByRole('button', { name: es.nav.back })).toBeTruthy();
  expect(screen.queryByRole('header', { name: es.expenses.add })).toBeNull();
  expect(screen.queryByRole('button', { name: es.expenses.cancel })).toBeNull();
  expect(await screen.findByRole('button', { name: es.expenses.saveExpense })).toBeTruthy();
  await choose(es.expenses.refund);
  expect(await screen.findByRole('button', { name: es.expenses.saveRefund })).toBeTruthy();
  expect(screen.queryByRole('button', { name: es.expenses.cancel })).toBeNull();
});

test('con el mismo selector se carga un fijo, sin "Cancelar", y volver a Gasto lo deja como estaba', async () => {
  await renderScreen(Carga);
  await choose(es.expenses.kindRecurring);
  expect(await screen.findByRole('button', { name: es.recurring.save })).toBeTruthy();
  expect(screen.getByRole('button', { name: es.nav.back })).toBeTruthy();
  expect(screen.queryByRole('button', { name: es.expenses.cancel })).toBeNull();
  await choose(es.expenses.kindExpense);
  expect(await screen.findByRole('button', { name: es.expenses.saveExpense })).toBeTruthy();
});

test('el concepto se abre con un botón, con el foco puesto, y viaja al guardar', async () => {
  await renderScreen(Carga);
  await type(es.expenses.amount, '10');
  expect(screen.queryByLabelText(es.expenses.concept)).toBeNull();
  await press(es.expenses.addConcept);
  expect(screen.getByLabelText(es.expenses.concept).props.autoFocus).toBe(true);
  await type(es.expenses.concept, 'Pan');
  await type(es.expenses.concept, '');
  await type(es.expenses.concept, 'Pan dulce');
  await save();
  await waitFor(() => expect(sent()).toMatchObject({ concept: 'Pan dulce' }));
});

test('"Pagado con" es un título, y la tarjeta dice el medio elegido y los demás', async () => {
  await renderScreen(Carga);
  expect(await screen.findByRole('header', { name: es.expenses.paidWith })).toBeTruthy();
  expect(row(es.expenses.paidWith, 'Efectivo')).toBeTruthy();
  expect(screen.getByText('Visa · De Beto · Pregunta')).toBeTruthy();
});

test('fecha, cuotas, pagó y reparto van en una sola tarjeta', async () => {
  await renderScreen(Carga);
  await pick(es.expenses.paidWith, 'Visa');
  const card = within(screen.getByTestId('datos'));
  for (const label of [es.expenses.date, es.expenses.installments, es.expenses.split]) {
    expect(card.getByRole('button', { name: new RegExp(`^${label}:`) })).toBeTruthy();
  }
  expect(card.getByText(es.expenses.paidByMethod('Ana'))).toBeTruthy();
});

describe('sin señal', () => {
  test('con señal, guardar muestra "Guardado." con el período donde cuenta', async () => {
    await renderScreen(Carga);
    await type(es.expenses.amount, '10');
    await save();
    expect(await screen.findByText(es.expenses.saved)).toBeTruthy();
    expect(await stored()).toEqual([]);
  });

  test('sin señal, la compra queda guardada en el celular y se avisa', async () => {
    jest.mocked(createPurchase).mockRejectedValue(noSignal());
    await renderScreen(Carga);
    await type(es.expenses.amount, '10');
    await save();
    expect(await screen.findByText(es.outbox.savedOffline)).toBeTruthy();
    expect(await stored()).toMatchObject([{ id: sent()!.id, status: 'waiting' }]);
  });

  test('un rechazo inmediato se ve en el formulario, que sigue editable, y no deja nada en la cola', async () => {
    jest.mocked(createPurchase).mockRejectedValue(new ApiError('rule', { reason: 'future_date' }));
    await renderScreen(Carga);
    await type(es.expenses.amount, '10');
    await save();
    expect(await screen.findByText(es.errors.reasons.future_date)).toBeTruthy();
    expect(screen.getByRole('button', { name: SAVE })).toBeEnabled();
    expect(await stored()).toEqual([]);
  });

  test('un reintegro sin señal avisa que necesita conexión y no queda en la cola', async () => {
    jest.mocked(createRefund).mockRejectedValue(noSignal());
    await renderScreen(Carga);
    await choose(es.expenses.refund);
    await type(es.expenses.amount, '10');
    await save();
    expect(await screen.findByText(es.outbox.refundNeedsSignal)).toBeTruthy();
    expect(await stored()).toEqual([]);
  });
});

const refundSent = () => jest.mocked(createRefund).mock.calls[0]?.[0];
const asRefund = async () => { await renderScreen(Carga); await choose(es.expenses.refund); };

describe('reintegro', () => {

  test('en modo Reintegro no hay cuotas, aunque el medio las permita', async () => {
    await asRefund();
    await pick(es.expenses.method, 'Visa');
    expect(await screen.findByLabelText(es.expenses.amount)).toBeTruthy();
    expect(screen.queryByRole('button', { name: new RegExp(`^${es.expenses.installments}:`) })).toBeNull();
  });

  test('sin vincular: pide categoría y reparto y manda el monto en positivo, sin refundOf', async () => {
    await asRefund();
    await type(es.expenses.amount, '10');
    await save();
    await waitFor(() => expect(createRefund).toHaveBeenCalledTimes(1));
    expect(refundSent()).toMatchObject({ purchasedOn: '2026-12-03', methodId: 'cash', amount: 1000, categoryId: 'comida', split: { scope: 'common' } });
    expect(refundSent()).not.toHaveProperty('refundOf');
    expect(createPurchase).not.toHaveBeenCalled();
  });

  test('buscar la compra: sin escribir se ven las recientes; escribiendo, las que coinciden aunque sean viejas', async () => {
    await asRefund();
    await openRow(es.expenses.original);
    expect(await screen.findByRole('radio', { name: /Heladera/ })).toBeTruthy();
    await type(es.expenses.searchOriginal, 'verd');
    expect(await screen.findByRole('radio', { name: /Verdulería de verano/ })).toBeTruthy();
    expect(screen.queryByRole('radio', { name: /Heladera/ })).toBeNull();
    expect(fetchLinkable).toHaveBeenCalledWith('verd');
  });

  test('cada compra de la lista dice su moneda', async () => {
    jest.mocked(fetchLinkable).mockResolvedValue([original({ currencyCode: 'USD' })]);
    await asRefund();
    await openRow(es.expenses.original);
    expect(await screen.findByRole('radio', { name: /USD 100,00/ })).toBeTruthy();
  });

  test('sin coincidencias dice que no la encontró', async () => {
    jest.mocked(fetchLinkable).mockResolvedValue([]);
    await asRefund();
    await openRow(es.expenses.original);
    await type(es.expenses.searchOriginal, 'zzz');
    expect(await screen.findByText(es.expenses.noMatch)).toBeTruthy();
  });

  test('el botón espera un monto válido', async () => {
    await asRefund();
    const button = await screen.findByRole('button', { name: SAVE });
    expect(button).toBeDisabled();
    await type(es.expenses.amount, '10');
    expect(button).toBeEnabled();

  });

  test('"Lo recibió" en vez de "Pagó" cuando el medio no tiene pagador', async () => {
    await asRefund();
    expect(await screen.findByText(es.expenses.receivedBy)).toBeTruthy();
    expect(screen.queryByText(es.expenses.paidBy)).toBeNull();
  });

  test('al reintentar tras un error se manda el mismo id', async () => {
    jest.mocked(createRefund).mockRejectedValueOnce(new ApiError('unexpected'));
    await asRefund();
    await type(es.expenses.amount, '10');
    await save();
    await waitFor(() => expect(createRefund).toHaveBeenCalledTimes(1));
    await save();
    await waitFor(() => expect(createRefund).toHaveBeenCalledTimes(2));
    expect(jest.mocked(createRefund).mock.calls[1]![0].id).toBe(jest.mocked(createRefund).mock.calls[0]![0].id);
  });

  test('al guardar vuelve con el aviso, y dice el período si es otro', async () => {
    jest.mocked(createRefund).mockResolvedValue({ purchaseId: 'r', version: 1, countsIn: { startsOn: '2026-12-25', endsOn: '2027-01-24' } });
    await asRefund();
    await type(es.expenses.amount, '10');
    await save();
    expect(await screen.findByText(es.expenses.savedIn(formatDate('2026-12-25'), formatDate('2027-01-24')))).toBeTruthy();
    expect(screen).toHavePathname('/');
  });
});

describe('moneda', () => {
  const currencyButton = /^Moneda: /;
  const pickCurrency = async (option: string) => {
    await fireEvent.press(await screen.findByRole('button', { name: currencyButton }));
    await fireEvent.press(await screen.findByRole('radio', { name: option }));
  };
  const DOLLAR = 'USD · Dólar estadounidense';

  test('elegida otra, el gasto se escribe y se manda en ella', async () => {
    await renderScreen(Carga);
    await pickCurrency(DOLLAR);
    expect(screen.getByRole('button', { name: 'Moneda: USD' })).toBeTruthy();
    await type(es.expenses.amount, '20,50');
    await save();
    await waitFor(() => expect(createPurchase).toHaveBeenCalled());
    expect(sent()).toMatchObject({ currencyCode: 'USD', amount: { kind: 'total', minor: 2050 } });
  });

  test('en una sin decimales "20,50" no deja guardar', async () => {
    await renderScreen(Carga);
    await type(es.expenses.amount, '20,50');
    await pickCurrency('CLP · Peso chileno');
    expect(await screen.findByText(es.expenses.amountInvalid)).toBeTruthy();
    expect(screen.getByRole('button', { name: SAVE })).toBeDisabled();
  });

  test('si la predeterminada cambia con el formulario abierto, no cambia bajo lo escrito', async () => {
    const { client } = await renderScreen(Carga);
    await type(es.expenses.amount, '10');
    jest.mocked(fetchHouseholdInfo).mockResolvedValue({
      currencyCode: 'USD', exponent: 2, today: '2026-12-03', period: { startsOn: '2026-11-25', endsOn: '2026-12-24' },
    });
    await act(async () => { await client.invalidateQueries(); });
    expect(screen.getByRole('button', { name: 'Moneda: ARS' })).toBeTruthy();
    await save();
    await waitFor(() => expect(createPurchase).toHaveBeenCalled());
    expect(sent()).toMatchObject({ currencyCode: 'ARS' });
  });

  test('sin señal queda guardada con su moneda', async () => {
    jest.mocked(createPurchase).mockRejectedValue(noSignal());
    await renderScreen(Carga);
    await pickCurrency(DOLLAR);
    await type(es.expenses.amount, '20,50');
    await save();
    expect(await screen.findByText(es.outbox.savedOffline)).toBeTruthy();
    expect(await stored()).toMatchObject([{ input: { currencyCode: 'USD', amount: { minor: 2050 } }, status: 'waiting' }]);
  });

  test('un reintegro suelto también la elige', async () => {
    await asRefund();
    await pickCurrency(DOLLAR);
    await type(es.expenses.amount, '20,50');
    await save();
    await waitFor(() => expect(createRefund).toHaveBeenCalled());
    expect(refundSent()).toMatchObject({ currencyCode: 'USD', amount: 2050 });
  });
});

describe('reintegro: lo escrito no cambia de moneda al vincular', () => {
  const link = async (name: RegExp | string) => {
    await openRow(es.expenses.original);
    await fireEvent.press(await screen.findByRole('radio', { name }));
  };
  const amount = () => screen.getByLabelText(es.expenses.amount).props.value;

  test('vinculando una compra en otra moneda el monto queda vacío, y al desvincular vuelve', async () => {
    jest.mocked(fetchLinkable).mockResolvedValue([original({ currencyCode: 'USD' })]);
    jest.mocked(fetchPurchase).mockResolvedValue([original({ currencyCode: 'USD' })]);
    await asRefund();
    await type(es.expenses.amount, '12500');
    await link(/Verdulería/);
    await waitFor(() => expect(screen.getByText('USD')).toBeTruthy());
    expect(amount()).toBe('');
    expect(screen.getByRole('button', { name: SAVE })).toBeDisabled();
    await link(es.expenses.noOriginal);
    expect(amount()).toBe('12500');
  });
});

// Van al final: abrir con parámetros deja la ruta en el router y pisa a las pruebas que siguen.
describe('reintegro desde una compra', () => {
  test('con ?refundOf= abre vinculado y sin elegir el modo', async () => {
    await renderScreen(Carga, {}, '/pantalla?refundOf=p1');
    expect(await screen.findByRole('header', { name: es.expenses.refund })).toBeTruthy();
    await readInScreenHelp(es.expenses.copies);
    expect(screen.queryByRole('radio', { name: es.expenses.refund })).toBeNull();
    expect(screen.queryByLabelText(es.expenses.searchOriginal)).toBeNull();
    await type(es.expenses.amount, '40');
    await waitFor(() => expect(screen.getByRole('button', { name: SAVE })).toBeEnabled());
    await save();
    await waitFor(() => expect(createRefund).toHaveBeenCalled());
    expect(refundSent()).toMatchObject({ refundOf: 'p1', amount: 4000 });
  });


  test('vinculado a una compra en otra moneda, se escribe y se manda en la de la compra', async () => {
    jest.mocked(fetchPurchase).mockResolvedValue([original({ currencyCode: 'USD' })]);
    await renderScreen(Carga, {}, '/pantalla?refundOf=p1');
    expect(await screen.findByText(/USD 100,00/)).toBeTruthy();
    expect(screen.getByText('USD')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Moneda: / })).toBeNull();
    await type(es.expenses.amount, '20,50');
    await waitFor(() => expect(screen.getByRole('button', { name: SAVE })).toBeEnabled());
    await save();
    await waitFor(() => expect(createRefund).toHaveBeenCalled());
    expect(refundSent()).toMatchObject({ refundOf: 'p1', amount: 2050, currencyCode: 'USD' });
  });

  test('avisa si con este reintegro se supera lo que costó, pero deja guardar', async () => {
    jest.mocked(fetchRefundsOf).mockResolvedValue([original({ id: 'x', purchaseId: 'r0', amountMinor: -6000, isRefund: true, refundOfId: 'p1' })]);
    await renderScreen(Carga, {}, '/pantalla?refundOf=p1');
    await type(es.expenses.amount, '41');
    expect(await screen.findByText(es.expenses.exceeds)).toBeTruthy();
    expect(await screen.findByRole('button', { name: SAVE })).toBeEnabled();
  });


  test('sin superar, no avisa', async () => {
    await renderScreen(Carga, {}, '/pantalla?refundOf=p1');
    await type(es.expenses.amount, '99');
    await screen.findByRole('button', { name: SAVE });
    expect(screen.queryByText(es.expenses.exceeds)).toBeNull();
  });
});

// Último: apretar una compra de la lista deja el alcance de `act` sin cerrar y pisa a las pruebas que siguen.
describe('reintegro: elegir la compra de la lista', () => {
  test('vinculado: no pide categoría ni reparto, trae el medio de la original y manda refundOf', async () => {
    await asRefund();
    await type(es.expenses.amount, '40');
    await openRow(es.expenses.original);
    await type(es.expenses.searchOriginal, 'verd');
    const r = await screen.findByRole('radio', { name: /Verdulería · / });
    fireEvent.press(r);
    // La hoja se cierra y la fila dice cuál quedó.
    await screen.findByRole('button', { name: `${es.expenses.original}: Verdulería` });
    expect(screen.queryByLabelText(es.expenses.searchOriginal)).toBeNull();
    expect(screen.getByRole('button', { name: `${es.expenses.original}: Verdulería` })).toBeTruthy();
    expect(screen.queryByRole('button', { name: new RegExp(`^${es.expenses.split}:`) })).toBeNull();
    expect(screen.queryByRole('radio', { name: es.expenses.partial })).toBeNull();
    await waitFor(() => expect(screen.getByRole('button', { name: SAVE })).toBeEnabled());
    await save();
    await waitFor(() => expect(createRefund).toHaveBeenCalledTimes(1));
    expect(refundSent()).toMatchObject({ methodId: 'suyo', amount: 4000, refundOf: 'p1' });
    expect(refundSent()).not.toHaveProperty('categoryId');
    expect(refundSent()).not.toHaveProperty('split');
  });
});
