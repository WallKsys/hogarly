import { focusManager, QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { SignOutButton } from '@/features/auth/SignOutButton';
import { SessionProvider, useSession } from '@/features/auth/SessionProvider';
import { nextRoute } from '@/features/household/nextRoute';
import { useMyHousehold } from '@/features/household/useMyHousehold';
import { es } from '@/i18n/es';
import { Button, Help, Screen, Spinner } from '@/ui/controls';

const SLOW_MS = 3000;
const RETRY_FEEDBACK_MS = 1000;

function Splash({ slow }: { slow: ReactNode }) {
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, []);
  return isSlow ? slow : <Screen title={es.appName}><Spinner /></Screen>;
}

function Retry({ onRetry }: { onRetry: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);

  // Sin red la respuesta es inmediata: la pausa deja ver que se intentó.
  async function retry() {
    setBusy(true);
    await Promise.allSettled([onRetry(), new Promise((resolve) => setTimeout(resolve, RETRY_FEEDBACK_MS))]);
    setBusy(false);
  }

  return (
    <Screen title={es.offline.title}>
      <Help>{es.offline.detail}</Help>
      <Button label={busy ? es.offline.retrying : es.offline.retry} disabled={busy} onPress={() => void retry()} />
      <SignOutButton />
    </Screen>
  );
}

function Routes() {
  const queryClient = useQueryClient();
  const session = useSession();
  const membership = useMyHousehold(session.userId);
  const route = nextRoute(session.status, membership);

  // Lo leído por una persona no queda en memoria para la siguiente.
  useEffect(() => {
    if (session.status === 'signed-out') queryClient.clear();
  }, [session.status, queryClient]);

  const retry = <Retry onRetry={session.status === 'signed-in' ? membership.retry : session.retry} />;
  if (route === 'splash') return <Splash slow={retry} />;
  if (route === 'retry') return retry;
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={route === 'home'}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="configuracion" />
      </Stack.Protected>
      <Stack.Protected guard={route === 'onboarding'}>
        <Stack.Screen name="(onboarding)" />
      </Stack.Protected>
      <Stack.Protected guard={route === 'sign-in'}>
        <Stack.Screen name="(auth)/ingresar" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));

  // Al volver a la app se releen los datos.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
    return () => subscription.remove();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <StatusBar style="dark" />
        <Routes />
      </SessionProvider>
    </QueryClientProvider>
  );
}
