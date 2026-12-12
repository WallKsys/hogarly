import { saveCategory } from '@/features/household/categories';
import { ApiError, callApi } from '@/lib/api';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), callApi: jest.fn() }));

beforeEach(() => jest.resetAllMocks());

test('crear, renombrar y archivar pasan por api; la hora de archivar la pone api', async () => {
  jest.mocked(callApi).mockResolvedValue({ categoryId: 'c1' });
  expect(await saveCategory({ id: null, name: 'Viajes' })).toBe('c1');
  await saveCategory({ id: 'c1', name: 'Comida' });
  expect(await saveCategory({ id: 'c1', archive: true })).toBeNull();
  expect(jest.mocked(callApi).mock.calls).toEqual([
    ['saveCategory', { name: 'Viajes' }],
    ['saveCategory', { id: 'c1', name: 'Comida' }],
    ['archiveCategory', { id: 'c1' }],
  ]);
});

test('un error de api se lanza tal cual: una que ya no existe no se da por guardada', async () => {
  const error = new ApiError('not_found');
  jest.mocked(callApi).mockRejectedValue(error);
  await expect(saveCategory({ id: 'vieja', name: 'Comida' })).rejects.toBe(error);
  await expect(saveCategory({ id: 'vieja', archive: true })).rejects.toBe(error);
});

test('el ícono elegido se manda; sin elegirlo no se toca el guardado', async () => {
  jest.mocked(callApi).mockResolvedValue({ categoryId: 'c1' });
  await saveCategory({ id: null, name: 'Mascotas', icon: 'paw' });
  await saveCategory({ id: 'c1', name: 'Comida', icon: 'cart' });
  await saveCategory({ id: 'c1', name: 'Comidas' });
  expect(jest.mocked(callApi).mock.calls).toStrictEqual([
    ['saveCategory', { name: 'Mascotas', icon: 'paw' }],
    ['saveCategory', { id: 'c1', name: 'Comida', icon: 'cart' }],
    ['saveCategory', { id: 'c1', name: 'Comidas' }],
  ]);
});
