import type { UseQueryResult } from '@tanstack/react-query';
import { es } from '@/i18n/es';
import { Button, ErrorText, Spinner } from '@/ui/controls';

/** Mientras no hay datos: la espera o el reintento. */
export function QueryStatus({ query }: { query: Pick<UseQueryResult, 'isError' | 'isFetching' | 'refetch'> }) {
  if (!query.isError || query.isFetching) return <Spinner />;
  return (
    <>
      <ErrorText>{es.offline.title}</ErrorText>
      <Button label={es.offline.retry} onPress={() => void query.refetch()} />
    </>
  );
}
