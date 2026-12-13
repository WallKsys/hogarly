import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { syncRecurring } from '@/features/recurring/api';

/**
 * Pide a `api` que cree las ocurrencias de los fijos y confirme las automáticas cuyo día llegó: al
 * abrir Inicio o Gastos y cada vez que la app vuelve a primer plano. Si hizo algo, se relee todo. Sin señal o
 * con error no pasa nada: se reintenta la próxima vez.
 */
export function useSyncRecurring() {
  const queryClient = useQueryClient();
  useEffect(() => {
    const run = () => {
      syncRecurring()
        .then((done) => { if (done.created > 0 || done.confirmed > 0) return queryClient.invalidateQueries(); })
        .catch(() => {});
    };
    run();
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') run(); });
    return () => subscription.remove();
  }, [queryClient]);
}
