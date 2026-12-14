import AsyncStorage from '@react-native-async-storage/async-storage';
import { Text } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';
import { AuthRetryableFetchError } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { rememberStoredSession, SessionProvider, useSession } from '@/features/auth/SessionProvider';
import { doneSigningOut, startSigningOut } from '@/lib/intent';

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { onAuthStateChange: jest.fn(), getSession: jest.fn(), startAutoRefresh: jest.fn(), stopAutoRefresh: jest.fn() },
  },
}));

process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://abcdef.supabase.co';
const STORED_KEY = 'sb-abcdef-auth-token';

const auth = jest.mocked(supabase.auth);
const unsubscribe = jest.fn();
let session: ReturnType<typeof useSession>;

function Probe() {
  session = useSession();
  return <Text>{`${session.status}/${session.userId}`}</Text>;
}

async function open() {
  auth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe } } } as never);
  await render(<SessionProvider><Probe /></SessionProvider>);
  return auth.onAuthStateChange.mock.calls[0]?.[0] as (event: string, current: unknown) => void;
}

beforeEach(() => {
  jest.clearAllMocks();
  doneSigningOut();
});

test('pasa de cargando a conectado y a desconectado', async () => {
  const emit = await open();
  expect(screen.getByText('loading/null')).toBeTruthy();
  await act(async () => emit('INITIAL_SESSION', { user: { id: 'u1' } }));
  expect(screen.getByText('signed-in/u1')).toBeTruthy();
  startSigningOut();
  await act(async () => emit('SIGNED_OUT', null));
  expect(screen.getByText('signed-out/null')).toBeTruthy();
  await screen.unmount();
  expect(unsubscribe).toHaveBeenCalled();
});

test('sin sesión guardada queda desconectado', async () => {
  auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
  const emit = await open();
  await act(async () => emit('INITIAL_SESSION', null));
  expect(await screen.findByText('signed-out/null')).toBeTruthy();
});

test('sin red y con el token vencido no es "desconectado", y reintentar lo recupera', async () => {
  auth.getSession.mockResolvedValue({ data: { session: null }, error: new AuthRetryableFetchError('sin red', 0) });
  const emit = await open();
  await act(async () => emit('INITIAL_SESSION', null));
  expect(await screen.findByText('offline/null')).toBeTruthy();

  auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } }, error: null } as never);
  await act(() => session.retry());
  expect(screen.getByText('signed-in/u1')).toBeTruthy();
});

describe('abrir sin señal con la sesión guardada', () => {
  const offline = () => auth.getSession.mockResolvedValue({ data: { session: null }, error: new AuthRetryableFetchError('sin red', 0) });

  test('sin red y con el token vencido, una sesión guardada alcanza para entrar', async () => {
    offline();
    await AsyncStorage.setItem(STORED_KEY, JSON.stringify({ access_token: 'viejo', user: { id: 'u1' } }));
    const emit = await open();
    await act(async () => emit('INITIAL_SESSION', null));
    expect(await screen.findByText('signed-in/u1')).toBeTruthy();
  });

  test.each([['nada guardado', null], ['un JSON roto', '{no es json'], ['sin usuario', JSON.stringify({ access_token: 'x' })]])(
    'con %s sigue siendo offline', async (_name, stored) => {
      offline();
      if (stored !== null) await AsyncStorage.setItem(STORED_KEY, stored);
      const emit = await open();
      await act(async () => emit('INITIAL_SESSION', null));
      expect(await screen.findByText('offline/null')).toBeTruthy();
    },
  );

  test('un cierre de sesión de verdad no usa lo guardado', async () => {
    await AsyncStorage.setItem(STORED_KEY, JSON.stringify({ user: { id: 'u1' } }));
    const emit = await open();
    startSigningOut();
    await act(async () => emit('SIGNED_OUT', null));
    expect(screen.getByText('signed-out/null')).toBeTruthy();
  });
});

describe('la sesión venció', () => {
  test('Supabase la cierra sin que nadie lo pida: se sabe, y volver a entrar la recupera', async () => {
    const emit = await open();
    await act(async () => emit('INITIAL_SESSION', { user: { id: 'u1' } }));
    await act(async () => emit('SIGNED_OUT', null));
    expect(screen.getByText('expired/null')).toBeTruthy();
    await act(async () => emit('SIGNED_IN', { user: { id: 'u1' } }));
    expect(screen.getByText('signed-in/u1')).toBeTruthy();
  });

  test('al abrir, con una sesión guardada que ya no sirve', async () => {
    await AsyncStorage.setItem(STORED_KEY, JSON.stringify({ user: { id: 'u1' } }));
    auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    const emit = await open();
    await act(async () => emit('SIGNED_OUT', null));
    await act(async () => emit('INITIAL_SESSION', null));
    expect(await screen.findByText('expired/null')).toBeTruthy();
  });

  test('si al abrir renovarla falla por otra cosa que la señal', async () => {
    auth.getSession.mockResolvedValue({ data: { session: null }, error: new Error('token revocado') } as never);
    const emit = await open();
    await act(async () => emit('INITIAL_SESSION', null));
    expect(await screen.findByText('expired/null')).toBeTruthy();
  });
});

test('cerrar sesión renovando antes el token no se confunde con una sesión vencida', async () => {
  const emit = await open();
  await act(async () => emit('INITIAL_SESSION', { user: { id: 'u1' } }));
  startSigningOut();
  await act(async () => emit('TOKEN_REFRESHED', { user: { id: 'u1' } }));
  await act(async () => emit('SIGNED_OUT', null));
  expect(screen.getByText('signed-out/null')).toBeTruthy();
});

test('si Supabase la borra antes de que la app empiece a escuchar, igual avisa que venció', async () => {
  await AsyncStorage.setItem(STORED_KEY, JSON.stringify({ user: { id: 'u1' } }));
  rememberStoredSession();
  await AsyncStorage.removeItem(STORED_KEY);
  auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
  const emit = await open();
  await act(async () => emit('INITIAL_SESSION', null));
  expect(await screen.findByText('expired/null')).toBeTruthy();
});
