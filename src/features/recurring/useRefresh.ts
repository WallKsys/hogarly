import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { syncRecurring } from '@/features/recurring/api';

/**
 * Arrastrar hacia abajo: crea los fijos que ya toquen y vuelve a leer todo lo que está a la vista. La app
 * ya se actualiza sola; esto es para cuando vuelve la señal o un aviso se perdió. Sin señal queda lo
 * último leído.
 */
export function useRefresh() {
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = () => {
    setRefreshing(true);
    void syncRecurring()
      .catch(() => {})
      .then(() => queryClient.invalidateQueries())
      .finally(() => setRefreshing(false));
  };
  return { refreshing, onRefresh };
}
