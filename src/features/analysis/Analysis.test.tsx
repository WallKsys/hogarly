import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { AnalysisExpense } from '@/domain/analysis';
import { Analysis } from '@/features/analysis/Analysis';
import { fetchAnalysisExpenses, fetchHouseholdOpen } from '@/features/analysis/api';
import { fetchBalances, fetchTransfers } from '@/features/balances/api';
import { fetchCycles, fetchHouseholdInfo } from '@/features/expenses/api';
import { fetchBudget } from '@/features/home/api';
import { fetchSettlement } from '@/features/household/settlement';
import { fetchPayments, type Payment } from '@/features/payments/api';
import { es } from '@/i18n/es';
import { formatMoney } from '@/i18n/format';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: () => ({ userId: 'u-ana' }) }));
jest.mock('@/features/balances/useRoster', () => ({
  useRoster: () => ({
    me: { id: 'ana', name: 'Ana', role: 'admin' },
    members: { data: undefined },
    people: [{ id: 'ana', name: 'Ana' }, { id: 'beto', name: 'Beto' }],
  }),
}));
jest.mock('@/features/balances/api', () => ({
  balancesKey: (u: string | null, m: string | null) => ['balances', u, 'pairs', m],
  transfersKey: (u: string | null) => ['balances', u, 'transfers'],
  fetchBalances: jest.fn(),
  fetchTransfers: jest.fn(),
}));
jest.mock('@/features/payments/api', () => ({
  paymentsKey: (u: string | null) => ['balances', u, 'payments'],
  fetchPayments: jest.fn(),
}));
jest.mock('@/features/analysis/api', () => ({
  analysisKey: (u: string | null, ids: string[]) => ['expenses', 'analysis', u, ...ids],
  fetchAnalysisExpenses: jest.fn(),
  openHouseholdKey: (u: string | null) => ['balances', u, 'open'],
  fetchHouseholdOpen: jest.fn(),
}));
jest.mock('@/features/expenses/api', () => ({
  cyclesKey: (u: string | null) => ['cycles', u],
  householdInfoKey: (u: string | null) => ['household-info', u],
  fetchCycles: jest.fn(),
  fetchHouseholdInfo: jest.fn(),
}));
jest.mock('@/features/home/api', () => ({
  budgetKey: (u: string | null) => ['budget', u],
  fetchBudget: jest.fn(),
}));
jest.mock('@/features/household/settlement', () => ({
  settlementKey: (u: string | null) => ['settlement', u],
  fetchSettlement: jest.fn(),
}));

const exp = (over: Partial<AnalysisExpense> = {}): AnalysisExpense => ({
  cycleId: 'cy2', categoryId: 'c1', categoryName: 'Comida', amountMinor: 10_000, currencyCode: 'ARS',
  scope: 'common', paidById: 'ana',
  shares: [{ memberId: 'ana', amountMinor: 5_000 }, { memberId: 'beto', amountMinor: 5_000 }],
  ...over,
});

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

function show(node: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(<SafeAreaProvider initialMetrics={METRICS}><QueryClientProvider client={client}>{node}</QueryClientProvider></SafeAreaProvider>);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(fetchHouseholdInfo).mockResolvedValue({
    name: 'Casa', currencyCode: 'ARS', exponent: 2, today: '2026-12-12',
    period: { startsOn: '2026-12-01', endsOn: '2026-12-31' },
  });
  jest.mocked(fetchCycles).mockResolvedValue([
    { id: 'cy1', seq: 1, startsOn: '2026-11-01', endsOn: '2026-11-30' },
    { id: 'cy2', seq: 2, startsOn: '2026-12-01', endsOn: '2026-12-31' },
  ]);
  jest.mocked(fetchBudget).mockResolvedValue({ amountMinor: 100_000, thresholds: [75, 90, 100], currencyCode: 'ARS' });
  jest.mocked(fetchSettlement).mockResolvedValue(true);
  jest.mocked(fetchHouseholdOpen).mockResolvedValue(true);
  jest.mocked(fetchTransfers).mockResolvedValue([]);
  jest.mocked(fetchBalances).mockResolvedValue([]);
  jest.mocked(fetchPayments).mockResolvedValue([]);
});

test('organiza Análisis en 3 sub-vistas: Resumen, Categorías (torta + alertas vs promedio) y Transferencias', async () => {
  jest.mocked(fetchAnalysisExpenses).mockResolvedValue([
    exp({ cycleId: 'cy1', categoryId: 'c1', categoryName: 'Salidas', amountMinor: 20_000 }),
    exp({ cycleId: 'cy2', categoryId: 'c1', categoryName: 'Salidas', amountMinor: 70_000 }),
    exp({ cycleId: 'cy2', categoryId: 'c2', categoryName: 'Casa', amountMinor: 40_000 }),
    exp({ cycleId: 'cy2', categoryId: 'c3', categoryName: 'Servicios', amountMinor: 30_000 }),
    exp({ cycleId: 'cy2', categoryId: 'c4', categoryName: 'Transporte', amountMinor: 20_000 }),
    exp({ cycleId: 'cy2', categoryId: 'c5', categoryName: 'Salud', amountMinor: 10_000 }),
    exp({ cycleId: 'cy2', categoryId: 'c6', categoryName: 'Ropa', amountMinor: 6_000 }),
    exp({ cycleId: 'cy2', categoryId: 'c7', categoryName: 'Otros', amountMinor: 4_000 }),
  ]);

  await show(<Analysis />);
  // Sub-vista 1: Resumen
  expect(await screen.findByText(es.analysis.summaryTotal)).toBeTruthy();
  expect(screen.getByText(es.analysis.summaryAverage)).toBeTruthy();
  expect(screen.getByText(es.analysis.summaryHighest)).toBeTruthy();
  expect(screen.getByText(/Faltaron/)).toBeTruthy();
  expect(screen.getByText(/Se pasó.*\+/)).toBeTruthy();

  // Sub-vista 2: Categorías (torta + banner de alerta + alertas vs promedio + evolución al tocar)
  await fireEvent.press(screen.getByText(es.analysis.tabCategories));
  expect(await screen.findByText(es.analysis.byCategory)).toBeTruthy();
  expect(screen.getByText(es.analysis.more(2))).toBeTruthy();
  // La leyenda dibuja el ícono de cada categoría junto a su punto
  expect(screen.getByTestId("icono-salidas")).toBeTruthy();
  expect(screen.getByText(es.analysis.categoryAlerts)).toBeTruthy();
  expect(screen.getByText(/3,5× tu promedio/)).toBeTruthy();
  expect(screen.getByText('+250 %')).toBeTruthy();

  // Tocar Salidas muestra su evolución mes a mes
  await fireEvent.press(screen.getAllByText('Salidas')[1]!);
  expect(await screen.findByText(es.analysis.categoryEvolution('Salidas'))).toBeTruthy();

  // Sub-vista 3: Transferencias (agrupadas por persona emisora, tocable para ver períodos)
  await fireEvent.press(screen.getByText(es.analysis.tabTransfers));
  expect(await screen.findByText(es.analysis.transfersByPersonTitle)).toBeTruthy();
  expect(screen.getByText('Beto')).toBeTruthy();
  expect(screen.getByText('→ Ana')).toBeTruthy();
  await fireEvent.press(screen.getByText('→ Ana'));
  expect(await screen.findByText(/dic 2026/)).toBeTruthy();
});

test('cambia a "Mis gastos" y oculta el tope; con saldos apagados oculta Transferencias y Mis gastos', async () => {
  jest.mocked(fetchAnalysisExpenses).mockResolvedValue([
    exp({ categoryId: 'c1', categoryName: 'Comida', scope: 'common', amountMinor: 50_000 }),
    exp({ categoryId: 'c2', categoryName: 'Gym', scope: 'personal', amountMinor: 12_000, shares: [{ memberId: 'ana', amountMinor: 12_000 }] }),
  ]);

  await show(<Analysis />);
  expect(await screen.findByText(es.analysis.budgetDiff)).toBeTruthy();

  await fireEvent.press(screen.getByText(es.analysis.mine));
  expect(screen.queryByText(es.analysis.budgetDiff)).toBeNull();

  await fireEvent.press(screen.getByText(es.analysis.tabCategories));
  expect(await screen.findAllByText('Gym')).toBeTruthy();
  expect(screen.queryByText('Comida')).toBeNull();
});

test('con saldos apagados no muestra Transferencias ni Común / Mis gastos', async () => {
  jest.mocked(fetchSettlement).mockResolvedValue(false);
  jest.mocked(fetchAnalysisExpenses).mockResolvedValue([exp()]);

  await show(<Analysis />);
  expect(await screen.findByText(es.analysis.summaryTotal)).toBeTruthy();
  expect(screen.queryByText(es.analysis.tabTransfers)).toBeNull();
  expect(screen.queryByText(es.analysis.mine)).toBeNull();
});

test('con gastos privados en el hogar, Transferencias muestra solo las cuentas de quien mira y lo dice', async () => {
  jest.mocked(fetchHouseholdOpen).mockResolvedValue(false);
  jest.mocked(fetchAnalysisExpenses).mockResolvedValue([
    exp({ paidById: 'ana', shares: [{ memberId: 'beto', amountMinor: 5_000 }] }),
    exp({ paidById: 'caro', shares: [{ memberId: 'beto', amountMinor: 8_000 }] }),
  ]);

  await show(<Analysis />);
  await fireEvent.press(await screen.findByText(es.analysis.tabTransfers));
  expect(await screen.findByText(es.analysis.transfersOnlyMine)).toBeTruthy();
  expect(await screen.findByText('→ Ana')).toBeTruthy();
  expect(screen.getAllByText(/^→ /)).toHaveLength(1);
});

test('Transferencias muestra lo que falta hoy, lo que tocaba, lo saldado y lo que espera confirmación', async () => {
  const owesAna = (cycleId: string, amountMinor: number) => exp({ cycleId, paidById: 'ana', shares: [{ memberId: 'beto', amountMinor }] });
  jest.mocked(fetchAnalysisExpenses).mockResolvedValue([owesAna('cy1', 20_000), owesAna('cy2', 30_000)]);
  jest.mocked(fetchTransfers).mockResolvedValue([{ debtorId: 'beto', creditorId: 'ana', owedMinor: 30_000, currencyCode: 'ARS' }]);
  jest.mocked(fetchPayments).mockResolvedValue([
    { fromId: 'beto', toId: 'ana', amountMinor: 10_000, currencyCode: 'ARS', status: 'pending' } as Payment,
    { fromId: 'beto', toId: 'ana', amountMinor: 20_000, currencyCode: 'ARS', status: 'confirmed' } as Payment,
  ]);

  await show(<Analysis />);
  await fireEvent.press(await screen.findByText(es.analysis.tabTransfers));
  const money = (minor: number) => formatMoney(minor, 'ARS');
  expect(await screen.findByText(es.analysis.transfersDue(money(30_000)))).toBeTruthy();
  expect(screen.getByText(es.analysis.transfersSummary(money(50_000), money(20_000)))).toBeTruthy();
  expect(screen.getByText(es.analysis.transfersPending(money(10_000)))).toBeTruthy();

  await fireEvent.press(screen.getByText('→ Ana'));
  expect(screen.getByText(es.analysis.transfersPeriod(money(20_000), money(0)))).toBeTruthy();
  expect(screen.getByText(es.analysis.transfersPeriod(money(30_000), money(30_000)))).toBeTruthy();
  expect(screen.queryByText(es.analysis.transfersOutside)).toBeNull();
});
