import { act, fireEvent, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { fetchDetail, fetchFormerMembers, type BalanceLine } from '@/features/balances/api';
import { PairDetail } from '@/features/balances/PairDetail';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchHouseholdInfo } from '@/features/expenses/api';
import { fetchMembers } from '@/features/members/api';
import { es } from '@/i18n/es';
import { renderScreen } from '@/test/renderScreen';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/balances/api', () => ({ ...jest.requireActual('@/features/balances/api'), fetchDetail: jest.fn(), fetchFormerMembers: jest.fn() }));
jest.mock('@/features/expenses/api', () => ({ ...jest.requireActual('@/features/expenses/api'), fetchHouseholdInfo: jest.fn() }));
jest.mock('@/features/members/api', () => ({ ...jest.requireActual('@/features/members/api'), fetchMembers: jest.fn() }));

const member = (id: string, name: string, over: Record<string, unknown> = {}) =>
  ({ id, name, kind: 'person', userId: null, role: 'member', guardianId: null, weight: 1, ...over });
const line = (over: Partial<BalanceLine>): BalanceLine => ({
  kind: 'expense', purchaseId: 'p1', paymentId: null, occurredOn: '2026-12-03', concept: 'Heladera', amountMinor: 10000,
  installmentNumber: 1, installmentCount: 1, pending: false, ...over,
});

const open = (memberId = 'm-ana') => renderScreen(() => <PairDetail memberId={memberId} otherId="m-beto" />, { 'gasto/[id]': () => <Text>gasto abierto</Text> });

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: 'u1', retry: async () => {} });
  jest.mocked(fetchHouseholdInfo).mockResolvedValue({
    currencyCode: 'ARS', exponent: 2, today: '2026-12-12', period: { startsOn: '2026-11-25', endsOn: '2026-12-24' },
  });
  jest.mocked(fetchMembers).mockResolvedValue({
    name: 'Casa', basis: 'equal', splitVersion: 1,
    members: [member('m-ana', 'Ana', { userId: 'u1' }), member('m-beto', 'Beto', { userId: 'u2' }), member('m-fondo', 'Fondo', { kind: 'fund', guardianId: 'm-ana' })],
  } as never);
  jest.mocked(fetchDetail).mockResolvedValue([]);
  jest.mocked(fetchFormerMembers).mockResolvedValue([]);
});
afterEach(async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); });

test('un gasto, un reintegro y un pago suman el total que se muestra', async () => {
  jest.mocked(fetchDetail).mockResolvedValue([
    line({ amountMinor: 10000 }),
    line({ kind: 'refund', concept: 'Heladera', amountMinor: -2500, purchaseId: 'p2' }),
    line({ kind: 'payment', purchaseId: null, paymentId: 'pay1', concept: null, amountMinor: -3000 }),
  ]);
  await open();
  expect(await screen.findByText(es.balances.detailTotalOwes('Beto', 'ARS 45,00'))).toBeTruthy();
  expect(screen.getByText(es.balances.payment)).toBeTruthy();
  expect(screen.getByText(new RegExp(`−ARS 25,00.*${es.balances.refund}`))).toBeTruthy();
});

test('lo que Beto le debe a Ana se lee al revés', async () => {
  jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: -10000 })]);
  await open();
  expect(await screen.findByText(es.balances.detailTotalOwed('Beto', 'ARS 100,00'))).toBeTruthy();
});

test('en cero dice que están al día', async () => {
  jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: 500 }), line({ amountMinor: -500, purchaseId: 'p9' })]);
  await open();
  expect(await screen.findByText(es.balances.detailTotalZero('Beto'))).toBeTruthy();
});

test('un pago pendiente va aparte y no cambia el total', async () => {
  jest.mocked(fetchDetail).mockResolvedValue([
    line({ amountMinor: 10000 }),
    line({ kind: 'payment', purchaseId: null, paymentId: 'pay1', concept: null, amountMinor: -10000, pending: true }),
  ]);
  await open();
  expect(await screen.findByText(es.balances.detailTotalOwes('Beto', 'ARS 100,00'))).toBeTruthy();
  expect(screen.getByText(es.balances.pendingTitle)).toBeTruthy();
});

test('una cuota dice cuál es', async () => {
  jest.mocked(fetchDetail).mockResolvedValue([line({ installmentNumber: 2, installmentCount: 6 })]);
  await open();
  expect(await screen.findByText(new RegExp(es.balances.installment(2, 6)))).toBeTruthy();
});

test('sin movimientos lo dice', async () => {
  await open();
  expect(await screen.findByText(es.balances.empty)).toBeTruthy();
});

test('un gasto que no se puede ver no se nombra ni se abre', async () => {
  jest.mocked(fetchDetail).mockResolvedValue([line({ concept: null })]);
  await open();
  const row = await screen.findByText(es.balances.noConcept);
  await fireEvent.press(row);
  expect(screen.queryByText('gasto abierto')).toBeNull();
});

test('para alguien a cargo el total se lee con los dos nombres', async () => {
  jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: 5000 })]);
  await open('m-fondo');
  expect(await screen.findByText(es.balances.owes('Fondo', 'Beto', 'ARS 50,00'))).toBeTruthy();
});

test('si la lectura falla se puede reintentar', async () => {
  jest.mocked(fetchDetail).mockRejectedValueOnce(new Error('sin señal'));
  await open();
  expect(await screen.findByRole('button', { name: es.offline.retry })).toBeTruthy();
});

test('el nombre de un ex miembro sale de la lista de quienes ya no están', async () => {
  jest.mocked(fetchFormerMembers).mockResolvedValue([{ id: 'm-beto', name: 'Beto (ex)', guardianId: null }]);
  jest.mocked(fetchMembers).mockResolvedValue({ name: 'Casa', basis: 'equal', splitVersion: 1, members: [member('m-ana', 'Ana', { userId: 'u1' })] } as never);
  jest.mocked(fetchDetail).mockResolvedValue([line({ amountMinor: 2000 })]);
  await open();
  expect(await screen.findByText(es.balances.detailTotalOwes('Beto (ex)', 'ARS 20,00'))).toBeTruthy();
});

// Va al final: navegar deja la ruta abierta para las pruebas que siguen.
test('tocar un gasto con concepto lo abre', async () => {
  jest.mocked(fetchDetail).mockResolvedValue([line({})]);
  await open();
  await fireEvent.press(await screen.findByText('Heladera'));
  expect(await screen.findByText('gasto abierto')).toBeTruthy();
  await act(async () => {});
});
