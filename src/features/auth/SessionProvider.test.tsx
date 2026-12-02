import { Text } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';
import { AuthRetryableFetchError } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { SessionProvider, useSession } from '@/features/auth/SessionProvider';

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { onAuthStateChange: jest.fn(), getSession: jest.fn(), startAutoRefresh: jest.fn(), stopAutoRefresh: jest.fn() },
  },
}));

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

beforeEach(() => jest.clearAllMocks());

test('pasa de cargando a conectado y a desconectado', async () => {
  const emit = await open();
  expect(screen.getByText('loading/null')).toBeTruthy();
  await act(async () => emit('INITIAL_SESSION', { user: { id: 'u1' } }));
  expect(screen.getByText('signed-in/u1')).toBeTruthy();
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
