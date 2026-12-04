import { fetchPeriodSettings, setPeriodRule } from '@/features/household/period';
import { setSettlement } from '@/features/household/settlement';
import { callApi } from '@/lib/api';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), callApi: jest.fn() }));

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(supabase.from).mockReturnValue({
    select: () => ({ single: async () => ({ data: { period_rule: { kind: 'day_of_month', day: 1 } }, error: null }) }),
  } as never);
});

test('la configuración del período usa el período y el "hoy" que da api, no el reloj del celular', async () => {
  jest.mocked(callApi).mockResolvedValue({ startsOn: '2026-12-01', endsOn: '2026-12-31', today: '2026-12-24' });
  await expect(fetchPeriodSettings()).resolves.toEqual({ rule: { kind: 'day_of_month', day: 1 }, today: '2026-12-24', currentEndsOn: '2026-12-31' });
  expect(callApi).toHaveBeenCalledWith('currentPeriod', {});
});

test('cambiar la regla va por api', async () => {
  jest.mocked(callApi).mockResolvedValue(null);
  await setPeriodRule({ kind: 'day_of_month', day: 10 });
  expect(callApi).toHaveBeenCalledWith('setPeriodRule', { rule: { kind: 'day_of_month', day: 10 } });
});

test('prender o apagar los saldos va por api, solo con ese dato', async () => {
  jest.mocked(callApi).mockResolvedValue(null);
  await setSettlement(false);
  expect(callApi).toHaveBeenCalledWith('updateHousehold', { settlementEnabled: false });
});
