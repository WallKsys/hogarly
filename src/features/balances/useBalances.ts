import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { balancesKey, fetchBalances, fetchTransfers, transfersKey } from '@/features/balances/api';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchHouseholdInfo, householdInfoKey } from '@/features/expenses/api';

/** Las lecturas de la pantalla Saldos: los saldos de `memberId` (null: quien llama), las deudas del hogar y el hogar. */
export function useBalances(memberId: string | null) {
  const { userId } = useSession();
  const client = useQueryClient();
  // Las pestañas quedan montadas: al volver a ésta se lee de nuevo (sin cortar la lectura que ya está en curso).
  useFocusEffect(useCallback(() => {
    void client.invalidateQueries({ queryKey: ['balances', userId], refetchType: 'active' }, { cancelRefetch: false });
  }, [client, userId]));
  const pairs = useQuery({ queryKey: balancesKey(userId, memberId), queryFn: () => fetchBalances(memberId) });
  const transfers = useQuery({ queryKey: transfersKey(userId), queryFn: fetchTransfers });
  const info = useQuery({ queryKey: householdInfoKey(userId), queryFn: fetchHouseholdInfo });
  return { pairs, transfers, info };
}
