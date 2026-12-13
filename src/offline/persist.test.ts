import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient } from '@tanstack/react-query';
import { persistQueryClientRestore, persistQueryClientSave } from '@tanstack/react-query-persist-client';
import { CACHE_VERSION, clearCache, persistOptions, PERSISTED_KEYS, persister, shouldPersist } from '@/offline/persist';

const fetched = async (client: QueryClient, key: readonly unknown[], data: unknown) => {
  await client.prefetchQuery({ queryKey: key, queryFn: async () => data });
  return client.getQueryCache().find({ queryKey: key })!;
};
const failed = async (client: QueryClient, key: readonly unknown[]) => {
  await client.prefetchQuery({ queryKey: key, queryFn: async () => { throw new Error('sin red'); }, retry: false });
  return client.getQueryCache().find({ queryKey: key })!;
};

test('solo se guardan las lecturas que usa el formulario, y las que salieron bien', async () => {
  const client = new QueryClient();
  for (const name of PERSISTED_KEYS) expect(shouldPersist(await fetched(client, [name, 'u1'], { ok: 1 }))).toBe(true);
  for (const name of ['refunds', 'linkable', 'invitations', 'my-invitations']) {
    expect(shouldPersist(await fetched(client, [name, 'u1'], [1]))).toBe(false);
  }
  expect(shouldPersist(await failed(client, ['categories', 'u9']))).toBe(false);
  expect(PERSISTED_KEYS).toEqual(['my-household', 'members', 'payment-methods', 'categories', 'category-usage', 'household-info', 'used-currencies', 'balances', 'settlement', 'budget', 'cycles', 'expenses', 'occurrences', 'recurring']);
});

test('lo guardado vuelve en un cliente nuevo con los mismos datos, y solo esas lecturas', async () => {
  const before = new QueryClient();
  await fetched(before, ['categories', 'u1'], [{ id: 'c1', name: 'Comida' }]);
  await fetched(before, ['household-info', 'u1'], { currencyCode: 'ARS' });
  await fetched(before, ['linkable', 'u1', ''], [{ id: 'x' }]);
  await persistQueryClientSave({ queryClient: before, persister, buster: persistOptions.buster, dehydrateOptions: persistOptions.dehydrateOptions });

  const after = new QueryClient();
  await persistQueryClientRestore({ queryClient: after, persister, buster: persistOptions.buster, maxAge: persistOptions.maxAge });
  expect(after.getQueryData(['categories', 'u1'])).toEqual([{ id: 'c1', name: 'Comida' }]);
  expect(after.getQueryData(['household-info', 'u1'])).toEqual({ currencyCode: 'ARS' });
  expect(after.getQueryData(['linkable', 'u1', ''])).toBeUndefined();
});

test('clearCache deja el almacenamiento sin la lectura guardada', async () => {
  const client = new QueryClient();
  await fetched(client, ['members', 'u1'], { name: 'Casa' });
  await persistQueryClientSave({ queryClient: client, persister, buster: persistOptions.buster, dehydrateOptions: persistOptions.dehydrateOptions });
  expect(await AsyncStorage.getItem('hogarly-cache')).not.toBeNull();
  await clearCache();
  expect(await AsyncStorage.getItem('hogarly-cache')).toBeNull();
});

test('una lectura que salió bien y después falló sigue guardada con sus datos', async () => {
  const client = new QueryClient();
  const key = ['balances', 'u1', 'pairs', null];
  await fetched(client, key, [{ otherId: 'b', owedMinor: 100 }]);
  await client.fetchQuery({ queryKey: key, queryFn: async () => { throw new Error('sin red'); }, retry: false, staleTime: 0 }).catch(() => {});
  const query = client.getQueryCache().find({ queryKey: key })!;
  expect(query.state.status).toBe('error');
  expect(shouldPersist(query)).toBe(true);
});

test('lo guardado antes de las monedas se descarta: no trae en cuál está cada monto', () => {
  expect(CACHE_VERSION).toBe('v2');
  expect(persistOptions.buster).toBe(CACHE_VERSION);
});
