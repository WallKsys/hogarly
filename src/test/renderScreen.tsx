import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from '@testing-library/react-native';
import { router, Stack } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import type { ReactElement } from 'react';
import { OutboxProvider } from '@/features/outbox/OutboxProvider';
import { NoticeHost } from '@/ui/notice';

/** Muestra una pantalla sola, con su caché. `others` son las rutas a las que puede ir. */
export async function renderScreen(screen: () => ReactElement | null, others: Record<string, () => ReactElement | null> = {}, url = '/pantalla') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const layout = () => (
    <QueryClientProvider client={client}>
      <OutboxProvider>
        <Stack screenOptions={{ headerShown: false }} />
        <NoticeHost />
      </OutboxProvider>
    </QueryClientProvider>
  );
  await renderRouter({ _layout: layout, index: () => null, pantalla: screen, ...others });
  // Se llega navegando, para que "volver" tenga adónde ir.
  await act(async () => router.push(url as never));
  return { client };
}
