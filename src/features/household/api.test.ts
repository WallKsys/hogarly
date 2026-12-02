import { supabase } from '@/lib/supabase';
import { createHousehold, fetchMyHouseholdId } from '@/features/household/api';
import type { Draft } from '@/features/household/onboarding';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn(), from: jest.fn() } }));

const rpc = supabase.rpc as unknown as jest.Mock;
const from = supabase.from as unknown as jest.Mock;
const myHousehold = (result: unknown) =>
  from.mockReturnValue({ select: () => ({ maybeSingle: async () => result }) });

const draft: Draft = {
  name: 'Casa', currencyCode: 'ARS', timeZone: 'America/Argentina/Buenos_Aires',
  periodRule: { kind: 'day_of_month', day: 25 }, visibility: 'open', displayName: 'Ana',
  basis: 'equal', myValue: 1, unconnected: [],
};

beforeEach(() => jest.resetAllMocks());

test('devuelve el id del hogar creado', async () => {
  rpc.mockResolvedValue({ data: 'h1', error: null });
  await expect(createHousehold(draft)).resolves.toBe('h1');
  expect(rpc).toHaveBeenCalledWith('create_household', expect.objectContaining({ p_name: 'Casa' }));
});

test('si ya tenía hogar (reintento), entra al suyo', async () => {
  rpc.mockResolvedValue({ data: null, error: { code: '23505' } });
  myHousehold({ data: { id: 'h-previo' }, error: null });
  await expect(createHousehold(draft)).resolves.toBe('h-previo');
});

test('un 23505 sin hogar propio se lanza', async () => {
  rpc.mockResolvedValue({ data: null, error: { code: '23505' } });
  myHousehold({ data: null, error: null });
  await expect(createHousehold(draft)).rejects.toMatchObject({ code: '23505' });
});

test('otro error se lanza', async () => {
  rpc.mockResolvedValue({ data: null, error: { code: '23514' } });
  await expect(createHousehold(draft)).rejects.toMatchObject({ code: '23514' });
  expect(from).not.toHaveBeenCalled();
});

test('sin hogar es null, y un error de red se lanza en vez de parecer "sin hogar"', async () => {
  myHousehold({ data: null, error: null });
  await expect(fetchMyHouseholdId()).resolves.toBeNull();
  myHousehold({ data: null, error: { message: 'Network request failed' } });
  await expect(fetchMyHouseholdId()).rejects.toMatchObject({ message: 'Network request failed' });
});
