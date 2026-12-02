import { useMutation, useQueryClient } from '@tanstack/react-query';
import { es } from '@/i18n/es';

/** Guarda, relee todo y después sigue. */
export function useSave<T, R>(save: (value: T) => Promise<R>, then: (result: R) => void = () => {}) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: save,
    onSuccess: async (result) => {
      await queryClient.invalidateQueries();
      then(result);
    },
    // Puede haberse guardado y perdido la respuesta.
    onError: () => void queryClient.invalidateQueries(),
  });
}

export const saveErrorText = (error: unknown) =>
  !error ? undefined : (error as { code?: string }).code === '23505' ? es.settings.repeated : es.settings.failed;
