import { useQuery } from '@tanstack/react-query';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchPayments, paymentsKey } from '@/features/payments/api';

export function usePayments() {
  const { userId } = useSession();
  return useQuery({ queryKey: paymentsKey(userId), queryFn: fetchPayments });
}
