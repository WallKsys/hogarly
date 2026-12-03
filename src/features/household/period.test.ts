import { fetchHouseholdSummary } from '@/features/household/api';
import { fetchPeriodSettings } from '@/features/household/period';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn(), from: jest.fn() } }));

/** Una consulta encadenada que termina en `result`. */
function chain(result: unknown): unknown {
  const query: Record<string, unknown> = {};
  for (const name of ['select', 'eq', 'is', 'lte', 'gte', 'order']) query[name] = () => query;
  query.single = query.maybeSingle = async () => result;
  query.then = (resolve: (value: unknown) => void) => resolve(result);
  return query;
}

const household = { data: { name: 'Casa', time_zone: 'America/Argentina/Buenos_Aires', period_rule: { kind: 'day_of_month', day: 1 } }, error: null };
const today = { data: { starts_on: '2026-12-01', ends_on: '2026-12-31' }, error: null };

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(supabase.from).mockImplementation(((table: string) =>
    chain(table === 'households' ? household : table === 'billing_cycles' ? { data: null, error: null } : { data: [], error: null })) as never);
  jest.mocked(supabase.rpc).mockImplementation(((name: string) =>
    chain(name === 'current_period' ? today : { data: null, error: { code: '42883' } })) as never);
});

test('el inicio muestra el período de hoy aunque no estuviera guardado', async () => {
  await expect(fetchHouseholdSummary('h1')).resolves.toMatchObject({ cycle: { starts_on: '2026-12-01', ends_on: '2026-12-31' } });
});

test('la configuración del período también', async () => {
  await expect(fetchPeriodSettings()).resolves.toMatchObject({ currentEndsOn: '2026-12-31' });
});
