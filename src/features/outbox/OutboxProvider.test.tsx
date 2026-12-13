import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { AppState } from 'react-native';
import type { Input } from '@/contract';
import { enqueue, type OutboxItem } from '@/offline/outbox';
import { useSession } from '@/features/auth/SessionProvider';
import { ApiError } from '@/lib/api';
import { OutboxProvider, useOutbox } from '@/features/outbox/OutboxProvider';
import { saveOutbox } from '@/offline/storage';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/auth/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const id = (n: number) => `a000000${n}-0000-4000-8000-000000000000`;
const purchase = (n: number): Input<'createPurchase'> => ({
  id: id(n), purchasedOn: '2026-12-03', methodId: id(8), categoryId: id(9), amount: { kind: 'total', minor: 1000 + n }, split: { scope: 'common' },
});
const queued = (user: string, ...ns: number[]) =>
  saveOutbox(user, ns.reduce<OutboxItem[]>((items, n) => enqueue(items, { op: 'createPurchase', input: purchase(n) }, '2026-12-12T10:00:00.000Z'), []));
const asUser = (userId: string | null) =>
  jest.mocked(useSession).mockReturnValue({ status: userId ? 'signed-in' : 'signed-out', userId, retry: async () => {} });

function Probe() {
  const { items, waiting, rejected } = useOutbox();
  return <Text>{`items=${items.map((i) => i.id.slice(7, 8)).join(',')} waiting=${waiting} rejected=${rejected}`}</Text>;
}
const show = async (send: jest.Mock) => render(
  <QueryClientProvider client={new QueryClient()}><OutboxProvider send={send}><Probe /></OutboxProvider></QueryClientProvider>,
);
const sentIds = (send: jest.Mock) => send.mock.calls.map(([item]: [OutboxItem]) => item.id);
const noSignal = () => new ApiError('unexpected', { noSignal: true });
const returnToApp = async () => {
  const handlers = jest.mocked(AppState.addEventListener).mock.calls.map(([, handler]) => handler);
  await act(async () => handlers.forEach((handler) => handler('active')));
};

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  asUser('u1');
});
afterEach(() => jest.useRealTimers());

test('al tener sesión envía lo que había guardado', async () => {
  await queued('u1', 1, 2);
  const send = jest.fn().mockResolvedValue(null);
  await show(send);
  expect(await screen.findByText('items= waiting=0 rejected=0')).toBeTruthy();
  expect(sentIds(send)).toEqual([id(1), id(2)]);
});

test('al volver la app a primer plano envía lo que quedó en espera', async () => {
  await queued('u1', 1);
  const send = jest.fn().mockRejectedValueOnce(noSignal()).mockResolvedValue(null);
  await show(send);
  expect(await screen.findByText('items=1 waiting=1 rejected=0')).toBeTruthy();
  await returnToApp();
  expect(await screen.findByText('items= waiting=0 rejected=0')).toBeTruthy();
  expect(send).toHaveBeenCalledTimes(2);
});

test('con algo en espera reintenta cada 30 segundos; sin nada en espera no hay temporizador', async () => {
  await queued('u1', 1);
  jest.useFakeTimers();
  const send = jest.fn().mockRejectedValue(noSignal());
  await show(send);
  await act(async () => { await jest.advanceTimersByTimeAsync(0); });
  expect(send).toHaveBeenCalledTimes(1);
  await act(async () => { await jest.advanceTimersByTimeAsync(30_000); });
  expect(send).toHaveBeenCalledTimes(2);
  send.mockResolvedValue(null);
  await act(async () => { await jest.advanceTimersByTimeAsync(30_000); });
  expect(send).toHaveBeenCalledTimes(3);
  await act(async () => { await jest.advanceTimersByTimeAsync(120_000); });
  expect(send).toHaveBeenCalledTimes(3);
});

test('al cambiar de persona muestra la cola de la nueva, no la anterior', async () => {
  await queued('u1', 1);
  await queued('u2', 2, 3);
  const send = jest.fn().mockRejectedValue(noSignal());
  const view = await show(send);
  expect(await screen.findByText('items=1 waiting=1 rejected=0')).toBeTruthy();
  asUser('u2');
  await view.rerender(<QueryClientProvider client={new QueryClient()}><OutboxProvider send={send}><Probe /></OutboxProvider></QueryClientProvider>);
  expect(await screen.findByText('items=2,3 waiting=2 rejected=0')).toBeTruthy();
});

test('un rechazado se cuenta aparte', async () => {
  await queued('u1', 1, 2);
  const send = jest.fn().mockImplementation(async (item: OutboxItem) => { if (item.id === id(1)) throw new ApiError('rule', { reason: 'future_date' }); return null; });
  await show(send);
  expect(await screen.findByText('items=1 waiting=0 rejected=1')).toBeTruthy();
});

test('sin sesión no hay cola', async () => {
  asUser(null);
  await show(jest.fn());
  expect(await screen.findByText('items= waiting=0 rejected=0')).toBeTruthy();
});
