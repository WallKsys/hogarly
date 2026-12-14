import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { es } from '@/i18n/es';
import { QueryStatus } from '@/ui/QueryStatus';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const failed = (error: unknown, refetch = jest.fn()) => ({ isError: true, isFetching: false, error: error as Error, refetch });

test.each([
  ['sin señal', { message: 'TypeError: Network request failed' }, es.problem.noSignal],
  ['otra falla', { message: 'permission denied', code: '42501' }, es.problem.loadFailed],
])('%s: lo dice y deja reintentar', async (_name, error, text) => {
  const refetch = jest.fn();
  await render(<QueryStatus query={failed(error, refetch)} />);
  expect(screen.getByRole('alert')).toHaveTextContent(text);
  await act(async () => fireEvent.press(screen.getByRole('button', { name: es.offline.retry })));
  expect(refetch).toHaveBeenCalledTimes(1);
});
