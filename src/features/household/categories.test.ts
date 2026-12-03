import { saveCategory } from '@/features/household/categories';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('@/features/household/api', () => ({ fetchMyHouseholdId: jest.fn(async () => 'h1') }));

/** Un update que devuelve las filas que cambió. */
const updating = (rows: unknown[]) => jest.mocked(supabase.from).mockReturnValue({
  update: () => ({ eq: () => ({ select: async () => ({ data: rows, error: null }) }) }),
} as never);

test('renombrar una que ya no existe no se da por guardado', async () => {
  updating([]);
  await expect(saveCategory({ id: 'vieja', name: 'Comida' })).rejects.toMatchObject({ code: 'P0002' });
});

test('ni archivarla', async () => {
  updating([]);
  await expect(saveCategory({ id: 'vieja', archive: true })).rejects.toMatchObject({ code: 'P0002' });
});

test('si cambió su fila, está guardado', async () => {
  updating([{ id: 'c1' }]);
  await expect(saveCategory({ id: 'c1', name: 'Comida' })).resolves.toBeUndefined();
});
