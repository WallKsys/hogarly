import { useMutation, useQueryClient } from '@tanstack/react-query';

/** Guarda, relee todo y después sigue. */
export function useSave<T>(save: (value: T) => Promise<unknown>, then: () => void = () => {}) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: save,
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      then();
    },
  });
}
