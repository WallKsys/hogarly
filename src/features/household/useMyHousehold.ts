import { useQuery } from '@tanstack/react-query';
import { fetchMyHouseholdId } from '@/features/household/api';
import type { Membership } from '@/features/household/nextRoute';

export const myHouseholdKey = (userId: string | null) => ['my-household', userId] as const;

export function useMyHousehold(userId: string | null): Membership & { retry: () => Promise<unknown> } {
  const query = useQuery({ queryKey: myHouseholdKey(userId), queryFn: fetchMyHouseholdId, enabled: userId !== null });
  const retry = () => query.refetch();
  // Con un dato ya leído, una recarga fallida no saca a nadie de donde está.
  if (query.data !== undefined) return { status: 'ready', householdId: query.data, retry };
  // Al reintentar se muestra la espera, no el error anterior.
  return { status: query.isError && !query.isFetching ? 'error' : 'loading', retry };
}
