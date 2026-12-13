import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { AnalysisExpense } from '@/domain/analysis';
import { Analysis } from '@/features/analysis/Analysis';
import { fetchAnalysisExpenses } from '@/features/analysis/api';
import { fetchCycles, fetchHouseholdInfo } from '@/features/expenses/api';
import { fetchBudget } from '@/features/home/api';
import { fetchSettlement } from '@/features/household/settlement';
import { es } from '@/i18n/es';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: () => ({ userId: 'u-ana' }) }));
jest.mock('@/features/balances/useRoster', () => ({
  useRoster: () => ({
    me: { id: 'ana', name: 'Ana', role: 'admin' },
    members: { data: undefined },
    people: [{ id: 'ana', name: 'Ana' }, { id: 'beto', name: 'Beto' }],
  }),
}));
jest.mock('@/features/analysis/api', () => ({
  analysisKey: (u: string | null, ids: string[]) => ['expenses', 'analysis', u, ...ids],
  fetchAnalysisExpenses: jest.fn(),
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
});

test('muestra resumen, torta (5 y Más), barras verticales, apiladas, diferencia con tope y transferencias', async () => {
  jest.mocked(fetchAnalysisExpenses).mockResolvedValue([
    exp({ categoryId: 'c1', categoryName: 'Comida', amountMinor: 50_000 }),
    exp({ categoryId: 'c2', categoryName: 'Casa', amountMinor: 40_000 }),
    exp({ categoryId: 'c3', categoryName: 'Servicios', amountMinor: 30_000 }),
    exp({ categoryId: 'c4', categoryName: 'Transporte', amountMinor: 20_000 }),
    exp({ categoryId: 'c5', categoryName: 'Salud', amountMinor: 10_000 }),
    exp({ categoryId: 'c6', categoryName: 'Salidas', amountMinor: 6_000 }),
    exp({ categoryId: 'c7', categoryName: 'Ropa', amountMinor: 4_000 }),
    exp({ cycleId: 'cy1', categoryId: 'c1', categoryName: 'Comida', amountMinor: 80_000 }),
  ]);

  await show(<Analysis />);
  expect(await screen.findByText(es.analysis.summaryTotal)).toBeTruthy();
  expect(screen.getByText(es.analysis.summaryAverage)).toBeTruthy();
  expect(screen.getByText(es.analysis.summaryHighest)).toBeTruthy();
  expect(screen.getByText(es.analysis.more(2))).toBeTruthy();
  expect(screen.queryByText('Salidas')).toBeNull();
  // Diferencia contra el tope: cy1 faltaron $200 (-20 %), cy2 se pasó $600 (+60 %)
  expect(screen.getByText(/Faltaron/)).toBeTruthy();
  expect(screen.getByText(/Se pasó/)).toBeTruthy();
  // Transferencias entre personas
  expect(screen.getAllByText('Beto → Ana').length).toBeGreaterThan(0);

  await fireEvent.press(screen.getByText(es.analysis.more(2)));
  expect(await screen.findByText('Salidas')).toBeTruthy();
  expect(screen.getByText('Ropa')).toBeTruthy();

  await fireEvent.press(screen.getByText(es.analysis.less));
  expect(screen.queryByText('Salidas')).toBeNull();
});

test('cambia a "Mis gastos", suma solo personal y parcial de quien consulta y oculta el tope', async () => {
  jest.mocked(fetchAnalysisExpenses).mockResolvedValue([
    exp({ categoryId: 'c1', categoryName: 'Comida', scope: 'common', amountMinor: 50_000 }),
    exp({ categoryId: 'c2', categoryName: 'Gym', scope: 'personal', amountMinor: 12_000, shares: [{ memberId: 'ana', amountMinor: 12_000 }] }),
    exp({ categoryId: 'c3', categoryName: 'Cine', scope: 'partial', amountMinor: 10_000, shares: [{ memberId: 'ana', amountMinor: 3_000 }, { memberId: 'beto', amountMinor: 7_000 }] }),
  ]);

  await show(<Analysis />);
  expect(await screen.findByText('Comida')).toBeTruthy();
  expect(screen.queryByText('Gym')).toBeNull();

  await fireEvent.press(screen.getByText(es.analysis.mine));
  expect(await screen.findByText('Gym')).toBeTruthy();
  expect(screen.getByText('Cine')).toBeTruthy();
  expect(screen.queryByText('Comida')).toBeNull();
  expect(screen.queryByText(es.analysis.budgetDiff)).toBeNull();
});

test('con saldos apagados oculta Común / Mis gastos y transferencias', async () => {
  jest.mocked(fetchSettlement).mockResolvedValue(false);
  jest.mocked(fetchAnalysisExpenses).mockResolvedValue([exp()]);

  await show(<Analysis />);
  expect(await screen.findByText('Comida')).toBeTruthy();
  expect(screen.queryByText(es.analysis.mine)).toBeNull();
  expect(screen.queryByText(es.analysis.transfersTitle)).toBeNull();
});
