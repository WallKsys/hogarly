import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render } from '@testing-library/react-native';
import type { Member } from '@/domain/permissions';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchHouseholdInfo, fetchPurchase, fetchRefundsOf, type Expense } from '@/features/expenses/api';
import { fetchMembers } from '@/features/members/api';
import { fetchMethods, type Method } from '@/features/payment-methods/api';
import { es } from '@/i18n/es';
import { ExpenseDetail } from '@/features/expenses/ExpenseDetail';

// Los enlaces entre la compra y sus reintegros: el router es un doble, así se mira a dónde mandan sin navegar de verdad.
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/members/api', () => ({ ...jest.requireActual('@/features/members/api'), fetchMembers: jest.fn() }));
jest.mock('@/features/payment-methods/api', () => ({ ...jest.requireActual('@/features/payment-methods/api'), fetchMethods: jest.fn() }));
jest.mock('@/features/expenses/api', () => ({
  ...jest.requireActual('@/features/expenses/api'),
  fetchPurchase: jest.fn(), fetchRefundsOf: jest.fn(), fetchHouseholdInfo: jest.fn(),
}));

const ana: Member = { id: 'ana', name: 'Ana', kind: 'person', userId: 'u1', role: 'admin', guardianId: null, weight: 1 };
const cash: Method = {
  id: 'cash', name: 'Efectivo', payerId: null, splitMode: 'household_rule', assignedId: null, installments: false,
  closing: null, due: null, hasStatements: false, cards: [], version: 1,
};
const expense = (over: Partial<Expense>): Expense => ({
  currencyCode: 'ARS',
  id: 't1', purchaseId: 'p1', concept: 'Heladera', categoryId: 'casa', categoryName: 'Casa', methodId: 'cash', methodName: 'Efectivo',
  amountMinor: 1000, purchasedOn: '2026-12-03', installmentNumber: 1, installmentCount: 1, scope: 'common', visibility: 'open',
  paidById: 'ana', createdById: 'ana', cycleId: 'cy1', shares: [{ memberId: 'ana', amountMinor: 1000 }], version: 4, shifted: false,
  isRefund: false, refundOfId: null, ...over,
});
const refund = expense({ id: 'r1', purchaseId: 'p9', concept: 'Devolución', amountMinor: -500, isRefund: true, refundOfId: 'p1', shares: [{ memberId: 'ana', amountMinor: -500 }] });


beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useSession).mockReturnValue({ status: 'signed-in', userId: 'u1', retry: async () => {} });
  jest.mocked(fetchMembers).mockResolvedValue({ name: 'Casa', basis: 'equal', splitVersion: 1, members: [ana] });
  jest.mocked(fetchMethods).mockResolvedValue([cash]);
  jest.mocked(fetchHouseholdInfo).mockResolvedValue({
    currencyCode: 'ARS', exponent: 2, today: '2026-12-03', period: { startsOn: '2026-11-25', endsOn: '2026-12-24' },
  });
  jest.mocked(fetchRefundsOf).mockResolvedValue([]);
  jest.mocked(fetchPurchase).mockImplementation(async (id) => [id === 'p9' ? refund : expense({})]);
});

const open = (purchaseId: string) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ExpenseDetail purchaseId={purchaseId} onDone={() => {}} />
  </QueryClientProvider>,
);

test('el reintegro lleva a la compra de la que es', async () => {
  const view = await open('p9');
  fireEvent.press(await view.findByText(es.expenses.refundOf('Heladera')));
  expect(mockPush).toHaveBeenCalledWith('/gasto/p1');
});

test('"Registrar reintegro" abre la carga de esa compra', async () => {
  const view = await open('p1');
  fireEvent.press(await view.findByRole('button', { name: es.expenses.registerRefund }));
  expect(mockPush).toHaveBeenCalledWith('/carga?refundOf=p1');
});
