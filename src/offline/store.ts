// La cola de compras sin señal de una persona: se guarda en el celular antes de seguir, se envía de a
// una y en orden, y lo que la base rechaza queda aparte sin frenar a los demás.
import {
  classify, enqueue, markAttempt, markOffline, markRejected, nextWaiting, remove, retry as retryItem, type OutboxItem, type SendFailure,
} from '@/domain/outbox';
import { ApiError, isNoSignal } from '@/lib/api';
import { clearOutbox, loadOutbox, saveOutbox } from '@/offline/storage';

export type SubmitResult = { kind: 'sent'; output: unknown } | { kind: 'queued' } | { kind: 'rejected'; error: ApiError };

type Entry = Pick<OutboxItem, 'op' | 'input'>;

const failureOf = (error: unknown): SendFailure => (error instanceof ApiError
  ? { key: error.key, noSignal: isNoSignal(error), ...(typeof error.data.reason === 'string' && { reason: error.data.reason }) }
  : { key: 'unexpected', noSignal: false });

export function createOutboxStore({ userId, send, now }: {
  userId: string;
  /** Recibe el ítem con su entrada lista (con `offline: true` si ya estuvo sin señal). */
  send: (item: OutboxItem) => Promise<unknown>;
  now: () => string;
}) {
  let items: OutboxItem[] = [];
  const listeners = new Set<() => void>();
  const sent = new Map<string, unknown>();
  const errors = new Map<string, ApiError>();
  let running: Promise<void> | null = null;
  let again = false;

  async function set(next: OutboxItem[]) {
    items = next;
    await saveOutbox(userId, items);
    listeners.forEach((listener) => listener());
  }

  /** Un recorrido: el primero en espera, hasta que no quede ninguno o falte la señal. */
  async function pass() {
    for (let item = nextWaiting(items); item; item = nextWaiting(items)) {
      try {
        const input = item.offline ? { ...item.input, offline: true } : item.input;
        sent.set(item.id, await send({ ...item, input }));
        await set(remove(items, item.id));
      } catch (error) {
        const failure = failureOf(error);
        if (classify(failure, item.attempts) === 'reject') {
          errors.set(item.id, error instanceof ApiError ? error : new ApiError('unexpected'));
          await set(markRejected(items, item.id, { key: failure.key, ...(failure.reason && { reason: failure.reason }) }));
        } else {
          if (failure.noSignal) await set(markOffline(items, item.id));
          else if (failure.key !== 'unauthenticated') await set(markAttempt(items, item.id));
          return;
        }
      }
    }
  }

  async function run() {
    do {
      again = false;
      await pass();
    } while (again);
  }

  function flush(): Promise<void> {
    if (running) {
      again = true; // algo se agregó mientras se enviaba: otro recorrido al terminar
      return running;
    }
    running = run().finally(() => { running = null; });
    return running;
  }

  return {
    getItems: () => items,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    async load() {
      items = await loadOutbox(userId);
      listeners.forEach((listener) => listener());
    },
    flush,
    async submit(entry: Entry): Promise<SubmitResult> {
      const id = entry.input.id;
      await set(enqueue(items, entry, now()));
      await flush();
      const item = items.find((i) => i.id === id);
      if (!item) return { kind: 'sent', output: sent.get(id) };
      if (item.status === 'rejected' && !item.offline) {
        await set(remove(items, id));
        return { kind: 'rejected', error: errors.get(id) ?? new ApiError('unexpected') };
      }
      if (item.status === 'waiting' && !item.offline) await set(markOffline(items, id));
      return { kind: 'queued' };
    },
    async retry(id: string) { await set(retryItem(items, id)); },
    async discard(id: string) { await set(remove(items, id)); },
    async clear() {
      items = [];
      await clearOutbox(userId);
      listeners.forEach((listener) => listener());
    },
  };
}
