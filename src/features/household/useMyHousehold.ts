import { useQuery, type QueryClient } from '@tanstack/react-query';
import { fetchMyHouseholdId } from '@/features/household/api';
import type { Membership } from '@/features/household/nextRoute';

export const myHouseholdKey = (userId: string | null) => ['my-household', userId] as const;

/** Al entrar a un hogar o salir: nada de lo anterior queda en memoria, tampoco las invitaciones. */
export async function changeMyHousehold(queryClient: QueryClient, userId: string | null, householdId: string | null) {
  await queryClient.cancelQueries();
  queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== myHouseholdKey(userId)[0] });
  queryClient.setQueryData(myHouseholdKey(userId), householdId);
}

export function useMyHousehold(userId: string | null): Membership & { retry: () => Promise<unknown> } {
  const query = useQuery({ queryKey: myHouseholdKey(userId), queryFn: fetchMyHouseholdId, enabled: userId !== null });
  const retry = () => query.refetch();
  // Con un dato ya leído, una recarga fallida no saca a nadie de donde está.
  if (query.data !== undefined) return { status: 'ready', householdId: query.data, retry };
  // Al reintentar se muestra la espera, no el error anterior.
  return { status: query.isError && !query.isFetching ? 'error' : 'loading', retry };
}
