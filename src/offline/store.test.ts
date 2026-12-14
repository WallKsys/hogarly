import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Input } from '@/contract';
import type { OutboxItem } from '@/offline/outbox';
import { ApiError } from '@/lib/api';
import { createOutboxStore } from '@/offline/store';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const id = (n: number) => `a000000${n}-0000-4000-8000-000000000000`;
const purchase = (n: number): Input<'createPurchase'> => ({
  id: id(n), purchasedOn: '2026-12-03', methodId: id(8), categoryId: id(9), amount: { kind: 'total', minor: 1000 + n }, split: { scope: 'common' },
});
const entry = (n: number) => ({ op: 'createPurchase' as const, input: purchase(n) });
const noSignal = () => new ApiError('unexpected', { noSignal: true });
const rejection = () => new ApiError('rule', { reason: 'future_date' });

type Send = jest.Mock<Promise<unknown>, [OutboxItem]>;
const OUTPUT = { purchaseId: id(1), version: 1, countsIn: { startsOn: '2026-12-01', endsOn: '2026-12-31' } };
const okSend = (): Send => jest.fn<Promise<unknown>, [OutboxItem]>(async () => OUTPUT);
const open = (send: Send, userId = 'u1') => createOutboxStore({ userId, send, now: () => '2026-12-12T10:00:00.000Z' });
const sentIds = (send: Send) => send.mock.calls.map(([item]) => item.id);

beforeEach(async () => { await AsyncStorage.clear(); });

describe('submit', () => {
  test('con señal devuelve sent con la salida y la cola queda vacía', async () => {
    const send = okSend();
    const store = open(send);
    expect(await store.submit(entry(1))).toEqual({ kind: 'sent', output: OUTPUT });
    expect(store.getItems()).toEqual([]);
  });

  test('sin señal devuelve queued, deja el ítem guardado y un flush posterior lo envía una sola vez', async () => {
    const send: Send = jest.fn().mockRejectedValueOnce(noSignal()).mockResolvedValue(OUTPUT);
    const store = open(send);
    expect(await store.submit(entry(1))).toEqual({ kind: 'queued' });
    expect(store.getItems()).toMatchObject([{ id: id(1), status: 'waiting', offline: true }]);

    const reopened = open(send);
    await reopened.load();
    expect(reopened.getItems()).toHaveLength(1);
    await reopened.flush();
    expect(reopened.getItems()).toEqual([]);
    expect(sentIds(send)).toEqual([id(1), id(1)]);
  });

  test('un rechazo inmediato devuelve rejected y no deja nada en la cola', async () => {
    const send: Send = jest.fn().mockRejectedValue(rejection());
    const store = open(send);
    const result = await store.submit(entry(1));
    expect(result).toMatchObject({ kind: 'rejected', error: { key: 'rule', data: { reason: 'future_date' } } });
    expect(store.getItems()).toEqual([]);
    expect(await AsyncStorage.getItem('hogarly-outbox:u1')).toBe('[]');
  });

  test('un error del servidor sin motivo al cargar se ve en el formulario y no deja nada en la cola', async () => {
    const send: Send = jest.fn().mockRejectedValue(new ApiError('unexpected'));
    const store = open(send);
    expect(await store.submit(entry(1))).toMatchObject({ kind: 'rejected', error: { key: 'unexpected' } });
    expect(store.getItems()).toEqual([]);
    send.mockResolvedValue(OUTPUT);
    expect(await store.submit(entry(1))).toEqual({ kind: 'sent', output: OUTPUT });
  });

  test('un ítem que ya estaba sin señal y es rechazado después queda en la cola con su motivo', async () => {
    const send: Send = jest.fn().mockRejectedValueOnce(noSignal()).mockRejectedValue(rejection());
    const store = open(send);
    await store.submit(entry(1));
    await store.flush();
    expect(store.getItems()).toMatchObject([{ id: id(1), status: 'rejected', rejection: { key: 'rule', reason: 'future_date' } }]);
  });

  test('si hay algo antes en la cola sin enviar, el nuevo queda en espera y marcado sin señal', async () => {
    const send: Send = jest.fn().mockRejectedValue(noSignal());
    const store = open(send);
    await store.submit(entry(1));
    expect(await store.submit(entry(2))).toEqual({ kind: 'queued' });
    expect(store.getItems().map((i) => [i.id, i.offline])).toEqual([[id(1), true], [id(2), true]]);
  });
});

describe('flush', () => {
  const seed = async (store: ReturnType<typeof open>, send: Send, ...ns: number[]) => {
    send.mockRejectedValue(noSignal());
    for (const n of ns) await store.submit(entry(n));
    send.mockReset();
  };

  test('un rechazado en el medio no frena a los demás y el orden se respeta', async () => {
    const send = jest.fn();
    const store = open(send);
    await seed(store, send, 1, 2, 3);
    send.mockImplementation(async (item: OutboxItem) => { if (item.id === id(2)) throw rejection(); return OUTPUT; });
    await store.flush();
    expect(sentIds(send)).toEqual([id(1), id(2), id(3)]);
    expect(store.getItems()).toMatchObject([{ id: id(2), status: 'rejected', rejection: { key: 'rule', reason: 'future_date' } }]);
  });

  test('sin señal en el medio frena el resto y no marca nada como rechazado', async () => {
    const send = jest.fn();
    const store = open(send);
    await seed(store, send, 1, 2, 3);
    send.mockImplementation(async (item: OutboxItem) => { if (item.id === id(2)) throw noSignal(); return OUTPUT; });
    await store.flush();
    expect(sentIds(send)).toEqual([id(1), id(2)]);
    expect(store.getItems().map((i) => [i.id, i.status])).toEqual([[id(2), 'waiting'], [id(3), 'waiting']]);
  });

  test('dos flush a la vez envían cada ítem una sola vez', async () => {
    const send = jest.fn();
    const store = open(send);
    await seed(store, send, 1, 2);
    send.mockImplementation(async () => { await new Promise((resolve) => setTimeout(resolve, 5)); return OUTPUT; });
    await Promise.all([store.flush(), store.flush()]);
    expect(sentIds(send).sort()).toEqual([id(1), id(2)]);
    expect(store.getItems()).toEqual([]);
  });

  test('un error del servidor sin motivo se reintenta y al tercer intento queda rechazado', async () => {
    const send = jest.fn();
    const store = open(send);
    await seed(store, send, 1);
    send.mockRejectedValue(new ApiError('unexpected'));
    await store.flush();
    await store.flush();
    expect(store.getItems()[0]).toMatchObject({ status: 'waiting', attempts: 2 });
    await store.flush();
    expect(store.getItems()[0]).toMatchObject({ status: 'rejected', rejection: { key: 'unexpected' } });
  });

  test('un ítem sin señal se envía con offline: true en la entrada; uno enviado con señal, sin él', async () => {
    const first = okSend();
    await open(first).submit(entry(1));
    expect(first.mock.calls[0]![0].input).not.toHaveProperty('offline');

    const send = jest.fn();
    const store = open(send);
    await seed(store, send, 2);
    send.mockResolvedValue(OUTPUT);
    await store.flush();
    expect((send.mock.calls[0]![0] as OutboxItem).input).toMatchObject({ id: id(2), offline: true });
  });

  test('sin sesión no se envía nada más y no se cuenta como intento', async () => {
    const send = jest.fn();
    const store = open(send);
    await seed(store, send, 1, 2);
    send.mockRejectedValue(new ApiError('unauthenticated'));
    await store.flush();
    expect(sentIds(send)).toEqual([id(1)]);
    expect(store.getItems().map((i) => [i.status, i.attempts])).toEqual([['waiting', 0], ['waiting', 0]]);
  });
});

describe('retry, discard y clear', () => {
  test('retry de un rechazado lo envía en el próximo flush; discard lo saca', async () => {
    const send: Send = jest.fn().mockRejectedValueOnce(noSignal()).mockRejectedValueOnce(rejection()).mockResolvedValue(OUTPUT);
    const store = open(send);
    await store.submit(entry(1));
    await store.flush();
    expect(store.getItems()[0]!.status).toBe('rejected');
    await store.retry(id(1));
    expect(store.getItems()[0]).toMatchObject({ status: 'waiting', attempts: 0 });
    await store.flush();
    expect(store.getItems()).toEqual([]);

    const other = open(jest.fn().mockRejectedValue(noSignal()));
    await other.submit(entry(2));
    await other.discard(id(2));
    expect(other.getItems()).toEqual([]);
  });

  test('clear borra la cola y lo guardado', async () => {
    const store = open(jest.fn().mockRejectedValue(noSignal()));
    await store.submit(entry(1));
    await store.clear();
    expect(store.getItems()).toEqual([]);
    expect(await AsyncStorage.getItem('hogarly-outbox:u1')).toBeNull();
  });
});

describe('una cola por persona', () => {
  test('lo guardado por una persona no lo ve ni lo envía otra', async () => {
    const mine = open(jest.fn().mockRejectedValue(noSignal()), 'u1');
    await mine.submit(entry(1));
    const send = okSend();
    const theirs = open(send, 'u2');
    await theirs.load();
    await theirs.flush();
    expect(theirs.getItems()).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });

  test('lo guardado con un formato roto no rompe: es una cola vacía', async () => {
    await AsyncStorage.setItem('hogarly-outbox:u1', '{no es json');
    const store = open(okSend());
    await store.load();
    expect(store.getItems()).toEqual([]);
  });
});

describe('al abrir y al cerrar sesión', () => {
  test('guardar un gasto antes de que termine de leerse lo guardado no pisa lo que había', async () => {
    const offline = open(jest.fn().mockRejectedValue(noSignal()));
    await offline.submit(entry(1));

    const send = okSend();
    const store = open(send);
    const loading = store.load();
    const submitted = store.submit(entry(2));
    await loading;
    expect(await submitted).toEqual({ kind: 'sent', output: OUTPUT });
    expect(sentIds(send)).toEqual([id(1), id(2)]);
    expect(store.getItems()).toEqual([]);
  });

  test('clear con un envío en curso no deja nada guardado cuando el envío termina', async () => {
    let finish: (value: unknown) => void = () => {};
    const send: Send = jest.fn().mockRejectedValueOnce(noSignal()).mockRejectedValueOnce(noSignal())
      .mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const store = open(send);
    await store.submit(entry(1));
    await store.submit(entry(2));
    const flushing = store.flush();
    while (send.mock.calls.length < 3) await Promise.resolve(); // el envío ya salió
    await store.clear();
    finish(OUTPUT);
    await flushing;
    expect(store.getItems()).toEqual([]);
    expect(await AsyncStorage.getItem('hogarly-outbox:u1')).toBeNull();
  });
});

test('si el servidor no reconoce la sesión al guardar, el gasto queda en la cola', async () => {
  const send = okSend();
  send.mockRejectedValue(new ApiError('unauthenticated'));
  const store = open(send);
  await store.load();
  await expect(store.submit(entry(1))).resolves.toEqual({ kind: 'queued' });
  expect(store.getItems().map((i) => [i.id, i.status])).toEqual([[id(1), 'waiting']]);
});
