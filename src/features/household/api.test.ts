import { createHousehold, fetchMyHouseholdId } from '@/features/household/api';
import type { Draft } from '@/features/household/onboarding';
import { callApi } from '@/lib/api';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), callApi: jest.fn() }));

const from = supabase.from as unknown as jest.Mock;
const myHousehold = (result: unknown) =>
  from.mockReturnValue({ select: () => ({ maybeSingle: async () => result }) });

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

test('sin hogar es null, y un error de red se lanza en vez de parecer "sin hogar"', async () => {
  myHousehold({ data: null, error: null });
  await expect(fetchMyHouseholdId()).resolves.toBeNull();
  myHousehold({ data: null, error: { message: 'Network request failed' } });
  await expect(fetchMyHouseholdId()).rejects.toMatchObject({ message: 'Network request failed' });
});
