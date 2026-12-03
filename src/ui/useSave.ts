import { useMutation, useQueryClient } from '@tanstack/react-query';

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

