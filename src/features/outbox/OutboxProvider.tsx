// La cola de compras sin señal de quien tiene la sesión abierta, y cuándo se intenta enviar: al
// entrar, al volver a la app, cada 30 segundos mientras haya algo esperando, y cuando se pide.
import { useQueryClient } from '@tanstack/react-query';
import { createContext, use, useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { counts, type OutboxItem } from '@/offline/outbox';
import { useSession } from '@/features/auth/SessionProvider';
import { createPurchase } from '@/features/expenses/api';
import { ApiError } from '@/lib/api';
import { clearCache } from '@/offline/persist';
import { createOutboxStore, type SubmitResult } from '@/offline/store';

const RETRY_EVERY_MS = 30_000;
const NONE: OutboxItem[] = [];
const never = () => () => {};

type Entry = Pick<OutboxItem, 'op' | 'input'>;
export type Outbox = {
  items: OutboxItem[];
  waiting: number;
  rejected: number;
  submit: (entry: Entry) => Promise<SubmitResult>;
  flush: () => Promise<void>;
  retry: (id: string) => Promise<void>;
  discard: (id: string) => Promise<void>;
  /** Borra la cola de esta persona y la lectura guardada (al cerrar sesión). */
  wipe: () => Promise<void>;
};

export type Send = (item: OutboxItem) => Promise<unknown>;
const defaultSend: Send = (item) => createPurchase(item.input);

/** Sin proveedor (pantallas sueltas) no hay cola: se envía directo y el error vuelve a quien lo pidió. */
const direct: Outbox = {
  items: NONE, waiting: 0, rejected: 0,
  async submit(entry) {
    const item = { ...entry, id: entry.input.id, queuedAt: '', attempts: 0, offline: false, status: 'waiting' } as OutboxItem;
    try {
      return { kind: 'sent', output: await defaultSend(item) };
    } catch (error) {
      return { kind: 'rejected', error: error instanceof ApiError ? error : new ApiError('unexpected') };
    }
  },
  flush: async () => {}, retry: async () => {}, discard: async () => {}, wipe: async () => {},
};

const OutboxContext = createContext<Outbox>(direct);

export const useOutbox = (): Outbox => use(OutboxContext);

export function OutboxProvider({ children, send = defaultSend }: { children: ReactNode; send?: Send }) {
  const { userId } = useSession();
  const queryClient = useQueryClient();
  const sendRef = useRef(send);
  sendRef.current = send;

  const store = useMemo(() => (userId === null ? null : createOutboxStore({
    userId,
    send: async (item) => {
      const output = await sendRef.current(item);
      void queryClient.invalidateQueries(); // algo llegó: las listas se releen
      return output;
    },
    now: () => new Date().toISOString(),
  })), [userId, queryClient]);

  const items = useSyncExternalStore(store?.subscribe ?? never, store?.getItems ?? (() => NONE));
  const { waiting, rejected } = counts(items);

  useEffect(() => {
    if (!store) return;
    void store.load().then(() => store.flush()).catch(() => {});
  }, [store]);

  useEffect(() => {
    if (!store) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void store.flush().catch(() => {});
    });
    return () => subscription.remove();
  }, [store]);

  const hasWaiting = waiting > 0;
  useEffect(() => {
    if (!store || !hasWaiting) return;
    const timer = setInterval(() => void store.flush().catch(() => {}), RETRY_EVERY_MS);
    return () => clearInterval(timer);
  }, [store, hasWaiting]);

  const value = useMemo<Outbox>(() => (store === null ? direct : {
    items, waiting, rejected,
    submit: store.submit,
    flush: store.flush,
    retry: store.retry,
    discard: store.discard,
    wipe: async () => { await store.clear(); await clearCache(); },
  }), [store, items, waiting, rejected]);

  return <OutboxContext value={value}>{children}</OutboxContext>;
}
