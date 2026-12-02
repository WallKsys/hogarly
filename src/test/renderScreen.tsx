import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from '@testing-library/react-native';
import { Stack } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import type { ReactElement } from 'react';

/** Muestra una pantalla sola, con su caché. `others` son las rutas a las que puede ir. */
export async function renderScreen(screen: () => ReactElement | null, others: Record<string, () => ReactElement | null> = {}, initialUrl = '/pantalla') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const layout = () => (
    <QueryClientProvider client={client}>
      <Stack screenOptions={{ headerShown: false }} />
    </QueryClientProvider>
  );
  await renderRouter({ _layout: layout, index: () => null, pantalla: screen, ...others }, { initialUrl });
  await act(async () => {});
}
