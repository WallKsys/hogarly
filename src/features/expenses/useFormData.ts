import { useQuery } from '@tanstack/react-query';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchHouseholdInfo, householdInfoKey } from '@/features/expenses/api';
import { categoriesKey, fetchCategories } from '@/features/household/categories';
import { useCategoryUsage } from '@/features/household/categoryUsage';
import { useMembers } from '@/features/members/useMembers';
import { fetchMethods, methodsKey } from '@/features/payment-methods/api';

/** Lo que necesitan la carga de gastos y de reintegros: el hogar, los medios, las categorías y la moneda. */
export function useFormData() {
  const { userId } = useSession();
  const { query: membersQuery, me } = useMembers();
  const methodsQuery = useQuery({ queryKey: methodsKey(userId), queryFn: fetchMethods });
  const categoriesQuery = useQuery({ queryKey: categoriesKey(userId), queryFn: fetchCategories });
  const infoQuery = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });
  const household = membersQuery.data;
  const methods = methodsQuery.data;
  const categories = categoriesQuery.data;
  const info = infoQuery.data;
  const { usage, query: usageQuery } = useCategoryUsage(me?.id, categories);
  if (!household || !methods || !categories || !info || !me || !usage || methods.length === 0 || categories.length === 0) {
    return { ready: false as const, pending: [membersQuery, methodsQuery, categoriesQuery, infoQuery, usageQuery].find((q) => !q.data) ?? membersQuery };
  }
  return { ready: true as const, household, methods, categories, usage, info, me };
}

export type FormData = Extract<ReturnType<typeof useFormData>, { ready: true }>;
