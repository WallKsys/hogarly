import type { Input } from '@/domain/api';
import {
  classify, counts, enqueue, markAttempt, markOffline, markRejected, MAX_ATTEMPTS, nextWaiting, parseStored, remove, retry,
  type OutboxItem,
} from '@/domain/outbox';

const id = (n: number) => `a000000${n}-0000-4000-8000-000000000000`;
const purchase = (n: number, change: Record<string, unknown> = {}): Input<'createPurchase'> => ({
  id: id(n), purchasedOn: '2026-12-03', methodId: id(8), categoryId: id(9),
  amount: { kind: 'total', minor: 1000 + n }, split: { scope: 'common' }, ...change,
} as Input<'createPurchase'>);
const NOW = '2026-12-12T10:00:00.000Z';
const queue = (...ns: number[]) => ns.reduce<OutboxItem[]>((items, n) => enqueue(items, { op: 'createPurchase', input: purchase(n) }, NOW), []);
const ids = (items: OutboxItem[]) => items.map((i) => i.id);

describe('enqueue', () => {
  test('agrega al final, en espera, sin intentos y sin haber estado sin señal', () => {
    const items = queue(1, 2);
    expect(ids(items)).toEqual([id(1), id(2)]);
    expect(items[1]).toMatchObject({ status: 'waiting', attempts: 0, offline: false, queuedAt: NOW, op: 'createPurchase' });
  });

  test('el mismo id no se agrega dos veces', () => {
    const items = queue(1, 2);
    expect(enqueue(items, { op: 'createPurchase', input: purchase(1, { concept: 'otro' }) }, NOW)).toEqual(items);
  });
});

describe('nextWaiting', () => {
  test('salta los rechazados y respeta el orden', () => {
    const items = markRejected(queue(1, 2, 3), id(1), { key: 'rule', reason: 'future_date' });
    expect(nextWaiting(items)?.id).toBe(id(2));
    expect(nextWaiting(markRejected(markRejected(items, id(2), { key: 'rule' }), id(3), { key: 'rule' }))).toBeUndefined();
  });
});

describe('classify', () => {
  const failure = (key: Parameters<typeof classify>[0]['key'], noSignal = false) => ({ key, noSignal });

  test('sin señal y sin sesión frenan sin rechazar', () => {
    expect(classify(failure('unexpected', true), 0)).toBe('stop');
    expect(classify(failure('unauthenticated'), 0)).toBe('stop');
  });

  test('un error del servidor sin motivo se reintenta hasta el último intento', () => {
    expect(classify(failure('unexpected'), 0)).toBe('stop');
    expect(classify(failure('unexpected'), 1)).toBe('stop');
    expect(classify(failure('unexpected'), MAX_ATTEMPTS - 1)).toBe('reject');
  });

  test.each(['no_permission', 'not_found', 'bad_input', 'no_household', 'rule'] as const)('%s se rechaza', (key) => {
    expect(classify(failure(key), 0)).toBe('reject');
  });
});

describe('cambios de estado', () => {
  test('markRejected guarda el motivo sin cambiar el orden ni tocar a los demás', () => {
    const items = markRejected(queue(1, 2, 3), id(2), { key: 'rule', reason: 'future_date' });
    expect(ids(items)).toEqual([id(1), id(2), id(3)]);
    expect(items[1]).toMatchObject({ status: 'rejected', rejection: { key: 'rule', reason: 'future_date' } });
    expect(items[0]!.status).toBe('waiting');
    expect(items[2]!.status).toBe('waiting');
  });

  test('retry vuelve a esperar en el mismo lugar y con los intentos en cero', () => {
    const items = retry(markAttempt(markRejected(queue(1, 2), id(1), { key: 'rule' }), id(1)), id(1));
    expect(items[0]).toMatchObject({ id: id(1), status: 'waiting', attempts: 0 });
    expect(items[0]!.rejection).toBeUndefined();
  });

  test('markOffline y markAttempt tocan solo ese ítem', () => {
    const items = markAttempt(markOffline(queue(1, 2), id(2)), id(2));
    expect(items[1]).toMatchObject({ offline: true, attempts: 1 });
    expect(items[0]).toMatchObject({ offline: false, attempts: 0 });
  });

  test('remove saca solo ese y counts cuenta los dos estados', () => {
    const items = markRejected(queue(1, 2, 3), id(3), { key: 'rule' });
    expect(counts(items)).toEqual({ waiting: 2, rejected: 1 });
    expect(ids(remove(items, id(1)))).toEqual([id(2), id(3)]);
  });
});

describe('parseStored', () => {
  test('una lista válida vuelve igual', () => {
    const items = markRejected(queue(1, 2), id(2), { key: 'rule', reason: 'future_date' });
    expect(parseStored(JSON.parse(JSON.stringify(items)))).toEqual(items);
  });

  test.each([[null], ['x'], [{}], [7]])('algo que no es una lista (%p) da una cola vacía', (raw) => {
    expect(parseStored(raw)).toEqual([]);
  });

  test('un ítem con una operación desconocida se descarta', () => {
    const [ok] = queue(1);
    expect(parseStored([{ ...ok, op: 'deleteEverything' }, ok])).toEqual([ok]);
  });

  test('un ítem cuya entrada ya no cumple el contrato queda rechazado, no se pierde', () => {
    const [ok] = queue(1);
    const [stale] = parseStored([{ ...ok, input: { ...ok!.input, amount: 'mucho' } }]);
    expect(stale).toMatchObject({ id: id(1), status: 'rejected', rejection: { key: 'bad_input' } });
  });
});
