import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { SessionProvider, useSession } from '@/features/auth/SessionProvider';
import { nextRoute } from '@/features/household/nextRoute';
import { useMyHousehold } from '@/features/household/useMyHousehold';
import { es } from '@/i18n/es';
import { Button, Help, Screen } from '@/ui/controls';

function Routes() {
  const queryClient = useQueryClient();
  const session = useSession();
  const membership = useMyHousehold(session.userId);
  const route = nextRoute(session.status, membership);

  // Lo leído por una persona no queda en memoria para la siguiente.
  useEffect(() => {
    if (session.status === 'signed-out') queryClient.clear();
  }, [session.status, queryClient]);

  if (route === 'splash') return <Screen title={es.appName}>{null}</Screen>;
  if (route === 'retry') {
    const retry = session.status === 'offline' ? () => void session.retry() : membership.retry;
    return (
      <Screen title={es.offline.title}>
        <Help>{es.offline.detail}</Help>
        <Button label={es.offline.retry} onPress={retry} />
      </Screen>
    );
  }
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={route === 'home'}>
        <Stack.Screen name="(tabs)" />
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
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }));
  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <StatusBar style="dark" />
        <Routes />
      </SessionProvider>
    </QueryClientProvider>
  );
}
