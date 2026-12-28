import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import Inicio from '../../../app/(tabs)/index';
import type { Member } from '@/domain/permissions';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchBalances, fetchFormerMembers, fetchTransfers } from '@/features/balances/api';
import { fetchCycles, fetchExpenses, fetchHouseholdInfo, type Expense } from '@/features/expenses/api';
import { fetchBudget, fetchDueStatements, fetchUpcoming } from '@/features/home/api';
import { fetchCategories } from '@/features/household/categories';
import { fetchSettlement } from '@/features/household/settlement';
import { fetchMembers } from '@/features/members/api';
import { fetchMethods } from '@/features/payment-methods/api';
import { fetchPayments } from '@/features/payments/api';
import { fetchOccurrences, fetchRecurring, syncRecurring } from '@/features/recurring/api';
import { es } from '@/i18n/es';
import { useOutbox } from '@/features/outbox/OutboxProvider';
import { pull, pullControl } from '@/test/pull';
import { renderScreen } from '@/test/renderScreen';
import { palettes } from '@/ui/theme';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
// La guía inicial tiene sus pruebas: acá ya se vio.
jest.mock('@/features/help/tourSeen', () => ({ wasTourSeen: async () => true, markTourSeen: async () => {} }));
jest.mock('@/features/outbox/OutboxProvider', () => ({ ...jest.requireActual('@/features/outbox/OutboxProvider'), useOutbox: jest.fn() }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/expenses/api', () => ({ ...jest.requireActual('@/features/expenses/api'), fetchHouseholdInfo: jest.fn(), fetchCycles: jest.fn(), fetchExpenses: jest.fn() }));
jest.mock('@/features/home/api', () => ({ ...jest.requireActual('@/features/home/api'), fetchBudget: jest.fn(), fetchUpcoming: jest.fn(), fetchDueStatements: jest.fn() }));
jest.mock('@/features/balances/api', () => ({ ...jest.requireActual('@/features/balances/api'), fetchBalances: jest.fn(), fetchTransfers: jest.fn(), fetchFormerMembers: jest.fn() }));
jest.mock('@/features/household/categories', () => ({ ...jest.requireActual('@/features/household/categories'), fetchCategories: jest.fn() }));
jest.mock('@/features/household/settlement', () => ({ ...jest.requireActual('@/features/household/settlement'), fetchSettlement: jest.fn() }));
jest.mock('@/features/members/api', () => ({ ...jest.requireActual('@/features/members/api'), fetchMembers: jest.fn() }));
jest.mock('@/features/payment-methods/api', () => ({ ...jest.requireActual('@/features/payment-methods/api'), fetchMethods: jest.fn() }));
jest.mock('@/features/payments/api', () => ({ ...jest.requireActual('@/features/payments/api'), fetchPayments: jest.fn() }));
jest.mock('@/features/recurring/api', () => ({ ...jest.requireActual('@/features/recurring/api'), fetchOccurrences: jest.fn(), fetchRecurring: jest.fn(), syncRecurring: jest.fn() }));

const member = (id: string, name: string, role: 'admin' | 'member', userId: string | null = null): Member =>
  ({ id, name, kind: 'person', userId, role, guardianId: null, weight: 1 });
const people = (myRole: 'admin' | 'member' = 'member') => jest.mocked(fetchMembers).mockResolvedValue({
  name: 'Casa', basis: 'equal', splitVersion: 1,
  members: [member('ana', 'Ana', myRole, 'u1'), member('beto', 'Beto', 'admin', 'u2'), member('caro', 'Caro', 'member', 'u3')],
});

const cycle = (seq: number, startsOn: string, endsOn: string) => ({ id: `cy${seq}`, seq, startsOn, endsOn });
const CYCLES = [
  cycle(1, '2026-11-02', '2026-12-01'), cycle(2, '2026-12-02', '2027-01-01'), cycle(3, '2027-01-02', '2027-02-01'),
  cycle(4, '2027-02-02', '2027-03-01'), cycle(5, '2027-03-02', '2027-04-01'), cycle(6, '2027-04-02', '2027-05-01'),
];
const expense = (id: string, amountMinor: number, over: Partial<Expense> = {}): Expense => ({
  id, purchaseId: `p-${id}`, concept: `Gasto ${id}`, categoryId: 'c1', categoryName: 'Comida', methodId: 'm1', methodName: 'Efectivo',
  amountMinor, currencyCode: 'ARS', purchasedOn: '2026-12-03', installmentNumber: 1, installmentCount: 1, scope: 'common', visibility: 'open',
  paidById: 'beto', createdById: 'beto', cycleId: 'cy2', shares: [], version: 1, shifted: false, isRefund: false, refundOfId: null, ...over,
});
const occurrence = (id: string, recurringId: string, estimatedMinor: number, status: 'pending' | 'confirmed' = 'pending') =>
  ({ id, recurringId, cycleId: 'cy2', expectedOn: '2026-12-10', estimatedMinor, currencyCode: 'ARS', status, purchaseId: null }) as never;
const pay = (id: string, fromId: string, toId: string, status = 'pending') => ({
  id, fromId, toId, amountMinor: 50000, currencyCode: 'ARS', paidOn: '2026-12-02', note: null, status: status as 'pending', version: 1,
  rejectionNote: null, resolvedAt: null,
});

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.mocked(useOutbox).mockReturnValue({ waiting: 0, rejected: 0, wipe: async () => {} } as never);
  jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: 'u1', retry: async () => {} });
  people();
  jest.mocked(fetchFormerMembers).mockResolvedValue([]);
  jest.mocked(fetchHouseholdInfo).mockResolvedValue({
    name: 'Nuestra casa', currencyCode: 'ARS', exponent: 2, today: '2026-12-03', period: { startsOn: '2026-12-02', endsOn: '2027-01-01' },
  });
  jest.mocked(fetchCycles).mockResolvedValue(CYCLES);
  jest.mocked(fetchExpenses).mockResolvedValue([]);
  jest.mocked(fetchBudget).mockResolvedValue({ amountMinor: 100000, currencyCode: 'ARS', thresholds: [75, 90, 100] });
  jest.mocked(fetchUpcoming).mockResolvedValue([]);
  jest.mocked(fetchDueStatements).mockResolvedValue([]);
  jest.mocked(fetchCategories).mockResolvedValue([{ id: 'c1', name: 'Comida' }]);
  jest.mocked(fetchSettlement).mockResolvedValue(true);
  jest.mocked(fetchBalances).mockResolvedValue([]);
  jest.mocked(fetchTransfers).mockResolvedValue([]);
  jest.mocked(fetchMethods).mockResolvedValue([]);
  jest.mocked(fetchPayments).mockResolvedValue([]);
  jest.mocked(fetchOccurrences).mockResolvedValue([]);
  jest.mocked(fetchRecurring).mockResolvedValue([]);
  jest.mocked(syncRecurring).mockResolvedValue({ created: 0, confirmed: 0 });
});

const open = () => renderScreen(Inicio, {
  'saldos/[otherId]': () => null, 'gasto/[id]': () => null, gastos: () => null, 'configuracion/index': () => null,
  'configuracion/medio/[id]/resumen/[statementId]': () => null, 'configuracion/tope': () => null,
});
const settled = async () => { await screen.findByText(es.home.latest); };

test('el bloque suma solo lo común del período y como fijos los comunes sin confirmar', async () => {
  jest.mocked(fetchExpenses).mockResolvedValue([expense('1', 30000), expense('2', 5000, { scope: 'personal' })]);
  jest.mocked(fetchRecurring).mockResolvedValue([{ id: 'r1', scope: 'common' }, { id: 'r2', scope: 'partial' }] as never);
  jest.mocked(fetchOccurrences).mockResolvedValue([occurrence('o1', 'r1', 10000), occurrence('o2', 'r2', 7000), occurrence('o3', 'r1', 9000, 'confirmed')]);
  await open();
  expect(await screen.findByText('ARS 600,00')).toBeTruthy();
  expect(screen.getByText(es.home.leftUntil('1 ene'))).toBeTruthy();
  expect(screen.getByText(es.home.spentOf('ARS 300,00'))).toBeTruthy();
  expect(screen.getByText(es.home.committed('ARS 100,00'))).toBeTruthy();
  expect(screen.getByRole('header', { name: 'Nuestra casa' })).toBeTruthy();
  expect(jest.mocked(fetchExpenses).mock.calls[0]?.[0]).toBe('cy2');
  expect(jest.mocked(fetchOccurrences).mock.calls[0]?.[0]).toBe('cy2');
});

test('un período sin movimientos: queda el tope entero y no hay secciones de más', async () => {
  await open();
  expect(await screen.findByText('ARS 1.000,00')).toBeTruthy();
  expect(screen.getByText(es.expenses.empty)).toBeTruthy();
  expect(screen.queryByText(es.home.upcoming)).toBeNull();
  expect(screen.queryByText(/te debe|Le debés|Confirmá el resumen/)).toBeNull();
  expect(screen.queryByText(es.home.signOut)).toBeNull();
});

test('sin tope se ve lo gastado', async () => {
  jest.mocked(fetchBudget).mockResolvedValue(null);
  jest.mocked(fetchExpenses).mockResolvedValue([expense('1', 30000)]);
  await open();
  expect(await screen.findByText(es.home.spent)).toBeTruthy();
  expect(screen.queryByText(/^Tope/)).toBeNull();
});

test('pide crear los fijos pendientes y se ve lo que falta enviar', async () => {
  jest.mocked(useOutbox).mockReturnValue({ waiting: 2, rejected: 0, wipe: async () => {} } as never);
  await open();
  expect(await screen.findByText(es.outbox.waitingBanner(2))).toBeTruthy();
  expect(syncRecurring).toHaveBeenCalled();
});

test('solo los pagos que puedo confirmar', async () => {
  jest.mocked(fetchPayments).mockResolvedValue([pay('1', 'beto', 'ana'), pay('2', 'ana', 'caro'), pay('3', 'caro', 'ana', 'confirmed')]);
  await open();
  expect(await screen.findByText(es.payments.line('Beto', 'Ana', 'ARS 500,00'))).toBeTruthy();
  expect(screen.getByRole('button', { name: es.payments.confirm(null) })).toBeTruthy();
  expect(screen.queryByText(es.payments.line('Ana', 'Caro', 'ARS 500,00'))).toBeNull();
  expect(screen.queryByText(es.payments.line('Caro', 'Ana', 'ARS 500,00'))).toBeNull();
});

test('los resúmenes por confirmar de mis medios, que se abren', async () => {
  jest.mocked(fetchMethods).mockResolvedValue([{ id: 'visa', name: 'Visa', payerId: 'ana', closing: {} }, { id: 'master', name: 'Master', payerId: 'beto', closing: {} }] as never);
  jest.mocked(fetchDueStatements).mockResolvedValue([{ id: 's1', methodId: 'visa', closesOn: '2026-12-02' }, { id: 's2', methodId: 'master', closesOn: '2026-12-02' }]);
  await open();
  const row = await screen.findByRole('button', { name: es.home.statement('Visa') });
  expect(screen.getByText(es.home.closedOn('2 dic'))).toBeTruthy();
  expect(screen.queryByText(es.home.statement('Master'))).toBeNull();
  expect(jest.mocked(fetchDueStatements).mock.calls[0]?.[0]).toBe('2026-12-03');
  await fireEvent.press(row);
  expect(screen).toHavePathname('/configuracion/medio/visa/resumen/s1');
});

test('el saldo propio, una fila por persona y moneda, que abre el detalle', async () => {
  jest.mocked(fetchBalances).mockResolvedValue([
    { otherId: 'beto', owedMinor: -5500000, currencyCode: 'ARS' }, { otherId: 'caro', owedMinor: 1000, currencyCode: 'USD' },
    { otherId: 'caro', owedMinor: 0, currencyCode: 'ARS' },
  ]);
  await open();
  const beto = await screen.findByRole('button', { name: es.home.owesYou('Beto', 'ARS 55.000,00') });
  expect(screen.getByRole('button', { name: es.home.youOwe('Caro', 'USD 10,00') })).toBeTruthy();
  expect(screen.getByText(es.home.theyOwe('Beto'))).toBeTruthy();
  expect(screen.queryByText('ARS 0,00')).toBeNull();
  await fireEvent.press(beto);
  expect(screen).toHavePathname('/saldos/beto');
});

test('si el hogar no divide, no hay saldo', async () => {
  jest.mocked(fetchSettlement).mockResolvedValue(false);
  jest.mocked(fetchBalances).mockResolvedValue([{ otherId: 'beto', owedMinor: -100, currencyCode: 'ARS' }]);
  await open();
  await settled();
  await waitFor(() => expect(fetchSettlement).toHaveBeenCalled());
  expect(screen.queryByText(es.home.theyOwe('Beto'))).toBeNull();
});

test('lo que viene: los tres períodos siguientes en columnas, con importes abreviados', async () => {
  jest.mocked(fetchUpcoming).mockResolvedValue([
    { cycleId: 'cy3', amountMinor: 20000000, currencyCode: 'ARS', scope: 'common' }, { cycleId: 'cy3', amountMinor: 1000000, currencyCode: 'ARS', scope: 'common' },
    { cycleId: 'cy5', amountMinor: 5000, currencyCode: 'USD', scope: 'common' },
  ]);
  await open();
  expect(await screen.findByText(es.home.upcoming)).toBeTruthy();
  expect(screen.getByLabelText('2 ene: ARS 210 mil')).toBeTruthy();
  expect(screen.getByLabelText('2 feb: —')).toBeTruthy();
  expect(screen.getByLabelText('2 mar: USD 50')).toBeTruthy();
  expect(jest.mocked(fetchUpcoming).mock.calls[0]?.[0]).toEqual(['cy3', 'cy4', 'cy5']);
});

test('los últimos cinco movimientos: el día y el alcance, y bajo el importe quién pagó', async () => {
  jest.mocked(fetchExpenses).mockResolvedValue([
    expense('1', 100), expense('2', 200, { purchasedOn: '2026-12-02', paidById: 'ana' }), expense('3', 300, { purchasedOn: '2026-12-01' }),
    expense('4', 400), expense('5', 500), expense('6', 600),
  ]);
  await open();
  expect(await screen.findByText('Gasto 1')).toBeTruthy();
  expect(screen.getByText('Gasto 5')).toBeTruthy();
  expect(screen.queryByText('Gasto 6')).toBeNull();
  expect(screen.getAllByText('hoy · Comida · Común').length).toBeGreaterThan(0);
  expect(screen.getAllByText('pagó Beto').length).toBeGreaterThan(0);
  expect(screen.getByText('ayer · Comida · Común')).toBeTruthy();
  expect(screen.getByText('pagó Ana')).toBeTruthy();
  expect(screen.getByText('1 dic · Comida · Común')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: es.home.seeAll }));
  expect(screen).toHavePathname('/gastos');
});

test('tocar un movimiento abre su detalle', async () => {
  jest.mocked(fetchExpenses).mockResolvedValue([expense('1', 100)]);
  await open();
  await fireEvent.press(await screen.findByText('Gasto 1'));
  expect(screen).toHavePathname('/gasto/p-1');
});

test('si una lectura falla, se puede reintentar', async () => {
  jest.mocked(fetchExpenses).mockRejectedValueOnce(new Error('Network request failed'));
  await open();
  await fireEvent.press(await screen.findByRole('button', { name: es.offline.retry }));
  expect(await screen.findByText('ARS 1.000,00')).toBeTruthy();
});

test('sin tope, quien administra puede ponerlo desde acá', async () => {
  people('admin');
  jest.mocked(fetchBudget).mockResolvedValue(null);
  await open();
  await fireEvent.press(await screen.findByRole('button', { name: es.home.setBudget }));
  expect(screen).toHavePathname('/configuracion/tope');
});

test.each([['quien no administra', 'member', null], ['con tope puesto', 'admin', 100000]] as const)('%s no ve "Poner tope"', async (_, role, total) => {
  people(role);
  jest.mocked(fetchBudget).mockResolvedValue(total === null ? null : { amountMinor: total, currencyCode: 'ARS', thresholds: [75] });
  await open();
  await settled();
  expect(screen.queryByRole('button', { name: es.home.setBudget })).toBeNull();
});

// Sin señal quedan la lectura y el reloj: el período que se muestra es el último que dio api, y se dice que terminó.
test('con el período leído ya terminado, muestra sus gastos sin decir que queda plata', async () => {
  jest.mocked(fetchHouseholdInfo).mockResolvedValue({
    name: 'Casa', currencyCode: 'ARS', exponent: 2, today: '2027-01-03', period: { startsOn: '2026-12-02', endsOn: '2027-01-01' },
  });
  jest.mocked(fetchExpenses).mockResolvedValue([expense('1', 30000), expense('2', 5000)]);
  await open();
  expect(await screen.findByText(es.home.spentEnded('1 ene'))).toBeTruthy();
  expect(screen.getByText('ARS 350,00')).toBeTruthy();
  expect(screen.queryByText(es.home.leftUntil('1 ene'))).toBeNull();
  expect(jest.mocked(fetchExpenses).mock.calls.map(([id]) => id)).toEqual(['cy2']);
});

test('un período nuevo que la lista todavía no trae se vuelve a pedir', async () => {
  jest.mocked(fetchHouseholdInfo).mockResolvedValue({
    name: 'Casa', currencyCode: 'ARS', exponent: 2, today: '2027-01-02', period: { startsOn: '2027-01-02', endsOn: '2027-02-01' },
  });
  jest.mocked(fetchCycles).mockResolvedValueOnce(CYCLES.slice(0, 2));
  await open();
  expect(await screen.findByText(es.home.leftUntil('1 feb'))).toBeTruthy();
  expect(jest.mocked(fetchExpenses).mock.calls.at(-1)?.[0]).toBe('cy3');
});

test('si falla la lectura de los saldos, no parece que no hay deudas: se puede reintentar', async () => {
  jest.mocked(fetchBalances).mockRejectedValue(new Error('Network request failed'));
  await open();
  const retry = await screen.findByRole('button', { name: es.offline.retry });
  jest.mocked(fetchBalances).mockResolvedValue([{ otherId: 'beto', owedMinor: -100, currencyCode: 'ARS' }]);
  await fireEvent.press(retry);
  expect(await screen.findByText(es.home.theyOwe('Beto'))).toBeTruthy();
});

test('un medio sin cierre no pide confirmar resúmenes viejos', async () => {
  jest.mocked(fetchMethods).mockResolvedValue([{ id: 'visa', name: 'Visa', payerId: 'ana', closing: null }] as never);
  jest.mocked(fetchDueStatements).mockResolvedValue([{ id: 's1', methodId: 'visa', closesOn: '2026-12-02' }]);
  await open();
  await settled();
  await waitFor(() => expect(fetchDueStatements).toHaveBeenCalled());
  expect(screen.queryByText(es.home.statement('Visa'))).toBeNull();
});

test('en los últimos, la cuota va junto al nombre y el reintegro en verde', async () => {
  jest.mocked(fetchExpenses).mockResolvedValue([
    expense('1', 100, { concept: 'Heladera', installmentNumber: 3, installmentCount: 6 }), expense('2', -500, { isRefund: true }),
  ]);
  await open();
  expect(await screen.findByText('Heladera 3/6')).toBeTruthy();
  expect([palettes.light.positive, palettes.dark.positive]).toContain((StyleSheet.flatten(screen.getByText('ARS -5,00').props.style) as { color: string }).color);
  expect(StyleSheet.flatten(screen.getByRole('button', { name: 'Heladera 3/6' }).props.style)).toMatchObject({ borderRadius: 20 });
});

describe('arrastrar para actualizar', () => {
  const refreshing = () => pullControl()!.props.refreshing;

  test('vuelve a pedir los gastos y los fijos, y el indicador se apaga', async () => {
    jest.mocked(fetchExpenses).mockResolvedValue([expense('1', 100)]);
    await open();
    await screen.findByText('Gasto 1');
    jest.mocked(syncRecurring).mockClear();
    jest.mocked(fetchExpenses).mockResolvedValue([expense('2', 100)]);
    await pull();
    expect(await screen.findByText('Gasto 2')).toBeTruthy();
    expect(syncRecurring).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(refreshing()).toBe(false));
  });

  test('sin señal el indicador se apaga igual y queda lo último leído', async () => {
    jest.mocked(fetchExpenses).mockResolvedValue([expense('1', 100)]);
    await open();
    await screen.findByText('Gasto 1');
    jest.mocked(syncRecurring).mockRejectedValue(new Error('sin señal'));
    jest.mocked(fetchExpenses).mockRejectedValue(new Error('sin señal'));
    await pull();
    await waitFor(() => expect(refreshing()).toBe(false));
    expect(screen.getByText('Gasto 1')).toBeTruthy();
  });
});
