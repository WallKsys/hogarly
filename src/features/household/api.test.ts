import { createHousehold, fetchHouseholdSummary, fetchMyHouseholdId } from '@/features/household/api';
import type { Draft } from '@/features/household/onboarding';
import { callApi } from '@/lib/api';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), callApi: jest.fn() }));

const from = supabase.from as unknown as jest.Mock;
const myHousehold = (result: unknown) =>
  from.mockReturnValue({ select: () => ({ maybeSingle: async () => result }) });

/** Una consulta encadenada que termina en `result`. */
function chain(result: unknown): unknown {
  const query: Record<string, unknown> = {};
  for (const name of ['select', 'eq', 'order']) query[name] = () => query;
  query.single = async () => result;
  query.then = (resolve: (value: unknown) => void) => resolve(result);
  return query;
}

const draft: Draft = {
  id: '6f1c2e0a-8a9b-4c3d-9e8f-0a1b2c3d4e5f', name: 'Casa', currencyCode: 'ARS', timeZone: 'America/Argentina/Buenos_Aires',
  periodRule: { kind: 'day_of_month', day: 25 }, visibility: 'open', displayName: 'Ana',
  basis: 'equal', myValue: 1, unconnected: [],
};

beforeEach(() => jest.resetAllMocks());

test('crea el hogar por api con el id del borrador y devuelve ese id', async () => {
  jest.mocked(callApi).mockResolvedValue({ householdId: draft.id });
  await expect(createHousehold(draft)).resolves.toBe(draft.id);
  expect(callApi).toHaveBeenCalledWith('createHousehold', expect.objectContaining({ id: draft.id, name: 'Casa' }));
});

test('un error de api se lanza tal cual, sin mirar códigos de la base', async () => {
  const error = { key: 'already_exists' };
  jest.mocked(callApi).mockRejectedValue(error);
  await expect(createHousehold(draft)).rejects.toBe(error);
  expect(from).not.toHaveBeenCalled();
});

test('el inicio muestra el período de hoy que da api (aunque no estuviera guardado)', async () => {
  jest.mocked(callApi).mockResolvedValue({ startsOn: '2026-12-01', endsOn: '2026-12-31', today: '2026-12-03' });
  from.mockImplementation((table: string) =>
    chain(table === 'households' ? { data: { name: 'Casa' }, error: null } : { data: [{ id: 'm1', display_name: 'Ana' }], error: null }));
  await expect(fetchHouseholdSummary('h1')).resolves.toEqual({
    name: 'Casa', cycle: { startsOn: '2026-12-01', endsOn: '2026-12-31' }, members: [{ id: 'm1', display_name: 'Ana' }],
  });
  expect(callApi).toHaveBeenCalledWith('currentPeriod', {});
});

test('sin hogar es null, y un error de red se lanza en vez de parecer "sin hogar"', async () => {
  myHousehold({ data: null, error: null });
  await expect(fetchMyHouseholdId()).resolves.toBeNull();
  myHousehold({ data: null, error: { message: 'Network request failed' } });
  await expect(fetchMyHouseholdId()).rejects.toMatchObject({ message: 'Network request failed' });
});
