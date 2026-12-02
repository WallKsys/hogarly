import { useQuery } from '@tanstack/react-query';
import { useSession } from '@/features/auth/SessionProvider';
import { fetchMembers, membersKey } from '@/features/members/api';

export function useMembers() {
  const { userId } = useSession();
  const query = useQuery({ queryKey: membersKey(userId), queryFn: fetchMembers });
  const me = query.data?.members.find((m) => m.userId === userId);
  return { query, me, isAdmin: me?.role === 'admin' };
}
