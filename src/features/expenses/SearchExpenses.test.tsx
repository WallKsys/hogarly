import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { useRouter } from 'expo-router';
import { fetchHouseholdInfo, searchExpenses, type Expense } from '@/features/expenses/api';
import { SearchExpenses } from '@/features/expenses/SearchExpenses';
import { fetchCategories } from '@/features/household/categories';
import { fetchMethods } from '@/features/payment-methods/api';
import { es } from '@/i18n/es';

jest.mock('expo-router', () => ({ useRouter: jest.fn() }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: () => ({ userId: 'u-ana' }) }));
jest.mock('@/features/balances/useRoster', () => ({
  useRoster: () => ({
    members: { data: { members: [{ id: 'ana', name: 'Ana' }] } },
    people: [{ id: 'ana', name: 'Ana' }],
  }),
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/expenses/api', () => ({
  ...jest.requireActual('@/features/expenses/api'),
  fetchHouseholdInfo: jest.fn(),
  searchExpenses: jest.fn(),
}));
jest.mock('@/features/household/categories', () => ({
  categoriesKey: (u: string | null) => ['categories', u],
  fetchCategories: jest.fn(),
}));
jest.mock('@/features/payment-methods/api', () => ({
  methodsKey: (u: string | null) => ['methods', u],
  fetchMethods: jest.fn(),
}));

const push = jest.fn();

const expense = (over: Partial<Expense> = {}): Expense => ({
  id: 't1', purchaseId: 'p1', concept: 'Supermercado', categoryId: 'c1', categoryName: 'Comida',
  methodId: 'm1', methodName: 'Visa', amountMinor: 15_000, currencyCode: 'ARS', purchasedOn: '2026-12-10',
  installmentNumber: 1, installmentCount: 1, scope: 'common', visibility: 'open', paidById: 'ana',
  createdById: 'ana', cycleId: 'cy1', shares: [{ memberId: 'ana', amountMinor: 15_000 }], version: 1,
  shifted: false, isRefund: false, refundOfId: null, ...over,
});

function show(node: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useRouter).mockReturnValue({ push } as never);
  jest.mocked(fetchHouseholdInfo).mockResolvedValue({
    name: 'Casa', currencyCode: 'ARS', exponent: 2, today: '2026-12-12',
    period: { startsOn: '2026-12-01', endsOn: '2026-12-31' },
  });
  jest.mocked(fetchCategories).mockResolvedValue([
    { id: 'c1', name: 'Comida', icon: null },
    { id: 'c2', name: 'Transporte', icon: null },
  ]);
  jest.mocked(fetchMethods).mockResolvedValue([
    { id: 'm1', name: 'Visa', payerId: 'ana', splitMode: 'household_rule', assignedId: null, installments: true, closing: null, due: null, hasStatements: true, cards: [], version: 1 },
    { id: 'm2', name: 'Efectivo', payerId: null, splitMode: 'household_rule', assignedId: null, installments: false, closing: null, due: null, hasStatements: false, cards: [], version: 1 },
  ]);
  jest.mocked(searchExpenses).mockResolvedValue([expense()]);
});

test('sin filtros muestra la pista y no busca; al escribir muestra resultados y abre el detalle al tocar', async () => {
  await show(<SearchExpenses />);
  expect(await screen.findByText(es.search.hint)).toBeTruthy();
  expect(searchExpenses).not.toHaveBeenCalled();

  await fireEvent.changeText(screen.getByLabelText(es.search.query), 'super');
  expect(await screen.findByText('Supermercado')).toBeTruthy();
  expect(screen.getByText('1 resultado')).toBeTruthy();
  expect(searchExpenses).toHaveBeenCalledWith({ text: 'super', categoryId: null, methodId: null, from: null, to: null });

  await fireEvent.press(screen.getByText('Supermercado'));
  expect(push).toHaveBeenCalledWith('/gasto/p1');
});

test('permite filtrar por categoría, medio de pago y fechas, y limpiar los filtros', async () => {
  await show(<SearchExpenses />);
  await screen.findByText(es.search.hint);

  await fireEvent.press(screen.getByText(es.expenses.category));
  await fireEvent.press(await screen.findByText('Comida'));
  expect(await screen.findByText('Supermercado')).toBeTruthy();
  expect(searchExpenses).toHaveBeenLastCalledWith({ text: '', categoryId: 'c1', methodId: null, from: null, to: null });

  await fireEvent.press(screen.getByText(es.expenses.method));
  await fireEvent.press(await screen.findByText('Visa'));
  await screen.findByText('Supermercado');
  expect(searchExpenses).toHaveBeenLastCalledWith({ text: '', categoryId: 'c1', methodId: 'm1', from: null, to: null });

  await fireEvent.press(screen.getByText(es.search.dates));
  await fireEvent.press(await screen.findByText(es.search.thisMonth));
  await screen.findByText('Supermercado');
  expect(searchExpenses).toHaveBeenLastCalledWith({
    text: '', categoryId: 'c1', methodId: 'm1', from: '2026-12-01', to: '2026-12-12',
  });

  await fireEvent.press(screen.getByText(es.search.clear));
  expect(await screen.findByText(es.search.hint)).toBeTruthy();
});

test('sin coincidencias avisa que no se encontraron gastos', async () => {
  jest.mocked(searchExpenses).mockResolvedValue([]);
  await show(<SearchExpenses />);
  await screen.findByText(es.search.hint);

  await fireEvent.changeText(screen.getByLabelText(es.search.query), 'nada');
  expect(await screen.findByText(es.search.empty)).toBeTruthy();
});
