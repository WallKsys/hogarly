import type { ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { TABLE_QUERIES, useHouseholdChanges } from '@/lib/realtime';

jest.mock('@/lib/supabase', () => ({
  supabase: {
    channel: jest.fn(),
    removeChannel: jest.fn(),
    realtime: { setAuth: jest.fn() },
    auth: { onAuthStateChange: jest.fn() },
  },
}));

const mocked = jest.mocked(supabase);
const unsubscribe = jest.fn();
let notify: (payload: unknown) => void;
let authEvent: (event: string) => void;
const channel = { on: jest.fn(), subscribe: jest.fn() };

const queryClient = new QueryClient();
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  queryClient.clear();
  channel.on.mockImplementation((_type, _filter, callback) => { notify = (payload) => callback({ payload }); return channel; });
  mocked.channel.mockReturnValue(channel as never);
  mocked.realtime.setAuth.mockResolvedValue(undefined as never);
  mocked.auth.onAuthStateChange.mockImplementation(((callback: (event: string) => void) => {
    authEvent = callback;
    return { data: { subscription: { unsubscribe } } };
  }) as never);
});
afterEach(() => jest.useRealTimers());

async function open(householdId: string | null) {
  const view = await renderHook(({ id }: { id: string | null }) => useHouseholdChanges(id), { wrapper, initialProps: { id: householdId } });
  await act(async () => {});
  return view;
}

// Una consulta con alguien mirándola: la única que se relee al invalidar.
function watch(key: string) {
  const fetcher = jest.fn().mockResolvedValue(key);
  new QueryObserver(queryClient, { queryKey: [key, 'u1'], queryFn: fetcher, staleTime: Infinity }).subscribe(() => {});
  return fetcher;
}

test('un aviso de payment_methods relee solo las consultas de esa tabla', async () => {
  await open('h1');
  const methods = watch('payment-methods');
  const categories = watch('categories');
  await act(async () => {});
  methods.mockClear();
  categories.mockClear();
  await act(async () => { notify({ table: 'payment_methods' }); await jest.advanceTimersByTimeAsync(300); });
  expect(TABLE_QUERIES.payment_methods).toContain('payment-methods');
  expect(methods).toHaveBeenCalledTimes(1);
  expect(categories).not.toHaveBeenCalled();
});

test('tres avisos en 300 ms dan una sola relectura', async () => {
  await open('h1');
  const methods = watch('payment-methods');
  await act(async () => {});
  methods.mockClear();
  await act(async () => {
    notify({ table: 'payment_methods' });
    await jest.advanceTimersByTimeAsync(100);
    notify({ table: 'payment_cards' });
    await jest.advanceTimersByTimeAsync(100);
    notify({ table: 'card_statements' });
    await jest.advanceTimersByTimeAsync(300);
  });
  expect(methods).toHaveBeenCalledTimes(1);
});

test('un aviso de una tabla desconocida no relee nada', async () => {
  await open('h1');
  const methods = watch('payment-methods');
  await act(async () => {});
  methods.mockClear();
  await act(async () => { notify({ table: 'otra' }); notify(undefined); await jest.advanceTimersByTimeAsync(300); });
  expect(methods).not.toHaveBeenCalled();
});

test('sin hogar no se suscribe', async () => {
  await open(null);
  expect(mocked.channel).not.toHaveBeenCalled();
  expect(channel.subscribe).not.toHaveBeenCalled();
});

test('el canal es privado y se suscribe con el token ya puesto', async () => {
  await open('h1');
  expect(mocked.channel).toHaveBeenCalledWith('hogar:h1', { config: { private: true } });
  expect(mocked.realtime.setAuth.mock.invocationCallOrder[0]).toBeLessThan(channel.subscribe.mock.invocationCallOrder[0] as number);
});

test('al renovarse la sesión se vuelve a poner el token', async () => {
  await open('h1');
  mocked.realtime.setAuth.mockClear();
  authEvent('SIGNED_IN');
  expect(mocked.realtime.setAuth).not.toHaveBeenCalled();
  authEvent('TOKEN_REFRESHED');
  expect(mocked.realtime.setAuth).toHaveBeenCalledTimes(1);
});

test('al cambiar de hogar se va del canal anterior', async () => {
  const view = await open('h1');
  await view.rerender({ id: 'h2' });
  await act(async () => {});
  expect(mocked.removeChannel).toHaveBeenCalledWith(channel);
  expect(unsubscribe).toHaveBeenCalled();
  expect(mocked.channel).toHaveBeenLastCalledWith('hogar:h2', { config: { private: true } });
});

test('si setAuth falla no hay error sin atender ni suscripción', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  mocked.realtime.setAuth.mockRejectedValue(new Error('sin sesión'));
  await open('h1');
  expect(channel.subscribe).not.toHaveBeenCalled();
  expect(warn).toHaveBeenCalled();
  warn.mockRestore();
});

test('una segunda suscripción relee todo y la primera no', async () => {
  await open('h1');
  const methods = watch('payment-methods');
  const categories = watch('categories');
  await act(async () => {});
  methods.mockClear();
  categories.mockClear();
  const status = channel.subscribe.mock.calls[0]?.[0] as (status: string) => void;
  await act(async () => { status('SUBSCRIBED'); });
  expect(methods).not.toHaveBeenCalled();
  await act(async () => { status('SUBSCRIBED'); });
  expect(methods).toHaveBeenCalledTimes(1);
  expect(categories).toHaveBeenCalledTimes(1);
});

test('un error del canal deja constancia sin tirar', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await open('h1');
  const status = channel.subscribe.mock.calls[0]?.[0] as (status: string) => void;
  status('CHANNEL_ERROR');
  status('TIMED_OUT');
  expect(warn).toHaveBeenCalledTimes(2);
  warn.mockRestore();
});

test('un aviso de transactions o de sus partes relee los gastos, no las categorías', async () => {
  await open('h1');
  const expenses = watch('expenses');
  const detail = watch('expense');
  const refunds = watch('refunds');
  const linkable = watch('linkable');
  const categories = watch('categories');
  await act(async () => {});
  categories.mockClear();
  for (const table of ['purchases', 'transactions', 'transaction_shares']) {
    expenses.mockClear();
    detail.mockClear();
    refunds.mockClear();
    linkable.mockClear();
    await act(async () => { notify({ table }); await jest.advanceTimersByTimeAsync(300); });
    expect(expenses).toHaveBeenCalledTimes(1);
    expect(detail).toHaveBeenCalledTimes(1);
    expect(refunds).toHaveBeenCalledTimes(1);
    expect(linkable).toHaveBeenCalledTimes(1);
  }
  expect(categories).not.toHaveBeenCalled();
});

test('un aviso de recurring_occurrences relee ocurrencias y gastos, y uno de recurring_expenses solo los fijos', async () => {
  await open('h1');
  const occurrences = watch('occurrences');
  const expenses = watch('expenses');
  const recurring = watch('recurring');
  await act(async () => {});
  for (const m of [occurrences, expenses, recurring]) m.mockClear();
  await act(async () => { notify({ table: 'recurring_occurrences' }); await jest.advanceTimersByTimeAsync(300); });
  expect(occurrences).toHaveBeenCalledTimes(1);
  expect(expenses).toHaveBeenCalledTimes(1);
  expect(recurring).not.toHaveBeenCalled();
  occurrences.mockClear(); expenses.mockClear();
  await act(async () => { notify({ table: 'recurring_expenses' }); await jest.advanceTimersByTimeAsync(300); });
  expect(recurring).toHaveBeenCalledTimes(1);
  expect(occurrences).not.toHaveBeenCalled();
});

test('lo que cambia un saldo (gastos, partes, hogar, miembros y períodos) relee "balances"', () => {
  for (const table of ['purchases', 'transactions', 'transaction_shares', 'households', 'household_members', 'billing_cycles'] as const) {
    expect(TABLE_QUERIES[table]).toContain('balances');
  }
});

test('un pago que cambia relee "balances" (saldos, detalle y pagos)', () => {
  expect(TABLE_QUERIES.settlement_payments).toEqual(['balances', 'member-exit-status']);
});
