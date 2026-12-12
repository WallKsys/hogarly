import { useQuery } from '@tanstack/react-query';
import { balancesKey, fetchBalances, fetchTransfers, transfersKey } from '@/features/balances/api';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchHouseholdInfo, householdInfoKey } from '@/features/expenses/api';

/** Las lecturas de la pantalla Saldos: los saldos de `memberId` (null: quien llama), las deudas del hogar y el hogar. */
export function useBalances(memberId: string | null) {
  const { userId } = useSession();
  const pairs = useQuery({ queryKey: balancesKey(userId, memberId), queryFn: () => fetchBalances(memberId) });
  const transfers = useQuery({ queryKey: transfersKey(userId), queryFn: fetchTransfers });
  const info = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });
  return { pairs, transfers, info };
}
