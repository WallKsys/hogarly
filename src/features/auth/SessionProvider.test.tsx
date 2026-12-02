import { Text } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';
import { supabase } from '@/lib/supabase';
import { SessionProvider, useSession } from '@/features/auth/SessionProvider';

jest.mock('@/lib/supabase', () => ({
  supabase: { auth: { onAuthStateChange: jest.fn(), startAutoRefresh: jest.fn(), stopAutoRefresh: jest.fn() } },
}));

const auth = jest.mocked(supabase.auth);

function Probe() {
  const { status, userId } = useSession();
  return <Text>{`${status}/${userId}`}</Text>;
}

test('pasa de cargando a conectado y a desconectado', async () => {
  const unsubscribe = jest.fn();
  auth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe } } } as never);
  await render(<SessionProvider><Probe /></SessionProvider>);
  const emit = auth.onAuthStateChange.mock.calls[0]?.[0] as (event: string, session: unknown) => void;

  expect(screen.getByText('loading/null')).toBeTruthy();
  await act(async () => emit('INITIAL_SESSION', { user: { id: 'u1' } }));
  expect(screen.getByText('signed-in/u1')).toBeTruthy();
  await act(async () => emit('SIGNED_OUT', null));
  expect(screen.getByText('signed-out/null')).toBeTruthy();

  await screen.unmount();
  expect(unsubscribe).toHaveBeenCalled();
});
