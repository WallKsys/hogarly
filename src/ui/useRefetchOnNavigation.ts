import { useQueryClient } from '@tanstack/react-query';
import { usePathname } from 'expo-router';
import { useEffect } from 'react';

/** Las pantallas de abajo siguen montadas: al cambiar de pantalla se relee lo que está abierto. */
export function useRefetchOnNavigation() {
  const queryClient = useQueryClient();
  const pathname = usePathname();
  useEffect(() => {
    // Lo que se acaba de pedir al abrir la pantalla no se pide de nuevo.
    void queryClient.refetchQueries({ type: 'active', stale: true }, { cancelRefetch: false });
  }, [pathname, queryClient]);
}
