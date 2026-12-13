// La lectura que necesita el formulario de gastos, guardada en el celular para poder cargar sin señal, y los saldos
// (con la última lectura) para verlos sin señal. Lo demás necesita conexión. Las claves llevan el id de usuario y todo se borra al cerrar sesión.
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Query } from '@tanstack/react-query';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';

export const PERSISTED_KEYS = ['my-household', 'members', 'payment-methods', 'categories', 'category-usage', 'household-info', 'used-currencies', 'balances', 'settlement', 'budget', 'cycles', 'expenses', 'occurrences', 'recurring'] as const;
export const CACHE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
/** Si cambia la forma de lo guardado, se sube y lo viejo se ignora. */
export const CACHE_VERSION = 'v2';

export const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: 'hogarly-cache', throttleTime: 1000 });

// Alcanza con que tenga datos: una lectura que salió bien y después falló (sin señal) conserva lo último que se leyó.
export const shouldPersist = (query: Pick<Query, 'queryKey' | 'state'>): boolean =>
  (PERSISTED_KEYS as readonly unknown[]).includes(query.queryKey[0]) && query.state.data !== undefined;

export const persistOptions = {
  persister,
  maxAge: CACHE_MAX_AGE,
  buster: CACHE_VERSION,
  dehydrateOptions: { shouldDehydrateQuery: shouldPersist },
};

export const clearCache = async (): Promise<void> => { await persister.removeClient(); };
