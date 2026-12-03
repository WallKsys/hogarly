import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, errorText } from '@/lib/api';
import { useSave } from '@/ui/useSave';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

test('si alguien lo cambió mientras se editaba, relee y deja el error a la vista', async () => {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { gcTime: Infinity } } });
  const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  const then = jest.fn();
  const { result, unmount } = await renderHook(() => useSave(() => Promise.reject(new ApiError('stale')), then), { wrapper });

  await act(async () => result.current.mutate(undefined));

  await waitFor(() => expect(result.current.error).toMatchObject({ key: 'stale' }));
  expect(invalidate).toHaveBeenCalled();
  expect(then).not.toHaveBeenCalled();
  expect(errorText(result.current.error)).toBe('Alguien lo cambió mientras lo editabas');
  await unmount();
});
