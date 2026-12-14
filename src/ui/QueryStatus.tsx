import type { UseQueryResult } from '@tanstack/react-query';
import { es } from '@/i18n/es';
import { isOffline } from '@/lib/api';
import { Button, Empty, ErrorText, Spinner } from '@/ui/controls';

/** Mientras no hay datos: la espera o el reintento. */
export function QueryStatus({ query }: { query: Pick<UseQueryResult, 'isError' | 'isFetching' | 'refetch' | 'error'> }) {
  if (!query.isError || query.isFetching) return <Empty><Spinner /></Empty>;
  return (
    <Empty>
      <ErrorText>{isOffline(query.error) ? es.problem.noSignal : es.problem.loadFailed}</ErrorText>
      <Button label={es.offline.retry} onPress={() => void query.refetch()} />
    </Empty>
  );
}
